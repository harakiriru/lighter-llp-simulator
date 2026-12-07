import {
  HYPERLIQUID_FUNDAMENTALS_HISTORY,
  HYPERLIQUID_TOKEN_META,
  LIGHTER_FUNDAMENTALS_HISTORY,
  LIGHTER_TOKEN_META,
} from '../data/fundamentalsHistory';
import type { FundamentalDayBar, ProtocolTokenMetadata } from '../data/fundamentalsHistory';

export type FundamentalsTimeframe = '30d' | '90d' | '180d' | 'all';
export type FundamentalMetricKey = 'fees' | 'revenue' | 'buybacks' | 'volume' | 'tvl';
export type ValuationBasis = 'mcap' | 'fdv';
export type DivergenceRegime = 'compression' | 'aligned' | 'expansion';

export interface DivergenceDiagnosis {
  regime: DivergenceRegime;
  priceDeltaPct: number;
  fundamentalDeltaPct: number;
  gapPp: number;
}

export interface EnrichedFundamentalPoint {
  date: string;
  price: number;
  mcapUsd: number;
  fdvUsd: number;
  tvlUsd: number;
  feesUsd: number;
  fees7dAvgUsd: number;
  fees30dAvgUsd: number;
  fees30dAnnUsd: number;
  revenueUsd: number;
  rev7dAvgUsd: number;
  rev30dAvgUsd: number;
  rev30dAnnUsd: number;
  buybacksUsd: number;
  buybacks7dAvgUsd: number;
  buybacks30dAvgUsd: number;
  buybacks30dAnnUsd: number;
  perpVolumeUsd: number;
  vol7dAvgUsd: number;
  vol30dAvgUsd: number;
  vol30dSumUsd: number;

  pfMcap: number | null;
  pfFdv: number | null;
  psMcap: number | null;
  psFdv: number | null;
  mcapToTvl: number | null;
  fdvToTvl: number | null;
  buybackYieldMcapPct: number;
  buybackYieldFdvPct: number;
  takeRateBps: number;
  turnoverAnnualized: number;

  // Window-indexed (Base = 100 at start of selected window)
  priceIdx: number;
  tvlIdx: number;
  fees7dIdx: number;
  rev7dIdx: number;
  buybacks7dIdx: number;
  vol7dIdx: number;
}

export interface ProtocolFundamentalSnapshot {
  meta: ProtocolTokenMetadata;
  latestDate: string;
  latestPrice: number;
  priceChangeWindowPct: number;
  mcapUsd: number;
  fdvUsd: number;
  tvlUsd: number;
  tvlChangeWindowPct: number;
  fees30dUsd: number;
  fees30dAnnUsd: number;
  fees7dChangeWindowPct: number;
  rev30dUsd: number;
  rev30dAnnUsd: number;
  buybacks30dUsd: number;
  buybacks30dAnnUsd: number;
  buybacks7dChangeWindowPct: number;
  vol30dSeriesUsd: number;
  vol7dChangeWindowPct: number;

  pfMcap: number;
  pfFdv: number;
  psMcap: number;
  psFdv: number;
  mcapToTvl: number;
  fdvToTvl: number;
  buybackYieldMcapPct: number;
  buybackYieldFdvPct: number;
  takeRateOfficialBps: number; // Using official DefiLlama 30d Fees / Official 30d Perp Volume
  revCaptureOfFeesPct: number; // % of gross fees retained as protocol revenue
  buybackCaptureOfFeesPct: number; // % of gross fees flowing into token buybacks
  floatPct: number; // Circulating / Total supply %
  volToTvlAnnualized: number;
  oiToTvlRatio: number;

  // 98th percentile caps inside selected window to keep daily outlier bars from squashing the axis
  p98Caps: {
    feesUsd: number;
    revenueUsd: number;
    buybacksUsd: number;
    perpVolumeUsd: number;
  };

  // Pearson correlations inside selected window
  corrPriceTvl: number;
  corrPriceFees7d: number;
  corrPriceRev7d: number;
  corrPriceVol7d: number;
  corrPriceBuybacks7d: number;

  // Price vs Fundamental Divergence inside window (negative = price lagged fundamentals)
  divergenceVsFeesPp: number;
  divergenceVsTvlPp: number;
  divergenceVsVolPp: number;
  divergenceVsBuybacksPp: number;
  overallRegime: DivergenceDiagnosis;

  series: EnrichedFundamentalPoint[];
}

export interface ImpliedLitFairValue {
  valuationBasis: ValuationBasis;
  haircutPct: number;
  baseTakeRateBps: number;
  targetTakeRateBps: number;
  takeRateMultiplier: number;
  simulatedFeesAnnUsd: number;
  simulatedRevAnnUsd: number;
  simulatedBuybacksAnnUsd: number;
  byPfPrice: number;
  byPfUpsidePct: number;
  byPsPrice: number;
  byPsUpsidePct: number;
  byTvlPrice: number;
  byTvlUpsidePct: number;
  byBuybackYieldPrice: number;
  byBuybackYieldUpsidePct: number;
  medianTargetPrice: number;
  medianUpsidePct: number;
}

export interface FundamentalsComparisonReport {
  timeframe: FundamentalsTimeframe;
  valuationBasis: ValuationBasis;
  lighter: ProtocolFundamentalSnapshot;
  hyperliquid: ProtocolFundamentalSnapshot;
  relative: {
    mcapShareOfHypePct: number;
    fdvShareOfHypePct: number;
    tvlShareOfHypePct: number;
    oiShareOfHypePct: number;
    vol30dShareOfHypePct: number;
    fees30dShareOfHypePct: number;
    rev30dShareOfHypePct: number;
    buybacks30dShareOfHypePct: number;
    pfDiscountVsHypePct: number; // Negative = LIT is cheaper than HYPE
    psDiscountVsHypePct: number;
    tvlDiscountVsHypePct: number;
    pfFdvDiscountVsHypePct: number;
    psFdvDiscountVsHypePct: number;
    tvlFdvDiscountVsHypePct: number;
    takeRateRatioLitToHype: number;
  };
  impliedFairValue: ImpliedLitFairValue;
  alignedMultiplesSeries: Array<{
    date: string;
    litPfMcap: number | null;
    hypePfMcap: number | null;
    litPfFdv: number | null;
    hypePfFdv: number | null;
    litPsMcap: number | null;
    hypePsMcap: number | null;
    litPsFdv: number | null;
    hypePsFdv: number | null;
    litMcapTvl: number | null;
    hypeMcapTvl: number | null;
    litFdvTvl: number | null;
    hypeFdvTvl: number | null;
    litPriceIdx: number;
    hypePriceIdx: number;
  }>;
}

function pearsonCorr(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 5) return 0;
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < n; i++) {
    sa += a[i];
    sb += b[i];
  }
  const ma = sa / n;
  const mb = sb / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i] - ma;
    const xb = b[i] - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  if (da < 1e-12 || db < 1e-12) return 0;
  return Number((num / Math.sqrt(da * db)).toFixed(3));
}

function safeDiv(num: number, den: number, maxCap = 250): number | null {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 1e-6) return null;
  const v = num / den;
  if (!Number.isFinite(v) || v < 0) return null;
  return Number(Math.min(maxCap, v).toFixed(2));
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

