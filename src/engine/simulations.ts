import { calcLinearShortTriggerPrice, calculateSimulation } from './calculator';
import type {
  FundingDecayPoint,
  HeatmapMatrix,
  MonteCarloConfig,
  MonteCarloSamplePath,
  MonteCarloSummary,
  PriceScenarioPoint,
  PumpSurvivalPoint,
  SimulationParams,
  StrategyComparisonRow,
  StressTestBreakdown,
} from './types';

/**
 * Deterministic PRNG (Mulberry32) so open-source Monte Carlo runs are 100% reproducible.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function boxMullerNormal(rand: () => number): number {
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

/**
 * Compare Unhedged, Current Setup, and standard leverage tiers side-by-side
 * keeping the same target LLP deposit (so capital requirements are directly comparable).
 */
export function buildComparisonMatrix(params: SimulationParams): StrategyComparisonRow[] {
  const current = calculateSimulation(params);
  const baseForComparison: SimulationParams = {
    ...params,
    sizingMode: 'llp_deposit',
    inputAmount: current.capital.llpDepositUsd,
  };

  const rows: Array<{
    id: string;
    labelKey: string;
    patch: Partial<SimulationParams>;
  }> = [
    {
      id: 'unhedged',
      labelKey: 'unhedged',
      patch: { hedgeEnabled: false, hedgeRatioPct: 0, rebalanceReservePct: 0 },
    },
    {
      id: 'current',
      labelKey: 'current',
      patch: {},
    },
    {
      id: 'safe_100',
      labelKey: 'safe_100',
      patch: {
        hedgeEnabled: true,
        hedgeRatioPct: 100,
        hedgeSizingMode: 'target_pump',
        targetPumpSurvivalPct: 100,
      },
    },
    {
      id: 'lev_1x',
      labelKey: 'lev_1x',
      patch: { hedgeEnabled: true, hedgeRatioPct: 100, hedgeSizingMode: 'leverage', hedgeLeverage: 1 },
    },
    {
      id: 'lev_2x',
      labelKey: 'lev_2x',
      patch: { hedgeEnabled: true, hedgeRatioPct: 100, hedgeSizingMode: 'leverage', hedgeLeverage: 2 },
    },
    {
      id: 'lev_3x',
      labelKey: 'lev_3x',
      patch: { hedgeEnabled: true, hedgeRatioPct: 100, hedgeSizingMode: 'leverage', hedgeLeverage: 3 },
    },
    {
      id: 'lev_5x',
      labelKey: 'lev_5x',
      patch: {
        hedgeEnabled: true,
        hedgeRatioPct: 100,
        hedgeSizingMode: 'leverage',
        hedgeLeverage: Math.min(5, 100 / Math.max(1, params.imrPct)),
      },
    },
  ];

  return rows.map((row) => {
    const res =
      row.id === 'current'
        ? current
        : calculateSimulation({ ...baseForComparison, ...row.patch });
    return {
      id: row.id,
      labelKey: row.labelKey,
      hedgeEnabled: res.liquidation.enabled,
      leverage: res.capital.effectiveLeverage,
      totalCapitalUsd: res.capital.totalCapitalUsd,
      hedgeMarginUsd: res.capital.hedgeMarginUsd,
      llpCapitalEfficiencyPct: res.capital.llpCapitalEfficiencyPct,
      aprDiscountPct: res.yields.discounts.aprDiscountPct,
      netBlendedAprPct: res.yields.netBlendedAprPct,
      partialLiqMovePct: res.liquidation.partialLiqMovePct,
      closeOutMovePct: res.liquidation.closeOutMovePct,
      horizonEndPartialLiqMovePct: res.liquidation.horizonEndPartialLiqMovePct,
      riskRating: res.liquidation.riskRating,
    };
  });
}

/**
 * Evaluate exact itemized PnL at a given terminal LIT % move and elapsed days.
 * Models liquidation realistically: if hedged & price crosses partialLiqPrice (after funding),
 * the short is closed at close-out/liquidation penalty, leaving remaining spot LIT unhedged above liq!
 */
