import React, { useMemo, useState } from 'react';
import NumberFlow from '@number-flow/react';
import type { EChartsCoreOption } from 'echarts/core';
import { calculateUnhedgedPayback } from '../engine';
import type { SimulationParams, SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { fmtCompactUsd, fmtNum, fmtPct, fmtPrice, fmtSignedUsd, fmtUsd } from '../utils/format';
import { BASE_TOOLTIP, CHART_THEME, EChart } from './charts/EChart';
import { InfoTooltip, Slider, Surface } from './ui/primitives';

interface UnhedgedPaybackCardProps {
  result: SimulationResult;
  poolTvlUsd: number;
  lang: Lang;
  onApplyParams?: (patch: Partial<SimulationParams>) => void;
}

function formatPaybackDuration(days: number | null, isRu: boolean): { primary: string; secondary: string } {
  if (days === null || !Number.isFinite(days)) {
    return { primary: '∞', secondary: isRu ? 'APR = 0%' : 'APR = 0%' };
  }
  if (days < 1) {
    return { primary: isRu ? '<1 дня' : '<1 day', secondary: '0.0 mo' };
  }
  const months = days / 30.4375;
  if (days >= 730) {
    const yrs = days / 365;
    return {
      primary: `${yrs.toFixed(2)} ${isRu ? 'лет' : 'yrs'}`,
      secondary: `${Math.round(days)} ${isRu ? 'дн.' : 'd'}`,
    };
  }
  return {
    primary: `${Math.round(days)} ${isRu ? 'дн.' : 'd'}`,
    secondary: `${months.toFixed(1)} ${isRu ? 'мес.' : 'mo'}`,
  };
}

export const UnhedgedPaybackCard: React.FC<UnhedgedPaybackCardProps> = ({
  result,
  poolTvlUsd,
  lang,
  onApplyParams,
}) => {
  const isRu = lang === 'ru';
  const { params: p } = result;

  // Allow independent budget override or direct sync with sidebar total capital
  const [customBudget, setCustomBudget] = useState<number | null>(null);
  const [selectedDropPct, setSelectedDropPct] = useState<number>(99);
  const [tvlDilutionEnabled, setTvlDilutionEnabled] = useState<boolean>(true);

  const pb = useMemo(
    () =>
      calculateUnhedgedPayback(p, {
        totalBudgetUsd: customBudget ?? undefined,
        selectedDropPct,
        poolTvlUsd,
        tvlDilutionEnabled,
      }),
    [p, customBudget, selectedDropPct, poolTvlUsd, tvlDilutionEnabled]
  );

  const hasNoticeableDilution = pb.tvlDilutionEnabled && pb.dilutionDragPp >= 0.1;

  const selDur = formatPaybackDuration(pb.selectedDropScenario.paybackDays, isRu);
  const freeDur = formatPaybackDuration(pb.freeRollDays, isRu);
  const fullDur = formatPaybackDuration(pb.fullDepositPaybackDays, isRu);

  const chartOption = useMemo<EChartsCoreOption>(() => {
    const days = pb.curve.map((pt) => pt.day);
    const yieldLine = pb.curve.map((pt) => Number(pt.cumulativeYieldUsd.toFixed(2)));
    const lossVal = Number(pb.selectedDropScenario.litLossUsd.toFixed(2));
    const breakevenDay = pb.selectedDropScenario.paybackDays;

    // Find nearest plotted x-axis index for vertical breakeven markLine
    let beIndex: number | null = null;
    if (breakevenDay !== null && breakevenDay <= days[days.length - 1]) {
      let bestDiff = Infinity;
      days.forEach((d, idx) => {
        const diff = Math.abs(d - breakevenDay);
        if (diff < bestDiff) {
          bestDiff = diff;
          beIndex = idx;
        }
      });
    }

    return {
      backgroundColor: 'transparent',
      animationDuration: 240,
      grid: { top: 34, right: 20, bottom: 28, left: 58 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: 'rgba(255,255,255,0.2)' } },
        formatter: (paramsList: unknown) => {
          const items = paramsList as Array<{ dataIndex: number }>;
          const idx = items?.[0]?.dataIndex ?? 0;
          const pt = pb.curve[idx];
          if (!pt) return '';
          const netColor = pt.netPnlAtDropUsd >= 0 ? '#34D399' : '#F87171';
          return `
            <div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#A1A1AA;margin-bottom:4px">
              ${isRu ? 'День' : 'Day'} ${pt.day} (${(pt.day / 30.4375).toFixed(1)} ${isRu ? 'мес.' : 'mo'})
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;">
              <span style="color:#34D399">${isRu ? 'Накопл. доход LLP' : 'Cum. LLP Yield'}</span>
              <span style="font-family:${CHART_THEME.monoFont};font-weight:600">${fmtUsd(pt.cumulativeYieldUsd, 0)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;margin-top:2px;">
              <span style="color:#F87171">${isRu ? `Убыток LIT (−${selectedDropPct}%)` : `LIT Loss (−${selectedDropPct}%)`}</span>
              <span style="font-family:${CHART_THEME.monoFont};font-weight:600">−${fmtUsd(pt.selectedLossUsd, 0)}</span>
            </div>
            <div style="margin-top:5px;padding-top:5px;border-top:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;gap:14px;">
              <span style="color:#A1A1AA">${isRu ? 'Чистый итог PnL' : 'Net PnL'}</span>
              <span style="font-family:${CHART_THEME.monoFont};font-weight:600;color:${netColor}">${fmtSignedUsd(pt.netPnlAtDropUsd, 0)}</span>
            </div>
          `;
        },
      },
      legend: {
        top: 0,
        right: 4,
        itemWidth: 10,
        itemHeight: 3,
        textStyle: { color: CHART_THEME.textSecondary, fontSize: 10 },
      },
      xAxis: {
        type: 'category',
        data: days.map((d) => `${d}${isRu ? 'д' : 'd'}`),
        boundaryGap: false,
        axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
        axisTick: { show: false },
        axisLabel: {
          color: CHART_THEME.textMuted,
          fontSize: 10,
          fontFamily: CHART_THEME.monoFont,
        },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
        axisLabel: {
          color: CHART_THEME.textMuted,
          fontSize: 10,
          fontFamily: CHART_THEME.monoFont,
          formatter: (v: number) =>
            v >= 1000 ? `$${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : `$${Math.round(v)}`,
        },
      },
      series: [
        {
          name: isRu ? 'Накопленный доход LLP ($)' : 'Cumulative LLP Yield ($)',
          type: 'line',
          data: yieldLine,
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 2.3, color: CHART_THEME.positive },
          itemStyle: { color: CHART_THEME.positive },
          areaStyle: { color: 'rgba(52, 211, 153, 0.12)' },
          markLine: {
            symbol: ['none', 'none'],
            silent: true,
            data: [
              {
                yAxis: lossVal,
                lineStyle: { color: CHART_THEME.negative, type: 'dashed', width: 1.5 },
                label: {
                  formatter: `${isRu ? 'Убыток LIT' : 'LIT Loss'} ${fmtUsd(lossVal, 0)}`,
                  position: 'insideStartTop',
                  color: '#FCA5A5',
                  fontSize: 10,
                  fontFamily: CHART_THEME.monoFont,
                },
              },
              ...(beIndex !== null && breakevenDay !== null
                ? [
                    {
                      xAxis: beIndex,
                      lineStyle: { color: CHART_THEME.accent, type: 'dashed', width: 1.5 },
                      label: {
                        formatter: `${isRu ? 'Окуп' : 'Breakeven'}: ${Math.round(breakevenDay)}${isRu ? 'д' : 'd'}`,
                        position: 'end',
                        distance: 4,
                        color: '#93C5FD',
                        fontSize: 10,
                        fontFamily: CHART_THEME.monoFont,
                      },
                    },
                  ]
                : []),
            ],
          },
        },
      ],
    };
  }, [pb.curve, pb.selectedDropScenario, selectedDropPct, isRu]);

  return (
    <Surface className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 xl:flex-row xl:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-[#FAFAFA]">
              {isRu
                ? 'Калькулятор позиции LLP и срока окупа (БЕЗ хеджа LIT)'
                : 'Unhedged LLP Position Sizing & Payback Calculator'}
            </h2>
            <span className="rounded-md border border-[#34D399]/30 bg-[#34D399]/10 px-2 py-0.5 font-mono-num text-[10px] font-medium text-[#34D399]">
              {isRu ? '0% шорт · 10 USDC / 1 LIT' : '0% Hedge · 10 USDC / 1 LIT'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#71717A]">
            {isRu
              ? 'Введи общую сумму вложений — калькулятор разделит её на пул LLP и покупку LIT и посчитает, через сколько дней доходность LLP окупит просадку LIT (вплоть до −99% Free-Roll) и весь депозит.'
              : 'Enter total invested capital to compute the exact USDC/LIT split and how many days of LLP yield are required to break even on any LIT drawdown (up to −99% Free-Roll) or recover 100% of principal.'}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTvlDilutionEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
              tvlDilutionEnabled
                ? 'border-[#FBBF24]/40 bg-[#FBBF24]/10 text-[#FCD34D]'
                : 'border-white/[0.10] bg-[#141417] text-[#8E8E98] hover:text-[#FAFAFA]'
            }`}
            title={
              isRu
                ? 'Учитывает размытие доходности пула LLP при входе крупного депозита: APR_post = APR × TVL / (TVL + депозит)'
                : 'Accounts for LLP pool TVL dilution on large deposits: APR_post = APR × TVL / (TVL + deposit)'
            }
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${tvlDilutionEnabled ? 'bg-[#FBBF24]' : 'bg-[#52525B]'}`}
            />
            <span>{isRu ? 'Размытие TVL пула' : 'Pool TVL Dilution'}</span>
          </button>
        </div>
      </div>

      {/* Top Row: Budget Input + Exact Position Split Cards */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left 5 Cols: Total Budget + LIT Drop Stress */}
        <div className="space-y-4 rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-4 xl:col-span-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="llp-unhedged-budget" className="text-[#A1A1AA]">
                {isRu ? 'Сколько денег вкладываешь всего (USDC)' : 'Total Invested Capital (USDC)'}
              </label>
              <span className="font-mono-num text-[10px] text-[#71717A]">
                LLP TVL {fmtCompactUsd(pb.poolTvlUsd)}
              </span>
            </div>
            <input
              id="llp-unhedged-budget"
              type="number"
              min={100}
              step={500}
              value={Math.round(pb.totalBudgetUsd)}
              onChange={(e) => {
                const v = Math.max(100, Number(e.target.value) || 100);
                setCustomBudget(v);
              }}
              className="w-full rounded-lg border border-white/[0.10] bg-[#111113] px-3 py-2 font-mono-num text-base font-semibold text-[#FAFAFA] outline-none focus:border-[#3B82F6]"
            />
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: '$10k', val: 10_000 },
                { label: '$100k', val: 100_000 },
                { label: '$1M', val: 1_000_000 },
                { label: '$10M', val: 10_000_000 },
                { label: '$50M', val: 50_000_000 },
                { label: '$100M', val: 100_000_000 },
                { label: '$1B', val: 1_000_000_000 },
              ].map((preset) => {
                const active = Math.abs(pb.totalBudgetUsd - preset.val) / preset.val < 0.005;
                return (
                  <button
                    key={preset.val}
                    type="button"
                    onClick={() => setCustomBudget(preset.val)}
                    className={`rounded-md border px-2 py-0.5 font-mono-num text-[10px] transition-colors ${
                      active
                        ? 'border-white/[0.24] bg-white/[0.10] text-[#FAFAFA]'
                        : 'border-white/[0.07] text-[#71717A] hover:text-[#D4D4D8]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inline Market Inputs (LLP APR, LIT Price, Compounding) — Self-Contained Full-Canvas */}
          {onApplyParams && (
            <div className="grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-3">
              <div className="space-y-1">
                <label className="block text-[10px] text-[#71717A]">LLP APR (%)</label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={Number(p.llpAprPct.toFixed(2))}
                  onChange={(e) => onApplyParams({ llpAprPct: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full rounded-lg border border-white/[0.09] bg-[#111113] px-2.5 py-1 font-mono-num text-xs text-[#FAFAFA] outline-none focus:border-[#3B82F6]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] text-[#71717A]">LIT Price ($)</label>
                <input
                  type="number"
                  min={0.01}
                  step={0.05}
                  value={Number(p.litPrice.toFixed(4))}
                  onChange={(e) =>
                    onApplyParams({ litPrice: Math.max(0.01, Number(e.target.value) || 0.01) })
                  }
                  className="w-full rounded-lg border border-white/[0.09] bg-[#111113] px-2.5 py-1 font-mono-num text-xs text-[#FAFAFA] outline-none focus:border-[#3B82F6]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] text-[#71717A]">
                  {isRu ? 'Реинвест LLP' : 'Compound'}
                </label>
                <button
                  type="button"
                  onClick={() => onApplyParams({ compoundLlp: !p.compoundLlp })}
                  className={`w-full rounded-lg border px-2 py-1 font-mono-num text-xs transition-colors ${
                    p.compoundLlp
                      ? 'border-[#34D399]/40 bg-[#34D399]/15 font-medium text-[#34D399]'
                      : 'border-white/[0.09] bg-[#111113] text-[#8E8E98] hover:text-[#FAFAFA]'
                  }`}
                >
                  {p.compoundLlp ? (isRu ? 'ВКЛ (1д)' : 'ON (Daily)') : isRu ? 'ВЫКЛ' : 'OFF'}
                </button>
              </div>
            </div>
          )}

          {/* LIT Drop Stress Slider */}
          <div className="space-y-2 border-t border-white/[0.06] pt-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A1A1AA]">
                {isRu ? 'Сценарий падения цены LIT' : 'LIT Price Drop Stress'}
              </span>
              <span className="font-mono-num font-semibold text-[#F87171]">
                −{selectedDropPct}%{' '}
                <span className="text-[11px] font-normal text-[#8E8E98]">
                  ({fmtPrice(pb.litPrice, 3)} → {fmtPrice(pb.selectedDropScenario.endLitPrice, 3)})
                </span>
              </span>
            </div>
            <Slider
              value={selectedDropPct}
              min={10}
              max={100}
              step={1}
              onValueChange={setSelectedDropPct}
              accent="blue"
            />
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: '−25%', val: 25 },
                { label: '−50%', val: 50 },
                { label: '−75%', val: 75 },
                { label: '−90%', val: 90 },
                { label: '−99% (Free-Roll)', val: 99 },
              ].map((pr) => (
                <button
                  key={pr.val}
                  type="button"
                  onClick={() => setSelectedDropPct(pr.val)}
                  className={`rounded-md border px-2 py-0.5 font-mono-num text-[10px] transition-colors ${
                    selectedDropPct === pr.val
                      ? 'border-[#F87171]/40 bg-[#F87171]/15 text-[#FCA5A5]'
                      : 'border-white/[0.07] text-[#71717A] hover:text-[#D4D4D8]'
                  }`}
                >
                  {pr.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-white/[0.06] pt-2.5 font-mono-num text-[11px] text-[#71717A]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                LLP APR{' '}
                {hasNoticeableDilution ? (
                  <>
                    <span className="line-through text-[#63636E]">
                      {fmtPct(pb.headlineLlpAprPct, 1)}
                    </span>{' '}
                    <strong className="text-[#FCD34D]">{fmtPct(pb.llpAprPct, 2)}</strong>
                  </>
                ) : (
                  <strong className="text-[#FAFAFA]">{fmtPct(pb.llpAprPct, 2)}</strong>
                )}
              </span>
              <span>
                {isRu ? 'Доля пула' : 'Pool Share'}{' '}
                <strong className={pb.poolSharePct >= 10 ? 'text-[#FCD34D]' : 'text-[#FAFAFA]'}>
                  {pb.poolSharePct < 0.01 ? '<0.01%' : `${pb.poolSharePct.toFixed(2)}%`}
                </strong>
              </span>
              <span>
                {isRu ? 'Эфф. APR' : 'Eff. APR'}{' '}
                <strong className="text-[#34D399]">{fmtPct(pb.effectiveUnhedgedAprPct, 2)}</strong>
              </span>
            </div>

            {hasNoticeableDilution && (
              <div className="rounded-lg border border-[#FBBF24]/25 bg-[#FBBF24]/[0.07] px-2.5 py-2 font-sans text-[11px] leading-snug text-[#FCD34D]">
                {isRu ? (
                  <>
                    <strong>Размытие TVL пула:</strong> твой депозит увеличит TVL LLP с{' '}
                    <span className="font-mono-num">{fmtCompactUsd(pb.poolTvlUsd)}</span> до{' '}
                    <span className="font-mono-num">{fmtCompactUsd(pb.postDepositPoolTvlUsd)}</span>{' '}
                    (доля <span className="font-mono-num">{pb.poolSharePct.toFixed(1)}%</span> от пирога{' '}
                    <span className="font-mono-num">{fmtCompactUsd(pb.poolAnnualFeePieUsd)}/г</span>),
                    роняя APR на{' '}
                    <span className="font-mono-num">−{pb.dilutionDragPp.toFixed(2)} п.п.</span>
                    {pb.litFloatSharePct >= 1 && (
                      <>
                        {' '}· Потребуется{' '}
                        <strong className="font-mono-num text-[#FCA5A5]">
                          {pb.litFloatSharePct.toFixed(1)}% всего float LIT
                        </strong>{' '}
                        (250M)!
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <strong>TVL Dilution Impact:</strong> deposit expands LLP TVL from{' '}
                    <span className="font-mono-num">{fmtCompactUsd(pb.poolTvlUsd)}</span> to{' '}
                    <span className="font-mono-num">{fmtCompactUsd(pb.postDepositPoolTvlUsd)}</span>{' '}
                    (<span className="font-mono-num">{pb.poolSharePct.toFixed(1)}%</span> share of{' '}
                    <span className="font-mono-num">{fmtCompactUsd(pb.poolAnnualFeePieUsd)}/yr</span> pie),
                    compressing APR by{' '}
                    <span className="font-mono-num">−{pb.dilutionDragPp.toFixed(2)} pp</span>.
                    {pb.litFloatSharePct >= 1 && (
                      <>
                        {' '}Requires{' '}
                        <strong className="font-mono-num text-[#FCA5A5]">
                          {pb.litFloatSharePct.toFixed(1)}% of LIT float
                        </strong>{' '}
                        (250M)!
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right 7 Cols: Exact Position Split + 3 Payback Horizon Cards */}
        <div className="space-y-3.5 xl:col-span-7">
          {/* Position Split Cards */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-white/[0.10] bg-[#0A0A0B] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#FAFAFA]">
                  <span className="h-2 w-2 rounded-full bg-[#FAFAFA]" />
                  {isRu ? '1. Вложить в пул LLP (USDC)' : '1. Deposit into LLP (USDC)'}
                </span>
                <span className="font-mono-num text-[11px] text-[#8E8E98]">
                  {pb.llpSharePct.toFixed(1)}%
                </span>
              </div>
              <div className="mt-2 font-mono-num text-2xl font-semibold text-[#FAFAFA]">
                <NumberFlow
                  locales="en-US"
                  value={pb.llpDepositUsd}
                  format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }}
                />
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-2 font-mono-num text-[11px]">
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">
                    {isRu ? 'В день' : 'Daily'}
                  </div>
                  <div className="text-[#34D399]">+{fmtUsd(pb.llpDailyUsd, 2)}</div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">
                    {isRu ? 'В месяц' : 'Monthly'}
                  </div>
                  <div className="text-[#34D399]">+{fmtUsd(pb.llpMonthlyUsd, 0)}</div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">
                    {isRu ? 'В год' : 'Yearly'}
                  </div>
                  <div className="text-[#34D399]">+{fmtUsd(pb.llpAnnualUsd, 0)}</div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#3B82F6]/30 bg-[#3B82F6]/[0.05] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#93C5FD]">
                  <span className="h-2 w-2 rounded-full bg-[#3B82F6]" />
                  {isRu ? '2. Купить и застейкать LIT' : '2. Buy & Stake LIT'}
                </span>
                <span className="font-mono-num text-[11px] text-[#8E8E98]">
                  {pb.litSharePct.toFixed(1)}%
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2 font-mono-num">
                <span className="text-2xl font-semibold text-[#FAFAFA]">
                  <NumberFlow
                    locales="en-US"
                    value={pb.stakedLitUsd}
                    format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }}
                  />
                </span>
                <span className="text-xs text-[#93C5FD]">({fmtNum(pb.stakedLitQty, 1)} LIT)</span>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-2 font-mono-num text-[11px]">
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">
                    {isRu ? `Риск при −${selectedDropPct}%` : `Loss at −${selectedDropPct}%`}
                  </div>
                  <div className="font-semibold text-[#F87171]">
                    −{fmtUsd(pb.selectedDropScenario.litLossUsd, 0)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">
                    {isRu ? 'Стейк LIT (флэт)' : 'Staking (flat)'}
                  </div>
                  <div className="text-[#D4D4D8]">+{fmtUsd(pb.stakeAnnualFlatUsd, 0)}/yr</div>
                </div>
              </div>
            </div>
          </div>

          {/* 3 Payback Horizon Hero Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#3B82F6]/30 bg-[#0A0A0B] p-3.5">
              <div className="flex items-center justify-between text-[10px] text-[#8E8E98]">
                <span>
                  {isRu ? `Окуп просадки LIT (−${selectedDropPct}%)` : `Recover LIT −${selectedDropPct}%`}
                </span>
                <InfoTooltip
                  content={
                    isRu
                      ? 'Через сколько дней доход LLP (плюс стейкинг LIT по сниженной цене) полностью покроет убыток от падения LIT и выведет весь портфель в 0.'
                      : 'Days until cumulative LLP yield (plus staking valued at the lower LIT price) fully offsets the LIT spot loss.'
                  }
                />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 whitespace-nowrap font-mono-num">
                <span className="text-lg font-semibold text-[#3B82F6]">{selDur.primary}</span>
                <span className="text-[11px] text-[#8E8E98]">{selDur.secondary}</span>
              </div>
              <div className="mt-1 font-mono-num text-[10px] text-[#63636E]">
                {pb.selectedDropScenario.paybackDateIso
                  ? `${isRu ? 'К дате' : 'By'} ${pb.selectedDropScenario.paybackDateIso}`
                  : '—'}
              </div>
            </div>

            <div className="rounded-xl border border-[#34D399]/30 bg-[#0A0A0B] p-3.5">
              <div className="flex items-center justify-between text-[10px] text-[#8E8E98]">
                <span>{isRu ? 'Полный Free-Roll (LIT → $0)' : 'Full Free-Roll (LIT → $0)'}</span>
                <InfoTooltip
                  content={
                    isRu
                      ? 'Через сколько дней чистый доход LLP в USDC покроет 100% суммы, потраченной на покупку LIT. После этого дня потерять тело вложений уже невозможно даже при обнулении LIT.'
                      : 'Days until LLP USDC yield alone pays back 100% of the money spent buying LIT. Even if LIT goes to $0, your principal is safe.'
                  }
                />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 whitespace-nowrap font-mono-num">
                <span className="text-lg font-semibold text-[#34D399]">{freeDur.primary}</span>
                <span className="text-[11px] text-[#8E8E98]">{freeDur.secondary}</span>
              </div>
              <div className="mt-1 font-mono-num text-[10px] text-[#63636E]">
                {isRu ? 'Отбить' : 'Cover'} {fmtUsd(pb.stakedLitUsd, 0)} LIT
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#0A0A0B] p-3.5">
              <div className="flex items-center justify-between text-[10px] text-[#8E8E98]">
                <span>{isRu ? '100% окуп всего депозита' : '100% Full Deposit ROI'}</span>
                <InfoTooltip
                  content={
                    isRu
                      ? 'Срок удвоения вложенного капитала (чистая прибыль = 100% всей вложенной суммы при сохранении текущей цены LIT).'
                      : 'Time for total profit (LLP + LIT staking) to equal 100% of your entire invested capital at flat LIT price.'
                  }
                />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 whitespace-nowrap font-mono-num">
                <span className="text-lg font-semibold text-[#FAFAFA]">{fullDur.primary}</span>
                <span className="text-[11px] text-[#8E8E98]">{fullDur.secondary}</span>
              </div>
              <div className="mt-1 font-mono-num text-[10px] text-[#63636E]">
                +{fmtUsd(pb.totalMonthlyFlatUsd, 0)}/{isRu ? 'мес' : 'mo'} ({isRu ? 'флэт' : 'flat'})
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Payback Intersection Chart + 5-Scenario Drawdown Table */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-4 xl:col-span-6">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#FAFAFA]">
              {isRu
                ? `График выхода в безубыток (LIT −${selectedDropPct}%)`
                : `Breakeven Intersection Curve (LIT −${selectedDropPct}%)`}
            </h3>
            <span className="font-mono-num text-[10px] text-[#71717A]">
              {isRu ? 'Пересечение = день окупа' : 'Intersection = Payback Day'}
            </span>
          </div>
          <EChart option={chartOption} height={225} />
        </div>

        <div className="overflow-x-auto rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-4 xl:col-span-6">
          <div className="mb-2.5 flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#FAFAFA]">
              {isRu
                ? 'Таблица окупа по просадке LIT (клик для выбора)'
                : 'Payback Matrix by LIT Drawdown (click to focus)'}
            </h3>
            <span className="font-mono-num text-[10px] text-[#71717A]">
              {fmtUsd(pb.totalBudgetUsd, 0)} {isRu ? 'вложено' : 'invested'}
            </span>
          </div>
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.07] text-[10px] text-[#63636E]">
                <th className="py-2 pr-2 font-medium">{isRu ? 'Падение LIT' : 'LIT Drop'}</th>
                <th className="px-2 py-2 text-right font-medium">{isRu ? 'Убыток $' : 'LIT Loss'}</th>
                <th className="px-2 py-2 text-right font-medium">{isRu ? 'Окуп (дн / мес)' : 'Payback'}</th>
                <th className="px-2 py-2 text-right font-medium">{isRu ? 'Дата окупа' : 'Breakeven'}</th>
                <th className="pl-2 py-2 text-right font-medium">{isRu ? 'Итог за 1г' : '1Y Net PnL'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] font-mono-num text-[11px]">
              {pb.scenarios.map((sc) => {
                const active = selectedDropPct === sc.litDropPct;
                const dur = formatPaybackDuration(sc.paybackDays, isRu);
                return (
                  <tr
                    key={sc.litDropPct}
                    onClick={() => setSelectedDropPct(sc.litDropPct)}
                    className={`cursor-pointer transition-colors ${
                      active ? 'bg-[#3B82F6]/15' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <td className="py-2 pr-2">
                      <span className="font-semibold text-[#F87171]">−{sc.litDropPct}%</span>{' '}
                      <span className="text-[10px] text-[#71717A]">
                        ({fmtPrice(sc.endLitPrice, 2)})
                      </span>
                    </td>
                    <td className="px-2 py-2 text-right text-[#E4E4E7]">
                      −{fmtUsd(sc.litLossUsd, 0)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-semibold text-[#FAFAFA]">
                      {dur.primary}{' '}
                      <span className="font-normal text-[#8E8E98]">({dur.secondary})</span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right text-[#A1A1AA]">
                      {sc.paybackDateIso ?? '—'}
                    </td>
                    <td
                      className={`whitespace-nowrap pl-2 py-2 text-right font-semibold ${
                        sc.profit1YrAfterDropUsd >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                      }`}
                    >
                      {fmtSignedUsd(sc.profit1YrAfterDropUsd, 0)}{' '}
                      <span className="text-[10px] font-normal">
                        ({fmtPct(sc.roi1YrAfterDropPct, 1, true)})
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Surface>
  );
};
