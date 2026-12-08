import type {
  BreakevenMetrics,
  CapitalBreakdown,
  DiscountMetrics,
  LiquidationMetrics,
  RiskRating,
  SimulationParams,
  SimulationResult,
  UnhedgedPaybackPoint,
  UnhedgedPaybackResult,
  UnhedgedPaybackScenario,
  YieldBreakdown,
} from './types';

const EPS = 1e-9;

function clampPositive(value: number, fallback = 0): number {
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

/**
 * Exact inverse margin solver for a linear USDC-margined short perpetual:
 *   Account Equity at P_target = M + Q * (P0 - P_target)
 *   Maintenance Margin at P_target = MMR * Q * P_target
 * Setting Equity == Maintenance Margin with P_target = P0 * (1 + pumpRatio):
 *   M / (Q * P0) = (1 + pumpRatio) * (1 + MMR) - 1
 */
export function solveMarginFractionForTargetPump(
  targetPumpPct: number,
  mmrPct: number,
  imrPct: number
): { marginFraction: number; safeLeverage: number } {
  const pumpRatio = Math.max(0, targetPumpPct / 100);
  const mmr = Math.max(0, mmrPct / 100);
  const imr = Math.max(0.01, imrPct / 100);
  const rawFraction = (1 + pumpRatio) * (1 + mmr) - 1;
  const marginFraction = Math.max(imr, rawFraction);
  const safeLeverage = 1 / marginFraction;
  return { marginFraction, safeLeverage };
}

/**
 * Exact Lighter linear short liquidation price for a given margin fraction `m = Equity / (Q * P0)`
 * and threshold fraction `thresh` (MMR for partial liquidation, CMR for close-out, 0 for bankruptcy):
 *   P_thresh = P0 * (1 + m) / (1 + thresh)
 */
export function calcLinearShortTriggerPrice(
  entryPrice: number,
  marginPlusPnlUsd: number,
  shortQty: number,
  thresholdFraction: number
): number {
  if (shortQty <= EPS || entryPrice <= EPS) return 0;
  const numerator = entryPrice + marginPlusPnlUsd / shortQty;
  if (numerator <= 0) return 0;
  return numerator / (1 + Math.max(0, thresholdFraction));
}

export function classifyLiquidationRisk(
  hedgeEnabled: boolean,
  partialLiqMovePct: number | null
): RiskRating {
  if (!hedgeEnabled || partialLiqMovePct === null) return 'none';
  if (partialLiqMovePct < 15) return 'critical';
  if (partialLiqMovePct < 35) return 'high';
  if (partialLiqMovePct < 70) return 'moderate';
  return 'low';
}

export function calculateSimulation(rawParams: SimulationParams): SimulationResult {
  // Sanitize bounds cleanly so calculators never produce NaN/Infinity
  const usdcPerLit = Math.max(0.01, clampPositive(rawParams.usdcPerLit, 10));
  const llpUtilization = Math.min(1, Math.max(0.01, clampPositive(rawParams.llpUtilizationPct, 100) / 100));
  const horizonDays = Math.max(1, clampPositive(rawParams.horizonDays, 365));
  const horizonYears = horizonDays / 365;
  const litPrice = Math.max(0.0001, clampPositive(rawParams.litPrice, 2.1275));
  const llpApr = (Number.isFinite(rawParams.llpAprPct) ? rawParams.llpAprPct : 0) / 100;
  const stakingApr = Math.max(0, (Number.isFinite(rawParams.litStakingAprPct) ? rawParams.litStakingAprPct : 0) / 100);
  const riskFreeApr = (Number.isFinite(rawParams.riskFreeAprPct) ? rawParams.riskFreeAprPct : 0) / 100;

  const hedgeRatio = rawParams.hedgeEnabled
    ? Math.min(1, Math.max(0, clampPositive(rawParams.hedgeRatioPct, 100) / 100))
    : 0;
  const isHedged = rawParams.hedgeEnabled && hedgeRatio > EPS;

  const imr = Math.min(1, Math.max(0.01, clampPositive(rawParams.imrPct, 20) / 100));
  const mmr = Math.min(imr, Math.max(0, clampPositive(rawParams.mmrPct, 12) / 100));
  const cmr = Math.min(mmr, Math.max(0, clampPositive(rawParams.cmrPct, 8) / 100));
  const maxAllowedLeverage = 1 / imr;

  const fundingApr = (Number.isFinite(rawParams.fundingAprPct) ? rawParams.fundingAprPct : 0) / 100;
  const reserveRatio = isHedged ? Math.max(0, clampPositive(rawParams.rebalanceReservePct, 0) / 100) : 0;
  const reserveApr = Math.max(0, (Number.isFinite(rawParams.reserveAprPct) ? rawParams.reserveAprPct : 0) / 100);
  const tradingFee = Math.max(0, clampPositive(rawParams.tradingFeePct, 0) / 100);
  const slippage = Math.max(0, clampPositive(rawParams.slippagePct, 0) / 100);

  // Determine effective hedge margin fraction (M_hedge / N_short) and leverage
  let marginFraction = 0;
  let effectiveLeverage = 0;
  if (isHedged) {
    if (rawParams.hedgeSizingMode === 'target_pump') {
      const solved = solveMarginFractionForTargetPump(
        rawParams.targetPumpSurvivalPct,
        mmr * 100,
        imr * 100
      );
      marginFraction = solved.marginFraction;
      effectiveLeverage = solved.safeLeverage;
    } else {
      effectiveLeverage = Math.max(0.1, clampPositive(rawParams.hedgeLeverage, 2));
      marginFraction = 1 / effectiveLeverage;
    }
  }
  const isLeverageExceedingMax = isHedged && effectiveLeverage > maxAllowedLeverage + 1e-6;

  // Solve position quantities from the selected sizing mode
  const inputAmount = Math.max(1, clampPositive(rawParams.inputAmount, 10_000));
  let llpDepositUsd: number;
  let stakedLitQty: number;

  const effectiveUsdcPerLit = usdcPerLit * llpUtilization;

  if (rawParams.sizingMode === 'llp_deposit') {
    llpDepositUsd = inputAmount;
    stakedLitQty = llpDepositUsd / effectiveUsdcPerLit;
  } else if (rawParams.sizingMode === 'staked_lit') {
    stakedLitQty = inputAmount;
    llpDepositUsd = stakedLitQty * effectiveUsdcPerLit;
  } else {
    // total_capital: C_total = U * [1 + (P0 / (R * u)) * (1 + h * (marginFraction + reserveRatio))]
    const overheadPerLlpDollar =
      (litPrice / effectiveUsdcPerLit) * (1 + hedgeRatio * (marginFraction + reserveRatio));
    llpDepositUsd = inputAmount / (1 + overheadPerLlpDollar);
    stakedLitQty = llpDepositUsd / effectiveUsdcPerLit;
  }

  const maxLlpAllowanceUsd = stakedLitQty * usdcPerLit;
  const stakedLitUsd = stakedLitQty * litPrice;
  const shortLitQty = stakedLitQty * hedgeRatio;
  const shortNotionalUsd = shortLitQty * litPrice;
  const hedgeMarginUsd = isHedged ? shortNotionalUsd * marginFraction : 0;
  const minInitialMarginUsd = isHedged ? shortNotionalUsd * imr : 0;
  const excessMarginAboveImrUsd = isHedged ? hedgeMarginUsd - minInitialMarginUsd : 0;
  const rebalanceReserveUsd = isHedged ? shortNotionalUsd * reserveRatio : 0;

  const totalCapitalUsd = llpDepositUsd + stakedLitUsd + hedgeMarginUsd + rebalanceReserveUsd;

  const llpCapitalEfficiencyPct = (llpDepositUsd / totalCapitalUsd) * 100;
  const litCapitalSharePct = (stakedLitUsd / totalCapitalUsd) * 100;
  const marginCapitalSharePct = (hedgeMarginUsd / totalCapitalUsd) * 100;
  const reserveCapitalSharePct = (rebalanceReserveUsd / totalCapitalUsd) * 100;
  const capitalOverheadMultiplier = totalCapitalUsd / Math.max(EPS, llpDepositUsd);

  const netLitDeltaQty = stakedLitQty - shortLitQty;
  const netLitDeltaUsd = netLitDeltaQty * litPrice;
  const netLitDeltaPctOfCapital = (netLitDeltaUsd / totalCapitalUsd) * 100;

  const capital: CapitalBreakdown = {
    llpDepositUsd,
    maxLlpAllowanceUsd,
    stakedLitQty,
    stakedLitUsd,
    shortLitQty,
    shortNotionalUsd,
    hedgeMarginUsd,
    minInitialMarginUsd,
    excessMarginAboveImrUsd,
    rebalanceReserveUsd,
    totalCapitalUsd,
    effectiveLeverage,
    maxAllowedLeverage,
    isLeverageExceedingMax,
    llpCapitalEfficiencyPct,
    litCapitalSharePct,
    marginCapitalSharePct,
    reserveCapitalSharePct,
    capitalOverheadMultiplier,
    netLitDeltaQty,
    netLitDeltaUsd,
    netLitDeltaPctOfCapital,
  };

  // Yields (at flat LIT price P_T = P_0)
  const llpHorizonMultiplier = rawParams.compoundLlp
    ? Math.pow(1 + llpApr / 365, horizonDays) - 1
    : llpApr * horizonYears;
  const llpAnnualMultiplier = rawParams.compoundLlp ? Math.pow(1 + llpApr / 365, 365) - 1 : llpApr;

  const llpYieldHorizonUsd = llpDepositUsd * llpHorizonMultiplier;
  const llpYieldAnnualUsd = llpDepositUsd * llpAnnualMultiplier;

  const stakingYieldHorizonUsd = stakedLitUsd * stakingApr * horizonYears;
  const stakingYieldAnnualUsd = stakedLitUsd * stakingApr;

  // Positive fundingApr => longs pay shorts => short earns
  // Negative fundingApr => shorts pay longs => short pays
  const fundingHorizonUsd = isHedged ? shortNotionalUsd * fundingApr * horizonYears : 0;
  const fundingAnnualUsd = isHedged ? shortNotionalUsd * fundingApr : 0;

  const reserveYieldHorizonUsd = rebalanceReserveUsd * reserveApr * horizonYears;
  const reserveYieldAnnualUsd = rebalanceReserveUsd * reserveApr;

  // Round-trip (open + close) execution friction on spot LIT and short perp leg
  const roundTripRate = 2 * (tradingFee + slippage);
  const entryExitFrictionUsd = roundTripRate * (stakedLitUsd + shortNotionalUsd);
  const annualizedFrictionUsd = entryExitFrictionUsd / horizonYears;

  const grossAnnualUsd =
    llpYieldAnnualUsd + stakingYieldAnnualUsd + fundingAnnualUsd + reserveYieldAnnualUsd;
  const netAnnualUsd = grossAnnualUsd - annualizedFrictionUsd;

  const grossHorizonUsd =
    llpYieldHorizonUsd + stakingYieldHorizonUsd + fundingHorizonUsd + reserveYieldHorizonUsd;
  const netHorizonUsd = grossHorizonUsd - entryExitFrictionUsd;

  const grossBlendedAprPct = (grossAnnualUsd / totalCapitalUsd) * 100;
  const netBlendedAprPct = (netAnnualUsd / totalCapitalUsd) * 100;
  const netHorizonRoiPct = (netHorizonUsd / totalCapitalUsd) * 100;
  const spreadOverRiskFreePct = netBlendedAprPct - riskFreeApr * 100;

  // Discounts ("Сколько скидка")
  const headlineLlpPct = llpAnnualMultiplier * 100;
  const aprHaircutPp = headlineLlpPct - netBlendedAprPct;
  const aprDiscountPct =
    Math.abs(headlineLlpPct) > EPS ? (aprHaircutPp / headlineLlpPct) * 100 : 0;

  // Unhedged Breakeven LIT Price over horizon T:
  // U * llpMult + Q * (1 + stake * T) * P_BE - Q * P0 - friction_spot = 0
  const spotFrictionUsd = roundTripRate * stakedLitUsd;
  const rawUnhedgedBePrice =
    (stakedLitUsd + spotFrictionUsd - llpYieldHorizonUsd) /
    (stakedLitQty * (1 + stakingApr * horizonYears));
  const unhedgedBreakevenLitPrice = Math.max(0, rawUnhedgedBePrice);
  const unhedgedBreakevenDropPct = ((litPrice - unhedgedBreakevenLitPrice) / litPrice) * 100;

  // Excess-yield subsidized LIT price (opportunity cost of USDC = riskFreeApr):
  const excessLlpYieldHorizonUsd =
    llpDepositUsd * (llpHorizonMultiplier - riskFreeApr * horizonYears);
  const rawExcessBePrice =
    (stakedLitUsd + spotFrictionUsd - excessLlpYieldHorizonUsd) /
    (stakedLitQty * (1 + stakingApr * horizonYears));
  const excessYieldImpliedLitPrice = Math.max(0, rawExcessBePrice);
  const excessYieldImpliedLitDiscountPct =
    ((litPrice - excessYieldImpliedLitPrice) / litPrice) * 100;

  const discounts: DiscountMetrics = {
    aprHaircutPp,
    aprDiscountPct,
    unhedgedBreakevenLitPrice,
    unhedgedBreakevenDropPct,
    excessYieldImpliedLitPrice,
    excessYieldImpliedLitDiscountPct,
  };

  // Breakeven Funding Rates (when hedged)
  let breakevenFundingZeroAprPct: number | null = null;
  let breakevenFundingRiskFreeAprPct: number | null = null;
  if (isHedged && shortNotionalUsd > EPS) {
    const nonFundingAnnualNetUsd =
      llpYieldAnnualUsd + stakingYieldAnnualUsd + reserveYieldAnnualUsd - annualizedFrictionUsd;
    breakevenFundingZeroAprPct = (-nonFundingAnnualNetUsd / shortNotionalUsd) * 100;
    const rfTargetAnnualUsd = totalCapitalUsd * riskFreeApr;
    breakevenFundingRiskFreeAprPct =
      ((rfTargetAnnualUsd - nonFundingAnnualNetUsd) / shortNotionalUsd) * 100;
  }

  // Days of net annual yield to offset a 10% drop on net unhedged LIT exposure
  let daysToRecoverTenPctLitDrop: number | null = null;
  if (netLitDeltaUsd > EPS && netAnnualUsd > EPS) {
    const tenPctDropLoss = 0.1 * netLitDeltaUsd;
    daysToRecoverTenPctLitDrop = (tenPctDropLoss / netAnnualUsd) * 365;
  }

  const breakevens: BreakevenMetrics = {
    breakevenFundingZeroAprPct,
    breakevenFundingRiskFreeAprPct,
    daysToRecoverTenPctLitDrop,
  };

  const yields: YieldBreakdown = {
    llpYieldAnnualUsd,
    llpYieldHorizonUsd,
    stakingYieldAnnualUsd,
    stakingYieldHorizonUsd,
    fundingAnnualUsd,
    fundingHorizonUsd,
    reserveYieldAnnualUsd,
    reserveYieldHorizonUsd,
    entryExitFrictionUsd,
    annualizedFrictionUsd,
    netAnnualUsd,
    netHorizonUsd,
    grossBlendedAprPct,
    netBlendedAprPct,
    netHorizonRoiPct,
    spreadOverRiskFreePct,
    discounts,
    breakevens,
  };

  // Liquidation & Funding Bleed Analysis
  let liquidation: LiquidationMetrics;
  if (!isHedged) {
    liquidation = {
      enabled: false,
      partialLiqPrice: null,
      partialLiqMovePct: null,
      closeOutPrice: null,
      closeOutMovePct: null,
      bankruptcyPrice: null,
      bankruptcyMovePct: null,
      partialLiqWithReservePrice: null,
      partialLiqWithReserveMovePct: null,
      horizonFundingDragUsd: 0,
      horizonEndMarginUsd: 0,
      horizonEndPartialLiqPrice: null,
      horizonEndPartialLiqMovePct: null,
      daysUntilFundingLiquidation: null,
      monthlyTopUpUsd: 0,
      riskRating: 'none',
    };
  } else {
    const partialLiqPrice = calcLinearShortTriggerPrice(litPrice, hedgeMarginUsd, shortLitQty, mmr);
    const partialLiqMovePct = ((partialLiqPrice - litPrice) / litPrice) * 100;

    const closeOutPrice = calcLinearShortTriggerPrice(litPrice, hedgeMarginUsd, shortLitQty, cmr);
    const closeOutMovePct = ((closeOutPrice - litPrice) / litPrice) * 100;

    const bankruptcyPrice = calcLinearShortTriggerPrice(litPrice, hedgeMarginUsd, shortLitQty, 0);
    const bankruptcyMovePct = ((bankruptcyPrice - litPrice) / litPrice) * 100;

    const partialLiqWithReservePrice = calcLinearShortTriggerPrice(
      litPrice,
      hedgeMarginUsd + rebalanceReserveUsd,
      shortLitQty,
      mmr
    );
    const partialLiqWithReserveMovePct =
      ((partialLiqWithReservePrice - litPrice) / litPrice) * 100;

    // Funding impact on margin over horizon (assuming no manual top-up)
    const horizonEndMarginUsd = hedgeMarginUsd + fundingHorizonUsd;
    const horizonEndPartialLiqPrice = calcLinearShortTriggerPrice(
      litPrice,
      horizonEndMarginUsd,
      shortLitQty,
      mmr
    );
    const horizonEndPartialLiqMovePct =
      ((horizonEndPartialLiqPrice - litPrice) / litPrice) * 100;

    // Days until flat-price funding bleed alone triggers partial liquidation (Equity == MMR * N)
    let daysUntilFundingLiquidation: number | null = null;
    if (fundingApr < -EPS) {
      const marginBufferAboveMmr = hedgeMarginUsd - mmr * shortNotionalUsd;
      const dailyFundingBurn = Math.abs(fundingAnnualUsd) / 365;
      daysUntilFundingLiquidation =
        marginBufferAboveMmr <= 0 ? 0 : marginBufferAboveMmr / dailyFundingBurn;
    }

    const monthlyTopUpUsd = fundingAnnualUsd < 0 ? Math.abs(fundingAnnualUsd) / 12 : 0;
    const riskRating = classifyLiquidationRisk(true, partialLiqMovePct);

    liquidation = {
      enabled: true,
      partialLiqPrice,
      partialLiqMovePct,
      closeOutPrice,
      closeOutMovePct,
      bankruptcyPrice,
      bankruptcyMovePct,
      partialLiqWithReservePrice,
      partialLiqWithReserveMovePct,
      horizonFundingDragUsd: fundingHorizonUsd,
      horizonEndMarginUsd,
      horizonEndPartialLiqPrice,
      horizonEndPartialLiqMovePct,
      daysUntilFundingLiquidation,
      monthlyTopUpUsd,
      riskRating,
    };
  }

  return {
    params: {
      ...rawParams,
      usdcPerLit,
      llpUtilizationPct: llpUtilization * 100,
      horizonDays,
      litPrice,
      imrPct: imr * 100,
      mmrPct: mmr * 100,
      cmrPct: cmr * 100,
    },
    capital,
    yields,
    liquidation,
  };
}

function solveYieldPaybackDays(
  targetUsd: number,
  llpDepositUsd: number,
  llpApr: number,
  stakeDailyUsd: number,
  compoundLlp: boolean
): number | null {
  if (targetUsd <= EPS) return 0;
  const llpDailyRate = llpApr / 365;
  const simpleDailyUsd = llpDepositUsd * llpDailyRate + stakeDailyUsd;
  if (simpleDailyUsd <= EPS) return null;

  if (!compoundLlp || llpDailyRate <= EPS) {
    return targetUsd / simpleDailyUsd;
  }

  if (stakeDailyUsd <= EPS) {
    // Exact closed-form: llpDeposit * ((1 + r)^t - 1) = targetUsd
    return Math.log(1 + targetUsd / Math.max(EPS, llpDepositUsd)) / Math.log(1 + llpDailyRate);
  }

  // Strictly monotonic increasing function Y(t) -> binary search accurate to <0.001 day
  const evalY = (t: number) =>
    llpDepositUsd * (Math.pow(1 + llpDailyRate, t) - 1) + stakeDailyUsd * t;

  let lo = 0;
  let hi = Math.min(36500, targetUsd / simpleDailyUsd + 1);
  while (evalY(hi) < targetUsd && hi < 36500) {
    hi *= 2;
  }
  if (evalY(hi) < targetUsd) return null;

  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) * 0.5;
    if (evalY(mid) >= targetUsd) hi = mid;
    else lo = mid;
  }
  return hi;
}

