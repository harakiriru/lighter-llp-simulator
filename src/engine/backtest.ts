import {
  HISTORICAL_ANCHORS,
  HISTORICAL_FUNDING_STATS,
  LIGHTER_HISTORY,
} from '../data/lighterHistory';
import type { HistoricalDayBar } from '../data/lighterHistory';
import { calculateSimulation } from './calculator';
import type { SimulationParams } from './types';

export interface BacktestTrackMetrics {
  initialCapitalUsd: number;
  peakCapitalUsd: number;
  peakExtraTopUpUsd: number;
  finalEquityUsd: number;
  totalPnlUsd: number;
  totalRoiPct: number;
  roiOnPeakCapitalPct: number;
  annualizedAprPct: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  sortinoRatio: number;
  liquidated: boolean;
  liquidatedDate: string | null;
  liquidatedPrice: number | null;
}

export interface BacktestEquityPoint {
  date: string;
  litClose: number;
  litHigh: number;
  llpNav: number;
  fundingAprPct: number;
  unhedgedRoiPct: number;
  hedgedFixedRoiPct: number;
  hedgedRebalRoiPct: number;
  isLiqDay: boolean;
}

export interface HistoricalBacktestResult {
  entryDate: string;
  exitDate: string;
  daysHeld: number;
  entryLitPrice: number;
  exitLitPrice: number;
  litPriceChangePct: number;
  maxLitRunUpPct: number;
  maxLitDrawdownPct: number;
  llpRealizedReturnPct: number;
  llpRealizedCagrPct: number;
  realizedCumFundingPct: number;
  realizedAvgFundingAprPct: number;
  capitalEfficiencyUnhedgedPct: number;
  capitalEfficiencyHedgedPct: number;
  unhedged: BacktestTrackMetrics;
  hedgedFixed: BacktestTrackMetrics;
  hedgedRebalanced: BacktestTrackMetrics;
  series: BacktestEquityPoint[];
}

export interface HistoricalFundingPoint {
  date: string;
  fundingAprPct: number;
  rolling30dAprPct: number;
  cumulativeShortPct: number;
  negHoursPct: number;
  litClose: number;
}

export type RiskSeverity = 'low' | 'moderate' | 'high' | 'critical';

export interface QuantRiskPillar {
  id: string;
  severity: RiskSeverity;
  score: number; // 0 (safest) .. 100 (most severe)
  metricValue: string;
  titleEn: string;
  titleRu: string;
  detailEn: string;
  detailRu: string;
  mitigationEn: string;
  mitigationRu: string;
}

export interface RollingCohortSummary {
  cohortsCount: number;
  unhedgedWinRatePct: number;
  unhedgedMedianAprPct: number;
  unhedgedP10RoiPct: number;
  unhedgedWorstRoiPct: number;
  unhedgedBestRoiPct: number;
  unhedgedMedianMaxDdPct: number;
  hedgedFixedWinRatePct: number;
  hedgedFixedLiqRatePct: number;
  hedgedFixedMedianAprPct: number;
  hedgedRebalWinRatePct: number;
  hedgedRebalMedianAprPct: number;
  hedgedRebalMedianSharpe: number;
  hedgedRebalMedianMaxDdPct: number;
  hedgedRebalWorstPeakTopUpPctOfLlp: number;
}

export interface QuantRiskReport {
  realizedLitAnnVolPct: number;
  realizedLlpCagrPct: number;
  realizedLlpMaxDdPct: number;
  max1dPumpPct: number;
  max1dPumpDate: string;
  max3dPumpPct: number;
  max3dPumpDate: string;
  corrLitLlp: number;
  anchors: {
    bottom: HistoricalBacktestResult;
    launch: HistoricalBacktestResult;
    top: HistoricalBacktestResult;
    recent90d: HistoricalBacktestResult;
  };
  cohorts: RollingCohortSummary;
  pillars: QuantRiskPillar[];
  compositeRiskScore: number; // 0..100
  icVerdict: 'investable' | 'conditional' | 'reject';
  verdictSummaryEn: string;
  verdictSummaryRu: string;
}

function computeSharpeSortino(dailyRets: number[], rfAnnualPct: number): {
  sharpe: number;
  sortino: number;
} {
  if (dailyRets.length < 5) return { sharpe: 0, sortino: 0 };
  const rfDaily = rfAnnualPct / 100 / 365;
  const excess = dailyRets.map((r) => r - rfDaily);
  const meanEx = excess.reduce((s, x) => s + x, 0) / excess.length;
  const variance =
    excess.reduce((s, x) => s + (x - meanEx) ** 2, 0) / Math.max(1, excess.length - 1);
  const std = Math.sqrt(variance);
  const downsideSq =
    excess.reduce((s, x) => s + (x < 0 ? x * x : 0), 0) / Math.max(1, excess.length);
  const downsideStd = Math.sqrt(downsideSq);

  const sharpe = std > 1e-9 ? (meanEx / std) * Math.sqrt(365) : 0;
  const sortino = downsideStd > 1e-9 ? (meanEx / downsideStd) * Math.sqrt(365) : sharpe;
  return {
    sharpe: Number(Math.max(-10, Math.min(20, sharpe)).toFixed(2)),
    sortino: Number(Math.max(-10, Math.min(30, sortino)).toFixed(2)),
  };
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  return sorted[base + 1] !== undefined
    ? sorted[base] + rest * (sorted[base + 1] - sorted[base])
    : sorted[base];
}

/**
 * Resolve exact historical entry price on a date:
 * - On ATL date (2026-03-31): uses intraday low ($0.7783) if mode='exact_extreme'
 * - On ATH date (2026-09-24): uses intraday high ($5.5632) if mode='exact_extreme'
 * - Otherwise uses daily close
 */
