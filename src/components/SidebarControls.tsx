import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { LighterLiveSnapshot, SimulationParams, SimulationResult } from '../engine';
import { HISTORICAL_ANCHORS, HISTORICAL_FUNDING_STATS } from '../data/lighterHistory';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { fmtNum, fmtUsd } from '../utils/format';
import {
  CollapsibleSection,
  InfoTooltip,
  SegmentedControl,
  Slider,
  Surface,
  Switch,
} from './ui/primitives';

interface SidebarControlsProps {
  params: SimulationParams;
  result: SimulationResult;
  snapshot: LighterLiveSnapshot;
  lang: Lang;
  onChange: (patch: Partial<SimulationParams>) => void;
}

function InlineField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  prefix,
  suffix,
  tooltip,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  prefix?: string;
  suffix?: string;
  tooltip?: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-1 text-[11px] text-[#8E8E98]">
        <span>{label}</span>
        {tooltip && <InfoTooltip content={tooltip} />}
      </div>
      <div className="relative flex items-center">
        {prefix && (
          <span className="pointer-events-none absolute left-2.5 text-xs font-mono-num text-[#63636E]">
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
          className={`w-full rounded-lg border border-white/[0.08] bg-[#0A0A0B] py-1.5 text-[13px] font-mono-num text-[#FAFAFA] outline-none transition-colors hover:border-white/[0.14] focus:border-[#3B82F6]/70 ${
            prefix ? 'pl-6' : 'pl-2.5'
          } ${suffix ? 'pr-8' : 'pr-2.5'}`}
        />
        {suffix && (
          <span className="pointer-events-none absolute right-2.5 text-[11px] font-mono-num text-[#63636E]">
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
  const fundingVenues = [
    { id: 'hist', label: lang === 'ru' ? 'Ист. 337д' : 'Hist 337d', value: HISTORICAL_FUNDING_STATS.meanAprPct },
    { id: '90d', label: lang === 'ru' ? 'Ср. 90д' : '90d Avg', value: HISTORICAL_FUNDING_STATS.recent90dAvgAprPct },
    { id: 'lighter', label: 'Lighter', value: venueMap.lighter ?? -15.77 },
    { id: 'hl', label: 'HL', value: venueMap.hyperliquid ?? 10.95 },
    { id: 'bybit', label: 'Bybit', value: venueMap.bybit ?? -38.48 },
    { id: 'zero', label: '0%', value: 0 },
  ];
  const litPriceAnchors = [
    { id: 'bottom', label: lang === 'ru' ? 'Дно' : 'ATL', price: HISTORICAL_ANCHORS.bottom.price },
    { id: 'now', label: lang === 'ru' ? 'Сейчас' : 'Now', price: Number(snapshot.litPrice.toFixed(4)) },
    { id: 'launch', label: lang === 'ru' ? 'Старт' : 'Launch', price: HISTORICAL_ANCHORS.launch.price },
    { id: 'top', label: lang === 'ru' ? 'Хай' : 'ATH', price: HISTORICAL_ANCHORS.top.price },
  ];

  const heroUnit =
    params.sizingMode === 'staked_lit' ? 'LIT' : params.sizingMode === 'llp_deposit' ? 'USDC' : 'USD';

  return (
    <Surface padded={false} className="divide-y divide-white/[0.07]">
      {/* Section 1: Position Sizing (Morpho Vault input style) */}
      <div className="space-y-4 p-5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
            {t.secSizing}
          </span>
          <span className="font-mono-num text-[11px] text-[#63636E]">
            {fmtNum(result.capital.stakedLitQty, 0)} LIT · {fmtUsd(result.capital.llpDepositUsd)} LLP
          </span>
        </div>

        <SegmentedControl
          value={params.sizingMode}
          onChange={(mode) => {
            let nextInput = params.inputAmount;
            if (mode === 'llp_deposit') nextInput = Math.round(result.capital.llpDepositUsd);
            if (mode === 'total_capital') nextInput = Math.round(result.capital.totalCapitalUsd);
            if (mode === 'staked_lit') nextInput = Math.round(result.capital.stakedLitQty);
            onChange({ sizingMode: mode, inputAmount: Math.max(1, nextInput) });
          }}
          options={[
            { value: 'llp_deposit', label: 'LLP USDC' },
            { value: 'total_capital', label: lang === 'ru' ? 'Капитал $' : 'Total $' },
            { value: 'staked_lit', label: 'LIT' },
          ]}
        />

        {/* Tactile Hero Numeric Input */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0A0A0B] px-3.5 py-2.5 transition-colors focus-within:border-[#3B82F6]/60">
          <div className="text-[11px] text-[#71717A]">
            {params.sizingMode === 'total_capital'
              ? t.sizingTotal
              : params.sizingMode === 'llp_deposit'
                ? t.sizingLlp
                : t.sizingLit}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <input
              type="number"
              min={1}
              step={params.sizingMode === 'staked_lit' ? 100 : 1000}
              value={Number.isFinite(params.inputAmount) ? params.inputAmount : 0}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed)) onChange({ inputAmount: Math.max(1, parsed) });
              }}
              className="w-full bg-transparent text-2xl font-semibold tracking-tight font-mono-num text-[#FAFAFA] outline-none"
            />
            <span className="shrink-0 rounded-md border border-white/[0.08] bg-[#161619] px-2 py-1 text-[11px] font-medium font-mono-num text-[#A1A1AA]">
              {heroUnit}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <InlineField
            label={t.usdcPerLit}
            value={params.usdcPerLit}
            onChange={(v) => onChange({ usdcPerLit: Math.max(0.1, v) })}
            min={0.1}
            step={1}
          />
          <InlineField
            label={t.llpUtilization}
            value={params.llpUtilizationPct}
            onChange={(v) => onChange({ llpUtilizationPct: Math.min(100, Math.max(1, v)) })}
            min={1}
            max={100}
            step={5}
            suffix="%"
          />
        </div>

        {/* Holding Horizon */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#8E8E98]">{t.horizonDays}</span>
            <span className="font-mono-num text-[#FAFAFA]">
              {params.horizonDays}
              {t.daysUnit}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {horizonPills.map((d) => {
              const active = params.horizonDays === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChange({ horizonDays: d })}
                  className={`rounded-md border py-1 text-[11px] font-mono-num transition-colors ${
                    active
                      ? 'border-white/[0.20] bg-white/[0.09] text-[#FAFAFA]'
                      : 'border-white/[0.06] bg-[#0A0A0B] text-[#71717A] hover:border-white/[0.12] hover:text-[#D4D4D8]'
                  }`}
                >
                  {d}d
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Section 2: LIT Purchase Price & Yields */}
      <div className="space-y-3.5 p-5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
            {t.secMarket}
          </span>
          <span className="font-mono-num text-[11px] text-[#63636E]">
            LIT {fmtUsd(result.capital.stakedLitUsd)}
          </span>
        </div>

        {/* Prominent LIT Buy Price + Historical Bottom / Now / Top Anchors */}
        <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0A0A0B] p-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-[#D4D4D8]">{t.litPrice}</span>
            <InfoTooltip
              content={
                lang === 'ru'
                  ? 'Цена покупки токена LIT определяет, сколько капитала заморожено на каждые $10 в LLP. На дне ($0.78) эфф. капитала 92.8%, на хае ($5.56) — только 64.3%.'
                  : 'Your LIT acquisition price directly sets capital locked per $10 in LLP: 92.8% efficiency at $0.78 ATL vs only 64.3% at $5.56 ATH.'
              }
            />
          </div>
          <div className="relative flex items-center">
            <span className="pointer-events-none absolute left-2.5 text-sm font-mono-num text-[#63636E]">
              $
            </span>
            <input
              type="number"
              min={0.01}
              step={0.05}
              value={Number.isFinite(params.litPrice) ? params.litPrice : 0}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed)) onChange({ litPrice: Math.max(0.01, parsed) });
              }}
              className="w-full rounded-lg border border-white/[0.08] bg-[#111113] py-1.5 pl-6 pr-2.5 text-base font-semibold font-mono-num text-[#FAFAFA] outline-none transition-colors focus:border-[#3B82F6]/70"
            />
          </div>
          <div className="grid grid-cols-4 gap-1">
            {litPriceAnchors.map((a) => {
              const active = Math.abs(params.litPrice - a.price) < 0.03;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onChange({ litPrice: a.price })}
                  className={`flex flex-col items-center rounded-md border py-1 text-[10px] transition-colors ${
                    active
                      ? 'border-[#3B82F6]/50 bg-[#3B82F6]/[0.14] text-[#FAFAFA]'
                      : 'border-white/[0.06] bg-[#111113] text-[#8E8E98] hover:border-white/[0.15] hover:text-[#FAFAFA]'
                  }`}
                >
                  <span>{a.label}</span>
                  <span className="font-mono-num text-[10px] text-[#A1A1AA]">
                    ${a.price.toFixed(2)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <InlineField
            label="LLP APR"
            value={params.llpAprPct}
            onChange={(v) => onChange({ llpAprPct: v })}
            step={0.5}
            suffix="%"
          />
          <InlineField
            label={lang === 'ru' ? 'Стейк LIT' : 'Stake APR'}
            value={params.litStakingAprPct}
            onChange={(v) => onChange({ litStakingAprPct: Math.max(0, v) })}
            min={0}
            step={0.5}
            suffix="%"
          />
          <InlineField
            label={lang === 'ru' ? 'Безриск.' : 'Risk-Free'}
            value={params.riskFreeAprPct}
            onChange={(v) => onChange({ riskFreeAprPct: v })}
            step={0.25}
            suffix="%"
          />
        </div>

        <div className="flex items-center justify-between pt-0.5 text-xs text-[#A1A1AA]">
          <span>{t.compoundLlp}</span>
          <Switch
            checked={params.compoundLlp}
            onCheckedChange={(checked) => onChange({ compoundLlp: checked })}
            ariaLabel={t.compoundLlp}
          />
        </div>
      </div>

      {/* Section 3: LIT Perp Hedge & Margin */}
      <div className="space-y-4 p-5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
            {t.secHedge}
          </span>
          <Switch
            checked={params.hedgeEnabled}
            onCheckedChange={(checked) => onChange({ hedgeEnabled: checked })}
            ariaLabel={t.enableHedge}
          />
        </div>

        {params.hedgeEnabled && (
          <div className="space-y-4">
            {/* Hedge Ratio Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#8E8E98]">{t.hedgeRatio}</span>
                <span className="font-mono-num text-[#FAFAFA]">{params.hedgeRatioPct}%</span>
              </div>
              <Slider
                value={params.hedgeRatioPct}
                min={0}
                max={100}
                step={5}
                onValueChange={(v) => onChange({ hedgeRatioPct: v })}
                accent="neutral"
              />
            </div>

            {/* Hedge Sizing Mode */}
            <SegmentedControl
              value={params.hedgeSizingMode}
              onChange={(mode) => onChange({ hedgeSizingMode: mode })}
              options={[
                { value: 'leverage', label: t.hedgeModeLeverage },
                { value: 'target_pump', label: t.hedgeModeTargetPump },
              ]}
            />

            {params.hedgeSizingMode === 'leverage' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#8E8E98]">{t.hedgeLeverage}</span>
                  <span className="font-mono-num text-[#FAFAFA]">
                    {fmtNum(params.hedgeLeverage, 2)}x{' '}
                    <span className="text-[#63636E]">
                      / {fmtNum(result.capital.maxAllowedLeverage, 0)}x max
                    </span>
                  </span>
                </div>
                <Slider
                  value={params.hedgeLeverage}
                  min={0.5}
                  max={Math.max(5, result.capital.maxAllowedLeverage)}
                  step={0.1}
                  onValueChange={(v) => onChange({ hedgeLeverage: Number(v.toFixed(2)) })}
                  accent={params.hedgeLeverage >= 3.5 ? 'rose' : 'blue'}
                />
                <div className="grid grid-cols-6 gap-1">
                  {[0.8, 1, 1.5, 2, 3, 5].map((lv) => {
                    const active = Math.abs(params.hedgeLeverage - lv) < 0.05;
                    return (
                      <button
                        key={lv}
                        type="button"
                        onClick={() => onChange({ hedgeLeverage: lv })}
                        className={`rounded-md border py-1 text-[10px] font-mono-num transition-colors ${
                          active
                            ? 'border-white/[0.20] bg-white/[0.09] text-[#FAFAFA]'
                            : 'border-white/[0.06] bg-[#0A0A0B] text-[#71717A] hover:border-white/[0.12] hover:text-[#D4D4D8]'
                        }`}
                      >
                        {lv}x
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#8E8E98]">{t.targetPumpSurvival}</span>
                  <span className="font-mono-num text-[#34D399]">
                    +{params.targetPumpSurvivalPct}%
                  </span>
                </div>
                <Slider
                  value={params.targetPumpSurvivalPct}
                  min={15}
                  max={250}
                  step={5}
                  onValueChange={(v) => onChange({ targetPumpSurvivalPct: v })}
                  accent="emerald"
                />
                <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#0A0A0B] px-3 py-1.5 text-[11px]">
                  <span className="text-[#71717A]">{t.solvedLeverage}</span>
                  <span className="font-mono-num text-[#FAFAFA]">
                    {fmtNum(result.capital.effectiveLeverage, 2)}x ({fmtUsd(result.capital.hedgeMarginUsd)})
                  </span>
                </div>
              </div>
            )}

            {result.capital.isLeverageExceedingMax && (
              <div className="flex items-center gap-2 rounded-lg border border-[#F87171]/30 bg-[#F87171]/[0.08] px-3 py-2 text-[11px] text-[#FCA5A5]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {t.maxLevWarn} ({fmtNum(result.capital.maxAllowedLeverage, 1)}x)
                </span>
              </div>
            )}

            {/* Funding Rate + Cross-Venue Pills */}
            <div className="space-y-2">
              <InlineField
                label={t.fundingApr}
                value={params.fundingAprPct}
                onChange={(v) => onChange({ fundingAprPct: v })}
                step={1}
                suffix="%"
                tooltip={
                  lang === 'ru'
                    ? 'Отрицательный фандинг = шорты платят лонгам (расход). Положительный = шортам доплачивают.'
                    : 'Negative funding = shorts pay longs (drag). Positive funding = longs pay shorts (extra yield).'
                }
              />
              <div className="grid grid-cols-2 gap-1.5">
                {fundingVenues.map((fv) => {
                  const active = Math.abs(params.fundingAprPct - fv.value) < 0.2;
                  return (
                    <button
                      key={fv.id}
                      type="button"
                      onClick={() => onChange({ fundingAprPct: fv.value })}
                      className={`flex items-center justify-between rounded-md border px-2 py-1 text-[10px] font-mono-num transition-colors ${
                        active
                          ? 'border-[#3B82F6]/45 bg-[#3B82F6]/[0.12] text-[#FAFAFA]'
                          : 'border-white/[0.06] bg-[#0A0A0B] text-[#8E8E98] hover:border-white/[0.14]'
                      }`}
                    >
                      <span>{fv.label}</span>
                      <span
                        className={
                          fv.value > 0
                            ? 'text-[#34D399]'
                            : fv.value < 0
                              ? 'text-[#F87171]'
                              : 'text-[#A1A1AA]'
                        }
                      >
                        {fv.value > 0 ? '+' : ''}
                        {fv.value.toFixed(1)}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Reserve */}
            <div className="grid grid-cols-2 gap-3">
              <InlineField
                label={lang === 'ru' ? 'Резерв % шорта' : 'Reserve % Short'}
                value={params.rebalanceReservePct}
                onChange={(v) => onChange({ rebalanceReservePct: Math.max(0, v) })}
                min={0}
                max={200}
                step={10}
                suffix="%"
              />
              <InlineField
                label={lang === 'ru' ? 'Доход резерва' : 'Reserve APR'}
                value={params.reserveAprPct}
                onChange={(v) => onChange({ reserveAprPct: Math.max(0, v) })}
                min={0}
                max={25}
                step={0.5}
                suffix="%"
              />
            </div>
          </div>
        )}
      </div>

      {/* Section 4: Advanced Venue Specs (Collapsible) */}
      <div className="px-5 py-3">
        <CollapsibleSection
          title={t.secAdvanced}
          meta={`${params.imrPct}/${params.mmrPct}/${params.cmrPct}%`}
          open={advancedOpen}
          onOpenChange={setAdvancedOpen}
        >
          <div className="space-y-3 pb-2">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onChange({ imrPct: 20, mmrPct: 12, cmrPct: 8, tradingFeePct: 0, slippagePct: 0.05 })
                }
                className="rounded-md border border-white/[0.08] bg-[#0A0A0B] px-2.5 py-1.5 text-[11px] text-[#D4D4D8] transition-colors hover:border-white/[0.18]"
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
                className="rounded-md border border-white/[0.08] bg-[#0A0A0B] px-2.5 py-1.5 text-[11px] text-[#D4D4D8] transition-colors hover:border-white/[0.18]"
              >
                {t.venueExternal}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <InlineField
                label="IMR %"
                value={params.imrPct}
                onChange={(v) => onChange({ imrPct: Math.min(100, Math.max(1, v)) })}
                min={1}
                max={100}
              />
              <InlineField
                label="MMR %"
                value={params.mmrPct}
                onChange={(v) => onChange({ mmrPct: Math.min(params.imrPct, Math.max(0.5, v)) })}
                min={0.5}
                max={params.imrPct}
                step={0.5}
              />
              <InlineField
                label="CMR %"
                value={params.cmrPct}
                onChange={(v) => onChange({ cmrPct: Math.min(params.mmrPct, Math.max(0, v)) })}
                min={0}
                max={params.mmrPct}
                step={0.5}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <InlineField
                label={t.tradingFee}
                value={params.tradingFeePct}
                onChange={(v) => onChange({ tradingFeePct: Math.max(0, v) })}
                min={0}
                step={0.01}
                suffix="%"
              />
              <InlineField
                label={t.slippage}
                value={params.slippagePct}
                onChange={(v) => onChange({ slippagePct: Math.max(0, v) })}
                min={0}
                step={0.01}
                suffix="%"
              />
            </div>
          </div>
        </CollapsibleSection>
      </div>
    </Surface>
  );
};
