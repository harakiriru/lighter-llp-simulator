import React, { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import type { EChartsCoreOption } from 'echarts/core';
import { buildComparisonMatrix } from '../engine';
import type { SimulationParams, SimulationResult, StrategyComparisonRow } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { fmtNum, fmtPct, fmtPrice, fmtSignedUsd, fmtUsd } from '../utils/format';
import { BASE_TOOLTIP, CHART_THEME, EChart } from './charts/EChart';
import { DataTable } from './ui/DataTable';
import { StatusPill, Surface } from './ui/primitives';
import { UnhedgedPaybackCard } from './UnhedgedPaybackCard';

interface OverviewTabProps {
  result: SimulationResult;
  poolTvlUsd: number;
  lang: Lang;
  onApplyParams?: (patch: Partial<SimulationParams>) => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  result,
  poolTvlUsd,
  lang,
  onApplyParams,
}) => {
  const t = TRANSLATIONS[lang];
  const { capital: c, yields: y, params: p } = result;

  const comparison = useMemo(() => buildComparisonMatrix(p), [p]);

  // True ECharts Waterfall Chart (floating steps from 0 -> LLP -> +Staking -> +/-Funding -> -Friction -> Net Total)
  const waterfallOption = useMemo<EChartsCoreOption>(() => {
    const steps: Array<{ label: string; delta: number; isTotal?: boolean }> = [
      { label: t.wfLlp, delta: y.llpYieldAnnualUsd },
      { label: t.wfStake, delta: y.stakingYieldAnnualUsd },
    ];
    if (result.liquidation.enabled) {
      steps.push({ label: t.wfFunding, delta: y.fundingAnnualUsd });
    }
    if (c.rebalanceReserveUsd > 0 && y.reserveYieldAnnualUsd > 0.01) {
      steps.push({ label: t.wfReserve, delta: y.reserveYieldAnnualUsd });
    }
    if (y.annualizedFrictionUsd > 0.5) {
      steps.push({ label: t.wfFriction, delta: -y.annualizedFrictionUsd });
    }
    steps.push({ label: t.wfNet, delta: y.netAnnualUsd, isTotal: true });

    let running = 0;
    const baseData: number[] = [];
    const barData: Array<{ value: number; itemStyle: { color: string; borderRadius: number[] } }> = [];

    for (const step of steps) {
      if (step.isTotal) {
        baseData.push(Math.min(0, step.delta));
        barData.push({
          value: Math.abs(step.delta),
          itemStyle: {
            color: step.delta >= 0 ? CHART_THEME.accent : CHART_THEME.negative,
            borderRadius: step.delta >= 0 ? [5, 5, 0, 0] : [0, 0, 5, 5],
          },
        });
      } else {
        const start = running;
        const end = running + step.delta;
        running = end;
        const low = Math.min(start, end);
        baseData.push(low);
        barData.push({
          value: Math.abs(step.delta),
          itemStyle: {
            color: step.delta >= 0 ? CHART_THEME.positive : CHART_THEME.negative,
            borderRadius: [4, 4, 4, 4],
          },
        });
      }
    }

    return {
      backgroundColor: 'transparent',
      grid: { top: 24, right: 16, bottom: 30, left: 56 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(255,255,255,0.03)' } },
        formatter: (paramsList: unknown) => {
          const list = Array.isArray(paramsList) ? paramsList : [];
          const idx = list[0]?.dataIndex ?? 0;
          const step = steps[idx];
          if (!step) return '';
          const color = step.isTotal
            ? CHART_THEME.accent
            : step.delta >= 0
              ? CHART_THEME.positive
              : CHART_THEME.negative;
          return `<div style="font-size:11px;color:#A1A1AA;margin-bottom:4px">${step.label}</div>
                  <div style="font-family:${CHART_THEME.monoFont};font-size:14px;font-weight:600;color:${color}">
                    ${fmtSignedUsd(step.delta, 2)} / yr
                  </div>`;
        },
      },
      xAxis: {
        type: 'category',
        data: steps.map((s) => s.label),
        axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
        axisTick: { show: false },
        axisLabel: {
          interval: 0,
          color: CHART_THEME.textSecondary,
          fontSize: 10.5,
          fontFamily: CHART_THEME.sansFont,
        },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
        axisLabel: {
          color: CHART_THEME.textMuted,
          fontSize: 11,
          fontFamily: CHART_THEME.monoFont,
          formatter: (val: number) => (val === 0 ? '$0' : `${val > 0 ? '' : '-'}$${Math.abs(Math.round(val))}`),
        },
      },
      series: [
        {
          name: 'Base',
          type: 'bar',
          stack: 'wf',
          silent: true,
          itemStyle: { color: 'transparent' },
          data: baseData,
        },
        {
          name: 'Cashflow',
          type: 'bar',
          stack: 'wf',
          barMaxWidth: 44,
          data: barData,
          label: {
            show: true,
            position: 'top',
            distance: 6,
            fontFamily: CHART_THEME.monoFont,
            fontSize: 11,
            color: CHART_THEME.textSecondary,
            formatter: (paramsObj: { dataIndex: number }) => {
              const s = steps[paramsObj.dataIndex];
              return s ? fmtSignedUsd(s.delta, 0) : '';
            },
          },
        },
      ],
    };
  }, [c.rebalanceReserveUsd, result.liquidation.enabled, t, y]);

  const allocationSegments = [
    {
      label: t.capLlp,
      sub: `${fmtPct(c.llpCapitalEfficiencyPct, 1)}`,
      usd: c.llpDepositUsd,
      pct: c.llpCapitalEfficiencyPct,
      bar: 'bg-[#FAFAFA]',
      dot: 'bg-[#FAFAFA]',
    },
    {
      label: `${t.capLit} (${fmtNum(c.stakedLitQty, 0)} LIT)`,
      sub: `${fmtPct(c.litCapitalSharePct, 1)}`,
      usd: c.stakedLitUsd,
      pct: c.litCapitalSharePct,
      bar: 'bg-[#3B82F6]',
      dot: 'bg-[#3B82F6]',
    },
    ...(c.hedgeMarginUsd > 0
      ? [
          {
            label: `${t.capMargin} (${fmtNum(c.effectiveLeverage, 2)}x)`,
            sub: `${fmtPct(c.marginCapitalSharePct, 1)}`,
            usd: c.hedgeMarginUsd,
            pct: c.marginCapitalSharePct,
            bar: 'bg-[#71717A]',
            dot: 'bg-[#71717A]',
          },
        ]
      : []),
    ...(c.rebalanceReserveUsd > 0
      ? [
          {
            label: t.capReserve,
            sub: `${fmtPct(c.reserveCapitalSharePct, 1)}`,
            usd: c.rebalanceReserveUsd,
            pct: c.reserveCapitalSharePct,
            bar: 'bg-[#3F3F46]',
            dot: 'bg-[#52525B]',
          },
        ]
      : []),
  ];

  // TanStack Table column definitions (sortable!)
  const columns = useMemo<ColumnDef<StrategyComparisonRow, unknown>[]>(
    () => [
      {
        accessorKey: 'labelKey',
        header: t.colStrategy,
        enableSorting: false,
        cell: ({ row }) => {
          const item = row.original;
          const label = t[`strat_${item.labelKey}` as keyof typeof t];
          return (
            <span className="flex items-center gap-2">
              <span>{label}</span>
              {item.id === 'current' && <StatusPill tone="accent">ACTIVE</StatusPill>}
            </span>
          );
        },
      },
      {
        accessorKey: 'totalCapitalUsd',
        header: t.colTotalCap,
        cell: ({ getValue }) => fmtUsd(Number(getValue())),
      },
      {
        accessorKey: 'hedgeMarginUsd',
        header: t.colMargin,
        cell: ({ row }) =>
          row.original.hedgeEnabled ? fmtUsd(row.original.hedgeMarginUsd) : <span className="text-[#52525B]">—</span>,
      },
      {
        accessorKey: 'llpCapitalEfficiencyPct',
        header: t.colCapEff,
        cell: ({ getValue }) => <span className="text-[#FAFAFA]">{fmtPct(Number(getValue()), 1)}</span>,
      },
      {
        accessorKey: 'aprDiscountPct',
        header: t.colAprDisc,
        cell: ({ getValue }) => <span className="text-[#A1A1AA]">−{fmtPct(Number(getValue()), 1)}</span>,
      },
      {
        accessorKey: 'netBlendedAprPct',
        header: t.colNetApr,
        cell: ({ getValue }) => {
          const v = Number(getValue());
          return (
            <span
              className={`font-semibold ${
                v >= p.riskFreeAprPct
                  ? 'text-[#34D399]'
                  : v >= 0
                    ? 'text-[#FAFAFA]'
                    : 'text-[#F87171]'
              }`}
            >
              {fmtPct(v, 2, true)}
            </span>
          );
        },
      },
      {
        accessorKey: 'partialLiqMovePct',
        header: t.colPartialLiq,
        cell: ({ getValue }) => {
          const v = getValue() as number | null;
          if (v === null) return <span className="text-[#52525B]">—</span>;
          return (
            <span
              className={
                v < 15
                  ? 'font-semibold text-[#F87171]'
                  : v < 35
                    ? 'text-[#FBBF24]'
                    : 'text-[#A1A1AA]'
              }
            >
              {fmtPct(v, 1, true)}
            </span>
          );
        },
      },
      {
        accessorKey: 'horizonEndPartialLiqMovePct',
        header: t.colEndLiq,
        cell: ({ getValue }) => {
          const v = getValue() as number | null;
          if (v === null) return <span className="text-[#52525B]">—</span>;
          return (
            <span className={v <= 5 ? 'font-semibold text-[#F87171]' : 'text-[#71717A]'}>
              {fmtPct(v, 1, true)}
            </span>
          );
        },
      },
    ],
    [p.riskFreeAprPct, t]
  );

  return (
    <div className="space-y-6">
      {/* 0. Unhedged LLP Position Sizing & Payback Calculator */}
      <UnhedgedPaybackCard
        result={result}
        poolTvlUsd={poolTvlUsd}
        lang={lang}
        onApplyParams={onApplyParams}
      />

      {/* 1. Capital Allocation Strip */}
      <Surface>
        <div className="mb-3.5 flex items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-medium text-[#FAFAFA]">{t.capAllocTitle}</h3>
          <span className="font-mono-num text-xs text-[#8E8E98]">
            {t.kpiTotalCap} <strong className="text-[#FAFAFA]">{fmtUsd(c.totalCapitalUsd)}</strong>
          </span>
        </div>

        <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-[#18181B]">
          {allocationSegments.map((seg) => (
            <div
              key={seg.label}
              style={{ width: `${Math.max(1.5, seg.pct)}%` }}
              className={`${seg.bar} transition-all duration-300 first:rounded-l-full last:rounded-r-full`}
              title={`${seg.label}: ${fmtUsd(seg.usd)} (${seg.sub})`}
            />
          ))}
        </div>

        <div
          className={`mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 ${
            allocationSegments.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
          }`}
        >
          {allocationSegments.map((seg) => (
            <div key={seg.label} className="space-y-1">
              <div className="flex items-center gap-2 text-[11px] text-[#8E8E98]">
                <span className={`h-2 w-2 shrink-0 rounded-full ${seg.dot}`} />
                <span>{seg.label}</span>
              </div>
              <div className="flex items-baseline gap-2 font-mono-num">
                <span className="text-base font-semibold text-[#FAFAFA]">{fmtUsd(seg.usd)}</span>
                <span className="text-[11px] text-[#71717A]">{seg.sub}</span>
              </div>
            </div>
          ))}
        </div>
      </Surface>

      {/* 2. Waterfall Chart + Editorial Discount Breakdown */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Surface className="xl:col-span-7">
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="text-[13px] font-medium text-[#FAFAFA]">{t.yieldWaterfallTitle}</h3>
            <span className="font-mono-num text-[11px] text-[#71717A]">
              {lang === 'ru' ? 'При флэт-цене LIT' : 'Flat LIT price'}
            </span>
          </div>
          <EChart option={waterfallOption} height={270} />
        </Surface>

        <Surface className="flex flex-col justify-between xl:col-span-5">
          <div>
            <h3 className="mb-4 text-[13px] font-medium text-[#FAFAFA]">{t.discountBoxTitle}</h3>
            <dl className="divide-y divide-white/[0.06] text-xs">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#8E8E98]">{t.discHeadlineApr}</dt>
                <dd className="font-mono-num font-medium text-[#FAFAFA]">{fmtPct(p.llpAprPct, 2)}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#8E8E98]">{t.discEffectiveApr}</dt>
                <dd
                  className={`font-mono-num font-semibold ${
                    y.netBlendedAprPct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                  }`}
                >
                  {fmtPct(y.netBlendedAprPct, 2, true)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#8E8E98]">{t.discHaircutPp}</dt>
                <dd className="font-mono-num text-[#D4D4D8]">
                  −{fmtNum(y.discounts.aprHaircutPp, 2)} pp
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#8E8E98]">{t.discRelativePct}</dt>
                <dd className="font-mono-num font-medium text-[#FBBF24]">
                  −{fmtPct(y.discounts.aprDiscountPct, 1)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#8E8E98]">{t.discUnhedgedBe}</dt>
                <dd className="font-mono-num text-[#FAFAFA]">
                  −{fmtPct(y.discounts.unhedgedBreakevenDropPct, 1)}{' '}
                  <span className="text-[#71717A]">({fmtPrice(y.discounts.unhedgedBreakevenLitPrice, 2)})</span>
                </dd>
              </div>
              <div className="flex items-center justify-between pt-2.5">
                <dt className="text-[#8E8E98]">{t.discExcessBe}</dt>
                <dd className="font-mono-num text-[#A1A1AA]">
                  −{fmtPct(y.discounts.excessYieldImpliedLitDiscountPct, 1)}{' '}
                  <span className="text-[#63636E]">({fmtPrice(y.discounts.excessYieldImpliedLitPrice, 2)})</span>
                </dd>
              </div>
            </dl>
          </div>
        </Surface>
      </div>

      {/* 3. Sortable TanStack Table Strategy Matrix */}
      <Surface>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-medium text-[#FAFAFA]">{t.compTitle}</h3>
          <span className="font-mono-num text-[11px] text-[#71717A]">
            LLP {fmtUsd(c.llpDepositUsd)} · {fmtNum(c.stakedLitQty, 0)} LIT ·{' '}
            {lang === 'ru' ? 'клик по столбцу для сортировки' : 'click headers to sort'}
          </span>
        </div>

        <DataTable
          data={comparison}
          columns={columns}
          highlightRow={(row) => row.id === 'current'}
        />
      </Surface>
    </div>
  );
};
