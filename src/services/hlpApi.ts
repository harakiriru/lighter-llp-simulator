import {
  DEFAULT_HLP_SNAPSHOT,
  HLP_VAULT_ADDRESS,
  HYPERLIQUID_INFO_API,
} from '../data/hlpHistory';
import type { HlpHistoryPoint, HlpSnapshotMeta } from '../data/hlpHistory';

interface HyperliquidVaultDetailsResponse {
  name?: string;
  apr?: number;
  leaderCommission?: number;
  portfolio?: Array<
    [
      string,
      {
        accountValueHistory?: Array<[number, string]>;
        pnlHistory?: Array<[number, string]>;
      },
    ]
  >;
}

/**
 * Reconstruct exact point-by-point investor Time-Weighted Rate of Return (Modified Dietz TWRR)
 * from Hyperliquid's two separate arrays:
 *   - accountValueHistory: [[timestampMs, vaultTVL], ...] (includes deposits & withdrawals!)
 *   - pnlHistory:          [[timestampMs, cumulativeVaultPnlUsd], ...] (vault-wide USD PnL)
 *
 * At every point t:
 *   dPnL_t    = pnl_t - pnl_{t-1}
 *   NetFlow_t = (AV_t - AV_{t-1}) - dPnL_t
 *   r_t       = dPnL_t / (AV_{t-1} + 0.5 * NetFlow_t)
 *   NAV_t     = NAV_{t-1} * (1 + r_t)
 */
export function reconstructHlpTwrrFromSeparateSeries(
  accountValueHistory: Array<[number, string | number]>,
  pnlHistory: Array<[number, string | number]>,
  minDateIso = '2025-12-20'
): {
  points: HlpHistoryPoint[];
  allTimeMaxDdPct: number;
  allTimeMaxDdDate: string;
  allTimeStartDate: string;
} {
  const n = Math.min(accountValueHistory.length, pnlHistory.length);
  if (n === 0) {
    return {
      points: [],
      allTimeMaxDdPct: 0,
      allTimeMaxDdDate: '',
      allTimeStartDate: '',
    };
  }

  let nav = 1.0;
  let peakNav = 1.0;
  let allTimeMaxDdPct = 0;
  let allTimeMaxDdDate = '';
  const allPoints: HlpHistoryPoint[] = [];

  for (let i = 0; i < n; i++) {
    const ts = Number(accountValueHistory[i][0]);
    const date = new Date(ts).toISOString().slice(0, 10);
    const av = Number(accountValueHistory[i][1]);
    const pnl = Number(pnlHistory[i][1]);

    let stepRet = 0;
    if (i > 0) {
      const prev = allPoints[i - 1];
      const dPnl = pnl - prev.cumulativePnlUsd;
      const dAv = av - prev.accountValueUsd;
      const netFlow = dAv - dPnl;
      const dietzDenom = prev.accountValueUsd + 0.5 * netFlow;
      if (dietzDenom > 1000) {
        stepRet = dPnl / dietzDenom;
      }
      nav *= 1 + stepRet;
      if (nav > peakNav) peakNav = nav;
      const dd = ((peakNav - nav) / peakNav) * 100;
      if (dd > allTimeMaxDdPct) {
        allTimeMaxDdPct = dd;
        allTimeMaxDdDate = date;
      }
    }

    allPoints.push({
      date,
      accountValueUsd: Math.round(av),
      cumulativePnlUsd: Math.round(pnl),
      stepReturnPct: Number((stepRet * 100).toFixed(3)),
      twrrNav: Number(nav.toFixed(5)),
    });
  }

  return {
    points: allPoints.filter((p) => p.date >= minDateIso),
    allTimeMaxDdPct: Number(allTimeMaxDdPct.toFixed(2)),
    allTimeMaxDdDate,
    allTimeStartDate: allPoints[0]?.date ?? '',
  };
}

export async function fetchLiveHlpSnapshot(): Promise<{
  snapshot: HlpSnapshotMeta;
  warning: string | null;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(HYPERLIQUID_INFO_API, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'vaultDetails', vaultAddress: HLP_VAULT_ADDRESS }),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as HyperliquidVaultDetailsResponse;
    const allTime = data.portfolio?.find(([k]) => k === 'allTime')?.[1];
    if (!allTime?.accountValueHistory?.length || !allTime?.pnlHistory?.length) {
      throw new Error('Missing allTime portfolio series');
    }

    const reconstructed = reconstructHlpTwrrFromSeparateSeries(
      allTime.accountValueHistory,
      allTime.pnlHistory
    );
    const last = reconstructed.points[reconstructed.points.length - 1];
    if (!last) throw new Error('Empty HLP TWRR series');

    return {
      snapshot: {
        ...DEFAULT_HLP_SNAPSHOT,
        source: 'live',
        fetchedAtIso: new Date().toISOString(),
        vaultName: data.name || DEFAULT_HLP_SNAPSHOT.vaultName,
        reportedAprPct: Number(((data.apr ?? 0) * 100).toFixed(2)),
        leaderCommissionPct: Number(((data.leaderCommission ?? 0) * 100).toFixed(2)),
        tvlUsd: last.accountValueUsd,
        allTimePnlUsd: last.cumulativePnlUsd,
        allTimeMaxDdPct: reconstructed.allTimeMaxDdPct,
        allTimeMaxDdDate: reconstructed.allTimeMaxDdDate,
        allTimeStartDate: reconstructed.allTimeStartDate,
        points: reconstructed.points,
      },
      warning: null,
    };
  } catch {
    return {
      snapshot: DEFAULT_HLP_SNAPSHOT,
      warning: 'Could not reach Hyperliquid API; using verified Dec 5, 2026 HLP TWRR snapshot.',
    };
  } finally {
    clearTimeout(timer);
  }
}