export function classifyDivergence(priceDeltaPct: number, fundamentalDeltaPct: number): DivergenceDiagnosis {
  const gapPp = priceDeltaPct - fundamentalDeltaPct;
  const regime: DivergenceRegime =
    gapPp <= -20 ? 'compression' : gapPp >= 25 ? 'expansion' : 'aligned';
  return {
    regime,
    priceDeltaPct,
    fundamentalDeltaPct,
    gapPp,
  };
}

export interface MultipleSpreadStats {
  totalDays: number;
  litMean: number;
  litMedian: number;
  litMin: number;
  litMinDate: string;
  litMax: number;
  litMaxDate: string;
  hypeMean: number;
  hypeMedian: number;
  hypeMin: number;
  hypeMinDate: string;
  hypeMax: number;
  hypeMaxDate: string;
  discountNowPct: number;
  discountMeanPct: number;
  discountMedianPct: number;
  discountMinPct: number; // Deepest discount (cheapest LIT vs HYPE)
  discountMinDate: string;
  discountMaxPct: number; // Narrowest discount / highest premium
  discountMaxDate: string;
  discountPercentilePct: number; // 0 = cheapest in window, 100 = most expensive
  daysNearParity: number; // Days where discount >= -15% (and <= +15% if price, or >= -15% for multiples)
  pctTimeNearParity: number;
  daysDeepDiscount: number; // Days where discount <= -35%
  longestDeepDiscountStreakDays: number;
  ouHalfLifeDays: number | null;
}

export function computeMultipleSpreadStats(
  points: Array<{ date: string; lit: number | null; hype: number | null }>
): MultipleSpreadStats | null {
  const valid = points.filter(
    (p): p is { date: string; lit: number; hype: number } =>
      p.lit != null && p.hype != null && Number.isFinite(p.lit) && Number.isFinite(p.hype) && p.hype > 1e-6
  );
  if (valid.length === 0) return null;

  const n = valid.length;
  const lits = valid.map((p) => p.lit);
  const hypes = valid.map((p) => p.hype);
  const discs = valid.map((p) => ((p.lit / p.hype) - 1) * 100);

  const avg = (arr: number[]) => arr.reduce((s, v) => s + v, 0) / arr.length;
  const med = (arr: number[]) => percentile(arr, 0.5);

  let litMinIdx = 0;
  let litMaxIdx = 0;
  let hypeMinIdx = 0;
  let hypeMaxIdx = 0;
  let discMinIdx = 0;
  let discMaxIdx = 0;
  for (let i = 1; i < n; i++) {
    if (lits[i] < lits[litMinIdx]) litMinIdx = i;
    if (lits[i] > lits[litMaxIdx]) litMaxIdx = i;
    if (hypes[i] < hypes[hypeMinIdx]) hypeMinIdx = i;
    if (hypes[i] > hypes[hypeMaxIdx]) hypeMaxIdx = i;
    if (discs[i] < discs[discMinIdx]) discMinIdx = i;
    if (discs[i] > discs[discMaxIdx]) discMaxIdx = i;
  }

  const discountNowPct = discs[n - 1];
  const cheaperOrEqual = discs.filter((d) => d <= discountNowPct).length;
  const discountPercentilePct = (cheaperOrEqual / n) * 100;

  let daysNearParity = 0;
  let daysDeepDiscount = 0;
  let longestDeepDiscountStreakDays = 0;
  let curStreak = 0;

  for (const d of discs) {
    if (d >= -15) daysNearParity++;
    if (d <= -35) {
      daysDeepDiscount++;
      curStreak++;
      if (curStreak > longestDeepDiscountStreakDays) {
        longestDeepDiscountStreakDays = curStreak;
      }
    } else {
      curStreak = 0;
    }
  }

  // Ornstein-Uhlenbeck mean-reversion half-life on discount series
  let ouHalfLifeDays: number | null = null;
  if (n >= 15) {
    const x = discs.slice(0, -1);
    const dx = discs.slice(1).map((v, i) => v - x[i]);
    const mx = avg(x);
    const mdx = avg(dx);
    let num = 0;
    let den = 0;
    for (let i = 0; i < x.length; i++) {
      num += (x[i] - mx) * (dx[i] - mdx);
      den += (x[i] - mx) ** 2;
    }
    if (den > 1e-9) {
      const b = num / den;
      if (b < -1e-4 && 1 + b > 0) {
        const hl = -Math.log(2) / Math.log(1 + b);
        if (Number.isFinite(hl) && hl > 0 && hl < 1000) {
          ouHalfLifeDays = Number(hl.toFixed(1));
        }
      }
    }
  }

  return {
    totalDays: n,
    litMean: avg(lits),
    litMedian: med(lits),
    litMin: lits[litMinIdx],
    litMinDate: valid[litMinIdx].date,
    litMax: lits[litMaxIdx],
    litMaxDate: valid[litMaxIdx].date,
    hypeMean: avg(hypes),
    hypeMedian: med(hypes),
    hypeMin: hypes[hypeMinIdx],
    hypeMinDate: valid[hypeMinIdx].date,
    hypeMax: hypes[hypeMaxIdx],
    hypeMaxDate: valid[hypeMaxIdx].date,
    discountNowPct,
    discountMeanPct: avg(discs),
    discountMedianPct: med(discs),
    discountMinPct: discs[discMinIdx],
    discountMinDate: valid[discMinIdx].date,
    discountMaxPct: discs[discMaxIdx],
    discountMaxDate: valid[discMaxIdx].date,
    discountPercentilePct,
    daysNearParity,
    pctTimeNearParity: (daysNearParity / n) * 100,
    daysDeepDiscount,
    longestDeepDiscountStreakDays,
    ouHalfLifeDays,
  };
}

