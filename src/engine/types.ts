export type SizingMode = 'total_capital' | 'llp_deposit' | 'staked_lit';
export type HedgeSizingMode = 'leverage' | 'target_pump';
export type VenuePresetId = 'lighter_live' | 'lighter_neutral' | 'external_perp' | 'custom';
export type RiskRating = 'none' | 'low' | 'moderate' | 'high' | 'critical';

export interface SimulationParams {
  // Position Sizing
  sizingMode: SizingMode;
  inputAmount: number;
  usdcPerLit: number;
  llpUtilizationPct: number;
  horizonDays: number;

  // Yields & Market
  llpAprPct: number;
  compoundLlp: boolean;
  litPrice: number;
  litStakingAprPct: number;
  riskFreeAprPct: number;

  // Hedge & Margin
  hedgeEnabled: boolean;
  hedgeRatioPct: number;
  hedgeSizingMode: HedgeSizingMode;
  hedgeLeverage: number;
  targetPumpSurvivalPct: number;
  fundingAprPct: number; // Standard perp convention: positive = longs pay shorts (short earns), negative = shorts pay longs (short pays)
  rebalanceReservePct: number; // % of short notional kept as liquid USDC reserve
  reserveAprPct: number;

  // Venue Risk & Friction Parameters
  imrPct: number; // Initial Margin Requirement (%) -> Max Leverage = 100 / IMR
  mmrPct: number; // Maintenance Margin Requirement (%) -> Partial liquidation trigger
  cmrPct: number; // Close-Out Margin Requirement (%) -> Full liquidation / LLP takeover trigger
  tradingFeePct: number; // One-way trading fee (%)
  slippagePct: number; // One-way execution slippage (%)
  unstakeLockupDays: number; // LIT unbonding lockup (Lighter: 3 days)
}

export interface CapitalBreakdown {
  llpDepositUsd: number;
  maxLlpAllowanceUsd: number;
  stakedLitQty: number;
  stakedLitUsd: number;
  shortLitQty: number;
  shortNotionalUsd: number;
  hedgeMarginUsd: number;
  minInitialMarginUsd: number;
  excessMarginAboveImrUsd: number;
  rebalanceReserveUsd: number;
  totalCapitalUsd: number;

  effectiveLeverage: number;
  maxAllowedLeverage: number;
  isLeverageExceedingMax: boolean;

  llpCapitalEfficiencyPct: number;
  litCapitalSharePct: number;
  marginCapitalSharePct: number;
  reserveCapitalSharePct: number;
  capitalOverheadMultiplier: number;

  netLitDeltaQty: number;
  netLitDeltaUsd: number;
  netLitDeltaPctOfCapital: number;
}

export interface DiscountMetrics {
  aprHaircutPp: number;
  aprDiscountPct: number;
  unhedgedBreakevenLitPrice: number;
  unhedgedBreakevenDropPct: number;
  excessYieldImpliedLitPrice: number;
  excessYieldImpliedLitDiscountPct: number;
}

export interface BreakevenMetrics {
  breakevenFundingZeroAprPct: number | null;
  breakevenFundingRiskFreeAprPct: number | null;
  daysToRecoverTenPctLitDrop: number | null;
}

export interface YieldBreakdown {
  llpYieldAnnualUsd: number;
  llpYieldHorizonUsd: number;
  stakingYieldAnnualUsd: number;
  stakingYieldHorizonUsd: number;
  fundingAnnualUsd: number;
  fundingHorizonUsd: number;
  reserveYieldAnnualUsd: number;
  reserveYieldHorizonUsd: number;
  entryExitFrictionUsd: number;
  annualizedFrictionUsd: number;
  netAnnualUsd: number;
  netHorizonUsd: number;
  grossBlendedAprPct: number;
  netBlendedAprPct: number;
  netHorizonRoiPct: number;
  spreadOverRiskFreePct: number;
  discounts: DiscountMetrics;
  breakevens: BreakevenMetrics;
}

