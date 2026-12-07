import {
  HYPERLIQUID_FUNDAMENTALS_HISTORY,
  LIGHTER_FUNDAMENTALS_HISTORY,
} from '../data/fundamentalsHistory';
import type { FundamentalDayBar } from '../data/fundamentalsHistory';

export interface FundamentalsLiveBundle {
  source: 'snapshot' | 'live';
  fetchedAtIso: string;
  lighter: FundamentalDayBar[];
  hyperliquid: FundamentalDayBar[];
}

export const DEFAULT_FUNDAMENTALS_BUNDLE: FundamentalsLiveBundle = {
  source: 'snapshot',
  fetchedAtIso: '2026-12-07T06:32:00Z',
  lighter: LIGHTER_FUNDAMENTALS_HISTORY,
  hyperliquid: HYPERLIQUID_FUNDAMENTALS_HISTORY,
};

async function fetchJsonTimeout<T>(url: string, init?: RequestInit, ms = 8000): Promise<T> {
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

  // Merge updates for existing dates and any newly completed dates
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
 * Live refresh of TVL, Fees, Revenue, Buybacks (DefiLlama free public API)
 * + latest daily LIT & HYPE prices directly in the browser.
 */
export async function fetchLiveFundamentalsBundle(): Promise<{
  bundle: FundamentalsLiveBundle;
  warning: string | null;
}> {
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const recentStartSec = nowSec - 60 * 86400;

  try {
    const [
      lTvl,
      hTvl,
      lFees,
      lRev,
      lHold,
      hFees,
      hRev,
      hHold,
      litCandles,
      hypeCandles,
    ] = await Promise.all([
      fetchJsonTimeout<{ tvl?: Array<{ date: number; totalLiquidityUSD: number }> }>(
        'https://api.llama.fi/protocol/lighter'
      ),
      fetchJsonTimeout<{ tvl?: Array<{ date: number; totalLiquidityUSD: number }> }>(
        'https://api.llama.fi/protocol/hyperliquid'
      ),
      fetchJsonTimeout<{ totalDataChart?: Array<[number, number]> }>(
        'https://api.llama.fi/summary/fees/lighter?dataType=dailyFees'
      ),
      fetchJsonTimeout<{ totalDataChart?: Array<[number, number]> }>(
        'https://api.llama.fi/summary/fees/lighter?dataType=dailyRevenue'
      ),
      fetchJsonTimeout<{ totalDataChart?: Array<[number, number]> }>(
        'https://api.llama.fi/summary/fees/lighter?dataType=dailyHoldersRevenue'
      ),
      fetchJsonTimeout<{ totalDataChart?: Array<[number, number]> }>(
        'https://api.llama.fi/summary/fees/hyperliquid?dataType=dailyFees'
      ),
      fetchJsonTimeout<{ totalDataChart?: Array<[number, number]> }>(
        'https://api.llama.fi/summary/fees/hyperliquid?dataType=dailyRevenue'
      ),
      fetchJsonTimeout<{ totalDataChart?: Array<[number, number]> }>(
        'https://api.llama.fi/summary/fees/hyperliquid?dataType=dailyHoldersRevenue'
      ),
      fetchJsonTimeout<{ c?: Array<{ t: number; c: number }> }>(
        `https://mainnet.zklighter.elliot.ai/api/v1/candles?market_id=120&resolution=1d&start_timestamp=${recentStartSec}&end_timestamp=${nowSec}&count_back=100`
      ),
      fetchJsonTimeout<Array<{ t: number; c: string }>>(
        'https://api.hyperliquid.xyz/info',
        {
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
        }
      ),
    ]);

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
    for (const c of litCandles.c ?? []) {
      litPxMap.set(new Date(c.t).toISOString().slice(0, 10), Number(c.c));
    }
    const hypePxMap = new Map<string, number>();
    for (const c of hypeCandles ?? []) {
      hypePxMap.set(new Date(c.t).toISOString().slice(0, 10), Number(c.c));
    }

    const lighter = mergeDailySeries(
      LIGHTER_FUNDAMENTALS_HISTORY,
      toTvlMap(lTvl.tvl),
      toChartMap(lFees.totalDataChart),
      toChartMap(lRev.totalDataChart),
      toChartMap(lHold.totalDataChart),
      litPxMap
    );
    const hyperliquid = mergeDailySeries(
      HYPERLIQUID_FUNDAMENTALS_HISTORY,
      toTvlMap(hTvl.tvl),
      toChartMap(hFees.totalDataChart),
      toChartMap(hRev.totalDataChart),
      toChartMap(hHold.totalDataChart),
      hypePxMap
    );

    return {
      bundle: {
        source: 'live',
        fetchedAtIso: new Date().toISOString(),
        lighter,
        hyperliquid,
      },
      warning: null,
    };
  } catch {
    return {
      bundle: DEFAULT_FUNDAMENTALS_BUNDLE,
      warning: 'Could not reach DefiLlama / Exchange APIs; using verified Dec 7, 2026 snapshot.',
    };
  }
}