export function analyzeProtocolFundamentals(
  history: FundamentalDayBar[],
  meta: ProtocolTokenMetadata,
  timeframe: FundamentalsTimeframe,
  liveOverride?: { date?: string; price?: number; tvlUsd?: number }
): ProtocolFundamentalSnapshot {
  const full: Array<
    Omit<EnrichedFundamentalPoint, 'priceIdx' | 'tvlIdx' | 'fees7dIdx' | 'rev7dIdx' | 'buybacks7dIdx' | 'vol7dIdx'>
  > = [];

  for (let i = 0; i < history.length; i++) {
    const bar = history[i];
    const w7Start = Math.max(0, i - 6);
    const w7Len = i - w7Start + 1;
    let f7 = 0;
    let r7 = 0;
    let b7 = 0;
    let v7 = 0;
    for (let j = w7Start; j <= i; j++) {
      f7 += history[j].feesUsd;
      r7 += history[j].revenueUsd;
      b7 += history[j].buybacksUsd;
      v7 += history[j].perpVolumeUsd;
    }

    const w30Start = Math.max(0, i - 29);
    const w30Len = i - w30Start + 1;
    let f30 = 0;
    let r30 = 0;
    let b30 = 0;
    let v30 = 0;
    for (let j = w30Start; j <= i; j++) {
      f30 += history[j].feesUsd;
      r30 += history[j].revenueUsd;
      b30 += history[j].buybacksUsd;
      v30 += history[j].perpVolumeUsd;
    }

    const annFactor = 365 / w30Len;
    const fees30dAnnUsd = f30 * annFactor;
    const rev30dAnnUsd = r30 * annFactor;
    const buybacks30dAnnUsd = b30 * annFactor;
    const mcapUsd = bar.price * meta.circulatingSupply;
    const fdvUsd = bar.price * meta.totalSupply;

    full.push({
      date: bar.date,
      price: bar.price,
      mcapUsd,
      fdvUsd,
      tvlUsd: bar.tvlUsd,
      feesUsd: bar.feesUsd,
      fees7dAvgUsd: f7 / w7Len,
      fees30dAvgUsd: f30 / w30Len,
      fees30dAnnUsd,
      revenueUsd: bar.revenueUsd,
      rev7dAvgUsd: r7 / w7Len,
      rev30dAvgUsd: r30 / w30Len,
      rev30dAnnUsd,
      buybacksUsd: bar.buybacksUsd,
      buybacks7dAvgUsd: b7 / w7Len,
      buybacks30dAvgUsd: b30 / w30Len,
      buybacks30dAnnUsd,
      perpVolumeUsd: bar.perpVolumeUsd,
      vol7dAvgUsd: v7 / w7Len,
      vol30dAvgUsd: v30 / w30Len,
      vol30dSumUsd: v30,
      pfMcap: safeDiv(mcapUsd, fees30dAnnUsd),
      pfFdv: safeDiv(fdvUsd, fees30dAnnUsd, 500),
      psMcap: safeDiv(mcapUsd, rev30dAnnUsd),
      psFdv: safeDiv(fdvUsd, rev30dAnnUsd, 500),
      mcapToTvl: safeDiv(mcapUsd, bar.tvlUsd, 50),
      fdvToTvl: safeDiv(fdvUsd, bar.tvlUsd, 100),
      buybackYieldMcapPct: mcapUsd > 0 ? Number(((buybacks30dAnnUsd / mcapUsd) * 100).toFixed(2)) : 0,
      buybackYieldFdvPct: fdvUsd > 0 ? Number(((buybacks30dAnnUsd / fdvUsd) * 100).toFixed(2)) : 0,
      takeRateBps: v30 > 0 ? Number(((f30 / v30) * 10_000).toFixed(2)) : 0,
      turnoverAnnualized: bar.tvlUsd > 0 ? Number(((v30 * annFactor) / bar.tvlUsd).toFixed(1)) : 0,
    });
  }

  // Apply live intraday price & TVL tick without diluting completed 30-day fee/revenue sums!
  if (full.length > 0 && liveOverride && (liveOverride.price || liveOverride.tvlUsd)) {
    const prev = full[full.length - 1];
    const livePx =
      liveOverride.price && Number.isFinite(liveOverride.price) && liveOverride.price > 0
        ? liveOverride.price
        : prev.price;
    const liveTvl =
      liveOverride.tvlUsd && Number.isFinite(liveOverride.tvlUsd) && liveOverride.tvlUsd > 0
        ? liveOverride.tvlUsd
        : prev.tvlUsd;
    const liveMcap = livePx * meta.circulatingSupply;
    const liveFdv = livePx * meta.totalSupply;
    const livePoint = {
      ...prev,
      date: liveOverride.date && liveOverride.date > prev.date ? liveOverride.date : prev.date,
      price: livePx,
      mcapUsd: liveMcap,
      fdvUsd: liveFdv,
      tvlUsd: liveTvl,
      pfMcap: safeDiv(liveMcap, prev.fees30dAnnUsd),
      pfFdv: safeDiv(liveFdv, prev.fees30dAnnUsd, 500),
      psMcap: safeDiv(liveMcap, prev.rev30dAnnUsd),
      psFdv: safeDiv(liveFdv, prev.rev30dAnnUsd, 500),
      mcapToTvl: safeDiv(liveMcap, liveTvl, 50),
      fdvToTvl: safeDiv(liveFdv, liveTvl, 100),
      buybackYieldMcapPct:
        liveMcap > 0 ? Number(((prev.buybacks30dAnnUsd / liveMcap) * 100).toFixed(2)) : 0,
      buybackYieldFdvPct:
        liveFdv > 0 ? Number(((prev.buybacks30dAnnUsd / liveFdv) * 100).toFixed(2)) : 0,
    };
    if (liveOverride.date && liveOverride.date > prev.date) {
      full.push(livePoint);
    } else {
      full[full.length - 1] = livePoint;
    }
  }

  const sliceDays =
    timeframe === '30d' ? 30 : timeframe === '90d' ? 90 : timeframe === '180d' ? 180 : full.length;
  const sliced = full.slice(Math.max(0, full.length - sliceDays));

  const base = sliced[0];
  const basePrice = Math.max(1e-6, base.price);
  const baseTvl = Math.max(1, base.tvlUsd);
  const baseFees7 = Math.max(1, base.fees7dAvgUsd);
  const baseRev7 = Math.max(1, base.rev7dAvgUsd);
  const baseBuybacks7 = Math.max(1, base.buybacks7dAvgUsd);
  const baseVol7 = Math.max(1, base.vol7dAvgUsd);

  const series: EnrichedFundamentalPoint[] = sliced.map((pt) => ({
    ...pt,
    priceIdx: Number(((pt.price / basePrice) * 100).toFixed(2)),
    tvlIdx: Number(((pt.tvlUsd / baseTvl) * 100).toFixed(2)),
    fees7dIdx: Number(((pt.fees7dAvgUsd / baseFees7) * 100).toFixed(2)),
    rev7dIdx: Number(((pt.rev7dAvgUsd / baseRev7) * 100).toFixed(2)),
    buybacks7dIdx: Number(((pt.buybacks7dAvgUsd / baseBuybacks7) * 100).toFixed(2)),
    vol7dIdx: Number(((pt.vol7dAvgUsd / baseVol7) * 100).toFixed(2)),
  }));

  const first = series[0];
  const last = series[series.length - 1];

  // Exact last 30 completed days sums
  const last30 = history.slice(-30);
  const fees30dUsd = last30.reduce((s, b) => s + b.feesUsd, 0);
  const rev30dUsd = last30.reduce((s, b) => s + b.revenueUsd, 0);
  const buybacks30dUsd = last30.reduce((s, b) => s + b.buybacksUsd, 0);
  const vol30dSeriesUsd = last30.reduce((s, b) => s + b.perpVolumeUsd, 0);

  const annMult = 365 / Math.max(1, last30.length);
  const fees30dAnnUsd = fees30dUsd * annMult;
  const rev30dAnnUsd = rev30dUsd * annMult;
  const buybacks30dAnnUsd = buybacks30dUsd * annMult;

  const pfMcap = fees30dAnnUsd > 0 ? last.mcapUsd / fees30dAnnUsd : 0;
  const pfFdv = fees30dAnnUsd > 0 ? last.fdvUsd / fees30dAnnUsd : 0;
  const psMcap = rev30dAnnUsd > 0 ? last.mcapUsd / rev30dAnnUsd : 0;
  const psFdv = rev30dAnnUsd > 0 ? last.fdvUsd / rev30dAnnUsd : 0;
  const mcapToTvl = last.tvlUsd > 0 ? last.mcapUsd / last.tvlUsd : 0;
  const fdvToTvl = last.tvlUsd > 0 ? last.fdvUsd / last.tvlUsd : 0;
  const buybackYieldMcapPct = last.mcapUsd > 0 ? (buybacks30dAnnUsd / last.mcapUsd) * 100 : 0;
  const buybackYieldFdvPct = last.fdvUsd > 0 ? (buybacks30dAnnUsd / last.fdvUsd) * 100 : 0;
  const takeRateOfficialBps =
    meta.defiLlamaPerpVol30dUsd > 0 ? (fees30dUsd / meta.defiLlamaPerpVol30dUsd) * 10_000 : 0;
  const revCaptureOfFeesPct = fees30dUsd > 0 ? (rev30dUsd / fees30dUsd) * 100 : 0;
  const buybackCaptureOfFeesPct = fees30dUsd > 0 ? (buybacks30dUsd / fees30dUsd) * 100 : 0;
  const floatPct = meta.totalSupply > 0 ? (meta.circulatingSupply / meta.totalSupply) * 100 : 100;
  const volToTvlAnnualized =
    last.tvlUsd > 0 ? (meta.defiLlamaPerpVol30dUsd * (365 / 30)) / last.tvlUsd : 0;
  const oiToTvlRatio = last.tvlUsd > 0 ? meta.openInterestUsd / last.tvlUsd : 0;

  const priceChangeWindowPct = ((last.price - first.price) / Math.max(1e-6, first.price)) * 100;
  const tvlChangeWindowPct = ((last.tvlUsd - first.tvlUsd) / Math.max(1, first.tvlUsd)) * 100;
  const fees7dChangeWindowPct =
    ((last.fees7dAvgUsd - first.fees7dAvgUsd) / Math.max(1, first.fees7dAvgUsd)) * 100;
  const buybacks7dChangeWindowPct =
    ((last.buybacks7dAvgUsd - first.buybacks7dAvgUsd) / Math.max(1, first.buybacks7dAvgUsd)) * 100;
  const vol7dChangeWindowPct =
    ((last.vol7dAvgUsd - first.vol7dAvgUsd) / Math.max(1, first.vol7dAvgUsd)) * 100;

  const p98Caps = {
    feesUsd: Math.max(percentile(series.map((s) => s.feesUsd), 0.98) * 1.15, 1),
    revenueUsd: Math.max(percentile(series.map((s) => s.revenueUsd), 0.98) * 1.15, 1),
    buybacksUsd: Math.max(percentile(series.map((s) => s.buybacksUsd), 0.98) * 1.15, 1),
    perpVolumeUsd: Math.max(percentile(series.map((s) => s.perpVolumeUsd), 0.98) * 1.15, 1),
  };

  const compositeFundamentalDeltaPct = fees7dChangeWindowPct * 0.6 + vol7dChangeWindowPct * 0.4;
  const overallRegime = classifyDivergence(priceChangeWindowPct, compositeFundamentalDeltaPct);

  const prices = series.map((s) => s.price);
  const corrPriceTvl = pearsonCorr(prices, series.map((s) => s.tvlUsd));
  const corrPriceFees7d = pearsonCorr(prices, series.map((s) => s.fees7dAvgUsd));
  const corrPriceRev7d = pearsonCorr(prices, series.map((s) => s.rev7dAvgUsd));
  const corrPriceVol7d = pearsonCorr(prices, series.map((s) => s.vol7dAvgUsd));
  const corrPriceBuybacks7d = pearsonCorr(prices, series.map((s) => s.buybacks7dAvgUsd));

  return {
    meta,
    latestDate: last.date,
    latestPrice: last.price,
    priceChangeWindowPct,
    mcapUsd: last.mcapUsd,
    fdvUsd: last.fdvUsd,
    tvlUsd: last.tvlUsd,
    tvlChangeWindowPct,
    fees30dUsd,
    fees30dAnnUsd,
    fees7dChangeWindowPct,
    rev30dUsd,
    rev30dAnnUsd,
    buybacks30dUsd,
    buybacks30dAnnUsd,
    buybacks7dChangeWindowPct,
    vol30dSeriesUsd,
    vol7dChangeWindowPct,
    pfMcap,
    pfFdv,
    psMcap,
    psFdv,
    mcapToTvl,
    fdvToTvl,
    buybackYieldMcapPct,
    buybackYieldFdvPct,
    takeRateOfficialBps,
    revCaptureOfFeesPct,
    buybackCaptureOfFeesPct,
    floatPct,
    volToTvlAnnualized,
    oiToTvlRatio,
    p98Caps,
    corrPriceTvl,
    corrPriceFees7d,
    corrPriceRev7d,
    corrPriceVol7d,
    corrPriceBuybacks7d,
    divergenceVsFeesPp: priceChangeWindowPct - fees7dChangeWindowPct,
    divergenceVsTvlPp: priceChangeWindowPct - tvlChangeWindowPct,
    divergenceVsVolPp: priceChangeWindowPct - vol7dChangeWindowPct,
    divergenceVsBuybacksPp: priceChangeWindowPct - buybacks7dChangeWindowPct,
    overallRegime,
    series,
  };
}

