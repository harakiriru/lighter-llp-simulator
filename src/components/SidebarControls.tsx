import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Layers,
  Shield,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import type { LighterLiveSnapshot, SimulationParams, SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { fmtNum, fmtPct, fmtUsd } from '../utils/format';

interface SidebarControlsProps {
  params: SimulationParams;
  result: SimulationResult;
  snapshot: LighterLiveSnapshot;
  lang: Lang;
  onChange: (patch: Partial<SimulationParams>) => void;
}

function NumField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  prefix,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  prefix?: string;
  hint?: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>{label}</span>
        {hint && <span className="text-[11px] text-slate-500">{hint}</span>}
      </div>
      <div className="relative flex items-center">
        {prefix && (
          <span className="pointer-events-none absolute left-2.5 text-xs font-mono-num text-slate-500">
            {prefix}
          </span>
        )}
        <input
          type="number"
          value={Number.isFinite(value) ? value : 0}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isFinite(parsed)) onChange(parsed);
          }}
          className={`w-full rounded-lg border border-slate-800 bg-[#0b1018] py-1.5 text-sm font-mono-num text-slate-100 outline-none transition focus:border-emerald-500/70 focus:ring-1 focus:ring-emerald-500/30 ${
            prefix ? 'pl-6' : 'pl-2.5'
          } ${suffix ? 'pr-9' : 'pr-2.5'}`}
        />
        {suffix && (
          <span className="pointer-events-none absolute right-2.5 text-xs font-mono-num text-slate-500">
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}

export const SidebarControls: React.FC<SidebarControlsProps> = ({
  params,
  result,
  snapshot,
  lang,
  onChange,
}) => {
  const t = TRANSLATIONS[lang];
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const horizonPills = [7, 30, 90, 180, 365];
  const venueMap = snapshot.venueFundingAprPct;
  const fundingPills = [
    { label: `Lighter ${venueMap.lighter ?? -15.8}%`, value: venueMap.lighter ?? -15.77 },
    { label: `HL ${venueMap.hyperliquid >= 0 ? '+' : ''}${venueMap.hyperliquid ?? 11.0}%`, value: venueMap.hyperliquid ?? 10.95 },
    { label: `Bybit ${venueMap.bybit ?? -38.5}%`, value: venueMap.bybit ?? -38.48 },
    { label: '0%', value: 0 },
  ];

  return (
    <aside className="space-y-4">
      {/* 1. Position & Capital Sizing */}
      <section className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4 shadow-lg shadow-black/20">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <Layers className="h-3.5 w-3.5 text-cyan-400" />
          <span>{t.secSizing}</span>
        </div>

        <div className="mb-3 grid grid-cols-3 gap-1 rounded-lg bg-[#070a0f] p-1 border border-slate-800/80">
          {(
            [
              { id: 'llp_deposit', label: 'LLP USDC' },
              { id: 'total_capital', label: lang === 'ru' ? 'Капитал $' : 'Total $' },
              { id: 'staked_lit', label: 'LIT' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => {
                let nextInput = params.inputAmount;
                if (mode.id === 'llp_deposit') nextInput = Math.round(result.capital.llpDepositUsd);
                if (mode.id === 'total_capital')
                  nextInput = Math.round(result.capital.totalCapitalUsd);
                if (mode.id === 'staked_lit') nextInput = Math.round(result.capital.stakedLitQty);
                onChange({ sizingMode: mode.id, inputAmount: Math.max(1, nextInput) });
              }}
              className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition ${
                params.sizingMode === mode.id
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <NumField
            label={
              params.sizingMode === 'total_capital'
                ? t.sizingTotal
                : params.sizingMode === 'llp_deposit'
                  ? t.sizingLlp
                  : t.sizingLit
            }
            value={params.inputAmount}
            onChange={(v) => onChange({ inputAmount: Math.max(1, v) })}
            min={1}
            step={params.sizingMode === 'staked_lit' ? 100 : 1000}
            prefix={params.sizingMode === 'staked_lit' ? undefined : '$'}
            suffix={params.sizingMode === 'staked_lit' ? 'LIT' : undefined}
          />

          <div className="grid grid-cols-2 gap-2.5">
            <NumField
              label={t.usdcPerLit}
              value={params.usdcPerLit}
              onChange={(v) => onChange({ usdcPerLit: Math.max(0.1, v) })}
              min={0.1}
              step={1}
            />
            <NumField
              label={t.llpUtilization}
              value={params.llpUtilizationPct}
              onChange={(v) => onChange({ llpUtilizationPct: Math.min(100, Math.max(1, v)) })}
              min={1}
              max={100}
              step={5}
              suffix="%"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>{t.horizonDays}</span>
              <span className="font-mono-num text-slate-200">
                {params.horizonDays}
                {t.daysUnit}
              </span>
            </div>
            <div className="flex gap-1">
              {horizonPills.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChange({ horizonDays: d })}
                  className={`flex-1 rounded-md py-1 text-[11px] font-mono-num transition ${
                    params.horizonDays === d
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'bg-[#070a0f] text-slate-400 border border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Yields & Market */}
      <section className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4 shadow-lg shadow-black/20">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
          <span>{t.secMarket}</span>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <NumField
              label={t.llpApr}
              value={params.llpAprPct}
              onChange={(v) => onChange({ llpAprPct: v })}
              step={0.5}
              suffix="%"
            />
            <NumField
              label={t.litPrice}
              value={params.litPrice}
              onChange={(v) => onChange({ litPrice: Math.max(0.01, v) })}
              min={0.01}
              step={0.05}
              prefix="$"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <NumField
              label={t.litStakingApr}
              value={params.litStakingAprPct}
              onChange={(v) => onChange({ litStakingAprPct: Math.max(0, v) })}
              min={0}
              step={0.5}
              suffix="%"
            />
            <NumField
              label={t.riskFreeApr}
              value={params.riskFreeAprPct}
              onChange={(v) => onChange({ riskFreeAprPct: v })}
              step={0.25}
              suffix="%"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800/80 bg-[#070a0f] px-3 py-2 text-xs text-slate-300">
            <span>{t.compoundLlp}</span>
            <input
              type="checkbox"
              checked={params.compoundLlp}
              onChange={(e) => onChange({ compoundLlp: e.target.checked })}
              className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-emerald-500"
            />
          </label>
        </div>
      </section>

      {/* 3. Hedge & Margin */}
      <section className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4 shadow-lg shadow-black/20">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Shield className="h-3.5 w-3.5 text-amber-400" />
            <span>{t.secHedge}</span>
          </div>
          <button
            type="button"
            onClick={() => onChange({ hedgeEnabled: !params.hedgeEnabled })}
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
              params.hedgeEnabled ? 'bg-emerald-500' : 'bg-slate-700'
            }`}
            aria-label={t.enableHedge}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                params.hedgeEnabled ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {params.hedgeEnabled && (
          <div className="space-y-3">
            {/* Hedge Ratio Slider */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{t.hedgeRatio}</span>
                <span className="font-mono-num text-emerald-300">{params.hedgeRatioPct}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={params.hedgeRatioPct}
                onChange={(e) => onChange({ hedgeRatioPct: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            {/* Hedge Sizing Mode: By Leverage vs By Target Pump Survival */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#070a0f] p-1 border border-slate-800/80">
              <button
                type="button"
                onClick={() => onChange({ hedgeSizingMode: 'leverage' })}
                className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition ${
                  params.hedgeSizingMode === 'leverage'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {t.hedgeModeLeverage}
              </button>
              <button
                type="button"
                onClick={() => onChange({ hedgeSizingMode: 'target_pump' })}
                className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition ${
                  params.hedgeSizingMode === 'target_pump'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {t.hedgeModeTargetPump}
              </button>
            </div>

            {params.hedgeSizingMode === 'leverage' ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{t.hedgeLeverage}</span>
                  <span className="font-mono-num text-slate-100">
                    {fmtNum(params.hedgeLeverage, 2)}x{' '}
                    <span className="text-slate-500">
                      (max {fmtNum(result.capital.maxAllowedLeverage, 1)}x)
                    </span>
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={Math.max(5, result.capital.maxAllowedLeverage)}
                  step={0.1}
                  value={params.hedgeLeverage}
                  onChange={(e) => onChange({ hedgeLeverage: Number(e.target.value) })}
                  className="w-full"
                />
                <div className="flex gap-1">
                  {[0.8, 1, 1.5, 2, 3, 5].map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => onChange({ hedgeLeverage: lv })}
                      className={`flex-1 rounded py-0.5 text-[11px] font-mono-num border transition ${
                        Math.abs(params.hedgeLeverage - lv) < 0.05
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-800 bg-[#070a0f] text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      {lv}x
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{t.targetPumpSurvival}</span>
                  <span className="font-mono-num text-emerald-300">
                    +{params.targetPumpSurvivalPct}%
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={250}
                  step={5}
                  value={params.targetPumpSurvivalPct}
                  onChange={(e) => onChange({ targetPumpSurvivalPct: Number(e.target.value) })}
                  className="w-full"
                />
                <div className="flex items-center justify-between rounded-lg bg-[#070a0f] px-2.5 py-1.5 text-[11px] border border-slate-800/80">
                  <span className="text-slate-400">{t.solvedLeverage}:</span>
                  <span className="font-mono-num text-cyan-300">
                    {fmtNum(result.capital.effectiveLeverage, 2)}x (
                    {fmtUsd(result.capital.hedgeMarginUsd)})
                  </span>
                </div>
              </div>
            )}

            {result.capital.isLeverageExceedingMax && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {t.maxLevWarn} ({fmtNum(result.capital.maxAllowedLeverage, 1)}x)
                </span>
              </div>
            )}

            {/* Funding Rate */}
            <div className="space-y-1.5">
              <NumField
                label={t.fundingApr}
                value={params.fundingAprPct}
                onChange={(v) => onChange({ fundingAprPct: v })}
                step={1}
                suffix="%"
              />
              <div className="grid grid-cols-2 gap-1">
                {fundingPills.map((fp) => (
                  <button
                    key={fp.label}
                    type="button"
                    onClick={() => onChange({ fundingAprPct: fp.value })}
                    className={`rounded py-1 px-1.5 text-[10px] font-mono-num border transition truncate ${
                      Math.abs(params.fundingAprPct - fp.value) < 0.2
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                        : 'border-slate-800 bg-[#070a0f] text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    {fp.label}
                  </button>
                ))}
              </div>
              <p
                className={`text-[11px] leading-snug ${
                  params.fundingAprPct < 0 ? 'text-rose-400/90' : 'text-emerald-400/90'
                }`}
              >
                {params.fundingAprPct < 0 ? t.fundingHintNeg : t.fundingHintPos}
              </p>
            </div>

            {/* Extra Reserve */}
            <div className="grid grid-cols-2 gap-2.5">
              <NumField
                label={t.rebalanceReserve}
                value={params.rebalanceReservePct}
                onChange={(v) => onChange({ rebalanceReservePct: Math.max(0, v) })}
                min={0}
                max={200}
                step={10}
                suffix="%"
              />
              <NumField
                label={t.reserveApr}
                value={params.reserveAprPct}
                onChange={(v) => onChange({ reserveAprPct: Math.max(0, v) })}
                min={0}
                max={30}
                step={0.5}
                suffix="%"
              />
            </div>
          </div>
        )}
      </section>

      {/* 4. Advanced Venue Specs & Fees */}
      <section className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4 shadow-lg shadow-black/20">
        <button
          type="button"
          onClick={() => setAdvancedOpen((o) => !o)}
          className="flex w-full items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-300"
        >
          <span className="flex items-center gap-2">
            <Sliders className="h-3.5 w-3.5 text-slate-400" />
            {t.secAdvanced}
          </span>
          {advancedOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {advancedOpen && (
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onChange({ imrPct: 20, mmrPct: 12, cmrPct: 8, tradingFeePct: 0, slippagePct: 0.05 })
                }
                className="rounded-md border border-slate-700 bg-[#070a0f] px-2 py-1.5 text-[11px] text-slate-300 hover:border-emerald-500/50"
              >
                {t.venueLighter}
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    imrPct: 10,
                    mmrPct: 5,
                    cmrPct: 2.5,
                    tradingFeePct: 0.035,
                    slippagePct: 0.05,
                  })
                }
                className="rounded-md border border-slate-700 bg-[#070a0f] px-2 py-1.5 text-[11px] text-slate-300 hover:border-cyan-500/50"
              >
                {t.venueExternal}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <NumField
                label="IMR %"
                value={params.imrPct}
                onChange={(v) => onChange({ imrPct: Math.min(100, Math.max(1, v)) })}
                min={1}
                max={100}
                step={1}
              />
              <NumField
                label="MMR %"
                value={params.mmrPct}
                onChange={(v) => onChange({ mmrPct: Math.min(params.imrPct, Math.max(0.5, v)) })}
                min={0.5}
                max={params.imrPct}
                step={0.5}
              />
              <NumField
                label="CMR %"
                value={params.cmrPct}
                onChange={(v) => onChange({ cmrPct: Math.min(params.mmrPct, Math.max(0, v)) })}
                min={0}
                max={params.mmrPct}
                step={0.5}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <NumField
                label={t.tradingFee}
                value={params.tradingFeePct}
                onChange={(v) => onChange({ tradingFeePct: Math.max(0, v) })}
                min={0}
                step={0.01}
                suffix="%"
              />
              <NumField
                label={t.slippage}
                value={params.slippagePct}
                onChange={(v) => onChange({ slippagePct: Math.max(0, v) })}
                min={0}
                step={0.01}
                suffix="%"
              />
            </div>

            <div className="text-[11px] text-slate-500">
              {t.wfFriction}: {fmtUsd(result.yields.entryExitFrictionUsd, 2)} (
              {fmtPct((result.yields.annualizedFrictionUsd / result.capital.totalCapitalUsd) * 100)}/yr)
            </div>
          </div>
        )}
      </section>
    </aside>
  );
};
