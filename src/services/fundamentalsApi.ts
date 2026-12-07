import {
  HYPERLIQUID_FUNDAMENTALS_HISTORY,
  LIGHTER_FUNDAMENTALS_HISTORY,
} from '../data/fundamentalsHistory';
import type { FundamentalDayBar } from '../data/fundamentalsHistory';

export interface FundamentalsLiveTick {
  date: string; // YYYY-MM-DD (UTC)
  litPrice?: number;
  hypePrice?: number;
  litTvlUsd?: number;
  hypeTvlUsd?: number;
  litFundingAprPct?: number;
  hypeFundingAprPct?: number;
}

export interface FundamentalsLiveBundle {
  source: 'snapshot' | 'live';
  fetchedAtIso: string;
  lighter: FundamentalDayBar[];
  hyperliquid: FundamentalDayBar[];
  liveTick?: FundamentalsLiveTick;
}

export const DEFAULT_FUNDAMENTALS_BUNDLE: FundamentalsLiveBundle = {
  source: 'snapshot',
  fetchedAtIso: '2026-12-07T06:32:00Z',
  lighter: LIGHTER_FUNDAMENTALS_HISTORY,
  hyperliquid: HYPERLIQUID_FUNDAMENTALS_HISTORY,
};

async function fetchJsonTimeout<T>(url: string, init?: RequestInit, ms = 12000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

const isoDay = (tsSec: number) => new Date(tsSec * 1000).toISOString().slice(0, 10);

function mergeDailySeries(
  base: FundamentalDayBar[],
  tvlMap: Map<string, number>,
  feesMap: Map<string, number>,
  revMap: Map<string, number>,
  buyMap: Map<string, number>,
  priceMap: Map<string, number>
): FundamentalDayBar[] {
  const byDate = new Map<string, FundamentalDayBar>();
  for (const bar of base) {
    byDate.set(bar.date, { ...bar });
  }

  // Only add completed UTC days that have finalized fee records (so 30d sums are never diluted by partial UTC day!)
  const allDates = new Set<string>([...byDate.keys()]);
  for (const d of feesMap.keys()) {
    if (d >= '2026-01-02') allDates.add(d);
  }
  const sortedDates = [...allDates].sort();

  const out: FundamentalDayBar[] = [];
  let prev = base[0];
  for (const d of sortedDates) {
    const existing = byDate.get(d);
    const next: FundamentalDayBar = {
      date: d,
      price: priceMap.get(d) ?? existing?.price ?? prev.price,
      tvlUsd: tvlMap.get(d) ?? existing?.tvlUsd ?? prev.tvlUsd,
      feesUsd: feesMap.get(d) ?? existing?.feesUsd ?? 0,
      revenueUsd: revMap.get(d) ?? existing?.revenueUsd ?? 0,
      buybacksUsd: buyMap.get(d) ?? existing?.buybacksUsd ?? 0,
      perpVolumeUsd: existing?.perpVolumeUsd ?? prev.perpVolumeUsd,
    };
    out.push(next);
    prev = next;
  }
  return out;
}

/**
 * Resilient live refresh using Promise.allSettled so a single slow endpoint never breaks updates.
 * Fetches:
 *   - Live spot/perp prices & funding directly from Lighter + Hyperliquid APIs (updates intraday!)
 *   - Live current TVL from DefiLlama lightweight /tvl/ endpoints (~300ms)
 *   - Completed daily TVL, Fees, Revenue, Buybacks history from DefiLlama public API
 */
export async function fetchLiveFundamentalsBundle(): Promise<{
  bundle: FundamentalsLiveBundle;
  warning: string | null;
}> {
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
  const recentStartSec = nowSec - 60 * 86400;

  const settled = await Promise.allSettled([
    // 0: Live LIT orderBookDetails (price)
    fetchJsonTimeout<{ order_book_details?: Array<{ symbol?: string; last_trade_price?: number | string }> }>(
      'https://mainnet.zklighter.elliot.ai/api/v1/orderBookDetails?market_id=120'
    ),
    // 1: Live Hyperliquid metaAndAssetCtxs (HYPE markPx & hourly funding)
    fetchJsonTimeout<
      [
        { universe?: Array<{ name: string }> },
        Array<{ markPx?: string; funding?: string }>,
      ]
    >('https://api.hyperliquid.xyz/info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'metaAndAssetCtxs' }),
    }),
    // 2: Live Lighter funding rates
    fetchJsonTimeout<{ funding_rates?: Array<{ exchange?: string; symbol?: string; rate?: number | string }> }>(
      'https://mainnet.zklighter.elliot.ai/api/v1/funding-rates'
    ),
    // 3: Lightweight live Lighter TVL
    fetchJsonTimeout<number>('https://api.llama.fi/tvl/lighter'),
    // 4: Lightweight live Hyperliquid TVL
    fetchJsonTimeout<number>('https://api.llama.fi/tvl/hyperliquid'),
    // 5: Lighter daily fees
    fetchJsonTimeout<{ totalDataChart?: Array<[number, number]> }>(
      'https://api.llama.fi/summary/fees/lighter?dataType=dailyFees'
    ),
    // 6: Lighter daily revenue
    fetchJsonTimeout<{ totalDataChart?: Array<[number, number]> }>(
      'https://api.llama.fi/summary/fees/lighter?dataType=dailyRevenue'
    ),
    // 7: Lighter daily buybacks
    fetchJsonTimeout<{ totalDataChart?: Array<[number, number]> }>(
      'https://api.llama.fi/summary/fees/lighter?dataType=dailyHoldersRevenue'
    ),
    // 8: Hyperliquid daily fees
    fetchJsonTimeout<{ totalDataChart?: Array<[number, number]> }>(
      'https://api.llama.fi/summary/fees/hyperliquid?dataType=dailyFees'
    ),
    // 9: Hyperliquid daily revenue
    fetchJsonTimeout<{ totalDataChart?: Array<[number, number]> }>(
      'https://api.llama.fi/summary/fees/hyperliquid?dataType=dailyRevenue'
    ),
    // 10: Hyperliquid daily buybacks
    fetchJsonTimeout<{ totalDataChart?: Array<[number, number]> }>(
      'https://api.llama.fi/summary/fees/hyperliquid?dataType=dailyHoldersRevenue'
    ),
    // 11: Lighter recent 1d candles
    fetchJsonTimeout<{ c?: Array<{ t: number; c: number }> }>(
      `https://mainnet.zklighter.elliot.ai/api/v1/candles?market_id=120&resolution=1d&start_timestamp=${recentStartSec}&end_timestamp=${nowSec}&count_back=70`
    ),
    // 12: Hyperliquid recent 1d candles
    fetchJsonTimeout<Array<{ t: number; c: string }>>('https://api.hyperliquid.xyz/info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'candleSnapshot',
        req: {
          coin: 'HYPE',
          interval: '1d',
          startTime: recentStartSec * 1000,
          endTime: nowMs,
        },
      }),
    }),
    // 13: Lighter TVL history
    fetchJsonTimeout<{ tvl?: Array<{ date: number; totalLiquidityUSD: number }> }>(
      'https://api.llama.fi/protocol/lighter'
    ),
    // 14: Hyperliquid TVL history
    fetchJsonTimeout<{ tvl?: Array<{ date: number; totalLiquidityUSD: number }> }>(
      'https://api.llama.fi/protocol/hyperliquid'
    ),
  ]);

  const val = <T,>(idx: number): T | null =>
    settled[idx].status === 'fulfilled' ? (settled[idx] as PromiseFulfilledResult<T>).value : null;

  const succeededCount = settled.filter((s) => s.status === 'fulfilled').length;
  if (succeededCount === 0) {
    return {
      bundle: DEFAULT_FUNDAMENTALS_BUNDLE,
      warning: 'Could not reach DefiLlama or Exchange APIs; using verified snapshot.',
    };
  }

  const litOb = val<{ order_book_details?: Array<{ symbol?: string; last_trade_price?: number | string }> }>(0);
  const hlCtx = val<[{ universe?: Array<{ name: string }> }, Array<{ markPx?: string; funding?: string }>]>(1);
  const litFr = val<{ funding_rates?: Array<{ exchange?: string; symbol?: string; rate?: number | string }> }>(2);
  const liveLitTvl = val<number>(3);
  const liveHypeTvl = val<number>(4);
  const lFees = val<{ totalDataChart?: Array<[number, number]> }>(5);
  const lRev = val<{ totalDataChart?: Array<[number, number]> }>(6);
  const lHold = val<{ totalDataChart?: Array<[number, number]> }>(7);
  const hFees = val<{ totalDataChart?: Array<[number, number]> }>(8);
  const hRev = val<{ totalDataChart?: Array<[number, number]> }>(9);
  const hHold = val<{ totalDataChart?: Array<[number, number]> }>(10);
  const litCandles = val<{ c?: Array<{ t: number; c: number }> }>(11);
  const hypeCandles = val<Array<{ t: number; c: string }>>(12);
  const lTvlHist = val<{ tvl?: Array<{ date: number; totalLiquidityUSD: number }> }>(13);
  const hTvlHist = val<{ tvl?: Array<{ date: number; totalLiquidityUSD: number }> }>(14);

  const toTvlMap = (arr?: Array<{ date: number; totalLiquidityUSD: number }>) => {
    const m = new Map<string, number>();
    for (const row of arr ?? []) m.set(isoDay(row.date), Math.round(row.totalLiquidityUSD || 0));
    return m;
  };
  const toChartMap = (arr?: Array<[number, number]>) => {
    const m = new Map<string, number>();
    for (const [ts, v] of arr ?? []) m.set(isoDay(ts), Math.round(v || 0));
    return m;
  };

  const litPxMap = new Map<string, number>();
  for (const c of litCandles?.c ?? []) {
    const ms = c.t > 1e12 ? c.t : c.t * 1000;
    const px = Number(c.c);
    if (Number.isFinite(px) && px > 0) {
      litPxMap.set(new Date(ms).toISOString().slice(0, 10), px);
    }
  }
  const hypePxMap = new Map<string, number>();
  for (const c of hypeCandles ?? []) {
    const ms = c.t > 1e12 ? c.t : c.t * 1000;
    const px = Number(c.c);
    if (Number.isFinite(px) && px > 0) {
      hypePxMap.set(new Date(ms).toISOString().slice(0, 10), px);
    }
  }

  // Extract live intraday tick (real-time prices, TVL, funding)
  const liveTick: FundamentalsLiveTick = { date: todayUtc };

  const litSpotRaw = Number(litOb?.order_book_details?.[0]?.last_trade_price);
  if (Number.isFinite(litSpotRaw) && litSpotRaw > 0) {
    liveTick.litPrice = litSpotRaw;
  } else if (litPxMap.has(todayUtc)) {
    liveTick.litPrice = litPxMap.get(todayUtc);
  }

  if (hlCtx?.[0]?.universe && hlCtx?.[1]) {
    const idx = hlCtx[0].universe.findIndex((u) => u.name === 'HYPE');
    if (idx >= 0 && hlCtx[1][idx]) {
      const mark = Number(hlCtx[1][idx].markPx);
      if (Number.isFinite(mark) && mark > 0) liveTick.hypePrice = mark;
      const frHr = Number(hlCtx[1][idx].funding);
      if (Number.isFinite(frHr)) {
        liveTick.hypeFundingAprPct = Number((frHr * 24 * 365 * 100).toFixed(2));
      }
    }
  } else if (hypePxMap.has(todayUtc)) {
    liveTick.hypePrice = hypePxMap.get(todayUtc);
  }

  const litEntry = litFr?.funding_rates?.find(
    (f) => (f.symbol ?? '').toUpperCase() === 'LIT' && (f.exchange ?? '').toLowerCase() === 'lighter'
  );
  if (litEntry) {
    const r8h = Number(litEntry.rate);
    if (Number.isFinite(r8h)) {
      liveTick.litFundingAprPct = Number((r8h * 3 * 365 * 100).toFixed(2));
    }
  }

  if (typeof liveLitTvl === 'number' && Number.isFinite(liveLitTvl) && liveLitTvl > 0) {
    liveTick.litTvlUsd = Math.round(liveLitTvl);
  }
  if (typeof liveHypeTvl === 'number' && Number.isFinite(liveHypeTvl) && liveHypeTvl > 0) {
    liveTick.hypeTvlUsd = Math.round(liveHypeTvl);
  }

  const lighter = mergeDailySeries(
    LIGHTER_FUNDAMENTALS_HISTORY,
    toTvlMap(lTvlHist?.tvl),
    toChartMap(lFees?.totalDataChart),
    toChartMap(lRev?.totalDataChart),
    toChartMap(lHold?.totalDataChart),
    litPxMap
  );
  const hyperliquid = mergeDailySeries(
    HYPERLIQUID_FUNDAMENTALS_HISTORY,
    toTvlMap(hTvlHist?.tvl),
    toChartMap(hFees?.totalDataChart),
    toChartMap(hRev?.totalDataChart),
    toChartMap(hHold?.totalDataChart),
    hypePxMap
  );

  const failedCount = settled.length - succeededCount;
  return {
    bundle: {
      source: 'live',
      fetchedAtIso: new Date().toISOString(),
      lighter,
      hyperliquid,
      liveTick,
    },
    warning:
      failedCount > 0 && failedCount < settled.length
        ? `Partial live sync (${succeededCount}/${settled.length} feeds updated; remaining fields from snapshot).`
        : null,
  };
}