export function buildFundamentalsComparison(
  lighterHistory: FundamentalDayBar[] = LIGHTER_FUNDAMENTALS_HISTORY,
  hyperliquidHistory: FundamentalDayBar[] = HYPERLIQUID_FUNDAMENTALS_HISTORY,
  options?: {
    timeframe?: FundamentalsTimeframe;
    valuationHaircutPct?: number;
    valuationBasis?: ValuationBasis;
    targetTakeRateBps?: number;
    liveTick?: {
      date?: string;
      litPrice?: number;
      hypePrice?: number;
      litTvlUsd?: number;
      hypeTvlUsd?: number;
    };
  }
): FundamentalsComparisonReport {
  const timeframe = options?.timeframe ?? 'all';
  const valuationBasis = options?.valuationBasis ?? 'mcap';
  const haircutPct = Math.min(80, Math.max(0, options?.valuationHaircutPct ?? 0));
  const multFactor = 1 - haircutPct / 100;

  const lighter = analyzeProtocolFundamentals(
    lighterHistory,
    LIGHTER_TOKEN_META,
    timeframe,
    options?.liveTick
      ? {
          date: options.liveTick.date,
          price: options.liveTick.litPrice,
          tvlUsd: options.liveTick.litTvlUsd,
        }
      : undefined
  );
  const hyperliquid = analyzeProtocolFundamentals(
    hyperliquidHistory,
    HYPERLIQUID_TOKEN_META,
    timeframe,
    options?.liveTick
      ? {
          date: options.liveTick.date,
          price: options.liveTick.hypePrice,
          tvlUsd: options.liveTick.hypeTvlUsd,
        }
      : undefined
  );

  const relative = {
    mcapShareOfHypePct: (lighter.mcapUsd / Math.max(1, hyperliquid.mcapUsd)) * 100,
    fdvShareOfHypePct: (lighter.fdvUsd / Math.max(1, hyperliquid.fdvUsd)) * 100,
    tvlShareOfHypePct: (lighter.tvlUsd / Math.max(1, hyperliquid.tvlUsd)) * 100,
    oiShareOfHypePct:
      (lighter.meta.openInterestUsd / Math.max(1, hyperliquid.meta.openInterestUsd)) * 100,
    vol30dShareOfHypePct:
      (lighter.meta.defiLlamaPerpVol30dUsd /
        Math.max(1, hyperliquid.meta.defiLlamaPerpVol30dUsd)) *
      100,
    fees30dShareOfHypePct: (lighter.fees30dUsd / Math.max(1, hyperliquid.fees30dUsd)) * 100,
    rev30dShareOfHypePct: (lighter.rev30dUsd / Math.max(1, hyperliquid.rev30dUsd)) * 100,
    buybacks30dShareOfHypePct:
      (lighter.buybacks30dUsd / Math.max(1, hyperliquid.buybacks30dUsd)) * 100,
    pfDiscountVsHypePct:
      hyperliquid.pfMcap > 0 ? (lighter.pfMcap / hyperliquid.pfMcap - 1) * 100 : 0,
    psDiscountVsHypePct:
      hyperliquid.psMcap > 0 ? (lighter.psMcap / hyperliquid.psMcap - 1) * 100 : 0,
    tvlDiscountVsHypePct:
      hyperliquid.mcapToTvl > 0 ? (lighter.mcapToTvl / hyperliquid.mcapToTvl - 1) * 100 : 0,
    pfFdvDiscountVsHypePct:
      hyperliquid.pfFdv > 0 ? (lighter.pfFdv / hyperliquid.pfFdv - 1) * 100 : 0,
    psFdvDiscountVsHypePct:
      hyperliquid.psFdv > 0 ? (lighter.psFdv / hyperliquid.psFdv - 1) * 100 : 0,
    tvlFdvDiscountVsHypePct:
      hyperliquid.fdvToTvl > 0 ? (lighter.fdvToTvl / hyperliquid.fdvToTvl - 1) * 100 : 0,
    takeRateRatioLitToHype:
      hyperliquid.takeRateOfficialBps > 0
        ? lighter.takeRateOfficialBps / hyperliquid.takeRateOfficialBps
        : 0,
  };

  // 2-Factor Implied LIT Fair Value: (1) Take-Rate Monetization Lever + (2) Multiple Haircut vs HYPE
  const baseTakeRateBps = lighter.takeRateOfficialBps;
  const targetTakeRateBps = Math.max(0.2, options?.targetTakeRateBps ?? baseTakeRateBps);
  const takeRateMultiplier = targetTakeRateBps / Math.max(0.01, baseTakeRateBps);

  const simulatedFeesAnnUsd = lighter.fees30dAnnUsd * takeRateMultiplier;
  const simulatedRevAnnUsd = lighter.rev30dAnnUsd * takeRateMultiplier;
  const simulatedBuybacksAnnUsd = lighter.buybacks30dAnnUsd * takeRateMultiplier;

  const supplyDenom =
    valuationBasis === 'fdv' ? lighter.meta.totalSupply : lighter.meta.circulatingSupply;
  const hypePfRef = valuationBasis === 'fdv' ? hyperliquid.pfFdv : hyperliquid.pfMcap;
  const hypePsRef = valuationBasis === 'fdv' ? hyperliquid.psFdv : hyperliquid.psMcap;
  const hypeTvlRef = valuationBasis === 'fdv' ? hyperliquid.fdvToTvl : hyperliquid.mcapToTvl;
  const hypeBuybackYieldRef =
    valuationBasis === 'fdv' ? hyperliquid.buybackYieldFdvPct : hyperliquid.buybackYieldMcapPct;

  const byPfPrice = (simulatedFeesAnnUsd * hypePfRef * multFactor) / supplyDenom;
  const byPsPrice = (simulatedRevAnnUsd * hypePsRef * multFactor) / supplyDenom;
  const byTvlPrice = (lighter.tvlUsd * hypeTvlRef * multFactor) / supplyDenom;
  const targetBuybackYield =
    hypeBuybackYieldRef > 0 ? hypeBuybackYieldRef / Math.max(0.2, multFactor) : 10;
  const byBuybackYieldPrice = simulatedBuybacksAnnUsd / (targetBuybackYield / 100) / supplyDenom;

  const sortedTargets = [byPfPrice, byPsPrice, byTvlPrice, byBuybackYieldPrice].sort((a, b) => a - b);
  const medianTargetPrice = (sortedTargets[1] + sortedTargets[2]) / 2;

  const upside = (target: number) => ((target - lighter.latestPrice) / lighter.latestPrice) * 100;
  const impliedFairValue: ImpliedLitFairValue = {
    valuationBasis,
    haircutPct,
    baseTakeRateBps,
    targetTakeRateBps,
    takeRateMultiplier,
    simulatedFeesAnnUsd,
    simulatedRevAnnUsd,
    simulatedBuybacksAnnUsd,
    byPfPrice,
    byPfUpsidePct: upside(byPfPrice),
    byPsPrice,
    byPsUpsidePct: upside(byPsPrice),
    byTvlPrice,
    byTvlUpsidePct: upside(byTvlPrice),
    byBuybackYieldPrice,
    byBuybackYieldUpsidePct: upside(byBuybackYieldPrice),
    medianTargetPrice,
    medianUpsidePct: upside(medianTargetPrice),
  };

  // Align multiples series by date
  const hypeByDate = new Map(hyperliquid.series.map((s) => [s.date, s]));
  const alignedMultiplesSeries = lighter.series
    .filter((l) => hypeByDate.has(l.date))
    .map((l) => {
      const h = hypeByDate.get(l.date)!;
      return {
        date: l.date,
        litPfMcap: l.pfMcap,
        hypePfMcap: h.pfMcap,
        litPfFdv: l.pfFdv,
        hypePfFdv: h.pfFdv,
        litPsMcap: l.psMcap,
        hypePsMcap: h.psMcap,
        litPsFdv: l.psFdv,
        hypePsFdv: h.psFdv,
        litMcapTvl: l.mcapToTvl,
        hypeMcapTvl: h.mcapToTvl,
        litFdvTvl: l.fdvToTvl,
        hypeFdvTvl: h.fdvToTvl,
        litPriceIdx: l.priceIdx,
        hypePriceIdx: h.priceIdx,
      };
    });

  return {
    timeframe,
    valuationBasis,
    lighter,
    hyperliquid,
    relative,
    impliedFairValue,
    alignedMultiplesSeries,
  };
}

