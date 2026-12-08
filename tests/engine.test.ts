import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MC_CONFIG,
  DEFAULT_SIMULATION_PARAMS,
  buildComparisonMatrix,
  buildFundingDecaySeries,
  buildFundingLeverageHeatmap,
  buildFundamentalsComparison,
  buildHistoricalFundingSeries,
  buildHlpComparison,
  buildPairBetaAnalysis,
  buildPriceAprHeatmap,
  buildPriceScenarioCurve,
  buildPumpSurvivalFrontier,
  buildQuantRiskReport,
  calculateSimulation,
  calculateUnhedgedPayback,
  computeMultipleSpreadStats,
  evaluateStressScenario,
  runHistoricalBacktest,
  runMonteCarloSimulation,
  solveMarginFractionForTargetPump,
} from '../src/engine';
import type { SimulationParams } from '../src/engine';
import { reconstructHlpTwrrFromSeparateSeries } from '../src/services/hlpApi';

const ZERO_FRICTION_BASE: SimulationParams = {
  ...DEFAULT_SIMULATION_PARAMS,
  tradingFeePct: 0,
  slippagePct: 0,
};

describe('Lighter LLP Quant Engine — Core Formulas', () => {
  it('computes exact unhedged capital efficiency, blended APR, APR discount & LIT breakeven', () => {
    const res = calculateSimulation({
      ...ZERO_FRICTION_BASE,
      sizingMode: 'llp_deposit',
      inputAmount: 10_000,
      usdcPerLit: 10,
      litPrice: 2.1275,
      llpAprPct: 16.6,
      litStakingAprPct: 6.0,
      hedgeEnabled: false,
      hedgeRatioPct: 0,
      horizonDays: 365,
    });

    expect(res.capital.stakedLitQty).toBeCloseTo(1000, 6);
    expect(res.capital.stakedLitUsd).toBeCloseTo(2127.5, 4);
    expect(res.capital.totalCapitalUsd).toBeCloseTo(12127.5, 4);
    expect(res.capital.llpCapitalEfficiencyPct).toBeCloseTo((10000 / 12127.5) * 100, 4);
    expect(res.capital.llpCapitalEfficiencyPct).toBeCloseTo(82.4572, 3);

    // Annual yield: $1660 (LLP) + $127.65 (6% LIT staking) = $1787.65
    expect(res.yields.llpYieldAnnualUsd).toBeCloseTo(1660, 4);
    expect(res.yields.stakingYieldAnnualUsd).toBeCloseTo(127.65, 4);
    expect(res.yields.netAnnualUsd).toBeCloseTo(1787.65, 4);
    expect(res.yields.netBlendedAprPct).toBeCloseTo((1787.65 / 12127.5) * 100, 4);
    expect(res.yields.netBlendedAprPct).toBeCloseTo(14.7405, 3);

    // APR Discount vs headline 16.60%
    expect(res.yields.discounts.aprHaircutPp).toBeCloseTo(16.6 - 14.7405, 3);
    expect(res.yields.discounts.aprDiscountPct).toBeCloseTo(((16.6 - 14.7405) / 16.6) * 100, 2);

    // 1Y Breakeven LIT price: (2127.5 - 1660) / (1000 * 1.06) = 0.441038
    expect(res.yields.discounts.unhedgedBreakevenLitPrice).toBeCloseTo(0.441038, 4);
    expect(res.yields.discounts.unhedgedBreakevenDropPct).toBeCloseTo(79.27, 2);
  });

  it('computes exact Lighter 3-tier liquidation prices across 5x, 2x, and 1x leverage', () => {
    // 5x Max leverage on Lighter: IMR=20%, MMR=12%, CMR=8%
    const at5x = calculateSimulation({
      ...ZERO_FRICTION_BASE,
      hedgeEnabled: true,
      hedgeRatioPct: 100,
      hedgeSizingMode: 'leverage',
      hedgeLeverage: 5.0,
      fundingAprPct: 0,
    });
    // Partial liq = (1 + 0.20) / (1 + 0.12) - 1 = +7.1429%
    expect(at5x.liquidation.partialLiqMovePct).toBeCloseTo(7.1429, 3);
    // Close-out = (1 + 0.20) / (1 + 0.08) - 1 = +11.1111%
    expect(at5x.liquidation.closeOutMovePct).toBeCloseTo(11.1111, 3);
    // Bankruptcy = +20.0%
    expect(at5x.liquidation.bankruptcyMovePct).toBeCloseTo(20.0, 3);
    expect(at5x.liquidation.riskRating).toBe('critical');

    // 2x leverage: M = 50%
    const at2x = calculateSimulation({
      ...ZERO_FRICTION_BASE,
      hedgeEnabled: true,
      hedgeRatioPct: 100,
      hedgeSizingMode: 'leverage',
      hedgeLeverage: 2.0,
      fundingAprPct: 0,
    });
    // Partial liq = 1.50 / 1.12 - 1 = +33.9286%
    expect(at2x.liquidation.partialLiqMovePct).toBeCloseTo(33.9286, 3);
    // Close-out = 1.50 / 1.08 - 1 = +38.8889%
    expect(at2x.liquidation.closeOutMovePct).toBeCloseTo(38.8889, 3);
    expect(at2x.liquidation.bankruptcyMovePct).toBeCloseTo(50.0, 3);
    // Verify equity == maintenance margin at partialLiqPrice
    const pLiq = at2x.liquidation.partialLiqPrice!;
    const equityAtLiq =
      at2x.capital.hedgeMarginUsd + at2x.capital.shortLitQty * (at2x.params.litPrice - pLiq);
    const mmAtLiq = 0.12 * at2x.capital.shortLitQty * pLiq;
    expect(equityAtLiq).toBeCloseTo(mmAtLiq, 6);

    // 1x leverage: M = 100% -> Partial liq = 2.0 / 1.12 - 1 = +78.5714%
    const at1x = calculateSimulation({
      ...ZERO_FRICTION_BASE,
      hedgeEnabled: true,
      hedgeRatioPct: 100,
      hedgeSizingMode: 'leverage',
      hedgeLeverage: 1.0,
      fundingAprPct: 0,
    });
    expect(at1x.liquidation.partialLiqMovePct).toBeCloseTo(78.5714, 3);
    expect(at1x.liquidation.riskRating).toBe('low');
  });

  it('solves exact margin required for target pump survival (inverse liquidation solver)', () => {
    // Survive +100% (2x pump) with MMR=12% -> M/N = 2 * 1.12 - 1 = 1.24 (124%), L = 0.80645x
    const solved = solveMarginFractionForTargetPump(100, 12, 20);
    expect(solved.marginFraction).toBeCloseTo(1.24, 6);
    expect(solved.safeLeverage).toBeCloseTo(1 / 1.24, 6);

    const res = calculateSimulation({
      ...ZERO_FRICTION_BASE,
      hedgeEnabled: true,
      hedgeRatioPct: 100,
      hedgeSizingMode: 'target_pump',
      targetPumpSurvivalPct: 100,
    });
    expect(res.liquidation.partialLiqMovePct).toBeCloseTo(100, 4);
    expect(res.capital.hedgeMarginUsd).toBeCloseTo(res.capital.shortNotionalUsd * 1.24, 4);
  });

  it('closes total_capital sizing mode accurately to the exact input dollar budget', () => {
    const budget = 50_000;
    const res = calculateSimulation({
      ...ZERO_FRICTION_BASE,
      sizingMode: 'total_capital',
      inputAmount: budget,
      hedgeEnabled: true,
      hedgeRatioPct: 100,
      hedgeSizingMode: 'leverage',
      hedgeLeverage: 2.0,
      rebalanceReservePct: 25,
    });

    expect(res.capital.totalCapitalUsd).toBeCloseTo(budget, 6);
    expect(
      res.capital.llpDepositUsd +
        res.capital.stakedLitUsd +
        res.capital.hedgeMarginUsd +
        res.capital.rebalanceReserveUsd
    ).toBeCloseTo(budget, 6);
    expect(res.capital.llpDepositUsd / res.capital.stakedLitQty).toBeCloseTo(10, 6);
  });

  it('models live negative funding bleed, breakeven funding, and flat-price days to liquidation', () => {
    const res = calculateSimulation({
      ...ZERO_FRICTION_BASE,
      sizingMode: 'llp_deposit',
      inputAmount: 10_000,
      litPrice: 2.1275,
      llpAprPct: 16.6,
      litStakingAprPct: 6.0,
      riskFreeAprPct: 5.0,
      hedgeEnabled: true,
      hedgeRatioPct: 100,
      hedgeSizingMode: 'leverage',
      hedgeLeverage: 2.0,
      fundingAprPct: -35.92,
      horizonDays: 365,
    });

    // Net annual: 1660 + 127.65 - 2127.5 * 0.3592 = 1023.452
    expect(res.yields.fundingAnnualUsd).toBeCloseTo(-764.198, 2);
    expect(res.yields.netAnnualUsd).toBeCloseTo(1023.452, 2);
    expect(res.yields.netBlendedAprPct).toBeCloseTo((1023.452 / 13191.25) * 100, 3);

    // Breakeven funding for 0% APR: -(1660 + 127.65) / 2127.5 = -84.0258%
    expect(res.yields.breakevens.breakevenFundingZeroAprPct).toBeCloseTo(-84.0258, 2);
    // Breakeven funding vs 5% RF
    expect(res.yields.breakevens.breakevenFundingRiskFreeAprPct).toBeCloseTo(-53.024, 2);

    // Flat-price days until funding drains margin from 50% down to 12% MMR: 365 * 0.38 / 0.3592 = 386.14 days
    expect(res.liquidation.daysUntilFundingLiquidation).toBeCloseTo(386.1359, 2);

    // At 5x leverage (M=20%, MMR=12%), funding bleed alone liquidates in 365 * 0.08 / 0.3592 = 81.29 days!
    const at5x = calculateSimulation({
      ...ZERO_FRICTION_BASE,
      hedgeEnabled: true,
      hedgeLeverage: 5.0,
      fundingAprPct: -35.92,
    });
    expect(at5x.liquidation.daysUntilFundingLiquidation).toBeCloseTo(81.2918, 2);
  });

  it('reproduces the Discord "humble potato" 1-day -13.67% LIT drop reality check', () => {
    const stress = evaluateStressScenario(
      {
        ...ZERO_FRICTION_BASE,
        sizingMode: 'llp_deposit',
        inputAmount: 10_000,
        litPrice: 2.1275,
        llpAprPct: 16.6,
        hedgeEnabled: true,
        hedgeLeverage: 2.0,
        fundingAprPct: -35.92,
      },
      -13.67,
      1
    );

    // Unhedged takes a ~-$286 hit in 1 day despite positive LLP yield!
    expect(stress.unhedgedTotalPnlUsd).toBeLessThan(-280);
    // Hedged stays near flat / slightly positive (short profit offsets spot LIT loss!)
    expect(Math.abs(stress.totalPnlUsd)).toBeLessThan(10);
    expect(stress.wasLiquidated).toBe(false);
  });

  it('generates consistent comparison, decay, frontier, heatmap, and deterministic Monte Carlo outputs', () => {
    const comp = buildComparisonMatrix(ZERO_FRICTION_BASE);
    expect(comp.length).toBe(7);

    const curve = buildPriceScenarioCurve(ZERO_FRICTION_BASE);
    expect(curve.length).toBe(57);
    expect(curve[0].litMovePct).toBe(-80);
    expect(curve[curve.length - 1].litMovePct).toBe(200);

    const decay = buildFundingDecaySeries(ZERO_FRICTION_BASE);
    expect(decay.length).toBeGreaterThan(10);
    expect(decay[decay.length - 1].day).toBe(365);

    const frontier = buildPumpSurvivalFrontier(ZERO_FRICTION_BASE);
    expect(frontier[frontier.length - 1].requiredMarginPctOfNotional).toBeGreaterThan(
      frontier[0].requiredMarginPctOfNotional
    );

    const hm1 = buildFundingLeverageHeatmap(ZERO_FRICTION_BASE);
    expect(hm1.values.length).toBe(hm1.rowLabels.length);

    const hm2 = buildPriceAprHeatmap(ZERO_FRICTION_BASE);
    expect(hm2.values.length).toBe(hm2.rowLabels.length);

    // Deterministic Monte Carlo check
    const mc1 = runMonteCarloSimulation(ZERO_FRICTION_BASE, { ...DEFAULT_MC_CONFIG, paths: 120 });
    const mc2 = runMonteCarloSimulation(ZERO_FRICTION_BASE, { ...DEFAULT_MC_CONFIG, paths: 120 });
    expect(mc1.hedgedMedianRoiPct).toBe(mc2.hedgedMedianRoiPct);
    expect(mc1.hedgedLiquidationProbPct).toBe(mc2.hedgedLiquidationProbPct);
    expect(mc1.fanChart.length).toBeGreaterThan(5);
  });

  it('backtests real 338-day Lighter history (Bottom vs Top entries) and computes 6-pillar IC Quant Report', () => {
    const bottomBt = runHistoricalBacktest('2026-03-31', ZERO_FRICTION_BASE, {
      useIntradayExtreme: true,
    });
    expect(bottomBt.entryLitPrice).toBeCloseTo(0.7783, 4);
    expect(bottomBt.capitalEfficiencyUnhedgedPct).toBeGreaterThan(92);
    expect(bottomBt.unhedged.totalRoiPct).toBeGreaterThan(20);
    // 2x unmonitored short from bottom gets liquidated on the 7x rally!
    expect(bottomBt.hedgedFixed.liquidated).toBe(true);
    // Rebalanced hedge survives with positive return but requires substantial top-up cash
    expect(bottomBt.hedgedRebalanced.liquidated).toBe(false);
    expect(bottomBt.hedgedRebalanced.peakExtraTopUpUsd).toBeGreaterThan(3000);

    const topBt = runHistoricalBacktest('2026-09-24', ZERO_FRICTION_BASE, {
      useIntradayExtreme: true,
    });
    expect(topBt.entryLitPrice).toBeCloseTo(5.5632, 4);
    expect(topBt.capitalEfficiencyUnhedgedPct).toBeLessThan(65);
    // Entering unhedged at ATH lost heavily; hedged stayed profitable with no liquidation!
    expect(topBt.unhedged.totalRoiPct).toBeLessThan(-15);
    expect(topBt.hedgedFixed.liquidated).toBe(false);
    expect(topBt.hedgedFixed.totalRoiPct).toBeGreaterThan(1);

    const fundingSeries = buildHistoricalFundingSeries();
    expect(fundingSeries.length).toBe(338);
    expect(fundingSeries[fundingSeries.length - 1].cumulativeShortPct).toBeCloseTo(11.98, 1);

    const report = buildQuantRiskReport(ZERO_FRICTION_BASE);
    expect(report.pillars.length).toBe(6);
    expect(report.cohorts.cohortsCount).toBeGreaterThan(140);
    expect(report.max3dPumpPct).toBeGreaterThan(50);
  });

  it('reconstructs exact Modified Dietz TWRR from separate Hyperliquid AV & PnL series and compares LLP vs HLP', () => {
    // Synthetic TVL doubling/halving test:
    // t=0: AV=$100M, PnL=$0
    // t=1: Vault makes +$10M PnL while users withdraw -$50M -> AV=$60M, PnL=$10M
    //      NetFlow = (60 - 100) - 10 = -50M; Dietz Denom = 100 + 0.5*(-50) = 75M -> r1 = 10/75 = +13.333%
    // t=2: Vault makes +$0M PnL while users deposit +$100M -> AV=$160M, PnL=$10M -> r2 = 0% (pure flow!)
    const synth = reconstructHlpTwrrFromSeparateSeries(
      [
        [Date.UTC(2026, 0, 1), '100000000'],
        [Date.UTC(2026, 0, 15), '60000000'],
        [Date.UTC(2026, 1, 1), '160000000'],
      ],
      [
        [Date.UTC(2026, 0, 1), '0'],
        [Date.UTC(2026, 0, 15), '10000000'],
        [Date.UTC(2026, 1, 1), '10000000'],
      ],
      '2026-01-01'
    );
    expect(synth.points.length).toBe(3);
    expect(synth.points[1].stepReturnPct).toBeCloseTo(13.333, 2);
    expect(synth.points[2].stepReturnPct).toBeCloseTo(0, 6);
    expect(synth.points[2].twrrNav).toBeCloseTo(1.13333, 4);

    // Real 2026 LLP vs HLP comparison
    const cmp = buildHlpComparison(ZERO_FRICTION_BASE, undefined, {
      benchmarkMode: 'reported',
      llpWeightPct: 50,
    });
    expect(cmp.naiveTrap.naiveAvChangePct).toBeLessThan(-45); // Raw AV dropped ~-50% due to outflows!
    expect(cmp.naiveTrap.trueDietzTwrrPct).toBeGreaterThan(9); // True investor TWRR was +9.5%!
    expect(cmp.windows.length).toBe(6);
    // Post-Feb4 HLP collapsed below 4% CAGR while Hedged LLP held >10%
    const postFeb4 = cmp.windows.find((w) => w.id === 'post_feb4')!;
    expect(postFeb4.hlpCagrPct).toBeLessThan(4);
    expect(postFeb4.llpHedgedCagrPct).toBeGreaterThan(10);
    expect(postFeb4.alphaVsHlpPp).toBeGreaterThan(7);
    expect(cmp.breakevenFundingVsHlpAprPct).toBeLessThan(-20);
  });

  it('computes Lighter (LIT) vs Hyperliquid (HYPE) fundamental multiples, correlations & implied fair value', () => {
    const f = buildFundamentalsComparison(undefined, undefined, {
      timeframe: 'all',
      valuationHaircutPct: 0,
    });

    expect(f.lighter.series.length).toBe(339);
    expect(f.hyperliquid.series.length).toBe(339);

    // Exact 30d Fees & Revenue sanity against verified DefiLlama numbers
    expect(f.lighter.fees30dUsd).toBeGreaterThan(10_000_000);
    expect(f.lighter.fees30dUsd).toBeLessThan(11_000_000);
    expect(f.hyperliquid.fees30dUsd).toBeGreaterThan(120_000_000);

    // LIT trades at substantial valuation discount to HYPE on P/F, P/S, and MCap/TVL
    expect(f.lighter.pfMcap).toBeLessThan(f.hyperliquid.pfMcap);
    expect(f.lighter.psMcap).toBeLessThan(f.hyperliquid.psMcap);
    expect(f.lighter.mcapToTvl).toBeLessThan(f.hyperliquid.mcapToTvl);
    expect(f.relative.pfDiscountVsHypePct).toBeLessThan(-40);

    // Implied LIT fair value at 0% haircut > current price; with 40% haircut shrinks proportionally
    expect(f.impliedFairValue.byPsPrice).toBeGreaterThan(f.lighter.latestPrice);
    const discounted = buildFundamentalsComparison(undefined, undefined, {
      timeframe: 'all',
      valuationHaircutPct: 40,
    });
    expect(discounted.impliedFairValue.byPsPrice).toBeCloseTo(
      f.impliedFairValue.byPsPrice * 0.6,
      3
    );

    // 2-factor take-rate lever scales simulated fees/revenue & P/S target proportionally while keeping TVL target invariant
    const higherTakeRate = buildFundamentalsComparison(undefined, undefined, {
      timeframe: 'all',
      valuationHaircutPct: 35,
      targetTakeRateBps: 2.4,
    });
    const baseAt35 = buildFundamentalsComparison(undefined, undefined, {
      timeframe: 'all',
      valuationHaircutPct: 35,
    });
    expect(higherTakeRate.impliedFairValue.takeRateMultiplier).toBeCloseTo(
      2.4 / baseAt35.lighter.takeRateOfficialBps,
      3
    );
    expect(higherTakeRate.impliedFairValue.byPsPrice).toBeCloseTo(
      baseAt35.impliedFairValue.byPsPrice * higherTakeRate.impliedFairValue.takeRateMultiplier,
      3
    );
    expect(higherTakeRate.impliedFairValue.byTvlPrice).toBeCloseTo(
      baseAt35.impliedFairValue.byTvlPrice,
      4
    );

    // FDV valuation basis computes full-dilution multiples (~4x MCap multiples at ~25% float)
    const fdvView = buildFundamentalsComparison(undefined, undefined, {
      timeframe: '90d',
      valuationBasis: 'fdv',
      valuationHaircutPct: 35,
    });
    expect(fdvView.valuationBasis).toBe('fdv');
    expect(fdvView.lighter.pfFdv).toBeGreaterThan(fdvView.lighter.pfMcap * 3.5);
    expect(fdvView.lighter.p98Caps.feesUsd).toBeGreaterThan(0);
    expect(['compression', 'aligned', 'expansion']).toContain(fdvView.lighter.overallRegime.regime);
  });

  it('computes empirical LIT/HYPE pair beta, vol-parity sizing, dual-leg carry & stress scenarios', () => {
    const pair30 = buildPairBetaAnalysis(undefined, undefined, {
      lookback: '30d',
      sizingMode: 'vol_parity',
      totalMarginUsd: 10_000,
      grossLeverage: 2.0,
      litFundingAprPct: -35.92,
      hypeFundingAprPct: 10.95,
    });

    // Conservation of gross notional & allocated margin
    expect(pair30.longLitUsd + pair30.shortHypeUsd).toBeCloseTo(20_000, 4);
    expect(pair30.longMarginUsd + pair30.shortMarginUsd).toBeCloseTo(10_000, 4);
    expect(pair30.shortHypeUsd / pair30.longLitUsd).toBeCloseTo(pair30.volRatio, 4);

    // Empirical regime sanity: LIT is more volatile than HYPE & crash-day beta exceeds OLS beta
    expect(pair30.volRatio).toBeGreaterThan(1.4);
    expect(pair30.downsideBeta).toBeGreaterThan(pair30.olsBeta);

    // Both legs earn positive funding carry when LIT funding < 0 and HYPE funding > 0
    expect(pair30.litCarryUsdYr).toBeGreaterThan(2000);
    expect(pair30.hypeCarryUsdYr).toBeGreaterThan(1000);
    expect(pair30.netCarryAprOnMarginPct).toBeGreaterThan(35);

    // 4 standard modes + 4 stress scenarios + 30 rolling points
    expect(pair30.modeComparison.length).toBe(4);
    expect(pair30.stressScenarios.length).toBe(4);
    expect(pair30.rollingSeries.length).toBe(30);

    // Historical valuation multiple spread distribution stats (mean, min, max, days near parity, streak)
    const fullCmp = buildFundamentalsComparison(undefined, undefined, { timeframe: 'all' });
    const psStats = computeMultipleSpreadStats(
      fullCmp.alignedMultiplesSeries.map((d) => ({
        date: d.date,
        lit: d.litPsMcap,
        hype: d.hypePsMcap,
      }))
    );
    expect(psStats).not.toBeNull();
    expect(psStats!.totalDays).toBe(339);
    expect(psStats!.litMin).toBeLessThan(psStats!.litMean);
    expect(psStats!.litMean).toBeLessThan(psStats!.litMax);
    expect(psStats!.daysNearParity).toBeGreaterThan(20);
    expect(psStats!.longestDeepDiscountStreakDays).toBeGreaterThan(100);
  });

  it('computes exact unhedged LLP position split and payback timelines (Free-Roll & full deposit)', () => {
    // At LIT = $2.00, 10 USDC/LIT, $12,000 total budget -> $10,000 LLP + $2,000 LIT (1,000 LIT)
    // At 20% simple LLP APR: LLP earns $2,000/yr => Free-Roll (LIT -> $0) takes EXACTLY 365 days!
    const pb = calculateUnhedgedPayback(
      {
        ...ZERO_FRICTION_BASE,
        litPrice: 2.0,
        llpAprPct: 20.0,
        litStakingAprPct: 0,
        compoundLlp: false,
      },
      { totalBudgetUsd: 12_000, selectedDropPct: 50, tvlDilutionEnabled: false }
    );

    expect(pb.llpDepositUsd).toBeCloseTo(10_000, 4);
    expect(pb.stakedLitUsd).toBeCloseTo(2_000, 4);
    expect(pb.stakedLitQty).toBeCloseTo(1_000, 4);
    expect(pb.freeRollDays).toBeCloseTo(365, 4);
    // Recovering -50% LIT drop ($1,000) takes exactly 182.5 days
    expect(pb.selectedDropScenario.paybackDays).toBeCloseTo(182.5, 4);
    // Full $12,000 deposit payback at $2,000/yr takes exactly 6 years (2190 days)
    expect(pb.fullDepositPaybackYears).toBeCloseTo(6.0, 4);
    expect(pb.scenarios.length).toBe(5);
    expect(pb.curve.length).toBeGreaterThan(10);

    // Whale TVL dilution: $1B deposit into $78.16M LLP pool at 23.78% APR crushes APR to ~2.02% & Free-Roll to ~9.3 yrs
    const whale = calculateUnhedgedPayback(
      {
        ...ZERO_FRICTION_BASE,
        litPrice: 1.889,
        llpAprPct: 23.78,
        litStakingAprPct: 6.0,
        compoundLlp: false,
      },
      { totalBudgetUsd: 1_000_000_000, selectedDropPct: 25, poolTvlUsd: 78_160_000, tvlDilutionEnabled: true }
    );
    expect(whale.poolSharePct).toBeGreaterThan(90);
    expect(whale.llpAprPct).toBeLessThan(2.2);
    expect(whale.llpAprPct).toBeGreaterThan(1.8);
    expect(whale.freeRollDays!).toBeGreaterThan(3000);
    expect(whale.litFloatSharePct).toBeGreaterThan(30);

    // Daily compounding strictly accelerates Free-Roll payback
    const pbComp = calculateUnhedgedPayback(
      {
        ...ZERO_FRICTION_BASE,
        litPrice: 2.0,
        llpAprPct: 20.0,
        litStakingAprPct: 6.0,
        compoundLlp: true,
      },
      { totalBudgetUsd: 12_000, selectedDropPct: 99, tvlDilutionEnabled: false }
    );
    expect(pbComp.freeRollDays!).toBeLessThan(pb.freeRollDays!);
  });
});