export function evaluateStressScenario(
  params: SimulationParams,
  litMovePct: number,
  daysElapsed: number
): StressTestBreakdown {
  const days = Math.max(0.01, daysElapsed);
  const sim = calculateSimulation({ ...params, horizonDays: days });
  const unhedgedSim = calculateSimulation({
    ...params,
    sizingMode: 'llp_deposit',
    inputAmount: sim.capital.llpDepositUsd,
    horizonDays: days,
    hedgeEnabled: false,
    hedgeRatioPct: 0,
    rebalanceReservePct: 0,
  });

  const p0 = sim.params.litPrice;
  const endLitPrice = Math.max(0.0001, p0 * (1 + litMovePct / 100));
  const years = days / 365;

  const llpPnlUsd = sim.yields.llpYieldHorizonUsd;
  const spotLitPnlUsd = sim.capital.stakedLitQty * (endLitPrice - p0);
  const stakingLitEarned = sim.capital.stakedLitQty * (sim.params.litStakingAprPct / 100) * years;
  const stakingPnlUsd = stakingLitEarned * endLitPrice;
  const reservePnlUsd = sim.yields.reserveYieldHorizonUsd;
  const frictionUsd = sim.yields.entryExitFrictionUsd;

  let shortPerpPnlUsd = 0;
  let fundingPnlUsd = 0;
  let wasLiquidated = false;
  let wasClosedOut = false;
  let remainingHedgeMarginUsd = sim.capital.hedgeMarginUsd;

  if (sim.liquidation.enabled && sim.capital.shortLitQty > 0) {
    // Average price for funding accrual along linear path
    const avgPrice = (p0 + endLitPrice) / 2;
    fundingPnlUsd =
      sim.capital.shortLitQty * avgPrice * (sim.params.fundingAprPct / 100) * years;

    const mmr = sim.params.mmrPct / 100;
    const cmr = sim.params.cmrPct / 100;
    const effectiveMargin = sim.capital.hedgeMarginUsd + sim.capital.rebalanceReserveUsd + fundingPnlUsd;
    const partialLiqAtEnd = calcLinearShortTriggerPrice(
      p0,
      effectiveMargin,
      sim.capital.shortLitQty,
      mmr
    );
    const closeOutAtEnd = calcLinearShortTriggerPrice(
      p0,
      effectiveMargin,
      sim.capital.shortLitQty,
      cmr
    );

    if (endLitPrice >= closeOutAtEnd) {
      // Full close-out: margin is wiped down to close-out threshold (or 0 in jump)
      wasLiquidated = true;
      wasClosedOut = true;
      const lossAtCloseOut = sim.capital.shortLitQty * (closeOutAtEnd - p0);
      // Liquidation penalty ~1% of notional on Lighter
      const liqPenalty = 0.01 * sim.capital.shortLitQty * closeOutAtEnd;
      shortPerpPnlUsd = -Math.min(
        sim.capital.hedgeMarginUsd + sim.capital.rebalanceReserveUsd + Math.max(0, fundingPnlUsd),
        lossAtCloseOut + liqPenalty
      );
      remainingHedgeMarginUsd = Math.max(0, effectiveMargin + shortPerpPnlUsd);
    } else if (endLitPrice >= partialLiqAtEnd) {
      // Partial liquidation triggered: short closed near liq with 1% fee, leaving spot long intact above liq
      wasLiquidated = true;
      const lossAtLiq = sim.capital.shortLitQty * (partialLiqAtEnd - p0);
      const liqPenalty = 0.01 * sim.capital.shortLitQty * partialLiqAtEnd;
      shortPerpPnlUsd = -(lossAtLiq + liqPenalty);
      remainingHedgeMarginUsd = Math.max(0, effectiveMargin + shortPerpPnlUsd);
    } else {
      shortPerpPnlUsd = sim.capital.shortLitQty * (p0 - endLitPrice);
      remainingHedgeMarginUsd = effectiveMargin + shortPerpPnlUsd;
    }
  }

  const totalPnlUsd =
    llpPnlUsd + spotLitPnlUsd + stakingPnlUsd + shortPerpPnlUsd + fundingPnlUsd + reservePnlUsd - frictionUsd;
  const totalRoiPct = (totalPnlUsd / sim.capital.totalCapitalUsd) * 100;

  const unhedgedTotalPnlUsd =
    unhedgedSim.yields.llpYieldHorizonUsd +
    unhedgedSim.capital.stakedLitQty * (endLitPrice - p0) +
    unhedgedSim.capital.stakedLitQty * (unhedgedSim.params.litStakingAprPct / 100) * years * endLitPrice -
    unhedgedSim.yields.entryExitFrictionUsd;
  const unhedgedTotalRoiPct = (unhedgedTotalPnlUsd / unhedgedSim.capital.totalCapitalUsd) * 100;

  return {
    litMovePct,
    daysElapsed: days,
    endLitPrice,
    llpPnlUsd,
    spotLitPnlUsd,
    stakingPnlUsd,
    shortPerpPnlUsd,
    fundingPnlUsd,
    reservePnlUsd,
    frictionUsd,
    totalPnlUsd,
    totalRoiPct,
    unhedgedTotalPnlUsd,
    unhedgedTotalRoiPct,
    wasLiquidated,
    wasClosedOut,
    remainingHedgeMarginUsd,
  };
}

