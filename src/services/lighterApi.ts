import {
  DEFAULT_LIGHTER_SNAPSHOT,
  LIGHTER_API_BASE,
  LLP_POOL_INDEX,
} from '../engine/constants';
import type { LighterLiveSnapshot } from '../engine/types';

interface PublicPoolsMetadataResponse {
  public_pools?: Array<{
    account_index?: number | string;
    name?: string;
    total_asset_value?: string | number;
    total_shares?: string | number;
    annual_percentage_yield?: number | string;
    sharpe_ratio?: number | string;
    operator_fee?: number | string;
  }>;
}

interface OrderBookDetailsResponse {
  order_book_details?: Array<{
    symbol?: string;
    market_type?: string;
    last_trade_price?: number | string;
    daily_price_change?: number | string;
    taker_fee?: string | number;
    maker_fee?: string | number;
    min_initial_margin_fraction?: number | string;
    default_initial_margin_fraction?: number | string;
    maintenance_margin_fraction?: number | string;
    closeout_margin_fraction?: number | string;
  }>;
}

interface FundingRatesResponse {
  funding_rates?: Array<{
    exchange?: string;
    symbol?: string;
    rate?: number | string;
  }>;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 7000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function toNum(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Lighter reports margin fractions in basis points (e.g., 2000 = 20%, 1200 = 12%, 800 = 8%)
 * or as decimal fractions depending on endpoint version. Normalize cleanly to percentage (0..100).
 */
function normalizeMarginFractionToPct(raw: unknown, fallbackPct: number): number {
  const n = toNum(raw, NaN);
  if (!Number.isFinite(n) || n <= 0) return fallbackPct;
  if (n > 100) return n / 100; // bps -> % (e.g., 2000 -> 20%)
  if (n <= 1) return n * 100; // decimal -> % (e.g., 0.20 -> 20%)
  return n;
}

/**
 * Fetches live LLP metadata, LIT-USD perp margin specs & price, and cross-venue LIT funding
 * directly from Lighter's public mainnet REST API. Gracefully falls back to verified snapshot values
 * for any field unavailable or blocked by CORS/network.
 */
export async function fetchLiveLighterSnapshot(): Promise<{
  snapshot: LighterLiveSnapshot;
  warnings: string[];
}> {
  const warnings: string[] = [];
  const next: LighterLiveSnapshot = {
    ...DEFAULT_LIGHTER_SNAPSHOT,
    fetchedAtIso: new Date().toISOString(),
  };

  let anyLiveSucceeded = false;

  // 1. LLP Public Pool Metadata (exclusive cursor index = pool_index + 1, or general list fallback)
  const poolIndexBig = BigInt(LLP_POOL_INDEX);
  const poolUrls = [
    `${LIGHTER_API_BASE}/publicPoolsMetadata?index=${(poolIndexBig + 1n).toString()}&limit=1`,
    `${LIGHTER_API_BASE}/publicPoolsMetadata?index=0&limit=20`,
  ];

  let poolLoaded = false;
  for (const url of poolUrls) {
    try {
      const data = await fetchJsonWithTimeout<PublicPoolsMetadataResponse>(url);
      const pool = data.public_pools?.find(
        (p) =>
          String(p.account_index) === LLP_POOL_INDEX ||
          (p.name ?? '').toLowerCase().includes('lighter liquidity')
      );
      if (pool) {
        const apy = toNum(pool.annual_percentage_yield, NaN);
        if (Number.isFinite(apy)) {
          // API may return either 16.60 or 0.166
          next.llpAprPct = Math.abs(apy) <= 2 ? apy * 100 : apy;
        }
        const tvl = toNum(pool.total_asset_value, NaN);
        const shares = toNum(pool.total_shares, NaN);
        if (Number.isFinite(tvl) && tvl > 0) next.llpTvlUsd = tvl;
        if (Number.isFinite(tvl) && Number.isFinite(shares) && shares > 0) {
          next.llpNav = tvl / shares;
        }
        const sharpe = toNum(pool.sharpe_ratio, NaN);
        if (Number.isFinite(sharpe)) next.llpSharpe = sharpe;
        poolLoaded = true;
        anyLiveSucceeded = true;
        break;
      }
    } catch {
      // Try next URL
    }
  }
  if (!poolLoaded) {
    warnings.push('Could not fetch live LLP metadata; using verified snapshot.');
  }

  // 2. LIT Perp Order Book Details (price, IMR, MMR, CMR, fees)
  try {
    const ob = await fetchJsonWithTimeout<OrderBookDetailsResponse>(
      `${LIGHTER_API_BASE}/orderBookDetails`
    );
    const litPerp = ob.order_book_details?.find(
      (m) =>
        (m.symbol ?? '').toUpperCase() === 'LIT' &&
        (m.market_type ?? 'perp').toLowerCase() !== 'spot'
    );
    if (litPerp) {
      const price = toNum(litPerp.last_trade_price, NaN);
      if (Number.isFinite(price) && price > 0) next.litPrice = price;

      const change24h = toNum(litPerp.daily_price_change, NaN);
      if (Number.isFinite(change24h)) next.litChange24hPct = change24h;

      next.litImrPct = normalizeMarginFractionToPct(
        litPerp.min_initial_margin_fraction ?? litPerp.default_initial_margin_fraction,
        next.litImrPct
      );
      next.litMmrPct = normalizeMarginFractionToPct(
        litPerp.maintenance_margin_fraction,
        next.litMmrPct
      );
      next.litCmrPct = normalizeMarginFractionToPct(
        litPerp.closeout_margin_fraction,
        next.litCmrPct
      );

      const taker = toNum(litPerp.taker_fee, NaN);
      if (Number.isFinite(taker)) next.litTakerFeePct = taker * 100;
      const maker = toNum(litPerp.maker_fee, NaN);
      if (Number.isFinite(maker)) next.litMakerFeePct = maker * 100;
      anyLiveSucceeded = true;
    } else {
      warnings.push('LIT perpetual market not found in orderBookDetails; using snapshot.');
    }
  } catch {
    warnings.push('Could not fetch LIT market details; using verified snapshot.');
  }

  // 3. LIT Funding Rates across venues (Lighter, Hyperliquid, Binance, Bybit)
  try {
    const fr = await fetchJsonWithTimeout<FundingRatesResponse>(
      `${LIGHTER_API_BASE}/funding-rates`
    );
    const litEntries = (fr.funding_rates ?? []).filter(
      (f) => (f.symbol ?? '').toUpperCase() === 'LIT'
    );
    if (litEntries.length > 0) {
      const venueMap: Record<string, number> = { ...next.venueFundingAprPct };
      for (const entry of litEntries) {
        const ex = (entry.exchange ?? '').toLowerCase();
        const rate8h = toNum(entry.rate, NaN);
        if (ex && Number.isFinite(rate8h)) {
          const aprPct = Number((rate8h * 3 * 365 * 100).toFixed(2));
          venueMap[ex] = aprPct;
          if (ex === 'lighter') {
            next.litFundingHourlyPct = (rate8h / 8) * 100;
            next.litFundingAprPct = aprPct;
          }
        }
      }
      next.venueFundingAprPct = venueMap;
      anyLiveSucceeded = true;
    } else {
      warnings.push('LIT funding rates missing; using verified snapshot.');
    }
  } catch {
    warnings.push('Could not fetch live LIT funding rates; using verified snapshot.');
  }

  next.source = anyLiveSucceeded ? 'live' : 'snapshot';
  return { snapshot: next, warnings };
}
