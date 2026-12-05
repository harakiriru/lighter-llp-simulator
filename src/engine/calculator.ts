import type {
  BreakevenMetrics,
  CapitalBreakdown,
  DiscountMetrics,
  LiquidationMetrics,
  RiskRating,
  SimulationParams,
  SimulationResult,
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