// ============================================================================
// Pair-Trade Beta & Position Sizing Engine (Long LIT / Short HYPE)
// ============================================================================

export type PairLookback = '30d' | '60d' | '90d' | '180d' | 'all';
export type PairSizingMode =
  | 'vol_parity'
  | 'downside_beta'
  | 'ols_beta'
  | 'dollar_neutral'
  | 'custom';

export interface PairBetaConfig {
  lookback: PairLookback;
  sizingMode: PairSizingMode;
  customHedgeRatio: number;
  totalMarginUsd: number;
  grossLeverage: number;
  litFundingAprPct: number; // Negative = shorts pay longs (Long LIT earns!)
  hypeFundingAprPct: number; // Positive = longs pay shorts (Short HYPE earns!)
}

export interface PairSizingOptionRow {
  mode: Exclude<PairSizingMode, 'custom'>;
  hedgeRatio: number; // $ Short HYPE per $1 Long LIT
  longLitPct: number;
  shortHypePct: number;
  longLitUsd: number;
  shortHypeUsd: number;
  longLitQty: number;
  shortHypeQty: number;
  netExposureUsd: number;
  netExposurePctOfGross: number;
  spreadAnnVolPct: number;
  varianceReductionPct: number;
  netCarryUsdYr: number;
  netCarryAprOnMarginPct: number;
  windowBacktestRoiPct: number;
  windowMaxDdPct: number;
}

