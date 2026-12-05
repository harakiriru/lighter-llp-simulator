import { DEFAULT_HLP_SNAPSHOT } from '../data/hlpHistory';
import type { HlpHistoryPoint, HlpSnapshotMeta } from '../data/hlpHistory';
import { LIGHTER_HISTORY } from '../data/lighterHistory';
import type { HistoricalDayBar } from '../data/lighterHistory';
import { calculateSimulation } from './calculator';
import type { SimulationParams } from './types';

export type HlpBenchmarkMode = 'reported' | 'ytd' | 'post_feb4' | 'd90';

export interface HlpWindowComparisonRow {
  id: string;
  labelEn: string;
  labelRu: string;
  startDate: string;
  endDate: string;
  days: number;
  entryLitPrice: number;
  hlpTotalRetPct: number;
  hlpCagrPct: number;
  llpRawTotalRetPct: number;
  llpRawCagrPct: number;
  llpHedgedTotalRetPct: number;
  llpHedgedCagrPct: number;
  alphaVsHlpPp: number;
}

export interface HlpCurvePoint {
  date: string;
  hlpIdx: number; // Base = 100
  llpRawIdx: number; // Base = 100
  llpHedgedIdx: number; // Base = 100
  blendedIdx: number; // Base = 100 (user-selected weight)
  hlpTvlM: number;
  hlpStepRetPct: number;
  llpStepRetPct: number;
}

export interface HlpNaiveTrapDemo {
  startDate: string;
  endDate: string;
  startTvlM: number;
  peakTvlM: number;
  endTvlM: number;
  deltaPnlM: number;
  naiveAvChangePct: number;
  naivePnlOverStartAvPct: number;
  naivePnlOverEndAvPct: number;
  trueDietzTwrrPct: number;
  trueDietzCagrPct: number;
}

export interface BlendedPortfolioMetrics {
  llpWeightPct: number;
  hlpWeightPct: number;
  blendedForwardAprPct: number;
  blendedCapitalEfficiencyPct: number;
  blendedRealizedCagr2026Pct: number;
  blendedRealizedVolPct: number;
  blendedSharpe: number;
  instantLiquiditySharePct: number; // LLP 5m exit portion vs HLP 4d lockup
}

export interface HlpComparisonReport {
  hlpSnapshot: HlpSnapshotMeta;
  selectedHlpAprPct: number;
  llpForwardNetAprPct: number;
  forwardSpreadPp: number; // Complexity Risk Premium = LLP Net APR - HLP APR
  breakevenFundingVsHlpAprPct: number | null;
  corrLlpHlp: number;
  hlp2026VolPct: number;
  hlp2026MaxDdPct: number;
  hlp2026Sharpe: number;
  llp2026VolPct: number;
  llp2026MaxDdPct: number;
  llp2026Sharpe: number;
  naiveTrap: HlpNaiveTrapDemo;
  windows: HlpWindowComparisonRow[];
  curvesYtd: HlpCurvePoint[];
  curvesExFeb4: HlpCurvePoint[];
  blended: BlendedPortfolioMetrics;
}

function findLlpBar(date: string): HistoricalDayBar {
  for (const bar of LIGHTER_HISTORY) {
    if (bar.date >= date) return bar;
  }
  return LIGHTER_HISTORY[LIGHTER_HISTORY.length - 1];
}

function daysBetween(startIso: string, endIso: string): number {
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  return Math.max(1, ms / 86_400_000);
}

function computeHedgedAllInStepFactor(
  prevDate: string,
  curDate: string,
  entryLitPrice: number,
  llpStepRet: number,
  params: SimulationParams
): number {
  // Position allocation at entry LIT price (100% hedged or user hedge ratio)
  const sim = calculateSimulation({
    ...params,
    litPrice: entryLitPrice,
    hedgeEnabled: true,
    hedgeRatioPct: params.hedgeEnabled ? Math.max(1, params.hedgeRatioPct) : 100,
  });
  const capEff = sim.capital.llpDepositUsd / sim.capital.totalCapitalUsd;
  const litShare = sim.capital.stakedLitUsd / sim.capital.totalCapitalUsd;
  const shortShare = sim.capital.shortNotionalUsd / sim.capital.totalCapitalUsd;
  const resShare = sim.capital.rebalanceReserveUsd / sim.capital.totalCapitalUsd;

  const days = daysBetween(prevDate, curDate);
  let cumFund = 0;
  for (const bar of LIGHTER_HISTORY) {
    if (bar.date > prevDate && bar.date <= curDate) {
      cumFund += bar.fundingDayPct / 100;
    }
  }
  const stakeRet = (params.litStakingAprPct / 100) * (days / 365);
  const resRet = (params.reserveAprPct / 100) * (days / 365);

  // Delta-neutral rebalanced step return on total deployed capital
  return capEff * llpStepRet + litShare * stakeRet + shortShare * cumFund + resShare * resRet;
}