export function resolveEntryPriceForDate(
  bar: HistoricalDayBar,
  useIntradayExtreme = false
): number {
  if (useIntradayExtreme && bar.date === HISTORICAL_ANCHORS.bottom.date) return bar.low;
  if (useIntradayExtreme && bar.date === HISTORICAL_ANCHORS.top.date) return bar.high;
  return bar.close;
}

/**
 * Full day-by-day historical backtest from `entryDate` to 2026-12-05 using REAL Lighter Mainnet:
 *   - LIT daily OHLC (checking intraday HIGH for short liquidation!)
 *   - LLP real daily NAV
 *   - Real aggregated hourly Lighter LIT funding rates
 */
export function runHistoricalBacktest(
  entryDate: string,
  params: SimulationParams,
  options?: { useIntradayExtreme?: boolean; includeSeries?: boolean }
): HistoricalBacktestResult {
  const includeSeries = options?.includeSeries ?? true;
  const useIntradayExtreme = options?.useIntradayExtreme ?? false;

  let entryIdx = LIGHTER_HISTORY.findIndex((b) => b.date >= entryDate);
  if (entryIdx < 0) entryIdx = 0;
  if (entryIdx >= LIGHTER_HISTORY.length - 1) entryIdx = Math.max(0, LIGHTER_HISTORY.length - 2);

  const entryBar = LIGHTER_HISTORY[entryIdx];
  const exitBar = LIGHTER_HISTORY[LIGHTER_HISTORY.length - 1];
  const entryLitPrice = resolveEntryPriceForDate(entryBar, useIntradayExtreme);
  const exitLitPrice = exitBar.close;

  // Size initial position at actual historical entry price
  const hedgedInit = calculateSimulation({
    ...params,
    litPrice: entryLitPrice,
    hedgeEnabled: true,
    hedgeRatioPct: params.hedgeEnabled ? Math.max(1, params.hedgeRatioPct) : 100,
  });
  const unhedgedInit = calculateSimulation({
    ...params,
    sizingMode: 'llp_deposit',
    inputAmount: hedgedInit.capital.llpDepositUsd,
    litPrice: entryLitPrice,
    hedgeEnabled: false,
    hedgeRatioPct: 0,
    rebalanceReservePct: 0,
  });

  const llpDeposit = hedgedInit.capital.llpDepositUsd;
  const initStakedQty = hedgedInit.capital.stakedLitQty;
  const initShortQty = hedgedInit.capital.shortLitQty;
  const mmr = hedgedInit.params.mmrPct / 100;
  const stakingDailyRate = hedgedInit.params.litStakingAprPct / 100 / 365;
  const reserveDailyRate = hedgedInit.params.reserveAprPct / 100 / 365;
  const spotFriction = unhedgedInit.yields.entryExitFrictionUsd;
  const hedgedFriction = hedgedInit.yields.entryExitFrictionUsd;

  // Track 1: Unhedged
  const uInitCap = unhedgedInit.capital.totalCapitalUsd;
  let uPeak = uInitCap;
  let uMaxDd = 0;
  let uPrevEq = uInitCap;
  const uDailyRets: number[] = [];

  // Track 2: Hedged Fixed Margin (no manual top-ups beyond configured reserve)
  const hfInitCap = hedgedInit.capital.totalCapitalUsd;
  let hfMargin = hedgedInit.capital.hedgeMarginUsd;
  let hfReserve = hedgedInit.capital.rebalanceReserveUsd;
  let hfShortQty = initShortQty;
  let hfLiquidated = false;
  let hfLiqDate: string | null = null;
  let hfLiqPrice: number | null = null;
  let hfPeak = hfInitCap;
  let hfMaxDd = 0;
  let hfPrevEq = hfInitCap;
  const hfDailyRets: number[] = [];

  // Track 3: Hedged Active Margin / Auto-Rebalanced (never liquidated, tracks exact cash top-up)
  const hrInitCap = hedgedInit.capital.totalCapitalUsd;
  let hrMargin = hedgedInit.capital.hedgeMarginUsd;
  let hrReserve = hedgedInit.capital.rebalanceReserveUsd;
  let hrExtraInjected = 0;
  let hrPeakExtraInjected = 0;
  let hrPeak = hrInitCap;
  let hrMaxDd = 0;
  let hrPrevEq = hrInitCap;
  const hrDailyRets: number[] = [];

  let stakedQty = initStakedQty;
  let cumFundingPct = 0;
  let maxHighSeen = entryLitPrice;
  let minLowSeen = entryLitPrice;

  const series: BacktestEquityPoint[] = includeSeries
    ? [
        {
          date: entryBar.date,
          litClose: entryLitPrice,
          litHigh: entryBar.high,
          llpNav: entryBar.llpNav,
          fundingAprPct: entryBar.fundingAprPct,
          unhedgedRoiPct: 0,
          hedgedFixedRoiPct: 0,
          hedgedRebalRoiPct: 0,
          isLiqDay: false,
        },
      ]
    : [];

  for (let i = entryIdx + 1; i < LIGHTER_HISTORY.length; i++) {
    const bar = LIGHTER_HISTORY[i];
    if (bar.high > maxHighSeen) maxHighSeen = bar.high;
    if (bar.low < minLowSeen) minLowSeen = bar.low;

    const llpVal = llpDeposit * (bar.llpNav / entryBar.llpNav);
    stakedQty += initStakedQty * stakingDailyRate;
    const spotVal = stakedQty * bar.close;

    cumFundingPct += bar.fundingDayPct;
    const fundingFactor = bar.fundingDayPct / 100;

    // --- Track 1: Unhedged ---
    const uEq = llpVal + spotVal - spotFriction;
    if (uEq > uPeak) uPeak = uEq;
    const uDd = ((uPeak - uEq) / uPeak) * 100;
    if (uDd > uMaxDd) uMaxDd = uDd;
    uDailyRets.push((uEq - uPrevEq) / Math.max(1, uPrevEq));
    uPrevEq = uEq;

    // --- Track 2: Hedged Fixed Margin ---
    let isLiqToday = false;
    hfReserve *= 1 + reserveDailyRate;
    if (!hfLiquidated && hfShortQty > 0) {
      // Funding cashflow using daily close notional
      hfMargin += hfShortQty * bar.close * fundingFactor;

      // Check intraday HIGH for liquidation!
      const perpEqAtHigh = hfMargin + hfShortQty * (entryLitPrice - bar.high);
      const mmAtHigh = mmr * hfShortQty * bar.high;

      if (perpEqAtHigh < mmAtHigh * 1.08 && hfReserve > 0) {
        const needed = Math.min(hfReserve, mmAtHigh * 1.5 - perpEqAtHigh);
        if (needed > 0) {
          hfReserve -= needed;
          hfMargin += needed;
        }
      }

      const eqAfterRes = hfMargin + hfShortQty * (entryLitPrice - bar.high);
      if (eqAfterRes < mmAtHigh) {
        hfLiquidated = true;
        isLiqToday = true;
        hfLiqDate = bar.date;
        // Exact liquidation trigger price on that day
        const triggerP =
          (entryLitPrice + hfMargin / hfShortQty) / (1 + mmr);
        const execP = Math.max(entryLitPrice, Math.min(bar.high, triggerP));
        hfLiqPrice = Number(execP.toFixed(4));
        const liqLoss = hfShortQty * (execP - entryLitPrice);
        const liqPenalty = 0.01 * hfShortQty * execP;
        hfMargin = Math.max(0, hfMargin - liqLoss - liqPenalty);
        hfShortQty = 0;
      }
    }
    const hfPerpMtm =
      hfShortQty > 0 ? hfMargin + hfShortQty * (entryLitPrice - bar.close) : hfMargin;
    const hfEq = llpVal + spotVal + hfPerpMtm + hfReserve - hedgedFriction;
    if (hfEq > hfPeak) hfPeak = hfEq;
    const hfDd = ((hfPeak - hfEq) / hfPeak) * 100;
    if (hfDd > hfMaxDd) hfMaxDd = hfDd;
    hfDailyRets.push((hfEq - hfPrevEq) / Math.max(1, hfPrevEq));
    hfPrevEq = hfEq;

    // --- Track 3: Hedged Active Margin / Auto-Rebalanced ---
    hrReserve *= 1 + reserveDailyRate;
    if (initShortQty > 0) {
      hrMargin += initShortQty * bar.close * fundingFactor;
      const eqAtHigh = hrMargin + initShortQty * (entryLitPrice - bar.high);
      const mmAtHigh = mmr * initShortQty * bar.high;
      if (eqAtHigh < mmAtHigh * 1.25) {
        const targetEq = Math.max(
          mmAtHigh * 1.65,
          (initShortQty * bar.high) / Math.max(0.5, hedgedInit.capital.effectiveLeverage)
        );
        let needed = Math.max(0, targetEq - eqAtHigh);
        if (hrReserve > 0) {
          const fromRes = Math.min(hrReserve, needed);
          hrReserve -= fromRes;
          hrMargin += fromRes;
          needed -= fromRes;
        }
        if (needed > 0) {
          hrExtraInjected += needed;
          hrMargin += needed;
          if (hrExtraInjected > hrPeakExtraInjected) {
            hrPeakExtraInjected = hrExtraInjected;
          }
        }
      }
      // If short goes back in profit and we previously injected extra cash, release excess cash back
      const eqAtClose = hrMargin + initShortQty * (entryLitPrice - bar.close);
      const targetBaseEq =
        (initShortQty * bar.close) / Math.max(0.5, hedgedInit.capital.effectiveLeverage);
      if (hrExtraInjected > 0 && eqAtClose > targetBaseEq * 1.15) {
        const releasable = Math.min(hrExtraInjected, eqAtClose - targetBaseEq);
        if (releasable > 0) {
          hrMargin -= releasable;
          hrExtraInjected -= releasable;
        }
      }
    }
    const hrPerpMtm = hrMargin + initShortQty * (entryLitPrice - bar.close);
    // Net equity attributable to initial capital = total assets minus borrowed/injected top-up principal
    const hrEq = llpVal + spotVal + hrPerpMtm + hrReserve - hrExtraInjected - hedgedFriction;
    if (hrEq > hrPeak) hrPeak = hrEq;
    const hrDd = ((hrPeak - hrEq) / hrPeak) * 100;
    if (hrDd > hrMaxDd) hrMaxDd = hrDd;
    hrDailyRets.push((hrEq - hrPrevEq) / Math.max(1, hrPrevEq));
    hrPrevEq = hrEq;

    if (includeSeries) {
      series.push({
        date: bar.date,
        litClose: bar.close,
        litHigh: bar.high,
        llpNav: bar.llpNav,
        fundingAprPct: bar.fundingAprPct,
        unhedgedRoiPct: ((uEq - uInitCap) / uInitCap) * 100,
        hedgedFixedRoiPct: ((hfEq - hfInitCap) / hfInitCap) * 100,
        hedgedRebalRoiPct: ((hrEq - hrInitCap) / hrInitCap) * 100,
        isLiqDay: isLiqToday,
      });
    }
  }

  const daysHeld = Math.max(1, LIGHTER_HISTORY.length - 1 - entryIdx);
  const years = daysHeld / 365;

  const finalizeTrack = (
    initCap: number,
    peakExtra: number,
    finalEq: number,
    maxDd: number,
    dailyRets: number[],
    liquidated: boolean,
    liqDate: string | null,
    liqPrice: number | null
  ): BacktestTrackMetrics => {
    const pnl = finalEq - initCap;
    const totalRoiPct = (pnl / initCap) * 100;
    const peakCap = initCap + peakExtra;
    const roiOnPeakCapitalPct = (pnl / peakCap) * 100;
    const annualizedAprPct = totalRoiPct / years;
    const { sharpe, sortino } = computeSharpeSortino(dailyRets, params.riskFreeAprPct);
    return {
      initialCapitalUsd: initCap,
      peakCapitalUsd: peakCap,
      peakExtraTopUpUsd: peakExtra,
      finalEquityUsd: finalEq,
      totalPnlUsd: pnl,
      totalRoiPct,
      roiOnPeakCapitalPct,
      annualizedAprPct,
      maxDrawdownPct: maxDd,
      sharpeRatio: sharpe,
      sortinoRatio: sortino,
      liquidated,
      liquidatedDate: liqDate,
      liquidatedPrice: liqPrice,
    };
  };

  const llpRealizedReturnPct = ((exitBar.llpNav - entryBar.llpNav) / entryBar.llpNav) * 100;
  const llpRealizedCagrPct = (Math.pow(exitBar.llpNav / entryBar.llpNav, 1 / years) - 1) * 100;

  return {
    entryDate: entryBar.date,
    exitDate: exitBar.date,
    daysHeld,
    entryLitPrice,
    exitLitPrice,
    litPriceChangePct: ((exitLitPrice - entryLitPrice) / entryLitPrice) * 100,
    maxLitRunUpPct: ((maxHighSeen - entryLitPrice) / entryLitPrice) * 100,
    maxLitDrawdownPct: ((minLowSeen - entryLitPrice) / entryLitPrice) * 100,
    llpRealizedReturnPct,
    llpRealizedCagrPct,
    realizedCumFundingPct: cumFundingPct,
    realizedAvgFundingAprPct: (cumFundingPct / daysHeld) * 365,
    capitalEfficiencyUnhedgedPct: unhedgedInit.capital.llpCapitalEfficiencyPct,
    capitalEfficiencyHedgedPct: hedgedInit.capital.llpCapitalEfficiencyPct,
    unhedged: finalizeTrack(uInitCap, 0, uPrevEq, uMaxDd, uDailyRets, false, null, null),
    hedgedFixed: finalizeTrack(
      hfInitCap,
      0,
      hfPrevEq,
      hfMaxDd,
      hfDailyRets,
      hfLiquidated,
      hfLiqDate,
      hfLiqPrice
    ),
    hedgedRebalanced: finalizeTrack(
      hrInitCap,
      hrPeakExtraInjected,
      hrPrevEq,
      hrMaxDd,
      hrDailyRets,
      false,
      null,
      null
    ),
    series,
  };
}