/**
 * Sweep terminal LIT price from -80% to +200% to plot Unhedged vs Hedged payoff curves.
 */
export function buildPriceScenarioCurve(params: SimulationParams): PriceScenarioPoint[] {
  const moves: number[] = [];
  for (let m = -80; m <= 200; m += 5) {
    moves.push(m);
  }
  return moves.map((litMovePct) => {
    const s = evaluateStressScenario(params, litMovePct, params.horizonDays);
    return {
      litMovePct,
      litPrice: s.endLitPrice,
      unhedgedPnlUsd: s.unhedgedTotalPnlUsd,
      unhedgedRoiPct: s.unhedgedTotalRoiPct,
      hedgedPnlUsd: s.totalPnlUsd,
      hedgedRoiPct: s.totalRoiPct,
      isLiquidated: s.wasLiquidated,
      isClosedOut: s.wasClosedOut,
    };
  });
}

/**
 * Track how negative (or positive) funding erodes (or builds) hedge margin & liquidation prices
 * day-by-day across the holding horizon without manual top-ups.
 */
export function buildFundingDecaySeries(params: SimulationParams): FundingDecayPoint[] {
  const sim = calculateSimulation(params);
  if (!sim.liquidation.enabled || sim.capital.shortLitQty <= 0) return [];

  const totalDays = Math.max(1, Math.round(sim.params.horizonDays));
  const step = Math.max(1, Math.floor(totalDays / 60));
  const points: FundingDecayPoint[] = [];
  const mmr = sim.params.mmrPct / 100;
  const cmr = sim.params.cmrPct / 100;
  const p0 = sim.params.litPrice;
  const dailyFunding = sim.yields.fundingAnnualUsd / 365;

  for (let day = 0; day <= totalDays; day += step) {
    const cumulativeFundingUsd = dailyFunding * day;
    const remainingMarginUsd = sim.capital.hedgeMarginUsd + cumulativeFundingUsd;
    const partialLiqPrice = calcLinearShortTriggerPrice(
      p0,
      remainingMarginUsd,
      sim.capital.shortLitQty,
      mmr
    );
    const closeOutPrice = calcLinearShortTriggerPrice(
      p0,
      remainingMarginUsd,
      sim.capital.shortLitQty,
      cmr
    );
    const partialLiqMovePct = ((partialLiqPrice - p0) / p0) * 100;
    const closeOutMovePct = ((closeOutPrice - p0) / p0) * 100;

    points.push({
      day,
      cumulativeFundingUsd,
      remainingMarginUsd,
      partialLiqPrice,
      partialLiqMovePct,
      closeOutPrice,
      closeOutMovePct,
      isFundingLiquidated: partialLiqPrice <= p0,
    });
  }

  // Ensure final horizon day is always included
  if (points.length > 0 && points[points.length - 1].day !== totalDays) {
    const cumulativeFundingUsd = dailyFunding * totalDays;
    const remainingMarginUsd = sim.capital.hedgeMarginUsd + cumulativeFundingUsd;
    const partialLiqPrice = calcLinearShortTriggerPrice(
      p0,
      remainingMarginUsd,
      sim.capital.shortLitQty,
      mmr
    );
    const closeOutPrice = calcLinearShortTriggerPrice(
      p0,
      remainingMarginUsd,
      sim.capital.shortLitQty,
      cmr
    );
    points.push({
      day: totalDays,
      cumulativeFundingUsd,
      remainingMarginUsd,
      partialLiqPrice,
      partialLiqMovePct: ((partialLiqPrice - p0) / p0) * 100,
      closeOutPrice,
      closeOutMovePct: ((closeOutPrice - p0) / p0) * 100,
      isFundingLiquidated: partialLiqPrice <= p0,
    });
  }

  return points;
}