export interface PairStressRow {
  id: string;
  litMovePct: number;
  hypeMovePct: number;
  days: number;
  longLegPnlUsd: number;
  shortLegPnlUsd: number;
  fundingPnlUsd: number;
  totalPnlUsd: number;
  roiOnMarginPct: number;
}

export interface PairBetaAnalysis {
  config: PairBetaConfig;
  daysUsed: number;
  latestDate: string;
  litPrice: number;
  hypePrice: number;
  currentRatio: number; // LIT / HYPE
  ratioMean: number;
  ratioZScore: number;

  // Empirical Risk Stats in Lookback Window
  annVolLitPct: number;
  annVolHypePct: number;
  volRatio: number; // sigma_LIT / sigma_HYPE
  olsBeta: number; // Cov(r_LIT, r_HYPE) / Var(r_HYPE)
  downsideBeta: number; // OLS beta restricted to days where r_HYPE < 0
  returnCorr: number;
  rSquaredPct: number;
  idiosyncraticRiskPct: number; // 100 - R^2

  // Active Selected Ticket
  activeHedgeRatio: number;
  grossNotionalUsd: number;
  longLitUsd: number;
  shortHypeUsd: number;
  longLitQty: number;
  shortHypeQty: number;
  longMarginUsd: number;
  shortMarginUsd: number;
  netExposureUsd: number;
  netExposurePctOfGross: number;
  longLitLiqPrice: number | null; // Isolated leg liq estimate (~10% MMR)
  shortHypeLiqPrice: number;
  spreadAnnVolPct: number;
  dailyVar95Usd: number;
  varianceReductionPct: number;

  // Carry Breakdown
  litCarryUsdYr: number;
  hypeCarryUsdYr: number;
  netCarryUsdYr: number;
  netCarryAprOnMarginPct: number;
  netCarryDailyUsd: number;

  // All 4 Standard Modes Comparison
  modeComparison: PairSizingOptionRow[];

  // Stress Scenarios
  stressScenarios: PairStressRow[];

  // Rolling 30d Beta & Pair Backtest Curve inside Lookback Window
  rollingSeries: Array<{
    date: string;
    ratio: number;
    rolling30dBeta: number | null;
    rolling30dVolRatio: number | null;
    rolling30dCorr: number | null;
    selectedPairRoiPct: number;
    dollarNeutralRoiPct: number;
    unhedgedLitRoiPct: number;
  }>;
}

export const DEFAULT_PAIR_BETA_CONFIG: PairBetaConfig = {
  lookback: '90d',
  sizingMode: 'vol_parity',
  customHedgeRatio: 1.0,
  totalMarginUsd: 10_000,
  grossLeverage: 2.0,
  litFundingAprPct: -35.92,
  hypeFundingAprPct: 10.95,
};

function computeWindowReturnStats(rets: Array<{ rLit: number; rHype: number }>) {
  const n = rets.length;
  if (n < 3) {
    return {
      stdL: 0.05,
      stdH: 0.04,
      volRatio: 1.25,
      olsBeta: 0.8,
      downsideBeta: 1.0,
      corr: 0.4,
    };
  }
  const meanL = rets.reduce((s, r) => s + r.rLit, 0) / n;
  const meanH = rets.reduce((s, r) => s + r.rHype, 0) / n;
  let cov = 0;
  let varL = 0;
  let varH = 0;
  for (const r of rets) {
    const dl = r.rLit - meanL;
    const dh = r.rHype - meanH;
    cov += dl * dh;
    varL += dl * dl;
    varH += dh * dh;
  }
  cov /= n - 1;
  varL /= n - 1;
  varH /= n - 1;
  const stdL = Math.sqrt(Math.max(1e-12, varL));
  const stdH = Math.sqrt(Math.max(1e-12, varH));
  const olsBeta = varH > 1e-12 ? cov / varH : 1;
  const corr = cov / (stdL * stdH);
  const volRatio = stdL / stdH;

  const down = rets.filter((r) => r.rHype < 0);
  let downsideBeta = olsBeta;
  if (down.length >= 5) {
    const mLd = down.reduce((s, r) => s + r.rLit, 0) / down.length;
    const mHd = down.reduce((s, r) => s + r.rHype, 0) / down.length;
    let covD = 0;
    let varHd = 0;
    for (const r of down) {
      covD += (r.rLit - mLd) * (r.rHype - mHd);
      varHd += (r.rHype - mHd) ** 2;
    }
    if (varHd > 1e-12) {
      downsideBeta = Math.max(0.1, covD / varHd);
    }
  }

  return { stdL, stdH, volRatio, olsBeta: Math.max(0.1, olsBeta), downsideBeta, corr };
}

function simulatePairMetricsForRatio(
  hedgeRatio: number,
  rets: Array<{ rLit: number; rHype: number }>,
  litPrice: number,
  hypePrice: number,
  config: PairBetaConfig,
  unhedgedLitAnnVolPct: number
) {
  const grossNotionalUsd = config.totalMarginUsd * config.grossLeverage;
  const wLit = 1 / (1 + hedgeRatio);
  const wHype = hedgeRatio / (1 + hedgeRatio);
  const longLitUsd = grossNotionalUsd * wLit;
  const shortHypeUsd = grossNotionalUsd * wHype;
  const longLitQty = longLitUsd / Math.max(1e-6, litPrice);
  const shortHypeQty = shortHypeUsd / Math.max(1e-6, hypePrice);
  const netExposureUsd = longLitUsd - shortHypeUsd;
  const netExposurePctOfGross = (netExposureUsd / Math.max(1, grossNotionalUsd)) * 100;

  // Daily portfolio return on GROSS notional (and on MARGIN)
  const dailyGrossRets = rets.map((r) => wLit * r.rLit - wHype * r.rHype);
  const meanP = dailyGrossRets.reduce((s, x) => s + x, 0) / Math.max(1, dailyGrossRets.length);
  const varP =
    dailyGrossRets.reduce((s, x) => s + (x - meanP) ** 2, 0) /
    Math.max(1, dailyGrossRets.length - 1);
  // Normalize spread vol to 1x gross (or report annualized vol on gross notional vs unhedged LIT)
  // Using wLit-normalized unit return (r_LIT - h * r_HYPE) vs unhedged r_LIT gives exact variance reduction of the hedged long!
  const hedgedUnitRets = rets.map((r) => r.rLit - hedgeRatio * r.rHype);
  const meanU = hedgedUnitRets.reduce((s, x) => s + x, 0) / Math.max(1, hedgedUnitRets.length);
  const varU =
    hedgedUnitRets.reduce((s, x) => s + (x - meanU) ** 2, 0) /
    Math.max(1, hedgedUnitRets.length - 1);
  const spreadAnnVolOnGrossPct = Math.sqrt(Math.max(0, varP)) * Math.sqrt(365) * 100;
  const spreadAnnVolOnMarginPct = spreadAnnVolOnGrossPct * config.grossLeverage;
  const hedgedUnitAnnVolPct = Math.sqrt(Math.max(0, varU)) * Math.sqrt(365) * 100;
  const varianceReductionPct =
    unhedgedLitAnnVolPct > 0
      ? (1 - (hedgedUnitAnnVolPct / unhedgedLitAnnVolPct) ** 2) * 100
      : 0;

  // Carry: Long LIT earns when LIT funding < 0; Short HYPE earns when HYPE funding > 0
  const litCarryUsdYr = longLitUsd * (-config.litFundingAprPct / 100);
  const hypeCarryUsdYr = shortHypeUsd * (config.hypeFundingAprPct / 100);
  const netCarryUsdYr = litCarryUsdYr + hypeCarryUsdYr;
  const netCarryAprOnMarginPct = (netCarryUsdYr / Math.max(1, config.totalMarginUsd)) * 100;

  // Historical static-weight mark-to-market backtest inside lookback window (price PnL only, conservative!)
  let equity = config.totalMarginUsd;
  let peak = equity;
  let maxDdPct = 0;
  const equityRoiSeries: number[] = [0];
  let curLongUsd = longLitUsd;
  let curShortUsd = shortHypeUsd;
  for (const r of rets) {
    const dayPnl = curLongUsd * r.rLit - curShortUsd * r.rHype;
    curLongUsd = Math.max(0, curLongUsd * (1 + r.rLit));
    curShortUsd = Math.max(0, curShortUsd * (1 + r.rHype));
    equity += dayPnl;
    if (equity > peak) peak = equity;
    const dd = peak > 0 ? ((equity - peak) / peak) * 100 : 0;
    if (dd < maxDdPct) maxDdPct = dd;
    equityRoiSeries.push(((equity - config.totalMarginUsd) / config.totalMarginUsd) * 100);
  }
  const windowBacktestRoiPct = equityRoiSeries[equityRoiSeries.length - 1] ?? 0;

  return {
    grossNotionalUsd,
    wLit,
    wHype,
    longLitUsd,
    shortHypeUsd,
    longLitQty,
    shortHypeQty,
    netExposureUsd,
    netExposurePctOfGross,
    spreadAnnVolOnGrossPct,
    spreadAnnVolOnMarginPct,
    varianceReductionPct,
    litCarryUsdYr,
    hypeCarryUsdYr,
    netCarryUsdYr,
    netCarryAprOnMarginPct,
    windowBacktestRoiPct,
    windowMaxDdPct: maxDdPct,
    equityRoiSeries,
  };
}

