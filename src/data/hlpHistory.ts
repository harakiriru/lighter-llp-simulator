/**
 * Verified Hyperliquid HLP Vault (0xdfc24b077bc1425ad1dea75bcb6f8158e10df303)
 * point-by-point dataset from Hyperliquid official Info API (POST /info type="vaultDetails").
 *
 * IMPORTANT METHODOLOGY:
 * Hyperliquid reports accountValueHistory (TVL incl. deposits/withdrawals) and pnlHistory
 * (vault-wide cumulative USD PnL) as two separate series. Raw AV changes reflect TVL flows,
 * not investor returns. Here, synthetic share NAV is reconstructed point-by-point via
 * Modified Dietz Time-Weighted Rate of Return (TWRR):
 *   dPnL_t = pnl_t - pnl_{t-1}
 *   NetFlow_t = (AV_t - AV_{t-1}) - dPnL_t
 *   r_t = dPnL_t / (AV_{t-1} + 0.5 * NetFlow_t)
 *   NAV_t = NAV_{t-1} * (1 + r_t)
 */
export interface HlpHistoryPoint {
  date: string;
  accountValueUsd: number;
  cumulativePnlUsd: number;
  stepReturnPct: number;
  twrrNav: number;
}

export interface HlpSnapshotMeta {
  source: 'snapshot' | 'live';
  fetchedAtIso: string;
  vaultAddress: string;
  vaultName: string;
  reportedAprPct: number;
  tvlUsd: number;
  allTimePnlUsd: number;
  allTimeMaxDdPct: number;
  allTimeMaxDdDate: string;
  allTimeStartDate: string;
  lockupDays: number;
  leaderCommissionPct: number;
  tokenRequirement: string;
  points: HlpHistoryPoint[];
}

export const HLP_VAULT_ADDRESS = '0xdfc24b077bc1425ad1dea75bcb6f8158e10df303';
export const HLP_VAULT_URL = `https://app.hyperliquid.xyz/vaults/${HLP_VAULT_ADDRESS}`;
export const HYPERLIQUID_INFO_API = 'https://api.hyperliquid.xyz/info';

type RawHlpTuple = [string, number, number, number, number];

const RAW_HLP_TUPLES: RawHlpTuple[] = [["2025-12-24",354939839,118229009,0,3.38641],["2026-01-07",301023174,118271039,0.013,3.38685],["2026-01-21",269004392,119191482,0.323,3.3978],["2026-02-04",315608629,138012687,6.653,3.62386],["2026-02-18",381564677,138237359,0.064,3.62619],["2026-03-04",423239384,138309091,0.018,3.62684],["2026-03-18",431112020,138623243,0.074,3.62951],["2026-04-01",448349642,138731641,0.025,3.6304],["2026-04-15",403005623,136452277,-0.534,3.61102],["2026-04-29",371664549,136521873,0.018,3.61167],["2026-05-13",390681268,136538867,0.004,3.61183],["2026-05-27",356873841,136795629,0.069,3.61431],["2026-06-10",314068403,136957534,0.048,3.61605],["2026-06-24",273595647,136901310,-0.019,3.61536],["2026-07-08",258427809,136827923,-0.028,3.61436],["2026-07-22",247397499,136836105,0.003,3.61448],["2026-08-05",216064847,136910939,0.032,3.61565],["2026-08-19",186308789,137134292,0.111,3.61966],["2026-09-02",189221798,137883392,0.4,3.63413],["2026-09-16",187504768,138152166,0.143,3.63932],["2026-09-30",182965109,138440336,0.156,3.64499],["2026-10-14",179787906,138680995,0.133,3.64983],["2026-10-28",172407971,138963000,0.16,3.65568],["2026-11-11",150025365,140788665,1.139,3.69731],["2026-11-25",152417027,141155063,0.243,3.70628],["2026-12-05",149568955,141257484,0.068,3.7088]];

export const DEFAULT_HLP_POINTS: HlpHistoryPoint[] = RAW_HLP_TUPLES.map(
  ([date, accountValueUsd, cumulativePnlUsd, stepReturnPct, twrrNav]) => ({
    date,
    accountValueUsd,
    cumulativePnlUsd,
    stepReturnPct,
    twrrNav,
  })
);

export const DEFAULT_HLP_SNAPSHOT: HlpSnapshotMeta = {
  source: 'snapshot',
  fetchedAtIso: '2026-12-05T08:42:00Z',
  vaultAddress: HLP_VAULT_ADDRESS,
  vaultName: 'Hyperliquidity Provider (HLP)',
  reportedAprPct: 8.56,
  tvlUsd: 149568955,
  allTimePnlUsd: 141257484,
  allTimeMaxDdPct: 5.93,
  allTimeMaxDdDate: '2023-11-15',
  allTimeStartDate: '2023-05-10',
  lockupDays: 4,
  leaderCommissionPct: 0,
  tokenRequirement: 'None (0 HYPE)',
  points: DEFAULT_HLP_POINTS,
};