/**
 * Frontier curve: Target LIT Pump Survival (+10% to +200%) vs Required Margin, Safe Leverage,
 * Capital Efficiency, and Net Hedged APR.
 */
export function buildPumpSurvivalFrontier(params: SimulationParams): PumpSurvivalPoint[] {
  const baseSim = calculateSimulation(params);
  const targets = [10, 20, 30, 40, 50, 65, 80, 100, 125, 150, 175, 200];

  return targets.map((targetPumpPct) => {
    const res = calculateSimulation({
      ...params,
      sizingMode: 'llp_deposit',
      inputAmount: baseSim.capital.llpDepositUsd,
      hedgeEnabled: true,
      hedgeRatioPct: Math.max(1, params.hedgeRatioPct || 100),
      hedgeSizingMode: 'target_pump',
      targetPumpSurvivalPct: targetPumpPct,
    });
    const requiredMarginPctOfNotional =
      res.capital.shortNotionalUsd > 0
        ? (res.capital.hedgeMarginUsd / res.capital.shortNotionalUsd) * 100
        : 0;
    return {
      targetPumpPct,
      safeLeverage: res.capital.effectiveLeverage,
      requiredMarginPctOfNotional,
      requiredMarginUsd: res.capital.hedgeMarginUsd,
      llpCapitalEfficiencyPct: res.capital.llpCapitalEfficiencyPct,
      netBlendedAprPct: res.yields.netBlendedAprPct,
      aprDiscountPct: res.yields.discounts.aprDiscountPct,
    };
  });
}

/**
 * 2D Heatmap 1: Net Blended APR across Funding Rate (%) × Hedge Leverage (x)
 */
export function buildFundingLeverageHeatmap(params: SimulationParams): HeatmapMatrix {
  const fundingRates = [-60, -45, -35.9, -25, -15, -5, 0, 10, 20];
  const maxLev = Math.min(5, Math.floor((100 / Math.max(1, params.imrPct)) * 10) / 10);
  const leverages = [0.8, 1.0, 1.5, 2.0, 3.0, 4.0, maxLev].filter(
    (v, idx, arr) => v <= maxLev + 0.01 && arr.indexOf(v) === idx
  );

  const values = fundingRates.map((fundingAprPct) =>
    leverages.map((hedgeLeverage) => {
      const res = calculateSimulation({
        ...params,
        hedgeEnabled: true,
        hedgeRatioPct: 100,
        hedgeSizingMode: 'leverage',
        hedgeLeverage,
        fundingAprPct,
      });
      return res.yields.netBlendedAprPct;
    })
  );

  return { rowLabels: fundingRates, colLabels: leverages, values };
}

/**
 * 2D Heatmap 2: Net Blended APR across LIT Entry Price ($) × LLP APR (%)
 * Highlights how the fixed token-based 10 USDC / 1 LIT rule scales with LIT price.
 */
