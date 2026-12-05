import React, { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import type { EChartsCoreOption } from 'echarts/core';
import { AlertTriangle, ShieldOff } from 'lucide-react';
import { buildFundingDecaySeries, buildPumpSurvivalFrontier } from '../engine';
import type { PumpSurvivalPoint, SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { fmtNum, fmtPct, fmtPrice, fmtUsd } from '../utils/format';
import { BASE_TOOLTIP, CHART_THEME, EChart } from './charts/EChart';
import { DataTable } from './ui/DataTable';
import { StatusPill, Surface } from './ui/primitives';

interface LiquidationTabProps {
  result: SimulationResult;
  lang: Lang;
}

export const LiquidationTab: React.FC<LiquidationTabProps> = ({ result, lang }) => {
  const t = TRANSLATIONS[lang];
  const { params: p, liquidation: l, capital: c } = result;

  const frontier = useMemo(() => buildPumpSurvivalFrontier(p), [p]);
  const decay = useMemo(() => buildFundingDecaySeries(p), [p]);

  const decayOption = useMemo<EChartsCoreOption>(() => {
    return {
      backgroundColor: 'transparent',
      grid: { top: 34, right: 18, bottom: 30, left: 52 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: 'rgba(255,255,255,0.18)', type: 'dashed' } },
        formatter: (paramsList: unknown) => {
          const list = Array.isArray(paramsList) ? paramsList : [];
          if (!list.length) return '';
          const idx = list[0].dataIndex ?? 0;
          const pt = decay[idx];
          if (!pt) return '';
          return `<div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#FAFAFA;margin-bottom:4px">Day ${pt.day} · Margin ${fmtUsd(pt.remainingMarginUsd, 0)}</div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#F87171">Partial Liq: ${fmtPrice(pt.partialLiqPrice, 3)} (${fmtPct(pt.partialLiqMovePct, 1, true)})</div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#A1A1AA;margin-top:2px">Close-Out: ${fmtPrice(pt.closeOutPrice, 3)} (${fmtPct(pt.closeOutMovePct, 1, true)})</div>`;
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
        type: 'category',
        data: decay.map((d) => `${d.day}d`),
        axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: CHART_THEME.textMuted, fontSize: 11, fontFamily: CHART_THEME.monoFont },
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
          name: lang === 'ru' ? 'Запас до част. ликв.' : 'Partial Liq Buffer',
          type: 'line',
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 2.2, color: CHART_THEME.negative },
          itemStyle: { color: CHART_THEME.negative },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(248, 113, 113, 0.22)' },
                { offset: 1, color: 'rgba(248, 113, 113, 0.01)' },
              ],
            },
          },
          data: decay.map((d) => Number(d.partialLiqMovePct.toFixed(2))),
          markLine: {
            silent: true,
            symbol: ['none', 'none'],
            data: [
              {
                yAxis: 0,
                lineStyle: { color: CHART_THEME.negative, type: 'dashed', width: 1.2 },
                label: {
                  show: true,
                  formatter: lang === 'ru' ? 'Цена входа LIT (0%)' : 'Entry Price (0%)',
                  color: '#FCA5A5',
                  fontFamily: CHART_THEME.monoFont,
                  fontSize: 10,
                  position: 'insideEndTop',
                },
              },
            ],
          },
        },
        {
          name: lang === 'ru' ? 'Запас до Close-Out' : 'Close-Out Buffer',
          type: 'line',
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 1.5, color: '#71717A', type: 'dashed' },
          itemStyle: { color: '#71717A' },
          data: decay.map((d) => Number(d.closeOutMovePct.toFixed(2))),
        },
      ],
    };
  }, [decay, lang]);

  const frontierOption = useMemo<EChartsCoreOption>(() => {
    return {
      backgroundColor: 'transparent',
      grid: { top: 36, right: 52, bottom: 30, left: 52 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'cross', lineStyle: { color: 'rgba(255,255,255,0.16)' } },
      },
      legend: {
        top: 0,
        right: 8,
        itemWidth: 14,
        itemHeight: 3,
        textStyle: { color: CHART_THEME.textSecondary, fontSize: 11 },
      },
      xAxis: {
        type: 'category',
        data: frontier.map((pt) => `+${pt.targetPumpPct}%`),
        axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: CHART_THEME.textMuted, fontSize: 11, fontFamily: CHART_THEME.monoFont },
      },
      yAxis: [
        {
          type: 'value',
          splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
          axisLabel: {
            color: CHART_THEME.textMuted,
            fontSize: 11,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: number) => `${v}%`,
          },
        },
        {
          type: 'value',
          splitLine: { show: false },
          axisLabel: {
            color: CHART_THEME.positive,
            fontSize: 11,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: number) => `${v.toFixed(0)}%`,
          },
        },
      ],
      series: [
        {
          name: lang === 'ru' ? 'Маржа (% от шорта)' : 'Margin (% Notional)',
          type: 'bar',
          yAxisIndex: 0,
          barMaxWidth: 24,
          itemStyle: { color: 'rgba(255, 255, 255, 0.14)', borderRadius: [4, 4, 0, 0] },
          data: frontier.map((pt) => Number(pt.requiredMarginPctOfNotional.toFixed(1))),
        },
        {
          name: lang === 'ru' ? 'Эффективность капитала' : 'Capital Efficiency',
          type: 'line',
          yAxisIndex: 0,
          smooth: 0.2,
          showSymbol: false,
          lineStyle: { width: 2, color: CHART_THEME.accent },
          itemStyle: { color: CHART_THEME.accent },
          data: frontier.map((pt) => Number(pt.llpCapitalEfficiencyPct.toFixed(1))),
        },
        {
          name: lang === 'ru' ? 'Чистый APR' : 'Net Blended APR',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.2,
          symbolSize: 5,
          lineStyle: { width: 2.2, color: CHART_THEME.positive },
          itemStyle: { color: CHART_THEME.positive },
          data: frontier.map((pt) => Number(pt.netBlendedAprPct.toFixed(2))),
        },
      ],
    };
  }, [frontier, lang]);

  const frontierColumns = useMemo<ColumnDef<PumpSurvivalPoint, unknown>[]>(
    () => [
      {
        accessorKey: 'targetPumpPct',
        header: t.colTargetPump,
        cell: ({ getValue }) => (
          <span className="font-mono-num text-[#FAFAFA]">+{Number(getValue())}%</span>
        ),
      },
      {
        accessorKey: 'safeLeverage',
        header: t.colSafeLev,
        cell: ({ getValue }) => `${fmtNum(Number(getValue()), 2)}x`,
      },
      {
        accessorKey: 'requiredMarginPctOfNotional',
        header: t.colMarginPct,
        cell: ({ getValue }) => fmtPct(Number(getValue()), 1),
      },
      {
        accessorKey: 'requiredMarginUsd',
        header: `${t.colMarginUsd} (${fmtUsd(c.llpDepositUsd)})`,
        cell: ({ getValue }) => (
          <span className="text-[#FAFAFA]">{fmtUsd(Number(getValue()))}</span>
        ),
      },
      {
        accessorKey: 'llpCapitalEfficiencyPct',
        header: t.colEff,
        cell: ({ getValue }) => fmtPct(Number(getValue()), 1),
      },
      {
        accessorKey: 'netBlendedAprPct',
        header: t.colApr,
        cell: ({ getValue }) => {
          const v = Number(getValue());
          return (
            <span className={v >= p.riskFreeAprPct ? 'font-semibold text-[#34D399]' : 'text-[#A1A1AA]'}>
              {fmtPct(v, 2, true)}
            </span>
          );
        },
      },
    ],
    [c.llpDepositUsd, p.riskFreeAprPct, t]
  );

  if (!l.enabled) {
    return (
      <Surface className="flex flex-col items-center justify-center py-16 text-center">
        <ShieldOff className="mb-3 h-8 w-8 text-[#52525B]" />
        <p className="max-w-md text-xs leading-relaxed text-[#8E8E98]">{t.noHedgeNotice}</p>
      </Surface>
    );
  }

  return (
    <div className="space-y-6">
      {/* 3-Tier Lighter Liquidation Specs + 3-Day Unstake Risk Callout */}
      <Surface className="space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" />
          <div className="space-y-1 text-xs">
            <div className="font-medium text-[#FAFAFA]">{t.lockupWarningTitle}</div>
            <p className="leading-relaxed text-[#8E8E98]">{t.lockupWarningBody}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#0A0A0B] sm:grid-cols-3 sm:divide-x sm:divide-y-0 font-mono-num">
          <div className="p-3.5">
            <div className="text-[11px] font-sans text-[#71717A]">
              Partial Liq (MMR {p.mmrPct}%)
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-base font-semibold text-[#F87171]">
                {fmtPrice(l.partialLiqPrice, 4)}
              </span>
              <span className="text-xs text-[#F87171]/80">{fmtPct(l.partialLiqMovePct, 1, true)}</span>
            </div>
          </div>
          <div className="p-3.5">
            <div className="text-[11px] font-sans text-[#71717A]">Close-Out (CMR {p.cmrPct}%)</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-base font-semibold text-[#FAFAFA]">
                {fmtPrice(l.closeOutPrice, 4)}
              </span>
              <span className="text-xs text-[#A1A1AA]">{fmtPct(l.closeOutMovePct, 1, true)}</span>
            </div>
          </div>
          <div className="p-3.5">
            <div className="text-[11px] font-sans text-[#71717A]">Bankruptcy (0% Equity)</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-base font-semibold text-[#A1A1AA]">
                {fmtPrice(l.bankruptcyPrice, 4)}
              </span>
              <span className="text-xs text-[#71717A]">{fmtPct(l.bankruptcyMovePct, 1, true)}</span>
            </div>
          </div>
        </div>
      </Surface>

      {/* Funding Bleed Decay Chart */}
      <Surface>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[13px] font-medium text-[#FAFAFA]">{t.decayTitle}</h3>
          <div className="flex flex-wrap items-center gap-2">
            {l.daysUntilFundingLiquidation !== null && (
              <StatusPill tone={l.daysUntilFundingLiquidation < p.horizonDays ? 'negative' : 'neutral'}>
                {t.kpiDaysToFundLiq}: {fmtNum(l.daysUntilFundingLiquidation, 0)}
                {t.daysUnit}
              </StatusPill>
            )}
            {l.monthlyTopUpUsd > 0 && (
              <StatusPill tone="warning">
                {t.kpiMonthlyTopUp}: {fmtUsd(l.monthlyTopUpUsd)}/mo
              </StatusPill>
            )}
          </div>
        </div>
        <p className="mb-3 text-xs text-[#71717A]">{t.decaySubtitle}</p>
        <EChart option={decayOption} height={265} />
      </Surface>

      {/* Margin vs Pump Survival Frontier */}
      <Surface>
        <h3 className="mb-1 text-[13px] font-medium text-[#FAFAFA]">{t.frontierTitle}</h3>
        <p className="mb-3 text-xs text-[#71717A]">{t.frontierSubtitle}</p>
        <EChart option={frontierOption} height={265} className="mb-5" />
        <DataTable data={frontier} columns={frontierColumns} />
      </Surface>
    </div>
  );
};