function buildNormalizedCurve(
  hlpPoints: HlpHistoryPoint[],
  startDate: string,
  params: SimulationParams,
  llpWeight: number
): HlpCurvePoint[] {
  const slice = hlpPoints.filter((p) => p.date >= startDate);
  if (slice.length === 0) return [];

  const h0 = slice[0];
  const l0 = findLlpBar(h0.date);
  let llpHedgedIdx = 100;
  let blendedIdx = 100;

  const out: HlpCurvePoint[] = [
    {
      date: h0.date,
      hlpIdx: 100,
      llpRawIdx: 100,
      llpHedgedIdx: 100,
      blendedIdx: 100,
      hlpTvlM: Number((h0.accountValueUsd / 1e6).toFixed(1)),
      hlpStepRetPct: 0,
      llpStepRetPct: 0,
    },
  ];

  for (let i = 1; i < slice.length; i++) {
    const prevH = slice[i - 1];
    const curH = slice[i];
    const prevL = findLlpBar(prevH.date);
    const curL = findLlpBar(curH.date);

    const hStepRet = (curH.twrrNav - prevH.twrrNav) / prevH.twrrNav;
    const lStepRet = (curL.llpNav - prevL.llpNav) / prevL.llpNav;
    const lHedgedStepRet = computeHedgedAllInStepFactor(
      prevH.date,
      curH.date,
      l0.close,
      lStepRet,
      params
    );

    llpHedgedIdx *= 1 + lHedgedStepRet;
    const blendStepRet = llpWeight * lHedgedStepRet + (1 - llpWeight) * hStepRet;
    blendedIdx *= 1 + blendStepRet;

    out.push({
      date: curH.date,
      hlpIdx: Number(((curH.twrrNav / h0.twrrNav) * 100).toFixed(2)),
      llpRawIdx: Number(((curL.llpNav / l0.llpNav) * 100).toFixed(2)),
      llpHedgedIdx: Number(llpHedgedIdx.toFixed(2)),
      blendedIdx: Number(blendedIdx.toFixed(2)),
      hlpTvlM: Number((curH.accountValueUsd / 1e6).toFixed(1)),
      hlpStepRetPct: Number((hStepRet * 100).toFixed(2)),
      llpStepRetPct: Number((lStepRet * 100).toFixed(2)),
    });
  }

  return out;
}

