import React, { useMemo, useState } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import { buildPriceScenarioCurve, evaluateStressScenario } from '../engine';
import type { SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { fmtPct, fmtPrice, fmtSignedUsd, fmtUsd } from '../utils/format';
import { BASE_TOOLTIP, CHART_THEME, EChart } from './charts/EChart';
import { Slider, StatusPill, Surface } from './ui/primitives';

interface StressTabProps {
  result: SimulationResult;
  lang: Lang;
}

export const StressTab: React.FC<StressTabProps> = ({ result, lang }) => {
  const t = TRANSLATIONS[lang];
  const { params: p, liquidation: l } = result;

  // Real Dec 5, 2026 Discord stress event (-13.67% LIT in 1 day)
  const [stressMovePct, setStressMovePct] = useState(-13.67);
  const [stressDays, setStressDays] = useState(1);

  const curve = useMemo(() => buildPriceScenarioCurve(p), [p]);
  const stress = useMemo(
    () => evaluateStressScenario(p, stressMovePct, stressDays),
    [p, stressMovePct, stressDays]
  );

  const payoffOption = useMemo<EChartsCoreOption>(() => {
    const hasLiqMarker = l.enabled && l.partialLiqMovePct !== null && l.partialLiqMovePct <= 200;

    return {
      backgroundColor: 'transparent',
      grid: { top: 34, right: 20, bottom: 32, left: 54 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: {
          type: 'cross',
          lineStyle: { color: 'rgba(255,255,255,0.18)', width: 1, type: 'dashed' },
          crossStyle: { color: 'rgba(255,255,255,0.12)' },
          label: { backgroundColor: '#1D1D21', fontFamily: CHART_THEME.monoFont, fontSize: 11 },
        },
        formatter: (paramsList: unknown) => {
          const list = Array.isArray(paramsList) ? paramsList : [];
          if (!list.length) return '';
          const move = Number(list[0].axisValue);
          const endPrice = p.litPrice * (1 + move / 100);
          const rows = list
            .map(
              (item: { seriesName: string; color: string; data: [number, number] }) =>
                `<div style="display:flex;justify-content:space-between;gap:16px;margin-top:4px;font-family:${CHART_THEME.monoFont}">
                  <span style="color:#A1A1AA"><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${item.color};margin-right:6px"></span>${item.seriesName}</span>
                  <span style="font-weight:600;color:${item.data[1] >= 0 ? '#34D399' : '#F87171'}">${fmtPct(item.data[1], 2, true)}</span>
                </div>`
            )
            .join('');
          return `<div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#FAFAFA;margin-bottom:4px">LIT ${move > 0 ? '+' : ''}${move}% · ${fmtPrice(endPrice, 3)}</div>${rows}`;
        },
      },
      legend: {
        top: 0,
        right: 8,
        itemWidth: 14,
        itemHeight: 3,
        textStyle: { color: CHART_THEME.textSecondary, fontSize: 11 },
      },
      xAxis: {
        type: 'value',
        min: -80,
        max: 200,
        axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
        splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
        axisLabel: {
          color: CHART_THEME.textMuted,
          fontSize: 11,
          fontFamily: CHART_THEME.monoFont,
          formatter: (v: number) => `${v > 0 ? '+' : ''}${v}%`,
        },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
        axisLabel: {
          color: CHART_THEME.textMuted,
          fontSize: 11,
          fontFamily: CHART_THEME.monoFont,
          formatter: (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(0)}%`,
        },
      },
      series: [
        {
          name: lang === 'ru' ? 'Текущая стратегия' : 'Current Strategy',
          type: 'line',
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 2.5, color: CHART_THEME.accent },
          itemStyle: { color: CHART_THEME.accent },
          data: curve.map((pt) => [pt.litMovePct, Number(pt.hedgedRoiPct.toFixed(2))]),
          markLine: {
            silent: true,
            symbol: ['none', 'none'],
            data: [
              {
                yAxis: 0,
                lineStyle: { color: 'rgba(255,255,255,0.16)', type: 'dashed', width: 1 },
                label: { show: false },
              },
              ...(hasLiqMarker
                ? [
                    {
                      xAxis: l.partialLiqMovePct!,
                      lineStyle: { color: CHART_THEME.negative, type: 'dashed', width: 1.5 },
                      label: {
                        show: true,
                        formatter: `Liq +${l.partialLiqMovePct!.toFixed(1)}%`,
                        color: CHART_THEME.negative,
                        fontFamily: CHART_THEME.monoFont,
                        fontSize: 10,
                        position: 'insideEndTop',
                      },
                    },
                  ]
                : []),
            ],
          },
          markArea: hasLiqMarker
            ? {
                silent: true,
                itemStyle: { color: 'rgba(248, 113, 113, 0.06)' },
                data: [[{ xAxis: l.partialLiqMovePct! }, { xAxis: 200 }]],
              }
            : undefined,
        },
        {
          name: lang === 'ru' ? 'Без хеджа' : 'Unhedged',
          type: 'line',
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 1.8, color: '#A1A1AA', type: 'dashed' },
          itemStyle: { color: '#A1A1AA' },
          data: curve.map((pt) => [pt.litMovePct, Number(pt.unhedgedRoiPct.toFixed(2))]),
        },
      ],
    };
  }, [curve, l.enabled, l.partialLiqMovePct, lang, p.litPrice]);

  const presets = [
    { label: t.stressPresetDiscord, move: -13.67, days: 1 },
    { label: t.stressPresetUnstakePump, move: 40, days: 3 },
    { label: t.stressPresetBear, move: -60, days: 90 },
    { label: t.stressPresetMoon, move: 100, days: 30 },
  ];

  return (
    <div className="space-y-6">
      <Surface>
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-medium text-[#FAFAFA]">{t.stressTitle}</h3>
          <span className="font-mono-num text-[11px] text-[#71717A]">
            {p.horizonDays}
            {t.daysUnit} · LIT {fmtPrice(p.litPrice, 4)}
          </span>
        </div>
        <p className="mb-3 text-xs text-[#71717A]">{t.stressSubtitle}</p>
        <EChart option={payoffOption} height={310} />
      </Surface>

      {/* Interactive Event Stress-Tester */}
      <Surface>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[13px] font-medium text-[#FAFAFA]">{t.stressInteractiveTitle}</h3>
          {l.enabled && (
            <StatusPill
              tone={stress.wasClosedOut ? 'negative' : stress.wasLiquidated ? 'warning' : 'positive'}
            >
              {stress.wasClosedOut
                ? t.closeOutTriggeredBadge
                : stress.wasLiquidated
                  ? t.liqTriggeredBadge
                  : t.safeHedgeBadge}
            </StatusPill>
          )}
        </div>

        <div className="mb-5 flex flex-wrap gap-1.5">
          {presets.map((pr) => {
            const active = Math.abs(stressMovePct - pr.move) < 0.2 && stressDays === pr.days;
            return (
              <button
                key={pr.label}
                type="button"
                onClick={() => {
                  setStressMovePct(pr.move);
                  setStressDays(pr.days);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
                  active
                    ? 'border-white/[0.20] bg-white/[0.08] text-[#FAFAFA]'
                    : 'border-white/[0.07] bg-[#0A0A0B] text-[#8E8E98] hover:border-white/[0.15] hover:text-[#FAFAFA]'
                }`}
              >
                {pr.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#8E8E98]">{t.stressLitMove}</span>
                <span
                  className={`font-mono-num font-medium ${
                    stressMovePct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                  }`}
                >
                  {fmtPct(stressMovePct, 1, true)} · {fmtPrice(stress.endLitPrice, 3)}
                </span>
              </div>
              <Slider
                value={stressMovePct}
                min={-85}
                max={200}
                step={1}
                onValueChange={setStressMovePct}
                accent={stressMovePct >= 0 ? 'emerald' : 'rose'}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#8E8E98]">{t.stressDays}</span>
                <span className="font-mono-num text-[#FAFAFA]">
                  {stressDays} {t.daysUnit}
                </span>
              </div>
              <Slider
                value={stressDays}
                min={1}
                max={365}
                step={1}
                onValueChange={setStressDays}
                accent="neutral"
              />
            </div>

            {l.enabled && (
              <div className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#0A0A0B] px-3.5 py-2.5 text-xs">
                <span className="text-[#8E8E98]">
                  {lang === 'ru' ? 'Остаток маржи шорта' : 'Remaining Short Equity'}
                </span>
                <span
                  className={`font-mono-num font-semibold ${
                    stress.wasLiquidated ? 'text-[#F87171]' : 'text-[#FAFAFA]'
                  }`}
                >
                  {fmtUsd(stress.remainingHedgeMarginUsd, 2)}
                </span>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-4 text-xs lg:col-span-7">
            <dl className="divide-y divide-white/[0.06] font-mono-num">
              {[
                { label: t.legLlp, val: stress.llpPnlUsd },
                { label: t.legSpotLit, val: stress.spotLitPnlUsd },
                { label: t.legStaking, val: stress.stakingPnlUsd },
                ...(l.enabled
                  ? [
                      { label: t.legShort, val: stress.shortPerpPnlUsd },
                      { label: t.legFunding, val: stress.fundingPnlUsd },
                    ]
                  : []),
                { label: t.legFriction, val: -stress.frictionUsd },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between py-2">
                  <dt className="font-sans text-[#8E8E98]">{item.label}</dt>
                  <dd
                    className={
                      item.val > 0
                        ? 'text-[#34D399]'
                        : item.val < 0
                          ? 'text-[#F87171]'
                          : 'text-[#63636E]'
                    }
                  >
                    {fmtSignedUsd(item.val, 2)}
                  </dd>
                </div>
              ))}

              <div className="flex items-center justify-between pt-3 text-sm font-semibold">
                <dt className="font-sans text-[#FAFAFA]">{t.legTotalHedged}</dt>
                <dd className={stress.totalPnlUsd >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'}>
                  {fmtSignedUsd(stress.totalPnlUsd, 2)}{' '}
                  <span className="text-xs font-normal opacity-80">
                    ({fmtPct(stress.totalRoiPct, 2, true)})
                  </span>
                </dd>
              </div>

              <div className="flex items-center justify-between pt-2 text-xs text-[#71717A]">
                <dt className="font-sans">{t.legTotalUnhedged}</dt>
                <dd
                  className={
                    stress.unhedgedTotalPnlUsd >= 0 ? 'text-[#A1A1AA]' : 'text-[#F87171]/80'
                  }
                >
                  {fmtSignedUsd(stress.unhedgedTotalPnlUsd, 2)} (
                  {fmtPct(stress.unhedgedTotalRoiPct, 2, true)})
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </Surface>
    </div>
  );
};