function addDaysIso(days: number | null, baseDate = new Date()): string | null {
  if (days === null || !Number.isFinite(days) || days > 36500) return null;
  const d = new Date(baseDate.getTime() + Math.round(days) * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/**
 * Unhedged LLP Position Sizing & Payback Calculator.
 * Given a total invested budget B (USDC) with NO short hedge on LIT:
 *   Q_LIT = B / (R_eff + P_0)
 *   LLP Deposit = Q_LIT * R_eff
 *   Staked LIT  = Q_LIT * P_0
 * Computes exact payback timelines to recover any LIT drawdown (incl. -99%/-100% Free-Roll)
 * and 100% full-deposit ROI payback.
 */
export function calculateUnhedgedPayback(
  params: SimulationParams,
  options?: {
    totalBudgetUsd?: number;
    selectedDropPct?: number;
    poolTvlUsd?: number;
    tvlDilutionEnabled?: boolean;
    circulatingLitSupply?: number;
    referenceDate?: Date;
  }
): UnhedgedPaybackResult {
  const usdcPerLit = Math.max(0.01, clampPositive(params.usdcPerLit, 10));
  const llpUtilization = Math.min(1, Math.max(0.01, clampPositive(params.llpUtilizationPct, 100) / 100));
  const effectiveUsdcPerLit = usdcPerLit * llpUtilization;
  const litPrice = Math.max(0.0001, clampPositive(params.litPrice, 2.0));
  const headlineLlpAprPct = Math.max(0, Number.isFinite(params.llpAprPct) ? params.llpAprPct : 0);
  const headlineLlpApr = headlineLlpAprPct / 100;
  const stakingApr = Math.max(0, Number.isFinite(params.litStakingAprPct) ? params.litStakingAprPct : 0) / 100;
  const compoundLlp = Boolean(params.compoundLlp);
  const poolTvlUsd = Math.max(100_000, clampPositive(options?.poolTvlUsd ?? 74_800_000, 74_800_000));
  const tvlDilutionEnabled = options?.tvlDilutionEnabled ?? true;
  const circulatingLitSupply = Math.max(1, options?.circulatingLitSupply ?? 250_000_000);

  // Derive default unhedged budget cleanly from sidebar sizing
  const defaultBudget =
    params.sizingMode === 'total_capital'
      ? Math.max(100, clampPositive(params.inputAmount, 10_000))
      : params.sizingMode === 'staked_lit'
        ? Math.max(100, clampPositive(params.inputAmount, 1000) * (effectiveUsdcPerLit + litPrice))
        : Math.max(
            100,
            clampPositive(params.inputAmount, 10_000) * (1 + litPrice / effectiveUsdcPerLit)
          );

  const totalBudgetUsd = Math.max(100, clampPositive(options?.totalBudgetUsd ?? defaultBudget, defaultBudget));
  const selectedDropPct = Math.min(100, Math.max(0, options?.selectedDropPct ?? 99));
  const refDate = options?.referenceDate ?? new Date();

  const stakedLitQty = totalBudgetUsd / (effectiveUsdcPerLit + litPrice);
  const llpDepositUsd = stakedLitQty * effectiveUsdcPerLit;
  const stakedLitUsd = stakedLitQty * litPrice;
  const llpSharePct = (llpDepositUsd / totalBudgetUsd) * 100;
  const litSharePct = (stakedLitUsd / totalBudgetUsd) * 100;

  // Fixed fee-pie TVL dilution: post-deposit APR = headlineAPR * (TVL / (TVL + deposit))
  const postDepositPoolTvlUsd = poolTvlUsd + llpDepositUsd;
  const poolSharePct = (llpDepositUsd / postDepositPoolTvlUsd) * 100;
  const poolAnnualFeePieUsd = poolTvlUsd * headlineLlpApr;
  const dilutionFactor = tvlDilutionEnabled ? poolTvlUsd / postDepositPoolTvlUsd : 1;
  const llpApr = headlineLlpApr * dilutionFactor;
  const effectiveLlpAprPct = llpApr * 100;
  const dilutionDragPp = Math.max(0, headlineLlpAprPct - effectiveLlpAprPct);
  const litFloatSharePct = (stakedLitQty / circulatingLitSupply) * 100;

  const llpDailyRate = llpApr / 365;
  const llpDailyUsd = llpDepositUsd * llpDailyRate;
  const llpMonthlyUsd = llpDepositUsd * (llpApr / 12);
  const llpAnnualUsd = compoundLlp
    ? llpDepositUsd * (Math.pow(1 + llpDailyRate, 365) - 1)
    : llpDepositUsd * llpApr;
  const stakeAnnualFlatUsd = stakedLitUsd * stakingApr;
  const totalAnnualFlatUsd = llpAnnualUsd + stakeAnnualFlatUsd;
  const totalDailyFlatUsd = llpDailyUsd + stakeAnnualFlatUsd / 365;
  const totalMonthlyFlatUsd = llpMonthlyUsd + stakeAnnualFlatUsd / 12;
  const effectiveUnhedgedAprPct = (totalAnnualFlatUsd / totalBudgetUsd) * 100;

  const evalScenario = (dropPct: number): UnhedgedPaybackScenario => {
    const d = Math.min(1, Math.max(0, dropPct / 100));
    const endLitPrice = litPrice * (1 - d);
    const litLossUsd = stakedLitUsd * d;
    // Honest staking valuation: staking pays LIT tokens, worth (1 - d) in USD after a -d% drop
    const stakeDailyUsdAtDrop = stakedLitUsd * (1 - d) * (stakingApr / 365);
    const paybackDays = solveYieldPaybackDays(
      litLossUsd,
      llpDepositUsd,
      llpApr,
      stakeDailyUsdAtDrop,
      compoundLlp
    );
    const yield1Yr = llpAnnualUsd + stakeDailyUsdAtDrop * 365;
    const profit1YrAfterDropUsd = yield1Yr - litLossUsd;
    return {
      litDropPct: dropPct,
      endLitPrice,
      litLossUsd,
      stakeDailyUsdAtDrop,
      paybackDays,
      paybackMonths: paybackDays !== null ? paybackDays / 30.4375 : null,
      paybackDateIso: addDaysIso(paybackDays, refDate),
      profit1YrAfterDropUsd,
      roi1YrAfterDropPct: (profit1YrAfterDropUsd / totalBudgetUsd) * 100,
    };
  };

  const selectedDropScenario = evalScenario(selectedDropPct);
  const freeRollScenario = evalScenario(100);
  const fullDepositPaybackDays = solveYieldPaybackDays(
    totalBudgetUsd,
    llpDepositUsd,
    llpApr,
    stakeAnnualFlatUsd / 365,
    compoundLlp
  );

  const scenarios = [25, 50, 75, 90, 99].map(evalScenario);

  // Build cumulative yield vs loss intersection curve
  const maxHorizonDays = Math.min(
    1460,
    Math.max(
      365,
      Math.ceil((freeRollScenario.paybackDays ?? 365) * 1.25 / 30) * 30
    )
  );
  const stepDays = maxHorizonDays <= 420 ? 7 : maxHorizonDays <= 800 ? 14 : 30;
  const curve: UnhedgedPaybackPoint[] = [];
  const dSel = selectedDropPct / 100;
  const selStakeDaily = stakedLitUsd * (1 - dSel) * (stakingApr / 365);

  for (let day = 0; day <= maxHorizonDays; day += stepDays) {
    const cumLlp = compoundLlp
      ? llpDepositUsd * (Math.pow(1 + llpDailyRate, day) - 1)
      : llpDepositUsd * llpDailyRate * day;
    const cumulativeYieldUsd = cumLlp + selStakeDaily * day;
    curve.push({
      day,
      cumulativeYieldUsd,
      selectedLossUsd: selectedDropScenario.litLossUsd,
      fullLitCostUsd: stakedLitUsd,
      netPnlAtDropUsd: cumulativeYieldUsd - selectedDropScenario.litLossUsd,
    });
  }
  if (curve[curve.length - 1]?.day !== maxHorizonDays) {
    const cumLlp = compoundLlp
      ? llpDepositUsd * (Math.pow(1 + llpDailyRate, maxHorizonDays) - 1)
      : llpDepositUsd * llpDailyRate * maxHorizonDays;
    const cumulativeYieldUsd = cumLlp + selStakeDaily * maxHorizonDays;
    curve.push({
      day: maxHorizonDays,
      cumulativeYieldUsd,
      selectedLossUsd: selectedDropScenario.litLossUsd,
      fullLitCostUsd: stakedLitUsd,
      netPnlAtDropUsd: cumulativeYieldUsd - selectedDropScenario.litLossUsd,
    });
  }

  return {
    totalBudgetUsd,
    llpDepositUsd,
    stakedLitUsd,
    stakedLitQty,
    llpSharePct,
    litSharePct,
    litPrice,
    llpAprPct: effectiveLlpAprPct,
    headlineLlpAprPct,
    dilutionDragPp,
    tvlDilutionEnabled,
    poolTvlUsd,
    postDepositPoolTvlUsd,
    poolSharePct,
    poolAnnualFeePieUsd,
    litFloatSharePct,
    litStakingAprPct: params.litStakingAprPct,
    compoundLlp,
    llpDailyUsd,
    llpMonthlyUsd,
    llpAnnualUsd,
    stakeAnnualFlatUsd,
    totalDailyFlatUsd,
    totalMonthlyFlatUsd,
    totalAnnualFlatUsd,
    effectiveUnhedgedAprPct,
    selectedDropPct,
    selectedDropScenario,
    freeRollDays: freeRollScenario.paybackDays,
    freeRollMonths: freeRollScenario.paybackMonths,
    freeRollDateIso: freeRollScenario.paybackDateIso,
    fullDepositPaybackDays,
    fullDepositPaybackYears: fullDepositPaybackDays !== null ? fullDepositPaybackDays / 365 : null,
    scenarios,
    curve,
  };
}