export function buildHlpComparison(
  params: SimulationParams,
  hlpSnapshot: HlpSnapshotMeta = DEFAULT_HLP_SNAPSHOT,
  options?: { benchmarkMode?: HlpBenchmarkMode; llpWeightPct?: number }
): HlpComparisonReport {
  const benchmarkMode = options?.benchmarkMode ?? 'reported';
  const llpWeightPct = Math.min(100, Math.max(0, options?.llpWeightPct ?? 50));
  const llpWeight = llpWeightPct / 100;

  const sim = calculateSimulation(params);
  const pts2026 = hlpSnapshot.points.filter((p) => p.date >= '2026-01-07');
  const firstH = pts2026[0] ?? hlpSnapshot.points[0];
  const lastH = pts2026[pts2026.length - 1] ?? hlpSnapshot.points[hlpSnapshot.points.length - 1];
  const lastL = LIGHTER_HISTORY[LIGHTER_HISTORY.length - 1];

  // Window benchmarks
  const windowDefs: Array<{ id: string; labelEn: string; labelRu: string; startDate: string }> = [
    { id: 'ytd', labelEn: '2026 YTD (incl. Feb 4)', labelRu: '2026 YTD (вкл. пик 4 фев)', startDate: '2026-01-07' },
    { id: 'post_feb4', labelEn: 'Post-Feb 4 (Ex-Spike)', labelRu: 'После пика 4 фев', startDate: '2026-02-04' },
    { id: 'atl', labelEn: 'Since LIT ATL (Apr 1)', labelRu: 'Со дна LIT (1 апр)', startDate: '2026-04-01' },
    { id: 'm6', labelEn: 'Last 6 Months', labelRu: 'Посл. 6 месяцев', startDate: '2026-05-27' },
    { id: 'd90', labelEn: 'Last 90 Days', labelRu: 'Посл. 90 дней', startDate: '2026-09-02' },
    { id: 'd37', labelEn: 'Last ~1 Month', labelRu: 'Посл. ~1 месяц', startDate: '2026-10-28' },
  ];

  const windows: HlpWindowComparisonRow[] = windowDefs.map((wd) => {
    const h0 = pts2026.find((p) => p.date >= wd.startDate) ?? firstH;
    const l0 = findLlpBar(h0.date);
    const days = daysBetween(h0.date, lastH.date);

    const hlpTotalRetPct = ((lastH.twrrNav / h0.twrrNav) - 1) * 100;
    const hlpCagrPct = (Math.pow(lastH.twrrNav / h0.twrrNav, 365 / days) - 1) * 100;

    const llpRawTotalRetPct = ((lastL.llpNav / l0.llpNav) - 1) * 100;
    const llpRawCagrPct = (Math.pow(lastL.llpNav / l0.llpNav, 365 / days) - 1) * 100;

    // Exact step-linked hedged return over this window
    const curve = buildNormalizedCurve(pts2026, h0.date, params, 1.0);
    const endIdx = curve[curve.length - 1]?.llpHedgedIdx ?? 100;
    const llpHedgedTotalRetPct = endIdx - 100;
    const llpHedgedCagrPct = (Math.pow(endIdx / 100, 365 / days) - 1) * 100;

    return {
      id: wd.id,
      labelEn: wd.labelEn,
      labelRu: wd.labelRu,
      startDate: h0.date,
      endDate: lastH.date,
      days: Math.round(days),
      entryLitPrice: l0.close,
      hlpTotalRetPct,
      hlpCagrPct,
      llpRawTotalRetPct,
      llpRawCagrPct,
      llpHedgedTotalRetPct,
      llpHedgedCagrPct,
      alphaVsHlpPp: llpHedgedCagrPct - hlpCagrPct,
    };
  });

  // Naive Hyperliquid API trap demonstration (2026 Jan 7 -> Dec 5)
  const peakTvl = pts2026.reduce((m, p) => Math.max(m, p.accountValueUsd), firstH.accountValueUsd);
  const deltaPnl = lastH.cumulativePnlUsd - firstH.cumulativePnlUsd;
  const ytdRow = windows[0];
  const naiveTrap: HlpNaiveTrapDemo = {
    startDate: firstH.date,
    endDate: lastH.date,
    startTvlM: Number((firstH.accountValueUsd / 1e6).toFixed(1)),
    peakTvlM: Number((peakTvl / 1e6).toFixed(1)),
    endTvlM: Number((lastH.accountValueUsd / 1e6).toFixed(1)),
    deltaPnlM: Number((deltaPnl / 1e6).toFixed(2)),
    naiveAvChangePct: ((lastH.accountValueUsd - firstH.accountValueUsd) / firstH.accountValueUsd) * 100,
    naivePnlOverStartAvPct: (deltaPnl / firstH.accountValueUsd) * 100,
    naivePnlOverEndAvPct: (deltaPnl / lastH.accountValueUsd) * 100,
    trueDietzTwrrPct: ytdRow.hlpTotalRetPct,
    trueDietzCagrPct: ytdRow.hlpCagrPct,
  };

  // Bi-weekly returns & correlation
  const hSteps: number[] = [];
  const lSteps: number[] = [];
  const bSteps: number[] = [];
  let hPeak = firstH.twrrNav;
  let hlp2026MaxDdPct = 0;
  let lPeak = findLlpBar(firstH.date).llpNav;
  let llp2026MaxDdPct = 0;

  for (let i = 1; i < pts2026.length; i++) {
    const prevH = pts2026[i - 1];
    const curH = pts2026[i];
    const prevL = findLlpBar(prevH.date);
    const curL = findLlpBar(curH.date);
    const dtDays = daysBetween(prevH.date, curH.date);

    const hr = (curH.twrrNav - prevH.twrrNav) / prevH.twrrNav;
    const lr = (curL.llpNav - prevL.llpNav) / prevL.llpNav;
    const lh = computeHedgedAllInStepFactor(prevH.date, curH.date, findLlpBar(firstH.date).close, lr, params);
    const br = llpWeight * lh + (1 - llpWeight) * hr;

    // Normalize each step by sqrt(dtDays) to annualize volatility cleanly
    const scale = Math.sqrt(365 / dtDays);
    hSteps.push(hr * scale);
    lSteps.push(lh * scale);
    bSteps.push(br * scale);

    if (curH.twrrNav > hPeak) hPeak = curH.twrrNav;
    const hDd = ((hPeak - curH.twrrNav) / hPeak) * 100;
    if (hDd > hlp2026MaxDdPct) hlp2026MaxDdPct = hDd;

    if (curL.llpNav > lPeak) lPeak = curL.llpNav;
    const lDd = ((lPeak - curL.llpNav) / lPeak) * 100;
    if (lDd > llp2026MaxDdPct) llp2026MaxDdPct = lDd;
  }

  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
  const std = (a: number[]) => {
    const m = mean(a);
    return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1));
  };
  const mh = mean(hSteps);
  const ml = mean(lSteps);
  let cov = 0;
  let vh = 0;
  let vl = 0;
  for (let i = 0; i < hSteps.length; i++) {
    cov += (hSteps[i] - mh) * (lSteps[i] - ml);
    vh += (hSteps[i] - mh) ** 2;
    vl += (lSteps[i] - ml) ** 2;
  }
  const corrLlpHlp = vh > 1e-12 && vl > 1e-12 ? cov / Math.sqrt(vh * vl) : 0;

  const hlp2026VolPct = std(hSteps) * 100;
  const llp2026VolPct = std(lSteps) * 100;
  const blendedVolPct = std(bSteps) * 100;

  const rf = params.riskFreeAprPct;
  const hlp2026Sharpe = hlp2026VolPct > 0.01 ? (ytdRow.hlpCagrPct - rf) / hlp2026VolPct : 0;
  const llp2026Sharpe = llp2026VolPct > 0.01 ? (ytdRow.llpHedgedCagrPct - rf) / llp2026VolPct : 0;

  // Selected HLP benchmark APR for forward comparison
  const postFeb4Row = windows.find((w) => w.id === 'post_feb4') ?? ytdRow;
  const d90Row = windows.find((w) => w.id === 'd90') ?? ytdRow;
  const selectedHlpAprPct =
    benchmarkMode === 'ytd'
      ? ytdRow.hlpCagrPct
      : benchmarkMode === 'post_feb4'
        ? postFeb4Row.hlpCagrPct
        : benchmarkMode === 'd90'
          ? d90Row.hlpCagrPct
          : hlpSnapshot.reportedAprPct;

  const llpForwardNetAprPct = sim.yields.netBlendedAprPct;
  const forwardSpreadPp = llpForwardNetAprPct - selectedHlpAprPct;

  // Breakeven LIT Funding Rate where Hedged LLP Net APR == Selected HLP APR
  let breakevenFundingVsHlpAprPct: number | null = null;
  if (sim.liquidation.enabled && sim.capital.shortNotionalUsd > 1e-6) {
    const nonFundingNetAnnual =
      sim.yields.llpYieldAnnualUsd +
      sim.yields.stakingYieldAnnualUsd +
      sim.yields.reserveYieldAnnualUsd -
      sim.yields.annualizedFrictionUsd;
    const targetAnnualUsd = sim.capital.totalCapitalUsd * (selectedHlpAprPct / 100);
    breakevenFundingVsHlpAprPct =
      ((targetAnnualUsd - nonFundingNetAnnual) / sim.capital.shortNotionalUsd) * 100;
  }

  const curvesYtd = buildNormalizedCurve(pts2026, '2026-01-07', params, llpWeight);
  const curvesExFeb4 = buildNormalizedCurve(pts2026, '2026-02-04', params, llpWeight);

  const endBlendYtd = curvesYtd[curvesYtd.length - 1]?.blendedIdx ?? 100;
  const blendedRealizedCagr2026Pct =
    (Math.pow(endBlendYtd / 100, 365 / Math.max(1, ytdRow.days)) - 1) * 100;
  const blendedForwardAprPct = llpWeight * llpForwardNetAprPct + (1 - llpWeight) * selectedHlpAprPct;
  const blendedCapitalEfficiencyPct =
    llpWeight * sim.capital.llpCapitalEfficiencyPct + (1 - llpWeight) * 100;
  const blendedSharpe =
    blendedVolPct > 0.01 ? (blendedRealizedCagr2026Pct - rf) / blendedVolPct : 0;

  return {
    hlpSnapshot,
    selectedHlpAprPct,
    llpForwardNetAprPct,
    forwardSpreadPp,
    breakevenFundingVsHlpAprPct,
    corrLlpHlp,
    hlp2026VolPct,
    hlp2026MaxDdPct,
    hlp2026Sharpe,
    llp2026VolPct,
    llp2026MaxDdPct,
    llp2026Sharpe,
    naiveTrap,
    windows,
    curvesYtd,
    curvesExFeb4,
    blended: {
      llpWeightPct,
      hlpWeightPct: 100 - llpWeightPct,
      blendedForwardAprPct,
      blendedCapitalEfficiencyPct,
      blendedRealizedCagr2026Pct,
      blendedRealizedVolPct: blendedVolPct,
      blendedSharpe,
      instantLiquiditySharePct: llpWeight * sim.capital.llpCapitalEfficiencyPct,
    },
  };
}
