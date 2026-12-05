import React, { useMemo, useState } from 'react';
import NumberFlow from '@number-flow/react';
import type { ColumnDef } from '@tanstack/react-table';
import type { EChartsCoreOption } from 'echarts/core';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { HLP_VAULT_URL } from '../data/hlpHistory';
import type { HlpSnapshotMeta } from '../data/hlpHistory';
import { buildHlpComparison } from '../engine';
import type {
  HlpBenchmarkMode,
  HlpWindowComparisonRow,
  SimulationResult,
} from '../engine';
import type { Lang } from '../i18n/translations';
import { fmtCompactUsd, fmtNum, fmtPct } from '../utils/format';
import { BASE_TOOLTIP, CHART_THEME, EChart } from './charts/EChart';
import { DataTable } from './ui/DataTable';
import { InfoTooltip, SegmentedControl, Slider, StatusPill, Surface } from './ui/primitives';

interface HlpCompareTabProps {
  result: SimulationResult;
  hlpSnapshot: HlpSnapshotMeta;
  syncingHlp: boolean;
  onSyncHlp: () => void;
  lang: Lang;
}

export const HlpCompareTab: React.FC<HlpCompareTabProps> = ({
  result,
  hlpSnapshot,
  syncingHlp,
  onSyncHlp,
  lang,
}) => {
  const isRu = lang === 'ru';
  const [benchmarkMode, setBenchmarkMode] = useState<HlpBenchmarkMode>('reported');
  const [curveMode, setCurveMode] = useState<'ytd' | 'ex_feb4'>('ytd');
  const [llpWeightPct, setLlpWeightPct] = useState<number>(50);

  const report = useMemo(
    () =>
      buildHlpComparison(result.params, hlpSnapshot, {
        benchmarkMode,
        llpWeightPct,
      }),
    [benchmarkMode, hlpSnapshot, llpWeightPct, result.params]
  );

  const activeCurve = curveMode === 'ytd' ? report.curvesYtd : report.curvesExFeb4;

  // Chart 1: Normalized Equity Curves (Base = 100)
  const equityOption = useMemo<EChartsCoreOption>(() => {
    return {
      backgroundColor: 'transparent',
      grid: { top: 38, right: 18, bottom: 30, left: 50 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'cross', lineStyle: { color: 'rgba(255,255,255,0.16)', type: 'dashed' } },
        formatter: (paramsList: unknown) => {
          const list = Array.isArray(paramsList) ? paramsList : [];
          if (!list.length) return '';
          const idx = list[0].dataIndex ?? 0;
          const pt = activeCurve[idx];
          if (!pt) return '';
          return `<div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#FAFAFA;margin-bottom:5px">${pt.date} · HLP TVL $${pt.hlpTvlM}M</div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#3B82F6">LLP Hedged: <strong>${fmtPct(pt.llpHedgedIdx - 100, 2, true)}</strong></div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#34D399;margin-top:2px">LLP Raw: <strong>${fmtPct(pt.llpRawIdx - 100, 2, true)}</strong></div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#FAFAFA;margin-top:2px">HL HLP (TWRR): <strong>${fmtPct(pt.hlpIdx - 100, 2, true)}</strong></div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#FBBF24;margin-top:2px">${llpWeightPct}/${100 - llpWeightPct} Blend: <strong>${fmtPct(pt.blendedIdx - 100, 2, true)}</strong></div>`;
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
        data: activeCurve.map((p) => p.date.slice(5)),
        axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: CHART_THEME.textMuted, fontSize: 10.5, fontFamily: CHART_THEME.monoFont },
      },
      yAxis: {
        type: 'value',
        scale: true,
        splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
        axisLabel: {
          color: CHART_THEME.textMuted,
          fontSize: 11,
          fontFamily: CHART_THEME.monoFont,
          formatter: (v: number) => `${v - 100 >= 0 ? '+' : ''}${(v - 100).toFixed(1)}%`,
        },
      },
      series: [
        {
          name: isRu ? 'LLP Хедж (all-in)' : 'LLP Hedged (All-In)',
          type: 'line',
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 2.5, color: CHART_THEME.accent },
          itemStyle: { color: CHART_THEME.accent },
          data: activeCurve.map((p) => p.llpHedgedIdx),
        },
        {
          name: 'HL HLP (Dietz TWRR)',
          type: 'line',
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 2.2, color: '#FAFAFA' },
          itemStyle: { color: '#FAFAFA' },
          data: activeCurve.map((p) => p.hlpIdx),
        },
        {
          name: isRu ? 'LLP Чистый (пул)' : 'LLP Raw (Pool)',
          type: 'line',
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 1.5, color: CHART_THEME.positive, type: 'dashed' },
          itemStyle: { color: CHART_THEME.positive },
          data: activeCurve.map((p) => p.llpRawIdx),
        },
        {
          name: `${llpWeightPct}/${100 - llpWeightPct} Blend`,
          type: 'line',
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 1.5, color: CHART_THEME.warning, type: 'dotted' },
          itemStyle: { color: CHART_THEME.warning },
          data: activeCurve.map((p) => p.blendedIdx),
        },
      ],
    };
  }, [activeCurve, isRu, llpWeightPct]);

  // Chart 2: HLP TVL Dilution vs Step TWRR Return (proving why separate AV + PnL needs Dietz TWRR)
  const dilutionOption = useMemo<EChartsCoreOption>(() => {
    const pts = report.curvesYtd;
    return {
      backgroundColor: 'transparent',
      grid: { top: 36, right: 50, bottom: 28, left: 48 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(255,255,255,0.03)' } },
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
        data: pts.map((p) => p.date.slice(5)),
        axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: CHART_THEME.textMuted, fontSize: 10, fontFamily: CHART_THEME.monoFont },
      },
      yAxis: [
        {
          type: 'value',
          splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
          axisLabel: {
            color: CHART_THEME.textMuted,
            fontSize: 10.5,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: number) => `$${v}M`,
          },
        },
        {
          type: 'value',
          splitLine: { show: false },
          axisLabel: {
            color: CHART_THEME.positive,
            fontSize: 10.5,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: number) => `${v > 0 ? '+' : ''}${v}%`,
          },
        },
      ],
      series: [
        {
          name: 'HLP TVL ($M)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 2, color: '#A1A1AA' },
          itemStyle: { color: '#A1A1AA' },
          areaStyle: { color: 'rgba(161, 161, 170, 0.10)' },
          data: pts.map((p) => p.hlpTvlM),
        },
        {
          name: isRu ? 'Доход HLP за шаг (%)' : 'HLP Step TWRR (%)',
          type: 'bar',
          yAxisIndex: 1,
          barMaxWidth: 14,
          data: pts.map((p) => ({
            value: p.hlpStepRetPct,
            itemStyle: {
              color: p.hlpStepRetPct >= 0 ? CHART_THEME.positive : CHART_THEME.negative,
              borderRadius: [3, 3, 0, 0],
            },
          })),
        },
      ],
    };
  }, [isRu, report.curvesYtd]);

  const windowColumns = useMemo<ColumnDef<HlpWindowComparisonRow, unknown>[]>(
    () => [
      {
        accessorKey: 'id',
        header: isRu ? 'Окно 2026' : '2026 Window',
        enableSorting: false,
        cell: ({ row }) => (
          <div>
            <div className="text-[#FAFAFA]">{isRu ? row.original.labelRu : row.original.labelEn}</div>
            <div className="font-mono-num text-[10px] text-[#63636E]">
              {row.original.startDate.slice(5)} → {row.original.endDate.slice(5)} ({row.original.days}
              {isRu ? 'д' : 'd'})
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'hlpTotalRetPct',
        header: 'HLP TWRR',
        cell: ({ getValue }) => fmtPct(Number(getValue()), 2, true),
      },
      {
        accessorKey: 'hlpCagrPct',
        header: 'HLP CAGR',
        cell: ({ getValue }) => <span className="text-[#FAFAFA]">{fmtPct(Number(getValue()), 2, true)}</span>,
      },
      {
        accessorKey: 'llpRawCagrPct',
        header: isRu ? 'LLP Пул CAGR' : 'LLP Raw CAGR',
        cell: ({ getValue }) => fmtPct(Number(getValue()), 2, true),
      },
      {
        accessorKey: 'llpHedgedCagrPct',
        header: isRu ? 'LLP Хедж CAGR' : 'LLP Hedged CAGR',
        cell: ({ getValue }) => (
          <span className="font-semibold text-[#3B82F6]">{fmtPct(Number(getValue()), 2, true)}</span>
        ),
      },
      {
        accessorKey: 'alphaVsHlpPp',
        header: isRu ? 'Альфа vs HLP' : 'Alpha vs HLP',
        cell: ({ getValue }) => {
          const v = Number(getValue());
          return (
            <span className={`font-semibold ${v >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'}`}>
              {v >= 0 ? '+' : ''}
              {v.toFixed(2)} pp
            </span>
          );
        },
      },
    ],
    [isRu]
  );

  const postFeb4Row = report.windows.find((w) => w.id === 'post_feb4') ?? report.windows[0];

  const structuralRows = [
    {
      metric: isRu ? 'Эффективность капитала' : 'Capital Efficiency',
      llp: `${fmtPct(result.capital.llpCapitalEfficiencyPct, 1)} (${fmtNum(result.capital.capitalOverheadMultiplier, 2)}x cap)`,
      hlp: '100.0% (1.00x cap)',
      winner: 'hlp' as const,
    },
    {
      metric: isRu ? 'Требование токена' : 'Native Token Gate',
      llp: isRu ? '1 LIT за 10 USDC (анти-размытие TVL)' : '1 LIT per 10 USDC (anti-dilution moat)',
      hlp: isRu ? 'Нет (0 HYPE) → TVL размывался до $448M' : 'None (0 HYPE) → TVL diluted to $448M',
      winner: 'tie' as const,
    },
    {
      metric: isRu ? 'Локап / выход' : 'Withdrawal Liquidity',
      llp: isRu ? 'LLP: 5 мин | Анстейк LIT: 3 дня' : 'LLP: 5m | LIT Unstake: 3 days',
      hlp: isRu ? '4 дня локап на каждый депозит' : '4-day lockup per deposit',
      winner: 'tie' as const,
    },
    {
      metric: isRu ? 'Операционный риск / ликв.' : 'Hedge / Liquidation Risk',
      llp: isRu ? 'Нужен шорт LIT + контроль маржи и фандинга' : 'Requires LIT short + margin/funding ops',
      hlp: isRu ? 'Нет (пассивный USDC депозит)' : 'None (passive USDC vault)',
      winner: 'hlp' as const,
    },
    {
      metric: isRu ? 'Комиссия пула' : 'Protocol / Leader Fee',
      llp: '0%',
      hlp: `${hlpSnapshot.leaderCommissionPct}%`,
      winner: 'tie' as const,
    },
    {
      metric: isRu ? 'Текущий TVL пула' : 'Current Vault TVL',
      llp: '$73.2M–$74.8M',
      hlp: fmtCompactUsd(hlpSnapshot.tvlUsd),
      winner: 'hlp' as const,
    },
    {
      metric: isRu ? 'Историческая макс. просадка' : 'All-Time Max Drawdown',
      llp: '8.94% (2026: 0.73%)',
      hlp: `${hlpSnapshot.allTimeMaxDdPct}% (2026: ${report.hlp2026MaxDdPct.toFixed(2)}%)`,
      winner: 'hlp' as const,
    },
    {
      metric: isRu ? 'Реализованный 2026 CAGR (после 4 фев)' : 'Realized 2026 CAGR (Ex-Feb 4)',
      llp: `${fmtPct(postFeb4Row.llpHedgedCagrPct, 2, true)} (all-in hedged)`,
      hlp: fmtPct(postFeb4Row.hlpCagrPct, 2, true),
      winner: 'llp' as const,
    },
    {
      metric: isRu ? 'Волатильность / Sharpe (2026)' : '2026 Realized Vol / Sharpe',
      llp: `${report.llp2026VolPct.toFixed(2)}% / Sharpe ${report.llp2026Sharpe.toFixed(2)}`,
      hlp: `${report.hlp2026VolPct.toFixed(2)}% / Sharpe ${report.hlp2026Sharpe.toFixed(2)}`,
      winner: 'llp' as const,
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Top Control Strip & 4-Column Comparison Ribbon */}
      <Surface padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[13px] font-semibold text-[#FAFAFA]">
              Lighter LLP vs Hyperliquid HLP
            </span>
            <StatusPill tone={hlpSnapshot.source === 'live' ? 'positive' : 'accent'}>
              {hlpSnapshot.source === 'live' ? 'HL LIVE API' : 'HL SNAPSHOT'}
            </StatusPill>
            <a
              href={HLP_VAULT_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-[#8E8E98] hover:text-[#FAFAFA]"
            >
              <span>HLP Vault</span>
              <ArrowUpRight className="h-3 w-3" />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#0A0A0B] p-0.5 text-[11px]">
              {(
                [
                  { id: 'reported', label: `API ${hlpSnapshot.reportedAprPct}%` },
                  { id: 'ytd', label: `YTD ${report.windows[0].hlpCagrPct.toFixed(1)}%` },
                  { id: 'post_feb4', label: `Ex-Feb4 ${postFeb4Row.hlpCagrPct.toFixed(1)}%` },
                  { id: 'd90', label: `90d ${report.windows[4].hlpCagrPct.toFixed(1)}%` },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setBenchmarkMode(m.id)}
                  className={`rounded-md px-2 py-1 font-mono-num transition-colors ${
                    benchmarkMode === m.id
                      ? 'bg-[#1D1D21] text-[#FAFAFA]'
                      : 'text-[#71717A] hover:text-[#D4D4D8]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onSyncHlp}
              disabled={syncingHlp}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141417] px-2.5 py-1.5 text-[11px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.20] disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 text-[#8E8E98] ${syncingHlp ? 'animate-spin' : ''}`} />
              <span>{isRu ? 'Обновить HL API' : 'Sync HL API'}</span>
            </button>
          </div>
        </div>

        {/* 4 Key Comparison Metrics */}
        <div className="grid grid-cols-2 divide-y divide-white/[0.06] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="p-4">
            <div className="flex items-center justify-between text-[11px] text-[#8E8E98]">
              <span>{isRu ? 'Премия LLP к HLP' : 'LLP Spread vs HLP'}</span>
              <InfoTooltip
                content={
                  isRu
                    ? 'Плата за сложность (Complexity Risk Premium): сколько дополнительных п.п. вы получаете в LLP поверх пассивного HLP.'
                    : 'Complexity Risk Premium: extra annualized percentage points earned in Lighter LLP over passive zero-hedge HLP.'
                }
              />
            </div>
            <div
              className={`mt-1.5 text-2xl font-semibold font-mono-num ${
                report.forwardSpreadPp >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
              }`}
            >
              <NumberFlow
                locales="en-US"
                value={report.forwardSpreadPp}
                format={{ minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }}
                suffix=" pp"
              />
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[#71717A]">
              LLP {fmtPct(report.llpForwardNetAprPct, 2)} vs HLP {fmtPct(report.selectedHlpAprPct, 2)}
            </div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between text-[11px] text-[#8E8E98]">
              <span>{isRu ? 'Стоп-фандинг vs HLP' : 'Breakeven Fund vs HLP'}</span>
              <InfoTooltip
                content={
                  isRu
                    ? 'Если фандинг LIT опускается ниже этой отметки, хеджированный LLP проигрывает пассивному HLP — проще держать 100% в HLP.'
                    : 'If LIT perp funding drops below this threshold, hedged LLP underperforms passive HLP and you should rotate to HLP.'
                }
              />
            </div>
            <div className="mt-1.5 text-2xl font-semibold font-mono-num text-[#FAFAFA]">
              {report.breakevenFundingVsHlpAprPct !== null ? (
                <NumberFlow
                  locales="en-US"
                  value={report.breakevenFundingVsHlpAprPct}
                  format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                  suffix="%"
                />
              ) : (
                '—'
              )}
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[#71717A]">
              {isRu ? 'Ниже → лучше пассивный HLP' : 'Below → rotate to passive HLP'}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-[#8E8E98]">
              {isRu ? '2026 Альфа (без пика 4 фев)' : '2026 Alpha (Ex-Feb 4 Spike)'}
            </div>
            <div className="mt-1.5 text-2xl font-semibold font-mono-num text-[#34D399]">
              <NumberFlow
                locales="en-US"
                value={postFeb4Row.alphaVsHlpPp}
                format={{ minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }}
                suffix=" pp"
              />
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[#71717A]">
              YTD {report.windows[0].alphaVsHlpPp >= 0 ? '+' : ''}
              {report.windows[0].alphaVsHlpPp.toFixed(2)}pp · 90d{' '}
              {report.windows[4].alphaVsHlpPp >= 0 ? '+' : ''}
              {report.windows[4].alphaVsHlpPp.toFixed(2)}pp
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-[#8E8E98]">
              {isRu ? 'Корреляция corr(LLP, HLP)' : 'Return Corr(LLP, HLP)'}
            </div>
            <div className="mt-1.5 text-2xl font-semibold font-mono-num text-[#FAFAFA]">
              <NumberFlow
                locales="en-US"
                value={report.corrLlpHlp}
                format={{ minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }}
              />
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[#71717A]">
              Sharpe: LLP {report.llp2026Sharpe.toFixed(2)} vs HLP {report.hlp2026Sharpe.toFixed(2)}
            </div>
          </div>
        </div>
      </Surface>

      {/* 2. Normalized 2026 Equity Comparison Chart */}
      <Surface>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[13px] font-medium text-[#FAFAFA]">
              {isRu
                ? 'Накопленная доходность 2026: Lighter LLP vs Hyperliquid HLP (TWRR)'
                : '2026 Cumulative Return: Lighter LLP vs Hyperliquid HLP (Dietz TWRR)'}
            </h3>
            <p className="mt-0.5 text-xs text-[#71717A]">
              {isRu
                ? '70% годовой прибыли HLP пришлось на один каскад ликвидаций 4 фев (+6.65%). Переключи окно, чтобы увидеть «чистый» кэрри без выброса.'
                : '70% of HLP’s 2026 gain came from a single Feb 4 liquidation cascade (+6.65%). Toggle below to inspect steady-state carry.'}
            </p>
          </div>
          <div className="w-56">
            <SegmentedControl
              value={curveMode}
              onChange={setCurveMode}
              options={[
                { value: 'ytd', label: isRu ? 'Весь YTD' : 'Full YTD' },
                { value: 'ex_feb4', label: isRu ? 'Без пика 4 фев' : 'Ex-Feb 4' },
              ]}
            />
          </div>
        </div>
        <EChart option={equityOption} height={305} />
      </Surface>

      {/* 3. Hyperliquid Point-by-Point TWRR Proof + TVL Dilution Chart */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Surface className="xl:col-span-7">
          <h3 className="mb-1 text-[13px] font-medium text-[#FAFAFA]">
            {isRu
              ? 'Эффект размытия TVL в HLP ($301M → $448M → $150M)'
              : 'HLP TVL Dilution Cycle ($301M → $448M → $150M)'}
          </h3>
          <p className="mb-3 text-xs text-[#71717A]">
            {isRu
              ? 'После всплеска 4 фев в HLP налилось +$150M наёмного USDC, размыв доходность до ~0%/2нед на всё лето. Лимит 10 USDC/LIT в Lighter защищает LLP от такого размытия.'
              : 'After Feb 4, +$150M mercenary USDC flooded HLP to $448M, diluting summer yield near 0%. Lighter’s 10 USDC/LIT gate acts as an anti-dilution moat.'}
          </p>
          <EChart option={dilutionOption} height={255} />
        </Surface>

        <Surface className="flex flex-col justify-between xl:col-span-5">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[13px] font-medium text-[#FAFAFA]">
                {isRu ? 'Почему поточечный TWRR критичен для HL' : 'Why Point-by-Point TWRR Matters'}
              </h3>
              <StatusPill tone="neutral">Modified Dietz</StatusPill>
            </div>
            <p className="mb-3 text-[11px] leading-relaxed text-[#8E8E98]">
              {isRu
                ? 'Hyperliquid отдаёт accountValueHistory (TVL с депозитами/выводами) и pnlHistory (общий $ PnL пула) раздельно. Наивное деление даёт ошибку до 50%:'
                : 'Hyperliquid exposes accountValueHistory (TVL incl. flows) and pnlHistory (vault-wide $ PnL) separately. Naive ratios fail badly:'}
            </p>

            <dl className="divide-y divide-white/[0.06] text-xs font-mono-num">
              <div className="flex items-center justify-between py-2">
                <dt className="font-sans text-[#71717A]">
                  {isRu ? 'AV (7 янв → пик → 5 дек)' : 'TVL (Jan 7 → Peak → Dec 5)'}
                </dt>
                <dd className="text-[#D4D4D8]">
                  ${report.naiveTrap.startTvlM}M → ${report.naiveTrap.peakTvlM}M → $
                  {report.naiveTrap.endTvlM}M
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="font-sans text-[#71717A]">ΔPnL (2026 YTD)</dt>
                <dd className="text-[#34D399]">+${report.naiveTrap.deltaPnlM}M</dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="font-sans text-[#71717A]">
                  {isRu ? 'Наивно: ΔAV / AV_start' : 'Naive: ΔAV / AV_start'}
                </dt>
                <dd className="text-[#F87171] line-through">
                  {fmtPct(report.naiveTrap.naiveAvChangePct, 1, true)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="font-sans text-[#71717A]">
                  {isRu ? 'Наивно: ΔPnL / AV_start' : 'Naive: ΔPnL / AV_start'}
                </dt>
                <dd className="text-[#A1A1AA] line-through">
                  {fmtPct(report.naiveTrap.naivePnlOverStartAvPct, 2, true)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="font-sans text-[#71717A]">
                  {isRu ? 'Наивно: ΔPnL / AV_end' : 'Naive: ΔPnL / AV_end'}
                </dt>
                <dd className="text-[#A1A1AA] line-through">
                  {fmtPct(report.naiveTrap.naivePnlOverEndAvPct, 2, true)}
                </dd>
              </div>
              <div className="flex items-center justify-between pt-2.5 text-sm font-semibold">
                <dt className="font-sans text-[#FAFAFA]">
                  {isRu ? 'Точный Dietz TWRR' : 'True Modified Dietz TWRR'}
                </dt>
                <dd className="text-[#34D399]">
                  {fmtPct(report.naiveTrap.trueDietzTwrrPct, 2, true)}{' '}
                  <span className="text-[11px] font-normal text-[#A1A1AA]">
                    ({fmtPct(report.naiveTrap.trueDietzCagrPct, 2)} CAGR)
                  </span>
                </dd>
              </div>
            </dl>
          </div>
          <div className="mt-3 rounded-lg border border-white/[0.06] bg-[#0A0A0B] px-3 py-2 font-mono-num text-[10px] text-[#71717A]">
            r_t = ΔPnL_t / (AV_(t-1) + 0.5 · (ΔAV_t − ΔPnL_t))
          </div>
        </Surface>
      </div>

      {/* 4. Multi-Window Realized Benchmark Table (TanStack Table) */}
      <Surface>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-medium text-[#FAFAFA]">
            {isRu
              ? 'Сравнение по совпадающим окнам 2026 (TWRR vs LLP Хедж all-in)'
              : 'Matched 2026 Windows Benchmark (HLP TWRR vs LLP Hedged All-In)'}
          </h3>
          <span className="font-mono-num text-[11px] text-[#71717A]">
            {isRu ? 'Сортировка по клику на столбец' : 'Click column headers to sort'}
          </span>
        </div>
        <DataTable data={report.windows} columns={windowColumns} />
      </Surface>

      {/* 5. Blended Portfolio Allocator + Structural Matrix */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Surface className="space-y-4 xl:col-span-5">
          <div>
            <h3 className="text-[13px] font-medium text-[#FAFAFA]">
              {isRu ? 'Смешанный портфель LLP + HLP' : 'Blended Portfolio Allocator (LLP + HLP)'}
            </h3>
            <p className="mt-0.5 text-xs text-[#71717A]">
              {isRu
                ? `Низкая корреляция (${report.corrLlpHlp >= 0 ? '+' : ''}${report.corrLlpHlp.toFixed(2)}) позволяет совместить стабильный кэрри LLP и пассивную простоту HLP.`
                : `Low return correlation (${report.corrLlpHlp >= 0 ? '+' : ''}${report.corrLlpHlp.toFixed(2)}) lets you combine LLP steady carry with HLP passive liquidity.`}
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-3.5">
            <div className="flex items-center justify-between text-xs font-mono-num">
              <span className="text-[#3B82F6]">LLP {llpWeightPct}%</span>
              <span className="text-[#FAFAFA]">HLP {100 - llpWeightPct}%</span>
            </div>
            <Slider
              value={llpWeightPct}
              min={0}
              max={100}
              step={5}
              onValueChange={setLlpWeightPct}
              accent="blue"
            />
          </div>

          <dl className="divide-y divide-white/[0.06] text-xs font-mono-num">
            <div className="flex items-center justify-between py-2.5">
              <dt className="font-sans text-[#8E8E98]">
                {isRu ? 'Ожидаемый Blended APR' : 'Forward Blended APR'}
              </dt>
              <dd className="font-semibold text-[#34D399]">
                {fmtPct(report.blended.blendedForwardAprPct, 2, true)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="font-sans text-[#8E8E98]">
                {isRu ? 'Общая эфф. капитала' : 'Blended Capital Efficiency'}
              </dt>
              <dd className="text-[#FAFAFA]">
                {fmtPct(report.blended.blendedCapitalEfficiencyPct, 1)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="font-sans text-[#8E8E98]">
                {isRu ? '2026 Реализованный CAGR' : '2026 Realized CAGR'}
              </dt>
              <dd className="text-[#FAFAFA]">
                {fmtPct(report.blended.blendedRealizedCagr2026Pct, 2, true)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="font-sans text-[#8E8E98]">
                {isRu ? '2026 Волат. / Sharpe' : '2026 Vol / Sharpe'}
              </dt>
              <dd className="text-[#D4D4D8]">
                {report.blended.blendedRealizedVolPct.toFixed(2)}% · Sharpe{' '}
                <strong className="text-[#FAFAFA]">{report.blended.blendedSharpe.toFixed(2)}</strong>
              </dd>
            </div>
            <div className="flex items-center justify-between pt-2.5">
              <dt className="font-sans text-[#8E8E98]">
                {isRu ? 'Быстрая ликвидность (5 мин)' : 'Instant Liquidity (5m exit)'}
              </dt>
              <dd className="text-[#A1A1AA]">
                {fmtPct(report.blended.instantLiquiditySharePct, 1)}
              </dd>
            </div>
          </dl>
        </Surface>

        <Surface className="xl:col-span-7">
          <h3 className="mb-3 text-[13px] font-medium text-[#FAFAFA]">
            {isRu ? 'Структурное сравнение протоколов' : 'Structural Protocol Comparison'}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[11px] text-[#71717A]">
                  <th className="py-2 pr-3 font-medium">{isRu ? 'Параметр' : 'Dimension'}</th>
                  <th className="px-2.5 py-2 font-medium text-[#3B82F6]">Lighter LLP</th>
                  <th className="pl-2.5 py-2 font-medium text-[#FAFAFA]">Hyperliquid HLP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {structuralRows.map((row) => (
                  <tr key={row.metric} className="hover:bg-white/[0.02]">
                    <td className="py-2 pr-3 text-[#8E8E98]">{row.metric}</td>
                    <td
                      className={`px-2.5 py-2 font-mono-num text-[11px] ${
                        row.winner === 'llp' ? 'font-medium text-[#34D399]' : 'text-[#D4D4D8]'
                      }`}
                    >
                      {row.llp}
                    </td>
                    <td
                      className={`pl-2.5 py-2 font-mono-num text-[11px] ${
                        row.winner === 'hlp' ? 'font-medium text-[#34D399]' : 'text-[#D4D4D8]'
                      }`}
                    >
                      {row.hlp}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      </div>
    </div>
  );
};