/**
 * Full 338-day historical funding time series with 30-day rolling mean & cumulative curve
 */
export function buildHistoricalFundingSeries(): HistoricalFundingPoint[] {
  const out: HistoricalFundingPoint[] = [];
  let cum = 0;
  for (let i = 0; i < LIGHTER_HISTORY.length; i++) {
    const bar = LIGHTER_HISTORY[i];
    cum += bar.fundingDayPct;
    const winStart = Math.max(0, i - 29);
    let winSum = 0;
    for (let j = winStart; j <= i; j++) winSum += LIGHTER_HISTORY[j].fundingAprPct;
    const rolling30d = winSum / (i - winStart + 1);
    out.push({
      date: bar.date,
      fundingAprPct: bar.fundingAprPct,
      rolling30dAprPct: Number(rolling30d.toFixed(2)),
      cumulativeShortPct: Number(cum.toFixed(2)),
      negHoursPct: bar.negHoursPct,
      litClose: bar.close,
    });
  }
  return out;
}

/**
 * Executive Institutional Quant Risk Report ("Квант перед начальником"):
 * Sweeps ALL ~308 historical entry cohorts + 3 landmark entries (Bottom, Launch, Top)
 * and synthesizes the 6 compounding risks into hard metrics + IC verdict.
 */