export function buildPriceAprHeatmap(params: SimulationParams): HeatmapMatrix {
  const litPrices = [0.5, 1.0, 1.5, 2.13, 3.0, 4.0, 5.0, 7.5];
  const llpAprs = [6, 10, 14, 16.6, 20, 25, 30];

  const values = litPrices.map((litPrice) =>
    llpAprs.map((llpAprPct) => {
      const res = calculateSimulation({
        ...params,
        litPrice,
        llpAprPct,
      });
      return res.yields.netBlendedAprPct;
    })
  );

  return { rowLabels: litPrices, colLabels: llpAprs, values };
}

/**
 * Seeded daily Monte Carlo path simulation (GBM + occasional jump shocks for crypto tail risk).
 * Tracks real daily path-dependent liquidation events, funding bleed, LLP return volatility,
 * and compares Hedged vs Unhedged performance distributions.
 */
export function runMonteCarloSimulation(
  params: SimulationParams,
  config: MonteCarloConfig
): MonteCarloSummary {
  const hedgedBase = calculateSimulation({
    ...params,
    hedgeEnabled: true,
    hedgeRatioPct: params.hedgeEnabled ? Math.max(1, params.hedgeRatioPct) : 100,
  });
  const unhedgedBase = calculateSimulation({
    ...params,
    sizingMode: 'llp_deposit',
    inputAmount: hedgedBase.capital.llpDepositUsd,
    hedgeEnabled: false,
    hedgeRatioPct: 0,
    rebalanceReservePct: 0,
  });

  const paths = Math.min(2000, Math.max(50, Math.round(config.paths)));
  const totalDays = Math.min(730, Math.max(7, Math.round(params.horizonDays)));
  const dt = 1 / 365;
  const sqrtDt = Math.sqrt(dt);

  const litDrift = config.litAnnualDriftPct / 100;
  const litVol = Math.max(0.01, config.litAnnualVolPct / 100);
  const llpDailyMean = params.llpAprPct / 100 / 365;
  const llpDailyVol = Math.max(0, config.llpDailyVolPct / 100);
  const baseFundingAnnual = params.fundingAprPct / 100;
  const fundingVolAnnual = Math.max(0, config.fundingVolPct / 100);
  const stakingDailyRate = params.litStakingAprPct / 100 / 365;
  const reserveDailyRate = params.reserveAprPct / 100 / 365;
  const mmr = hedgedBase.params.mmrPct / 100;
  const p0 = hedgedBase.params.litPrice;

  const rand = mulberry32(config.seed);

  const hedgedRois: number[] = [];
  const hedgedMaxDds: number[] = [];
  const unhedgedRois: number[] = [];
  const unhedgedMaxDds: number[] = [];
  let liquidatedCount = 0;
  let totalTopUps = 0;

  // Record sampled checkpoints for fan chart (max ~35 points across horizon)
  const sampleStep = Math.max(1, Math.floor(totalDays / 30));
  const sampleDays: number[] = [];
  for (let d = 0; d <= totalDays; d += sampleStep) sampleDays.push(d);
  if (sampleDays[sampleDays.length - 1] !== totalDays) sampleDays.push(totalDays);

  const hedgedFanBuckets: number[][] = sampleDays.map(() => []);
  const unhedgedFanBuckets: number[][] = sampleDays.map(() => []);
  const sampleDayToIdx = new Map<number, number>(sampleDays.map((d, idx) => [d, idx]));

  const initHedgedCap = hedgedBase.capital.totalCapitalUsd;
  const initUnhedgedCap = unhedgedBase.capital.totalCapitalUsd;

  for (let p = 0; p < paths; p++) {
    let litPrice = p0;
    let llpEquityHedged = hedgedBase.capital.llpDepositUsd;
    let llpEquityUnhedged = unhedgedBase.capital.llpDepositUsd;
    let stakedQty = hedgedBase.capital.stakedLitQty;

    // Hedged state
    let shortQty = hedgedBase.capital.shortLitQty;
    let shortEntry = p0;
    let hedgeMargin = hedgedBase.capital.hedgeMarginUsd;
    let reserveCash = hedgedBase.capital.rebalanceReserveUsd;
    let extraTopUpInjected = 0;
    let isLiquidated = false;

    let currentFundingAnnual = baseFundingAnnual;

    let hedgedPeak = initHedgedCap;
    let hedgedMaxDd = 0;
    let unhedgedPeak = initUnhedgedCap;
    let unhedgedMaxDd = 0;

    hedgedFanBuckets[0].push(0);
    unhedgedFanBuckets[0].push(0);

    for (let day = 1; day <= totalDays; day++) {
      // 1. Evolve LIT price (GBM + rare 3% chance daily jump shock of ±12%)
      const zLit = boxMullerNormal(rand);
      let jump = 0;
      if (rand() < 0.025) {
        jump = (rand() < 0.5 ? -1 : 1) * (0.08 + rand() * 0.12);
      }
      const litLogRet = (litDrift - 0.5 * litVol * litVol) * dt + litVol * sqrtDt * zLit + jump;
      litPrice = Math.max(0.01, litPrice * Math.exp(litLogRet));

      // 2. Evolve LLP daily return
      const zLlp = boxMullerNormal(rand);
      const llpRet = Math.max(-0.08, llpDailyMean + llpDailyVol * zLlp);
      if (params.compoundLlp) {
        llpEquityHedged *= 1 + llpRet;
        llpEquityUnhedged *= 1 + llpRet;
      } else {
        llpEquityHedged += hedgedBase.capital.llpDepositUsd * llpRet;
        llpEquityUnhedged += unhedgedBase.capital.llpDepositUsd * llpRet;
      }

      // 3. Accrue LIT staking rewards & reserve yield
      stakedQty += hedgedBase.capital.stakedLitQty * stakingDailyRate;
      reserveCash *= 1 + reserveDailyRate;

      // 4. Mean-reverting funding rate evolution (Ornstein-Uhlenbeck)
      const zFund = boxMullerNormal(rand);
      currentFundingAnnual +=
        0.04 * (baseFundingAnnual - currentFundingAnnual) + fundingVolAnnual * sqrtDt * zFund;

      // 5. Update Short Perp Hedge & Check Liquidation
      if (!isLiquidated && shortQty > 0) {
        const dailyFundingCashflow = shortQty * litPrice * (currentFundingAnnual / 365);
        hedgeMargin += dailyFundingCashflow;

        const unrealizedShortPnl = shortQty * (shortEntry - litPrice);
        const perpAccountValue = hedgeMargin + unrealizedShortPnl;
        const mmRequired = mmr * shortQty * litPrice;

        if (perpAccountValue < mmRequired * 1.15 && reserveCash > 0) {
          // Deploy rebalance reserve proactively before liquidation
          const needed = Math.min(reserveCash, mmRequired * 1.8 - perpAccountValue);
          if (needed > 0) {
            reserveCash -= needed;
            hedgeMargin += needed;
          }
        }

        const updatedPerpEquity = hedgeMargin + unrealizedShortPnl;
        if (updatedPerpEquity < mmRequired) {
          if (config.autoRebalance) {
            // Auto-top-up from LLP/external cash to restore target margin fraction
            const targetMargin =
              (shortQty * litPrice) / Math.max(0.5, hedgedBase.capital.effectiveLeverage);
            const deficit = Math.max(0, targetMargin - updatedPerpEquity);
            extraTopUpInjected += deficit;
            hedgeMargin += deficit;
          } else {
            // Liquidated! Realize short loss + 1% liquidation penalty, short is closed
            isLiquidated = true;
            liquidatedCount++;
            const liqPenalty = 0.01 * shortQty * litPrice;
            hedgeMargin = Math.max(0, updatedPerpEquity - liqPenalty);
            shortQty = 0;
          }
        }
      }

      // 6. Compute Mark-to-Market Total Equity
      const perpMtm = shortQty > 0 ? hedgeMargin + shortQty * (shortEntry - litPrice) : hedgeMargin;
      const hedgedTotal =
        llpEquityHedged +
        stakedQty * litPrice +
        perpMtm +
        reserveCash -
        extraTopUpInjected -
        hedgedBase.yields.entryExitFrictionUsd;

      const unhedgedTotal =
        llpEquityUnhedged +
        stakedQty * litPrice -
        unhedgedBase.yields.entryExitFrictionUsd;

      if (hedgedTotal > hedgedPeak) hedgedPeak = hedgedTotal;
      const hDd = ((hedgedPeak - hedgedTotal) / hedgedPeak) * 100;
      if (hDd > hedgedMaxDd) hedgedMaxDd = hDd;

      if (unhedgedTotal > unhedgedPeak) unhedgedPeak = unhedgedTotal;
      const uDd = ((unhedgedPeak - unhedgedTotal) / unhedgedPeak) * 100;
      if (uDd > unhedgedMaxDd) unhedgedMaxDd = uDd;

      const bucketIdx = sampleDayToIdx.get(day);
      if (bucketIdx !== undefined) {
        hedgedFanBuckets[bucketIdx].push(((hedgedTotal - initHedgedCap) / initHedgedCap) * 100);
        unhedgedFanBuckets[bucketIdx].push(
          ((unhedgedTotal - initUnhedgedCap) / initUnhedgedCap) * 100
        );
      }

      if (day === totalDays) {
        hedgedRois.push(((hedgedTotal - initHedgedCap) / initHedgedCap) * 100);
        hedgedMaxDds.push(hedgedMaxDd);
        unhedgedRois.push(((unhedgedTotal - initUnhedgedCap) / initUnhedgedCap) * 100);
        unhedgedMaxDds.push(unhedgedMaxDd);
        totalTopUps += extraTopUpInjected;
      }
    }
  }

  const sortedHedgedRoi = [...hedgedRois].sort((a, b) => a - b);
  const sortedHedgedDd = [...hedgedMaxDds].sort((a, b) => a - b);
  const sortedUnhedgedRoi = [...unhedgedRois].sort((a, b) => a - b);
  const sortedUnhedgedDd = [...unhedgedMaxDds].sort((a, b) => a - b);

  const fanChart: MonteCarloSamplePath[] = sampleDays.map((day, idx) => {
    const hSorted = [...hedgedFanBuckets[idx]].sort((a, b) => a - b);
    const uSorted = [...unhedgedFanBuckets[idx]].sort((a, b) => a - b);
    return {
      day,
      p10Hedged: quantile(hSorted, 0.1),
      p50Hedged: quantile(hSorted, 0.5),
      p90Hedged: quantile(hSorted, 0.9),
      p10Unhedged: quantile(uSorted, 0.1),
      p50Unhedged: quantile(uSorted, 0.5),
      p90Unhedged: quantile(uSorted, 0.9),
    };
  });

  const mean = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);

  return {
    config: { ...config, paths },
    hedgedMedianRoiPct: quantile(sortedHedgedRoi, 0.5),
    hedgedMeanRoiPct: mean(hedgedRois),
    hedgedP10RoiPct: quantile(sortedHedgedRoi, 0.1),
    hedgedP90RoiPct: quantile(sortedHedgedRoi, 0.9),
    hedgedMedianMaxDdPct: quantile(sortedHedgedDd, 0.5),
    hedgedLiquidationProbPct: (liquidatedCount / paths) * 100,
    hedgedMeanRebalanceTopUpUsd: totalTopUps / paths,
    unhedgedMedianRoiPct: quantile(sortedUnhedgedRoi, 0.5),
    unhedgedMeanRoiPct: mean(unhedgedRois),
    unhedgedP10RoiPct: quantile(sortedUnhedgedRoi, 0.1),
    unhedgedP90RoiPct: quantile(sortedUnhedgedRoi, 0.9),
    unhedgedMedianMaxDdPct: quantile(sortedUnhedgedDd, 0.5),
    unhedgedLossProbPct: (unhedgedRois.filter((r) => r < 0).length / paths) * 100,
    fanChart,
  };
}