export function buildPairBetaAnalysis(
  lighterHistory: FundamentalDayBar[] = LIGHTER_FUNDAMENTALS_HISTORY,
  hyperliquidHistory: FundamentalDayBar[] = HYPERLIQUID_FUNDAMENTALS_HISTORY,
  partialConfig?: Partial<PairBetaConfig>,
  liveTick?: { date?: string; litPrice?: number; hypePrice?: number }
): PairBetaAnalysis {
  const config: PairBetaConfig = {
    ...DEFAULT_PAIR_BETA_CONFIG,
    ...partialConfig,
    totalMarginUsd: Math.max(100, partialConfig?.totalMarginUsd ?? DEFAULT_PAIR_BETA_CONFIG.totalMarginUsd),
    grossLeverage: Math.min(5, Math.max(1, partialConfig?.grossLeverage ?? DEFAULT_PAIR_BETA_CONFIG.grossLeverage)),
    customHedgeRatio: Math.min(3, Math.max(0.2, partialConfig?.customHedgeRatio ?? DEFAULT_PAIR_BETA_CONFIG.customHedgeRatio)),
  };

  const hypeByDate = new Map(hyperliquidHistory.map((d) => [d.date, d]));
  const aligned = lighterHistory
    .filter((l) => hypeByDate.has(l.date))
    .map((l) => ({
      date: l.date,
      lit: l.price,
      hype: hypeByDate.get(l.date)!.price,
      ratio: l.price / Math.max(1e-6, hypeByDate.get(l.date)!.price),
    }));

  if (aligned.length > 0 && liveTick && (liveTick.litPrice || liveTick.hypePrice)) {
    const prev = aligned[aligned.length - 1];
    const lit = liveTick.litPrice && liveTick.litPrice > 0 ? liveTick.litPrice : prev.lit;
    const hype = liveTick.hypePrice && liveTick.hypePrice > 0 ? liveTick.hypePrice : prev.hype;
    const liveRow = {
      date: liveTick.date && liveTick.date > prev.date ? liveTick.date : prev.date,
      lit,
      hype,
      ratio: lit / Math.max(1e-6, hype),
    };
    if (liveTick.date && liveTick.date > prev.date) {
      aligned.push(liveRow);
    } else {
      aligned[aligned.length - 1] = liveRow;
    }
  }

  const fullRets: Array<{ date: string; rLit: number; rHype: number; ratio: number }> = [];
  for (let i = 1; i < aligned.length; i++) {
    fullRets.push({
      date: aligned[i].date,
      rLit: aligned[i].lit / Math.max(1e-6, aligned[i - 1].lit) - 1,
      rHype: aligned[i].hype / Math.max(1e-6, aligned[i - 1].hype) - 1,
      ratio: aligned[i].ratio,
    });
  }

  // Compute full rolling 30d beta / vol-ratio / corr before slicing to lookback
  const rollingFull = fullRets.map((row, idx) => {
    if (idx < 29) {
      return {
        date: row.date,
        ratio: row.ratio,
        rolling30dBeta: null as number | null,
        rolling30dVolRatio: null as number | null,
        rolling30dCorr: null as number | null,
      };
    }
    const win = fullRets.slice(idx - 29, idx + 1);
    const st = computeWindowReturnStats(win);
    return {
      date: row.date,
      ratio: row.ratio,
      rolling30dBeta: Number(st.olsBeta.toFixed(3)),
      rolling30dVolRatio: Number(st.volRatio.toFixed(3)),
      rolling30dCorr: Number(st.corr.toFixed(3)),
    };
  });

  const lookbackDays =
    config.lookback === '30d'
      ? 30
      : config.lookback === '60d'
        ? 60
        : config.lookback === '90d'
          ? 90
          : config.lookback === '180d'
            ? 180
            : fullRets.length;

  const rets = fullRets.slice(Math.max(0, fullRets.length - lookbackDays));
  const rollingSlice = rollingFull.slice(Math.max(0, rollingFull.length - lookbackDays));
  const alignedSlice = aligned.slice(Math.max(0, aligned.length - (rets.length + 1)));

  const lastBar = alignedSlice[alignedSlice.length - 1];
  const litPrice = lastBar.lit;
  const hypePrice = lastBar.hype;

  // Ratio Z-score inside selected lookback window
  const ratios = alignedSlice.map((a) => a.ratio);
  const ratioMean = ratios.reduce((s, v) => s + v, 0) / Math.max(1, ratios.length);
  const ratioStd = Math.sqrt(
    ratios.reduce((s, v) => s + (v - ratioMean) ** 2, 0) / Math.max(1, ratios.length - 1)
  );
  const ratioZScore = ratioStd > 1e-9 ? (lastBar.ratio - ratioMean) / ratioStd : 0;

  const st = computeWindowReturnStats(rets);
  const annVolLitPct = st.stdL * Math.sqrt(365) * 100;
  const annVolHypePct = st.stdH * Math.sqrt(365) * 100;
  const rSquaredPct = st.corr * st.corr * 100;
  const idiosyncraticRiskPct = Math.max(0, 100 - rSquaredPct);

  const modeDefinitions: Array<{ mode: Exclude<PairSizingMode, 'custom'>; ratio: number }> = [
    { mode: 'vol_parity', ratio: st.volRatio },
    { mode: 'downside_beta', ratio: st.downsideBeta },
    { mode: 'ols_beta', ratio: st.olsBeta },
    { mode: 'dollar_neutral', ratio: 1.0 },
  ];

  const modeSims = new Map(
    modeDefinitions.map((m) => [
      m.mode,
      simulatePairMetricsForRatio(m.ratio, rets, litPrice, hypePrice, config, annVolLitPct),
    ])
  );

  const modeComparison: PairSizingOptionRow[] = modeDefinitions.map(({ mode, ratio }) => {
    const sim = modeSims.get(mode)!;
    return {
      mode,
      hedgeRatio: Number(ratio.toFixed(3)),
      longLitPct: Number((sim.wLit * 100).toFixed(1)),
      shortHypePct: Number((sim.wHype * 100).toFixed(1)),
      longLitUsd: sim.longLitUsd,
      shortHypeUsd: sim.shortHypeUsd,
      longLitQty: sim.longLitQty,
      shortHypeQty: sim.shortHypeQty,
      netExposureUsd: sim.netExposureUsd,
      netExposurePctOfGross: sim.netExposurePctOfGross,
      spreadAnnVolPct: sim.spreadAnnVolOnMarginPct,
      varianceReductionPct: sim.varianceReductionPct,
      netCarryUsdYr: sim.netCarryUsdYr,
      netCarryAprOnMarginPct: sim.netCarryAprOnMarginPct,
      windowBacktestRoiPct: sim.windowBacktestRoiPct,
      windowMaxDdPct: sim.windowMaxDdPct,
    };
  });

  const activeHedgeRatio =
    config.sizingMode === 'custom'
      ? config.customHedgeRatio
      : modeDefinitions.find((m) => m.mode === config.sizingMode)?.ratio ?? st.volRatio;

  const activeSim =
    config.sizingMode === 'custom'
      ? simulatePairMetricsForRatio(activeHedgeRatio, rets, litPrice, hypePrice, config, annVolLitPct)
      : modeSims.get(config.sizingMode)!;

  const dollarSim = modeSims.get('dollar_neutral')!;

  // Unhedged LIT benchmark ROI on same leverage & margin
  let unhedgedEq = config.totalMarginUsd;
  const unhedgedRoiSeries: number[] = [0];
  let curUnhedgedNotional = config.totalMarginUsd * config.grossLeverage;
  for (const r of rets) {
    unhedgedEq += curUnhedgedNotional * r.rLit;
    curUnhedgedNotional = Math.max(0, curUnhedgedNotional * (1 + r.rLit));
    unhedgedRoiSeries.push(((unhedgedEq - config.totalMarginUsd) / config.totalMarginUsd) * 100);
  }

  const rollingSeries = rollingSlice.map((pt, i) => ({
    ...pt,
    selectedPairRoiPct: Number((activeSim.equityRoiSeries[i + 1] ?? 0).toFixed(2)),
    dollarNeutralRoiPct: Number((dollarSim.equityRoiSeries[i + 1] ?? 0).toFixed(2)),
    unhedgedLitRoiPct: Number((unhedgedRoiSeries[i + 1] ?? 0).toFixed(2)),
  }));

  const longMarginUsd = activeSim.longLitUsd / config.grossLeverage;
  const shortMarginUsd = activeSim.shortHypeUsd / config.grossLeverage;
  const mmrBuffer = 0.10; // Conservative 10% isolated MMR estimate
  const liqDistFrac = Math.max(0.05, 1 / config.grossLeverage - mmrBuffer);
  const longLitLiqPrice = config.grossLeverage <= 1.05 ? null : litPrice * Math.max(0.01, 1 - liqDistFrac);
  const shortHypeLiqPrice = hypePrice * (1 + liqDistFrac);
  const dailyVar95Usd =
    config.totalMarginUsd * ((activeSim.spreadAnnVolOnMarginPct / 100) / Math.sqrt(365)) * 1.645;

  // 4 Concrete Stress Scenarios
  const stressSpecs = [
    {
      id: 'crash_beta',
      hypeMovePct: -30,
      litMovePct: Number((-30 * st.downsideBeta).toFixed(1)),
      days: 14,
    },
    {
      id: 'lit_rerate',
      hypeMovePct: 0,
      litMovePct: 50,
      days: 60,
    },
    {
      id: 'hype_squeeze',
      hypeMovePct: 40,
      litMovePct: 10,
      days: 30,
    },
    {
      id: 'flat_carry',
      hypeMovePct: 0,
      litMovePct: 0,
      days: 90,
    },
  ];

  const stressScenarios: PairStressRow[] = stressSpecs.map((sc) => {
    const longLegPnlUsd = activeSim.longLitUsd * (sc.litMovePct / 100);
    const shortLegPnlUsd = -activeSim.shortHypeUsd * (sc.hypeMovePct / 100);
    const fundingPnlUsd = activeSim.netCarryUsdYr * (sc.days / 365);
    const totalPnlUsd = longLegPnlUsd + shortLegPnlUsd + fundingPnlUsd;
    return {
      ...sc,
      longLegPnlUsd,
      shortLegPnlUsd,
      fundingPnlUsd,
      totalPnlUsd,
      roiOnMarginPct: (totalPnlUsd / config.totalMarginUsd) * 100,
    };
  });

  return {
    config,
    daysUsed: rets.length,
    latestDate: lastBar.date,
    litPrice,
    hypePrice,
    currentRatio: lastBar.ratio,
    ratioMean,
    ratioZScore,
    annVolLitPct,
    annVolHypePct,
    volRatio: st.volRatio,
    olsBeta: st.olsBeta,
    downsideBeta: st.downsideBeta,
    returnCorr: st.corr,
    rSquaredPct,
    idiosyncraticRiskPct,
    activeHedgeRatio,
    grossNotionalUsd: activeSim.grossNotionalUsd,
    longLitUsd: activeSim.longLitUsd,
    shortHypeUsd: activeSim.shortHypeUsd,
    longLitQty: activeSim.longLitQty,
    shortHypeQty: activeSim.shortHypeQty,
    longMarginUsd,
    shortMarginUsd,
    netExposureUsd: activeSim.netExposureUsd,
    netExposurePctOfGross: activeSim.netExposurePctOfGross,
    longLitLiqPrice,
    shortHypeLiqPrice,
    spreadAnnVolPct: activeSim.spreadAnnVolOnMarginPct,
    dailyVar95Usd,
    varianceReductionPct: activeSim.varianceReductionPct,
    litCarryUsdYr: activeSim.litCarryUsdYr,
    hypeCarryUsdYr: activeSim.hypeCarryUsdYr,
    netCarryUsdYr: activeSim.netCarryUsdYr,
    netCarryAprOnMarginPct: activeSim.netCarryAprOnMarginPct,
    netCarryDailyUsd: activeSim.netCarryUsdYr / 365,
    modeComparison,
    stressScenarios,
    rollingSeries,
  };
}