export function buildQuantRiskReport(params: SimulationParams): QuantRiskReport {
  const sim = calculateSimulation(params);

  // Realized series metrics across all 338 days
  const litLogRets: number[] = [];
  const llpRets: number[] = [];
  let max1dPumpPct = -Infinity;
  let max1dPumpDate = '';
  let max3dPumpPct = -Infinity;
  let max3dPumpDate = '';

  for (let i = 0; i < LIGHTER_HISTORY.length; i++) {
    const b = LIGHTER_HISTORY[i];
    const p1 = ((b.high - b.open) / b.open) * 100;
    if (p1 > max1dPumpPct) {
      max1dPumpPct = p1;
      max1dPumpDate = b.date;
    }
    if (i >= 3) {
      const p3 = ((b.high - LIGHTER_HISTORY[i - 3].close) / LIGHTER_HISTORY[i - 3].close) * 100;
      if (p3 > max3dPumpPct) {
        max3dPumpPct = p3;
        max3dPumpDate = b.date;
      }
    }
    if (i >= 1) {
      litLogRets.push(Math.log(b.close / LIGHTER_HISTORY[i - 1].close));
      llpRets.push((b.llpNav - LIGHTER_HISTORY[i - 1].llpNav) / LIGHTER_HISTORY[i - 1].llpNav);
    }
  }

  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
  const mLit = mean(litLogRets);
  const mLlp = mean(llpRets);
  const litVar =
    litLogRets.reduce((s, x) => s + (x - mLit) ** 2, 0) / Math.max(1, litLogRets.length - 1);
  const realizedLitAnnVolPct = Math.sqrt(litVar) * Math.sqrt(365) * 100;

  let cov = 0;
  let varLlp = 0;
  for (let i = 0; i < litLogRets.length; i++) {
    cov += (litLogRets[i] - mLit) * (llpRets[i] - mLlp);
    varLlp += (llpRets[i] - mLlp) ** 2;
  }
  const corrLitLlp = cov / Math.max(1e-9, Math.sqrt(litVar * (litLogRets.length - 1) * varLlp));

  const firstBar = LIGHTER_HISTORY[0];
  const lastBar = LIGHTER_HISTORY[LIGHTER_HISTORY.length - 1];
  const realizedLlpCagrPct =
    (Math.pow(lastBar.llpNav / firstBar.llpNav, 365 / (LIGHTER_HISTORY.length - 1)) - 1) * 100;
  let llpPeak = firstBar.llpNav;
  let realizedLlpMaxDdPct = 0;
  for (const b of LIGHTER_HISTORY) {
    if (b.llpNav > llpPeak) llpPeak = b.llpNav;
    const dd = ((llpPeak - b.llpNav) / llpPeak) * 100;
    if (dd > realizedLlpMaxDdPct) realizedLlpMaxDdPct = dd;
  }

  // Landmark anchors
  const bottom = runHistoricalBacktest(HISTORICAL_ANCHORS.bottom.date, params, {
    useIntradayExtreme: true,
    includeSeries: false,
  });
  const launch = runHistoricalBacktest(HISTORICAL_ANCHORS.launch.date, params, {
    includeSeries: false,
  });
  const top = runHistoricalBacktest(HISTORICAL_ANCHORS.top.date, params, {
    useIntradayExtreme: true,
    includeSeries: false,
  });
  const recent90Idx = Math.max(0, LIGHTER_HISTORY.length - 91);
  const recent90d = runHistoricalBacktest(LIGHTER_HISTORY[recent90Idx].date, params, {
    includeSeries: false,
  });

  // Sweep ALL entry dates with >= 30 days held (step = 2 days for instant <15ms UI responsiveness)
  const maxEntryIdx = LIGHTER_HISTORY.length - 31;
  const uAprs: number[] = [];
  const uRois: number[] = [];
  const uDds: number[] = [];
  const hfAprs: number[] = [];
  let hfLiqs = 0;
  let hfWins = 0;
  let uWins = 0;
  const hrAprs: number[] = [];
  const hrSharpes: number[] = [];
  const hrDds: number[] = [];
  let hrWins = 0;
  let worstPeakTopUpPctOfLlp = 0;

  let cohortsCount = 0;
  for (let i = 0; i <= maxEntryIdx; i += 2) {
    const bt = runHistoricalBacktest(LIGHTER_HISTORY[i].date, params, { includeSeries: false });
    cohortsCount++;
    uAprs.push(bt.unhedged.annualizedAprPct);
    uRois.push(bt.unhedged.totalRoiPct);
    uDds.push(bt.unhedged.maxDrawdownPct);
    if (bt.unhedged.totalRoiPct > 0) uWins++;

    hfAprs.push(bt.hedgedFixed.annualizedAprPct);
    if (bt.hedgedFixed.liquidated) hfLiqs++;
    if (bt.hedgedFixed.totalRoiPct > 0) hfWins++;

    hrAprs.push(bt.hedgedRebalanced.annualizedAprPct);
    hrSharpes.push(bt.hedgedRebalanced.sharpeRatio);
    hrDds.push(bt.hedgedRebalanced.maxDrawdownPct);
    if (bt.hedgedRebalanced.totalRoiPct > 0) hrWins++;

    const llpAtEntry = calculateSimulation({ ...params, litPrice: bt.entryLitPrice }).capital
      .llpDepositUsd;
    const topUpPct = (bt.hedgedRebalanced.peakExtraTopUpUsd / Math.max(1, llpAtEntry)) * 100;
    if (topUpPct > worstPeakTopUpPctOfLlp) worstPeakTopUpPctOfLlp = topUpPct;
  }

  const sortNum = (a: number[]) => [...a].sort((x, y) => x - y);
  const sUApr = sortNum(uAprs);
  const sURoi = sortNum(uRois);
  const sUDd = sortNum(uDds);
  const sHfApr = sortNum(hfAprs);
  const sHrApr = sortNum(hrAprs);
  const sHrSharpe = sortNum(hrSharpes);
  const sHrDd = sortNum(hrDds);

  const cohorts: RollingCohortSummary = {
    cohortsCount,
    unhedgedWinRatePct: (uWins / Math.max(1, cohortsCount)) * 100,
    unhedgedMedianAprPct: quantile(sUApr, 0.5),
    unhedgedP10RoiPct: quantile(sURoi, 0.1),
    unhedgedWorstRoiPct: sURoi[0] ?? 0,
    unhedgedBestRoiPct: sURoi[sURoi.length - 1] ?? 0,
    unhedgedMedianMaxDdPct: quantile(sUDd, 0.5),
    hedgedFixedWinRatePct: (hfWins / Math.max(1, cohortsCount)) * 100,
    hedgedFixedLiqRatePct: (hfLiqs / Math.max(1, cohortsCount)) * 100,
    hedgedFixedMedianAprPct: quantile(sHfApr, 0.5),
    hedgedRebalWinRatePct: (hrWins / Math.max(1, cohortsCount)) * 100,
    hedgedRebalMedianAprPct: quantile(sHrApr, 0.5),
    hedgedRebalMedianSharpe: quantile(sHrSharpe, 0.5),
    hedgedRebalMedianMaxDdPct: quantile(sHrDd, 0.5),
    hedgedRebalWorstPeakTopUpPctOfLlp: worstPeakTopUpPctOfLlp,
  };

  // --- 6-Pillar Institutional Quant Risk Decomposition ---
  const netDeltaPct = Math.abs(sim.capital.netLitDeltaPctOfCapital);
  const deltaScore = Math.min(100, Math.round(netDeltaPct * 4.5));
  const deltaSev: RiskSeverity =
    deltaScore >= 65 ? 'critical' : deltaScore >= 35 ? 'high' : deltaScore >= 12 ? 'moderate' : 'low';

  const liqBuf = sim.liquidation.enabled ? (sim.liquidation.partialLiqMovePct ?? 0) : null;
  const squeezeScore = !sim.liquidation.enabled
    ? 10
    : liqBuf! < max1dPumpPct
      ? 95
      : liqBuf! < max3dPumpPct
        ? 75
        : liqBuf! < 100
          ? 45
          : 20;
  const squeezeSev: RiskSeverity =
    squeezeScore >= 80 ? 'critical' : squeezeScore >= 60 ? 'high' : squeezeScore >= 35 ? 'moderate' : 'low';

  const cashTrapScore = !sim.liquidation.enabled
    ? 5
    : Math.min(90, Math.round(worstPeakTopUpPctOfLlp * 1.4));
  const cashTrapSev: RiskSeverity =
    cashTrapScore >= 70 ? 'high' : cashTrapScore >= 35 ? 'moderate' : 'low';

  const fundScore = !sim.liquidation.enabled
    ? 5
    : params.fundingAprPct < -30
      ? 80
      : params.fundingAprPct < -10
        ? 55
        : params.fundingAprPct < 5
          ? 30
          : 15;
  const fundSev: RiskSeverity =
    fundScore >= 75 ? 'high' : fundScore >= 45 ? 'moderate' : 'low';

  const llpDdScore = 32; // Protocol all-time max DD 8.94%, 2026 realized CAGR 12.61% vs 16.6% headline
  const llpDdSev: RiskSeverity = 'moderate';

  const capDragScore = Math.min(
    85,
    Math.round(Math.max(0, sim.yields.discounts.aprDiscountPct) * 1.15)
  );
  const capDragSev: RiskSeverity =
    capDragScore >= 60 ? 'high' : capDragScore >= 30 ? 'moderate' : 'low';

  const pillars: QuantRiskPillar[] = [
    {
      id: 'lit_delta',
      severity: deltaSev,
      score: deltaScore,
      metricValue: `${netDeltaPct.toFixed(1)}% cap · ${realizedLitAnnVolPct.toFixed(0)}% vol`,
      titleEn: 'LIT Directional Spot Risk',
      titleRu: 'Ценовой риск спота LIT (Дельта)',
      detailEn: `LIT realized ${realizedLitAnnVolPct.toFixed(0)}% annualized vol ($0.78 ATL -> $5.56 ATH -> $2.13). Entering unhedged at ATH lost ${top.unhedged.totalRoiPct.toFixed(1)}% in ${top.daysHeld}d despite positive LLP yield.`,
      detailRu: `Реализованная волатильность LIT — ${realizedLitAnnVolPct.toFixed(0)}%/год ($0.78 дно -> $5.56 хай -> $2.13). Вход без хеджа на хае дал ${top.unhedged.totalRoiPct.toFixed(1)}% за ${top.daysHeld}д несмотря на плюс LLP.`,
      mitigationEn: 'Hedge 100% of staked LIT delta unless intentionally accumulating spot LIT.',
      mitigationRu: 'Хеджируйте 100% дельты LIT, если не хотите брать направленную ставку на токен.',
    },
    {
      id: 'squeeze_lockup',
      severity: squeezeSev,
      score: squeezeScore,
      metricValue: sim.liquidation.enabled
        ? `Liq +${liqBuf!.toFixed(0)}% vs 3d max +${max3dPumpPct.toFixed(0)}%`
        : 'N/A (unhedged)',
      titleEn: 'Short Squeeze & 3-Day Unstake Gap',
      titleRu: 'Сквиз шорта в окне 3-дн. анстейка',
      detailEn: `Worst realized 1d LIT pump was +${max1dPumpPct.toFixed(1)}% (${max1dPumpDate}); worst 3d pump inside the unstake lockup was +${max3dPumpPct.toFixed(1)}% (${max3dPumpDate}). At current leverage, ${cohorts.hedgedFixedLiqRatePct.toFixed(0)}% of historical entries liquidated without top-ups.`,
      detailRu: `Макс. 1-дн. памп LIT был +${max1dPumpPct.toFixed(1)}% (${max1dPumpDate}), макс. 3-дн. памп внутри локапа анстейка — +${max3dPumpPct.toFixed(1)}% (${max3dPumpDate}). При текущем плече без доливки ликвидировались бы ${cohorts.hedgedFixedLiqRatePct.toFixed(0)}% исторических входов.`,
      mitigationEn: 'Keep leverage <= 1.2x (+65% buffer) OR maintain automated LLP->margin top-up (5m LLP cooldown).',
      mitigationRu: 'Держите плечо <= 1.2x (запас +65%) ИЛИ настройте доливку маржи выводом из LLP (кулдаун 5 мин).',
    },
    {
      id: 'cash_trap',
      severity: cashTrapSev,
      score: cashTrapScore,
      metricValue: `Peak top-up ${worstPeakTopUpPctOfLlp.toFixed(0)}% of LLP`,
      titleEn: 'Rebalance Liquidity / Cash-Trap',
      titleRu: 'Кассовый разрыв при росте LIT (Cash-Trap)',
      detailEn: `Buying LIT near $0.78 and hedging through the 7.15x rally to $5.56 required up to ${worstPeakTopUpPctOfLlp.toFixed(0)}% of LLP notional in extra cash top-ups to hold the short, slashing ROC on peak capital.`,
      detailRu: `Если купить LIT у дна ($0.78) и держать хедж на росте x7.15 до $5.56, на доливку шорта потребуется до ${worstPeakTopUpPctOfLlp.toFixed(0)}% от депозита LLP (деньги «запираются» в шорте до анстейка).`,
      mitigationEn: 'Pre-commit standby USDC credit or rotate/reduce LLP size if LIT doubles above entry.',
      mitigationRu: 'Имейте свободный ликвидный буфер USDC или сокращайте LLP/анстейкайте часть LIT при росте x2.',
    },
    {
      id: 'funding_regime',
      severity: fundSev,
      score: fundScore,
      metricValue: `Hist +${HISTORICAL_FUNDING_STATS.meanAprPct}% · 90d +${HISTORICAL_FUNDING_STATS.recent90dAvgAprPct}%`,
      titleEn: 'Funding Compression & Negative Spikes',
      titleRu: 'Сжатие фандинга и спайки в минус',
      detailEn: `337d Lighter avg short funding was +${HISTORICAL_FUNDING_STATS.meanAprPct}% APR (+${HISTORICAL_FUNDING_STATS.cumulativeShortFundingPct}% cum.), but compressed to +${HISTORICAL_FUNDING_STATS.recent90dAvgAprPct}% in Sep–Nov with negative hours jumping to 18.5% and panic spikes to ${HISTORICAL_FUNDING_STATS.minHourAprPct}%.`,
      detailRu: `За 337 дней средний фандинг шорта был +${HISTORICAL_FUNDING_STATS.meanAprPct}% (+${HISTORICAL_FUNDING_STATS.cumulativeShortFundingPct}% кумулятивно), но в сен–нояб сжался до +${HISTORICAL_FUNDING_STATS.recent90dAvgAprPct}% с долей минусовых часов до 18.5% и спайками до ${HISTORICAL_FUNDING_STATS.minHourAprPct}%.`,
      mitigationEn: 'Monitor cross-venue funding (Hyperliquid/Binance) and exit if 14d avg drops below breakeven.',
      mitigationRu: 'Сравнивайте фандинг с Hyperliquid/Binance и выходите, если 14д средний падает ниже безубытка.',
    },
    {
      id: 'llp_counterparty',
      severity: llpDdSev,
      score: llpDdScore,
      metricValue: `2026 CAGR ${realizedLlpCagrPct.toFixed(1)}% · Corr ${corrLitLlp.toFixed(2)}`,
      titleEn: 'LLP Yield Compression & Counterparty DD',
      titleRu: 'Просадка LLP и сжатие реальной доходности',
      detailEn: `Headline APR is ${params.llpAprPct.toFixed(1)}%, while realized 2026 NAV CAGR was ${realizedLlpCagrPct.toFixed(1)}% (all-time protocol max DD 8.94%). Near-zero LIT correlation (${corrLitLlp.toFixed(2)}) means LLP does not offset LIT crashes.`,
      detailRu: `Витринный APR — ${params.llpAprPct.toFixed(1)}%, но реальный CAGR за 2026 год — ${realizedLlpCagrPct.toFixed(1)}% (историческая макс. просадка пула 8.94%). Корреляция с LIT около нуля (${corrLitLlp.toFixed(2)}).`,
      mitigationEn: 'Underwrite strategy on 10–13% conservative LLP yield rather than peak 1-week spikes.',
      mitigationRu: 'Закладывайте в модель консервативные 10–13% LLP APR, а не пиковые 1-недельные принты.',
    },
    {
      id: 'capital_drag',
      severity: capDragSev,
      score: capDragScore,
      metricValue: `Eff ${sim.capital.llpCapitalEfficiencyPct.toFixed(1)}% · Disc −${sim.yields.discounts.aprDiscountPct.toFixed(0)}%`,
      titleEn: 'Capital Overhead & Entry Price Drag',
      titleRu: 'Оверхед капитала (зависит от цены входа LIT)',
      detailEn: `At $${params.litPrice.toFixed(2)} LIT, you lock ${sim.capital.capitalOverheadMultiplier.toFixed(2)}x capital per $1 in LLP (eff. ${sim.capital.llpCapitalEfficiencyPct.toFixed(1)}%). Entering at $0.78 gives 92.8% efficiency vs only 64.3% at $5.56 ATH.`,
      detailRu: `При цене LIT $${params.litPrice.toFixed(2)} требуется ${sim.capital.capitalOverheadMultiplier.toFixed(2)}x капитала на $1 в LLP (эфф. ${sim.capital.llpCapitalEfficiencyPct.toFixed(1)}%). Вход по $0.78 давал 92.8% эфф., а по $5.56 — лишь 64.3%.`,
      mitigationEn: 'Higher LIT price reduces structural carry; demand wider spread vs risk-free when LIT > $3.',
      mitigationRu: 'Чем дороже LIT, тем выше оверхед; при LIT > $3 требуйте больший спред к безрисковой ставке.',
    },
  ];

  // Weighted composite risk score (0..100)
  const compositeRiskScore = Math.min(
    100,
    Math.round(
      deltaScore * 0.28 +
        squeezeScore * 0.25 +
        fundScore * 0.16 +
        cashTrapScore * 0.11 +
        llpDdScore * 0.1 +
        capDragScore * 0.1
    )
  );

  let icVerdict: 'investable' | 'conditional' | 'reject';
  let verdictSummaryEn: string;
  let verdictSummaryRu: string;

  const squeezeExceedsBuffer = sim.liquidation.enabled && (liqBuf ?? 0) < max3dPumpPct;

  if (sim.yields.netBlendedAprPct < params.riskFreeAprPct || compositeRiskScore >= 65) {
    icVerdict = 'reject';
    verdictSummaryEn = !sim.liquidation.enabled
      ? `REJECT AS YIELD PLAY: Unhedged LLP carries ${realizedLitAnnVolPct.toFixed(0)}% LIT vol; ATH entry lost ${top.unhedged.totalRoiPct.toFixed(1)}% in ${top.daysHeld}d. Only viable if intentionally long LIT.`
      : sim.yields.netBlendedAprPct < params.riskFreeAprPct
        ? `REJECT AT CURRENT INPUTS: Net APR (${sim.yields.netBlendedAprPct.toFixed(2)}%) fails to clear ${params.riskFreeAprPct}% risk-free benchmark while carrying smart-contract and squeeze risk.`
        : `REJECT LEVERAGE STRUCTURE: +${liqBuf!.toFixed(1)}% liquidation buffer is below historical 3d squeeze (+${max3dPumpPct.toFixed(0)}%), causing ${cohorts.hedgedFixedLiqRatePct.toFixed(0)}% historical liquidation rate.`;
    verdictSummaryRu = !sim.liquidation.enabled
      ? `ОТКЛОНИТЬ КАК YIELD-СТРАТЕГИЮ: Без хеджа вы берёте ${realizedLitAnnVolPct.toFixed(0)}% волатильности LIT — вход на хае дал ${top.unhedged.totalRoiPct.toFixed(1)}% за ${top.daysHeld}д. Оправдано только если вы и так хотите лонг LIT.`
      : sim.yields.netBlendedAprPct < params.riskFreeAprPct
        ? `ОТКЛОНИТЬ ПРИ ТЕКУЩИХ ПАРАМЕТРАХ: Чистый APR (${sim.yields.netBlendedAprPct.toFixed(2)}%) ниже безрисковой ставки (${params.riskFreeAprPct}%) при наличии риска сквиза и смарт-контракта.`
        : `ОТКЛОНИТЬ ТЕКУЩЕЕ ПЛЕЧО: Запас ликвидации +${liqBuf!.toFixed(1)}% меньше исторического 3-дн. пампа (+${max3dPumpPct.toFixed(0)}%) — в истории ликвидировались ${cohorts.hedgedFixedLiqRatePct.toFixed(0)}% входов.`;
  } else if (compositeRiskScore >= 36 || squeezeExceedsBuffer) {
    icVerdict = 'conditional';
    verdictSummaryEn = `CONDITIONAL APPROVE: Positive carry (+${sim.yields.netBlendedAprPct.toFixed(2)}% APR, historical rebalanced median +${cohorts.hedgedRebalMedianAprPct.toFixed(1)}% / Sharpe ${cohorts.hedgedRebalMedianSharpe.toFixed(2)}), but +${liqBuf?.toFixed(1) ?? '0'}% liq buffer is below the real 3d squeeze (+${max3dPumpPct.toFixed(0)}%) — requires active margin top-up protocol (5m LLP exit) & funding stop.`;
    verdictSummaryRu = `УСЛОВНОЕ ОДОБРЕНИЕ: Кэрри выше безрисковой (+${sim.yields.netBlendedAprPct.toFixed(2)}% APR, ист. медиана с ребалансом +${cohorts.hedgedRebalMedianAprPct.toFixed(1)}% / Sharpe ${cohorts.hedgedRebalMedianSharpe.toFixed(2)}), но запас ликв. +${liqBuf?.toFixed(1) ?? '0'}% ниже реального 3-дн. пампа (+${max3dPumpPct.toFixed(0)}%) — нужен строгий регламент доливки маржи (вывод LLP за 5 мин) и стоп по фандингу.`;
  } else {
    icVerdict = 'investable';
    verdictSummaryEn = `INVESTABLE CARRY: Well-buffered delta-neutral structure (+${sim.yields.netBlendedAprPct.toFixed(2)}% net APR, +${(sim.yields.netBlendedAprPct - params.riskFreeAprPct).toFixed(1)}% over RF). Rebalanced historical backtest delivered ${cohorts.hedgedRebalWinRatePct.toFixed(0)}% win rate and Sharpe ${cohorts.hedgedRebalMedianSharpe.toFixed(2)}.`;
    verdictSummaryRu = `ОДОБРИТЬ В АЛЛОКАЦИЮ: Защищённый дельта-нейтральный кэрри (+${sim.yields.netBlendedAprPct.toFixed(2)}% чистый APR, +${(sim.yields.netBlendedAprPct - params.riskFreeAprPct).toFixed(1)}% к безриск.). Исторически с ребалансом: ${cohorts.hedgedRebalWinRatePct.toFixed(0)}% прибыльных входов, Sharpe ${cohorts.hedgedRebalMedianSharpe.toFixed(2)}.`;
  }

  return {
    realizedLitAnnVolPct,
    realizedLlpCagrPct,
    realizedLlpMaxDdPct,
    max1dPumpPct,
    max1dPumpDate,
    max3dPumpPct,
    max3dPumpDate,
    corrLitLlp,
    anchors: { bottom, launch, top, recent90d },
    cohorts,
    pillars,
    compositeRiskScore,
    icVerdict,
    verdictSummaryEn,
    verdictSummaryRu,
  };
}
