import {
  HYPERLIQUID_FUNDAMENTALS_HISTORY,
  HYPERLIQUID_TOKEN_META,
  LIGHTER_FUNDAMENTALS_HISTORY,
  LIGHTER_TOKEN_META,
} from '../data/fundamentalsHistory';
import type { FundamentalDayBar, ProtocolTokenMetadata } from '../data/fundamentalsHistory';

export type FundamentalsTimeframe = '30d' | '90d' | '180d' | 'all';
export type FundamentalMetricKey = 'fees' | 'revenue' | 'buybacks' | 'volume' | 'tvl';

export interface EnrichedFundamentalPoint {
  date: string;
  price: number;
  mcapUsd: number;
  fdvUsd: number;
  tvlUsd: number;
  feesUsd: number;
  fees7dAvgUsd: number;
  fees30dAnnUsd: number;
  revenueUsd: number;
  rev7dAvgUsd: number;
  rev30dAnnUsd: number;
  buybacksUsd: number;
  buybacks7dAvgUsd: number;
  buybacks30dAnnUsd: number;
  perpVolumeUsd: number;
  vol7dAvgUsd: number;
  vol30dSumUsd: number;

  pfMcap: number | null;
  pfFdv: number | null;
  psMcap: number | null;
  psFdv: number | null;
  mcapToTvl: number | null;
  fdvToTvl: number | null;
  buybackYieldMcapPct: number;
  takeRateBps: number;
  turnoverAnnualized: number;

  // Window-indexed (Base = 100 at start of selected window)
  priceIdx: number;
  tvlIdx: number;
  fees7dIdx: number;
  rev7dIdx: number;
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
  volToTvlAnnualized: number;
  oiToTvlRatio: number;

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

  series: EnrichedFundamentalPoint[];
}

export interface ImpliedLitFairValue {
  haircutPct: number;
  byPfPrice: number;
  byPfUpsidePct: number;
  byPsPrice: number;
  byPsUpsidePct: number;
  byTvlPrice: number;
  byTvlUpsidePct: number;
  byBuybackYieldPrice: number;
  byBuybackYieldUpsidePct: number;
}