export interface LiquidationMetrics {
  enabled: boolean;
  partialLiqPrice: number | null;
  partialLiqMovePct: number | null;
  closeOutPrice: number | null;
  closeOutMovePct: number | null;
  bankruptcyPrice: number | null;
  bankruptcyMovePct: number | null;
  partialLiqWithReservePrice: number | null;
  partialLiqWithReserveMovePct: number | null;

  horizonFundingDragUsd: number;
  horizonEndMarginUsd: number;
  horizonEndPartialLiqPrice: number | null;
  horizonEndPartialLiqMovePct: number | null;
  daysUntilFundingLiquidation: number | null;
  monthlyTopUpUsd: number;
  riskRating: RiskRating;
}

export interface SimulationResult {
  params: SimulationParams;
  capital: CapitalBreakdown;
  yields: YieldBreakdown;
  liquidation: LiquidationMetrics;
}

export interface StrategyComparisonRow {
  id: string;
  labelKey: string;
  hedgeEnabled: boolean;
  leverage: number;
  totalCapitalUsd: number;
  hedgeMarginUsd: number;
  llpCapitalEfficiencyPct: number;
  aprDiscountPct: number;
  netBlendedAprPct: number;
  partialLiqMovePct: number | null;
  closeOutMovePct: number | null;
  horizonEndPartialLiqMovePct: number | null;
  riskRating: RiskRating;
}

export interface PriceScenarioPoint {
  litMovePct: number;
  litPrice: number;
  unhedgedPnlUsd: number;
  unhedgedRoiPct: number;
  hedgedPnlUsd: number;
  hedgedRoiPct: number;
  isLiquidated: boolean;
  isClosedOut: boolean;
}

export interface StressTestBreakdown {
  litMovePct: number;
  daysElapsed: number;
  endLitPrice: number;
  llpPnlUsd: number;
  spotLitPnlUsd: number;
  stakingPnlUsd: number;
  shortPerpPnlUsd: number;
  fundingPnlUsd: number;
  reservePnlUsd: number;
  frictionUsd: number;
  totalPnlUsd: number;
  totalRoiPct: number;
  unhedgedTotalPnlUsd: number;
  unhedgedTotalRoiPct: number;
  wasLiquidated: boolean;
  wasClosedOut: boolean;
  remainingHedgeMarginUsd: number;
}

export interface FundingDecayPoint {
  day: number;
  cumulativeFundingUsd: number;
  remainingMarginUsd: number;
  partialLiqPrice: number;
  partialLiqMovePct: number;
  closeOutPrice: number;
  closeOutMovePct: number;
  isFundingLiquidated: boolean;
}

export interface PumpSurvivalPoint {
  targetPumpPct: number;
  safeLeverage: number;
  requiredMarginPctOfNotional: number;
  requiredMarginUsd: number;
  llpCapitalEfficiencyPct: number;
  netBlendedAprPct: number;
  aprDiscountPct: number;
}

export interface HeatmapMatrix {
  rowLabels: number[];
  colLabels: number[];
  values: number[][];
}

export interface MonteCarloConfig {
  paths: number;
  litAnnualVolPct: number;
  litAnnualDriftPct: number;
  llpDailyVolPct: number;
  fundingVolPct: number;
  autoRebalance: boolean;
  seed: number;
}

export interface MonteCarloSamplePath {
  day: number;
  p10Hedged: number;
  p50Hedged: number;
  p90Hedged: number;
  p50Unhedged: number;
  p10Unhedged: number;
  p90Unhedged: number;
}

export interface MonteCarloSummary {
  config: MonteCarloConfig;
  hedgedMedianRoiPct: number;
  hedgedMeanRoiPct: number;
  hedgedP10RoiPct: number;
  hedgedP90RoiPct: number;
  hedgedMedianMaxDdPct: number;
  hedgedLiquidationProbPct: number;
  hedgedMeanRebalanceTopUpUsd: number;
  unhedgedMedianRoiPct: number;
  unhedgedMeanRoiPct: number;
  unhedgedP10RoiPct: number;
  unhedgedP90RoiPct: number;
  unhedgedMedianMaxDdPct: number;
  unhedgedLossProbPct: number;
  fanChart: MonteCarloSamplePath[];
}

