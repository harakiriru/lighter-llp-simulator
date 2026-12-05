import type { SimulationParams } from '../engine/types';

export function fmtUsd(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function fmtSignedUsd(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  const abs = Math.abs(value);
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function fmtCompactUsd(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function fmtPrice(value: number | null, decimals = 4): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return `$${value.toFixed(decimals)}`;
}

export function fmtPct(value: number | null, decimals = 2, signed = false): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const sign = signed && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(decimals)}%`;
}

export function fmtNum(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

const PARAM_KEYS: Array<keyof SimulationParams> = [
  'sizingMode',
  'inputAmount',
  'usdcPerLit',
  'llpUtilizationPct',
  'horizonDays',
  'llpAprPct',
  'compoundLlp',
  'litPrice',
  'litStakingAprPct',
  'riskFreeAprPct',
  'hedgeEnabled',
  'hedgeRatioPct',
  'hedgeSizingMode',
  'hedgeLeverage',
  'targetPumpSurvivalPct',
  'fundingAprPct',
  'rebalanceReservePct',
  'reserveAprPct',
  'imrPct',
  'mmrPct',
  'cmrPct',
  'tradingFeePct',
  'slippagePct',
];

export function encodeParamsToSearch(params: SimulationParams): string {
  const sp = new URLSearchParams();
  for (const key of PARAM_KEYS) {
    sp.set(key, String(params[key]));
  }
  return `?${sp.toString()}`;
}

export function decodeParamsFromSearch(
  search: string,
  defaults: SimulationParams
): SimulationParams {
  const sp = new URLSearchParams(search);
  const next: SimulationParams = { ...defaults };

  const sizingMode = sp.get('sizingMode');
  if (sizingMode === 'total_capital' || sizingMode === 'llp_deposit' || sizingMode === 'staked_lit') {
    next.sizingMode = sizingMode;
  }
  const hedgeSizingMode = sp.get('hedgeSizingMode');
  if (hedgeSizingMode === 'leverage' || hedgeSizingMode === 'target_pump') {
    next.hedgeSizingMode = hedgeSizingMode;
  }

  const boolFields: Array<'compoundLlp' | 'hedgeEnabled'> = ['compoundLlp', 'hedgeEnabled'];
  for (const k of boolFields) {
    const raw = sp.get(k);
    if (raw === 'true' || raw === 'false') {
      next[k] = raw === 'true';
    }
  }

  const numFields: Array<
    Exclude<
      keyof SimulationParams,
      'sizingMode' | 'hedgeSizingMode' | 'compoundLlp' | 'hedgeEnabled'
    >
  > = [
    'inputAmount',
    'usdcPerLit',
    'llpUtilizationPct',
    'horizonDays',
    'llpAprPct',
    'litPrice',
    'litStakingAprPct',
    'riskFreeAprPct',
    'hedgeRatioPct',
    'hedgeLeverage',
    'targetPumpSurvivalPct',
    'fundingAprPct',
    'rebalanceReservePct',
    'reserveAprPct',
    'imrPct',
    'mmrPct',
    'cmrPct',
    'tradingFeePct',
    'slippagePct',
  ];

  for (const k of numFields) {
    const raw = sp.get(k);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) {
        next[k] = parsed;
      }
    }
  }

  return next;
}

export function downloadTextFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
