import type { LighterLiveSnapshot, MonteCarloConfig, SimulationParams } from './types';

export const LLP_POOL_INDEX = '281474976710654';
export const LLP_POOL_URL = `https://app.lighter.xyz/public-pools/${LLP_POOL_INDEX}`;
export const LIGHTER_API_BASE = 'https://mainnet.zklighter.elliot.ai/api/v1';

/**
 * Verified snapshot observed directly on https://app.lighter.xyz on Dec 5, 2026:
 * - LLP pool: 281474976710654 (TVL $74.80M, APR 16.60%, NAV 3.7148, 0% fee, 5m cooldown)
 * - LIT Staking: 6% APR, 3-day unbonding, 10 USDC LLP deposit allowance per 1 staked LIT
 * - LIT-USD Perp: Index $2.1275, 24h -13.67%, Max 5x (IMR 20%, MMR 12%, CMR 8%), Funding -0.0041%/hr (-35.92%/yr)
 */
export const DEFAULT_LIGHTER_SNAPSHOT: LighterLiveSnapshot = {
  source: 'snapshot',
  fetchedAtIso: '2026-12-05T07:38:00Z',
  poolIndex: LLP_POOL_INDEX,
  poolName: 'Lighter Liquidity Provider (LLP)',
  llpAprPct: 16.6,
  llpTvlUsd: 74_800_000,
  llpNav: 3.7148,
  llpSharpe: 3.74,
  llpMaxDrawdownPct: 8.94,
  llpOperatorFeePct: 0,
  llpCooldownMinutes: 5,
  litPrice: 2.1275,
  litChange24hPct: -13.67,
  litStakingAprPct: 6.0,
  litUnstakeLockupDays: 3,
  usdcPerLit: 10,
  litFundingHourlyPct: -0.0041,
  litFundingAprPct: -35.92,
  venueFundingAprPct: {
    lighter: -15.77,
    hyperliquid: 10.95,
    binance: 10.95,
    bybit: -38.48,
  },
  litImrPct: 20,
  litMmrPct: 12,
  litCmrPct: 8,
  litTakerFeePct: 0,
  litMakerFeePct: 0,
  recentDailyReturns: [
    { date: '11/29', returnPct: -0.036, nav: 3.6944 },
    { date: '11/30', returnPct: 0.021, nav: 3.6952 },
    { date: '12/01', returnPct: 0.007, nav: 3.6955 },
    { date: '12/02', returnPct: 0.02, nav: 3.6962 },
    { date: '12/03', returnPct: 0.037, nav: 3.6976 },
    { date: '12/04', returnPct: 0.254, nav: 3.707 },
    { date: '12/05', returnPct: 0.211, nav: 3.7148 },
  ],
};

export const DEFAULT_SIMULATION_PARAMS: SimulationParams = {
  sizingMode: 'llp_deposit',
  inputAmount: 10_000,
  usdcPerLit: 10,
  llpUtilizationPct: 100,
  horizonDays: 365,

  llpAprPct: DEFAULT_LIGHTER_SNAPSHOT.llpAprPct,
  compoundLlp: false,
  litPrice: DEFAULT_LIGHTER_SNAPSHOT.litPrice,
  litStakingAprPct: DEFAULT_LIGHTER_SNAPSHOT.litStakingAprPct,
  riskFreeAprPct: 4.5,

  hedgeEnabled: true,
  hedgeRatioPct: 100,
  hedgeSizingMode: 'leverage',
  hedgeLeverage: 2.0,
  targetPumpSurvivalPct: 100,
  fundingAprPct: 6.01, // Realized Lighter 90d average short funding (337d mean: +12.99%)
  rebalanceReservePct: 0,
  reserveAprPct: 0,

  imrPct: DEFAULT_LIGHTER_SNAPSHOT.litImrPct,
  mmrPct: DEFAULT_LIGHTER_SNAPSHOT.litMmrPct,
  cmrPct: DEFAULT_LIGHTER_SNAPSHOT.litCmrPct,
  tradingFeePct: DEFAULT_LIGHTER_SNAPSHOT.litTakerFeePct,
  slippagePct: 0.05,
  unstakeLockupDays: DEFAULT_LIGHTER_SNAPSHOT.litUnstakeLockupDays,
};

export const DEFAULT_MC_CONFIG: MonteCarloConfig = {
  paths: 400,
  litAnnualVolPct: 110,
  litAnnualDriftPct: 0,
  llpDailyVolPct: 1.0,
  fundingVolPct: 15,
  autoRebalance: false,
  seed: 42,
};

export interface ScenarioPreset {
  id: string;
  labelEn: string;
  labelRu: string;
  descEn: string;
  descRu: string;
  patch: Partial<SimulationParams>;
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'live_2x',
    labelEn: '90d Regime (2x)',
    labelRu: 'Режим 90д (2x)',
    descEn: 'Recent 90d Lighter funding (+6.0%), 2x short hedge, 16.6% LLP',
    descRu: 'Фандинг за 90д (+6.0%), шорт 2x, 16.6% LLP',
    patch: {
      hedgeEnabled: true,
      hedgeRatioPct: 100,
      hedgeSizingMode: 'leverage',
      hedgeLeverage: 2.0,
      fundingAprPct: 6.01,
      rebalanceReservePct: 0,
      imrPct: 20,
      mmrPct: 12,
      cmrPct: 8,
      tradingFeePct: 0,
    },
  },
  {
    id: 'unhedged',
    labelEn: 'Unhedged',
    labelRu: 'Без хеджа',
    descEn: 'Max capital efficiency (82.5%), full directional LIT exposure',
    descRu: 'Макс. эффективность капитала (82.5%), полный риск цены LIT',
    patch: {
      hedgeEnabled: false,
      hedgeRatioPct: 0,
    },
  },
  {
    id: 'hist_337d',
    labelEn: '337d Hist (+13%)',
    labelRu: 'Ист. 337д (+13%)',
    descEn: 'Full 337-day realized Lighter mean funding (+12.99% APR to short)',
    descRu: 'Реальный средний фандинг за 337 дней (+12.99% шорту)',
    patch: {
      hedgeEnabled: true,
      hedgeRatioPct: 100,
      hedgeSizingMode: 'leverage',
      hedgeLeverage: 1.5,
      fundingAprPct: 12.99,
      rebalanceReservePct: 0,
    },
  },
  {
    id: 'safe_2x_pump',
    labelEn: 'Safe (+100%)',
    labelRu: 'Запас +100%',
    descEn: 'Auto-solves margin (124% of notional, 0.81x) to survive 2x LIT pump',
    descRu: 'Авто-маржа (124% от нотионала, 0.81x), держит x2 рост LIT',
    patch: {
      hedgeEnabled: true,
      hedgeRatioPct: 100,
      hedgeSizingMode: 'target_pump',
      targetPumpSurvivalPct: 100,
      rebalanceReservePct: 0,
    },
  },
  {
    id: 'stress_neg',
    labelEn: 'Stress (−35.9%)',
    labelRu: 'Стресс (−35.9%)',
    descEn: 'Panic funding spike (−35.9% APR paid by shorts) at 2x leverage',
    descRu: 'Стресс-спайк фандинга (−35.9% шорт платит) при плече 2x',
    patch: {
      hedgeEnabled: true,
      hedgeRatioPct: 100,
      hedgeSizingMode: 'leverage',
      hedgeLeverage: 2.0,
      fundingAprPct: -35.92,
      rebalanceReservePct: 0,
    },
  },
];