export interface LighterLiveSnapshot {
  source: 'snapshot' | 'live';
  fetchedAtIso: string;
  poolIndex: string;
  poolName: string;
  llpAprPct: number;
  llpTvlUsd: number;
  llpNav: number;
  llpSharpe: number;
  llpMaxDrawdownPct: number;
  llpOperatorFeePct: number;
  llpCooldownMinutes: number;
  litPrice: number;
  litChange24hPct: number;
  litStakingAprPct: number;
  litUnstakeLockupDays: number;
  usdcPerLit: number;
  litFundingHourlyPct: number;
  litFundingAprPct: number;
  venueFundingAprPct: Record<string, number>;
  litImrPct: number;
  litMmrPct: number;
  litCmrPct: number;
  litTakerFeePct: number;
  litMakerFeePct: number;
  recentDailyReturns: Array<{ date: string; returnPct: number; nav: number }>;
}

export interface UnhedgedPaybackScenario {
  litDropPct: number; // e.g. 25, 50, 75, 90, 99, 100
  endLitPrice: number;
  litLossUsd: number;
  stakeDailyUsdAtDrop: number;
  paybackDays: number | null;
  paybackMonths: number | null;
  paybackDateIso: string | null;
  profit1YrAfterDropUsd: number;
  roi1YrAfterDropPct: number;
}

export interface UnhedgedPaybackPoint {
  day: number;
  cumulativeYieldUsd: number;
  selectedLossUsd: number;
  fullLitCostUsd: number;
  netPnlAtDropUsd: number;
}

export interface UnhedgedPaybackResult {
  totalBudgetUsd: number;
  llpDepositUsd: number;
  stakedLitUsd: number;
  stakedLitQty: number;
  llpSharePct: number;
  litSharePct: number;
  litPrice: number;
  llpAprPct: number; // Post-dilution effective LLP APR used for payback
  headlineLlpAprPct: number; // Pre-deposit pool headline APR
  dilutionDragPp: number; // APR lost strictly from diluting the pool TVL
  tvlDilutionEnabled: boolean;
  poolTvlUsd: number; // Existing LLP pool TVL before deposit
  postDepositPoolTvlUsd: number; // Existing TVL + user's LLP deposit
  poolSharePct: number; // User's share of post-deposit LLP pool
  poolAnnualFeePieUsd: number; // Implied fixed annual LLP profit pool (TVL * headline APR)
  litFloatSharePct: number; // User's staked LIT as % of 250M circulating LIT
  litStakingAprPct: number;
  compoundLlp: boolean;

  // Cashflow (at flat LIT price & LLP-only USDC cashflow)
  llpDailyUsd: number;
  llpMonthlyUsd: number;
  llpAnnualUsd: number;
  stakeAnnualFlatUsd: number;
  totalDailyFlatUsd: number;
  totalMonthlyFlatUsd: number;
  totalAnnualFlatUsd: number;
  effectiveUnhedgedAprPct: number;

  // 3 Key Payback Horizons
  selectedDropPct: number;
  selectedDropScenario: UnhedgedPaybackScenario;
  freeRollDays: number | null; // LLP USDC alone pays back 100% of money spent on LIT (LIT -> $0)
  freeRollMonths: number | null;
  freeRollDateIso: string | null;
  fullDepositPaybackDays: number | null; // 100% ROI (profit == entire invested budget at flat LIT)
  fullDepositPaybackYears: number | null;

  // Standard 5-Row Drawdown Payback Table + Curve
  scenarios: UnhedgedPaybackScenario[];
  curve: UnhedgedPaybackPoint[];
}