export interface FundamentalsComparisonReport {
  timeframe: FundamentalsTimeframe;
  lighter: ProtocolFundamentalSnapshot;
  hyperliquid: ProtocolFundamentalSnapshot;
  relative: {
    mcapShareOfHypePct: number;
    tvlShareOfHypePct: number;
    oiShareOfHypePct: number;
    vol30dShareOfHypePct: number;
    fees30dShareOfHypePct: number;
    rev30dShareOfHypePct: number;
    pfDiscountVsHypePct: number; // Negative = LIT is cheaper than HYPE
    psDiscountVsHypePct: number;
    tvlDiscountVsHypePct: number;
    takeRateRatioLitToHype: number;
  };
  impliedFairValue: ImpliedLitFairValue;
  alignedMultiplesSeries: Array<{
    date: string;
    litPfMcap: number | null;
    hypePfMcap: number | null;
    litPsMcap: number | null;
    hypePsMcap: number | null;
    litMcapTvl: number | null;
    hypeMcapTvl: number | null;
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

export function analyzeProtocolFundamentals(
  history: FundamentalDayBar[],
  meta: ProtocolTokenMetadata,
  timeframe: FundamentalsTimeframe
): ProtocolFundamentalSnapshot {
  const full: Array<Omit<EnrichedFundamentalPoint, 'priceIdx' | 'tvlIdx' | 'fees7dIdx' | 'rev7dIdx' | 'vol7dIdx'>> = [];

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
      fees30dAnnUsd,
      revenueUsd: bar.revenueUsd,
      rev7dAvgUsd: r7 / w7Len,
      rev30dAnnUsd,
      buybacksUsd: bar.buybacksUsd,
      buybacks7dAvgUsd: b7 / w7Len,
      buybacks30dAnnUsd,
      perpVolumeUsd: bar.perpVolumeUsd,
      vol7dAvgUsd: v7 / w7Len,
      vol30dSumUsd: v30,
      pfMcap: safeDiv(mcapUsd, fees30dAnnUsd),
      pfFdv: safeDiv(fdvUsd, fees30dAnnUsd, 500),
      psMcap: safeDiv(mcapUsd, rev30dAnnUsd),
      psFdv: safeDiv(fdvUsd, rev30dAnnUsd, 500),
      mcapToTvl: safeDiv(mcapUsd, bar.tvlUsd, 50),
      fdvToTvl: safeDiv(fdvUsd, bar.tvlUsd, 100),
      buybackYieldMcapPct: mcapUsd > 0 ? Number(((buybacks30dAnnUsd / mcapUsd) * 100).toFixed(2)) : 0,
      takeRateBps: v30 > 0 ? Number(((f30 / v30) * 10_000).toFixed(2)) : 0,
      turnoverAnnualized: bar.tvlUsd > 0 ? Number(((v30 * annFactor) / bar.tvlUsd).toFixed(1)) : 0,
    });
  }

  const sliceDays =
    timeframe === '30d' ? 30 : timeframe === '90d' ? 90 : timeframe === '180d' ? 180 : full.length;
  const sliced = full.slice(Math.max(0, full.length - sliceDays));

  const base = sliced[0];
  const basePrice = Math.max(1e-6, base.price);
  const baseTvl = Math.max(1, base.tvlUsd);
  const baseFees7 = Math.max(1, base.fees7dAvgUsd);
  const baseRev7 = Math.max(1, base.rev7dAvgUsd);
  const baseVol7 = Math.max(1, base.vol7dAvgUsd);

  const series: EnrichedFundamentalPoint[] = sliced.map((pt) => ({
    ...pt,
    priceIdx: Number(((pt.price / basePrice) * 100).toFixed(2)),
    tvlIdx: Number(((pt.tvlUsd / baseTvl) * 100).toFixed(2)),
    fees7dIdx: Number(((pt.fees7dAvgUsd / baseFees7) * 100).toFixed(2)),
    rev7dIdx: Number(((pt.rev7dAvgUsd / baseRev7) * 100).toFixed(2)),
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
  const volToTvlAnnualized =
    last.tvlUsd > 0 ? (meta.defiLlamaPerpVol30dUsd * (365 / 30)) / last.tvlUsd : 0;
  const oiToTvlRatio = last.tvlUsd > 0 ? meta.openInterestUsd / last.tvlUsd : 0;

  const priceChangeWindowPct = ((last.price - first.price) / Math.max(1e-6, first.price)) * 100;
  const tvlChangeWindowPct = ((last.tvlUsd - first.tvlUsd) / Math.max(1, first.tvlUsd)) * 100;
  const fees7dChangeWindowPct =
    ((last.fees7dAvgUsd - first.fees7dAvgUsd) / Math.max(1, first.fees7dAvgUsd)) * 100;
  const vol7dChangeWindowPct =
    ((last.vol7dAvgUsd - first.vol7dAvgUsd) / Math.max(1, first.vol7dAvgUsd)) * 100;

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
    volToTvlAnnualized,
    oiToTvlRatio,
    corrPriceTvl,
    corrPriceFees7d,
    corrPriceRev7d,
    corrPriceVol7d,
    corrPriceBuybacks7d,
    divergenceVsFeesPp: priceChangeWindowPct - fees7dChangeWindowPct,
    divergenceVsTvlPp: priceChangeWindowPct - tvlChangeWindowPct,
    divergenceVsVolPp: priceChangeWindowPct - vol7dChangeWindowPct,
    series,
  };
}

export function buildFundamentalsComparison(
  lighterHistory: FundamentalDayBar[] = LIGHTER_FUNDAMENTALS_HISTORY,
  hyperliquidHistory: FundamentalDayBar[] = HYPERLIQUID_FUNDAMENTALS_HISTORY,
  options?: { timeframe?: FundamentalsTimeframe; valuationHaircutPct?: number }
): FundamentalsComparisonReport {
  const timeframe = options?.timeframe ?? 'all';
  const haircutPct = Math.min(80, Math.max(0, options?.valuationHaircutPct ?? 0));
  const multFactor = 1 - haircutPct / 100;

  const lighter = analyzeProtocolFundamentals(lighterHistory, LIGHTER_TOKEN_META, timeframe);
  const hyperliquid = analyzeProtocolFundamentals(
    hyperliquidHistory,
    HYPERLIQUID_TOKEN_META,
    timeframe
  );

  const relative = {
    mcapShareOfHypePct: (lighter.mcapUsd / Math.max(1, hyperliquid.mcapUsd)) * 100,
    tvlShareOfHypePct: (lighter.tvlUsd / Math.max(1, hyperliquid.tvlUsd)) * 100,
    oiShareOfHypePct:
      (lighter.meta.openInterestUsd / Math.max(1, hyperliquid.meta.openInterestUsd)) * 100,
    vol30dShareOfHypePct:
      (lighter.meta.defiLlamaPerpVol30dUsd /
        Math.max(1, hyperliquid.meta.defiLlamaPerpVol30dUsd)) *
      100,
    fees30dShareOfHypePct: (lighter.fees30dUsd / Math.max(1, hyperliquid.fees30dUsd)) * 100,
    rev30dShareOfHypePct: (lighter.rev30dUsd / Math.max(1, hyperliquid.rev30dUsd)) * 100,
    pfDiscountVsHypePct:
      hyperliquid.pfMcap > 0 ? ((lighter.pfMcap / hyperliquid.pfMcap) - 1) * 100 : 0,
    psDiscountVsHypePct:
      hyperliquid.psMcap > 0 ? ((lighter.psMcap / hyperliquid.psMcap) - 1) * 100 : 0,
    tvlDiscountVsHypePct:
      hyperliquid.mcapToTvl > 0 ? ((lighter.mcapToTvl / hyperliquid.mcapToTvl) - 1) * 100 : 0,
    takeRateRatioLitToHype:
      hyperliquid.takeRateOfficialBps > 0
        ? lighter.takeRateOfficialBps / hyperliquid.takeRateOfficialBps
        : 0,
  };

  // Implied LIT fair value if LIT re-rated to HYPE's multiples (adjusted by haircutPct!)
  const circLit = lighter.meta.circulatingSupply;
  const byPfPrice = (lighter.fees30dAnnUsd * hyperliquid.pfMcap * multFactor) / circLit;
  const byPsPrice = (lighter.rev30dAnnUsd * hyperliquid.psMcap * multFactor) / circLit;
  const byTvlPrice = (lighter.tvlUsd * hyperliquid.mcapToTvl * multFactor) / circLit;
  const targetBuybackYield =
    hyperliquid.buybackYieldMcapPct > 0
      ? hyperliquid.buybackYieldMcapPct / Math.max(0.2, multFactor)
      : 10;
  const byBuybackYieldPrice = (lighter.buybacks30dAnnUsd / (targetBuybackYield / 100)) / circLit;

  const upside = (target: number) => ((target - lighter.latestPrice) / lighter.latestPrice) * 100;
  const impliedFairValue: ImpliedLitFairValue = {
    haircutPct,
    byPfPrice,
    byPfUpsidePct: upside(byPfPrice),
    byPsPrice,
    byPsUpsidePct: upside(byPsPrice),
    byTvlPrice,
    byTvlUpsidePct: upside(byTvlPrice),
    byBuybackYieldPrice,
    byBuybackYieldUpsidePct: upside(byBuybackYieldPrice),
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
        litPsMcap: l.psMcap,
        hypePsMcap: h.psMcap,
        litMcapTvl: l.mcapToTvl,
        hypeMcapTvl: h.mcapToTvl,
        litPriceIdx: l.priceIdx,
        hypePriceIdx: h.priceIdx,
      };
    });

  return {
    timeframe,
    lighter,
    hyperliquid,
    relative,
    impliedFairValue,
    alignedMultiplesSeries,
  };
}
