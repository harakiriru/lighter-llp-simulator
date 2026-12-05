import React, { useMemo, useState } from 'react';
import NumberFlow from '@number-flow/react';
import type { EChartsCoreOption } from 'echarts/core';
import {
  HISTORICAL_ANCHORS,
  HISTORICAL_FUNDING_STATS,
  LIGHTER_HISTORY,
} from '../data/lighterHistory';
import {
  buildHistoricalFundingSeries,
  buildQuantRiskReport,
  runHistoricalBacktest,
} from '../engine';
import type {
  HistoricalBacktestResult,
  RiskSeverity,
  SimulationParams,
  SimulationResult,
} from '../engine';
import type { Lang } from '../i18n/translations';
import { fmtNum, fmtPct, fmtPrice, fmtUsd } from '../utils/format';
import { BASE_TOOLTIP, CHART_THEME, EChart } from './charts/EChart';
import { Slider, StatusPill, Surface } from './ui/primitives';

interface QuantMemoTabProps {
  result: SimulationResult;
  lang: Lang;
  onApplyParams: (patch: Partial<SimulationParams>) => void;
}

function severityTone(sev: RiskSeverity): 'positive' | 'neutral' | 'warning' | 'negative' {
  if (sev === 'low') return 'positive';
  if (sev === 'moderate') return 'neutral';
  if (sev === 'high') return 'warning';
  return 'negative';
}

function severityBarColor(sev: RiskSeverity): string {
  if (sev === 'low') return 'bg-[#34D399]';
  if (sev === 'moderate') return 'bg-[#3B82F6]';
  if (sev === 'high') return 'bg-[#FBBF24]';
  return 'bg-[#F87171]';
}

export const QuantMemoTab: React.FC<QuantMemoTabProps> = ({
  result,
  lang,
  onApplyParams,
}) => {
  const { params: p } = result;
  const isRu = lang === 'ru';

  // Selected entry date for interactive backtest equity curve (default: ATL bottom 2026-03-31)
  const [selectedIdx, setSelectedIdx] = useState<number>(() => {
    const idx = LIGHTER_HISTORY.findIndex((b) => b.date === HISTORICAL_ANCHORS.bottom.date);
    return idx >= 0 ? idx : 0;
  });
  const [useExtremePrice, setUseExtremePrice] = useState<boolean>(true);

  const report = useMemo(() => buildQuantRiskReport(p), [p]);
  const fundingSeries = useMemo(() => buildHistoricalFundingSeries(), []);

  const maxSelectableIdx = Math.max(1, LIGHTER_HISTORY.length - 8);
  const clampedIdx = Math.min(maxSelectableIdx, Math.max(0, selectedIdx));
  const selectedBar = LIGHTER_HISTORY[clampedIdx];

  const activeBacktest = useMemo(
    () =>
      runHistoricalBacktest(selectedBar.date, p, {
        useIntradayExtreme: useExtremePrice,
        includeSeries: true,
      }),
    [selectedBar.date, p, useExtremePrice]
  );

  // Chart 1: Real Historical Backtest Equity Curve + LIT Price
  const backtestOption = useMemo<EChartsCoreOption>(() => {
    const s = activeBacktest.series;
    const dates = s.map((pt) => pt.date.slice(5)); // MM-DD
    const liqIdx = s.findIndex((pt) => pt.isLiqDay);

    return {
      backgroundColor: 'transparent',
      grid: { top: 38, right: 54, bottom: 30, left: 54 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'cross', lineStyle: { color: 'rgba(255,255,255,0.16)', type: 'dashed' } },
        formatter: (paramsList: unknown) => {
          const list = Array.isArray(paramsList) ? paramsList : [];
          if (!list.length) return '';
          const idx = list[0].dataIndex ?? 0;
          const pt = s[idx];
          if (!pt) return '';
          return `<div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#FAFAFA;margin-bottom:5px">${pt.date} · LIT ${fmtPrice(pt.litClose, 3)} (H: ${fmtPrice(pt.litHigh, 3)})</div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#34D399">${isRu ? 'Хедж (ребаланс)' : 'Hedged (Rebal)'}: <strong>${fmtPct(pt.hedgedRebalRoiPct, 2, true)}</strong></div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#3B82F6;margin-top:2px">${isRu ? 'Хедж (фикс. маржа)' : 'Hedged (Fixed)'}: <strong>${fmtPct(pt.hedgedFixedRoiPct, 2, true)}</strong></div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#D4D4D8;margin-top:2px">${isRu ? 'Без хеджа' : 'Unhedged'}: <strong>${fmtPct(pt.unhedgedRoiPct, 2, true)}</strong></div>
            ${pt.isLiqDay ? `<div style="margin-top:4px;color:#F87171;font-weight:600">⚠ ${isRu ? 'ШОРТ ЛИКВИДИРОВАН В ЭТОТ ДЕНЬ' : 'SHORT LIQUIDATED ON THIS DAY'}</div>` : ''}`;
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
        data: dates,
        axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: CHART_THEME.textMuted, fontSize: 10.5, fontFamily: CHART_THEME.monoFont },
      },
      yAxis: [
        {
          type: 'value',
          splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
          axisLabel: {
            color: CHART_THEME.textMuted,
            fontSize: 11,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(0)}%`,
          },
        },
        {
          type: 'value',
          splitLine: { show: false },
          axisLabel: {
            color: '#52525B',
            fontSize: 10.5,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: number) => `$${v.toFixed(1)}`,
          },
        },
      ],
      series: [
        {
          name: isRu ? 'Хедж (ребаланс)' : 'Hedged (Rebal)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 2.3, color: CHART_THEME.positive },
          itemStyle: { color: CHART_THEME.positive },
          data: s.map((pt) => Number(pt.hedgedRebalRoiPct.toFixed(2))),
        },
        {
          name: isRu ? 'Хедж (без доливки)' : 'Hedged (Fixed)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 2, color: CHART_THEME.accent },
          itemStyle: { color: CHART_THEME.accent },
          data: s.map((pt) => Number(pt.hedgedFixedRoiPct.toFixed(2))),
          markLine:
            liqIdx >= 0
              ? {
                  silent: true,
                  symbol: ['none', 'none'],
                  data: [
                    {
                      xAxis: liqIdx,
                      lineStyle: { color: CHART_THEME.negative, type: 'dashed', width: 1.5 },
                      label: {
                        show: true,
                        formatter: `LIQ ${s[liqIdx].date.slice(5)}`,
                        color: CHART_THEME.negative,
                        fontFamily: CHART_THEME.monoFont,
                        fontSize: 10,
                        position: 'insideEndTop',
                      },
                    },
                  ],
                }
              : undefined,
        },
        {
          name: isRu ? 'Без хеджа' : 'Unhedged',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 1.8, color: '#D4D4D8', type: 'dashed' },
          itemStyle: { color: '#D4D4D8' },
          data: s.map((pt) => Number(pt.unhedgedRoiPct.toFixed(2))),
        },
        {
          name: 'LIT ($)',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 1.2, color: 'rgba(255,255,255,0.22)' },
          itemStyle: { color: 'rgba(255,255,255,0.28)' },
          areaStyle: { color: 'rgba(255,255,255,0.025)' },
          data: s.map((pt) => pt.litClose),
        },
      ],
    };
  }, [activeBacktest.series, isRu]);

  // Chart 2: Real Historical Lighter LIT Funding (337d Daily + 30d Rolling Mean)
  const fundingOption = useMemo<EChartsCoreOption>(() => {
    return {
      backgroundColor: 'transparent',
      grid: { top: 36, right: 54, bottom: 30, left: 54 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'cross', lineStyle: { color: 'rgba(255,255,255,0.16)', type: 'dashed' } },
        formatter: (paramsList: unknown) => {
          const list = Array.isArray(paramsList) ? paramsList : [];
          if (!list.length) return '';
          const idx = list[0].dataIndex ?? 0;
          const pt = fundingSeries[idx];
          if (!pt) return '';
          return `<div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#FAFAFA;margin-bottom:4px">${pt.date} · LIT ${fmtPrice(pt.litClose, 3)}</div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:${pt.fundingAprPct >= 0 ? '#34D399' : '#F87171'}">${isRu ? 'Дневной APY (шорт)' : 'Daily Short APR'}: <strong>${fmtPct(pt.fundingAprPct, 1, true)}</strong></div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#3B82F6;margin-top:2px">${isRu ? 'Скольз. 30д ср.' : '30d Rolling Mean'}: <strong>${fmtPct(pt.rolling30dAprPct, 1, true)}</strong></div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#A1A1AA;margin-top:2px">${isRu ? 'Накоплено с 2 янв' : 'Cumulative since Jan 2'}: ${fmtPct(pt.cumulativeShortPct, 2, true)}</div>`;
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
        data: fundingSeries.map((pt) => pt.date.slice(5)),
        axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: CHART_THEME.textMuted, fontSize: 10.5, fontFamily: CHART_THEME.monoFont },
      },
      yAxis: [
        {
          type: 'value',
          min: -60,
          max: 80,
          splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
          axisLabel: {
            color: CHART_THEME.textMuted,
            fontSize: 11,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: number) => `${v > 0 ? '+' : ''}${v}%`,
          },
        },
        {
          type: 'value',
          splitLine: { show: false },
          axisLabel: {
            color: '#71717A',
            fontSize: 10.5,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(0)}%`,
          },
        },
      ],
      series: [
        {
          name: isRu ? 'Фандинг/день (APY шорту)' : 'Daily Short Funding APR',
          type: 'bar',
          yAxisIndex: 0,
          barMaxWidth: 4,
          data: fundingSeries.map((pt) => ({
            value: Math.max(-60, Math.min(80, pt.fundingAprPct)),
            itemStyle: {
              color:
                pt.fundingAprPct >= 0
                  ? 'rgba(52, 211, 153, 0.35)'
                  : 'rgba(248, 113, 113, 0.55)',
            },
          })),
        },
        {
          name: isRu ? 'Скольз. среднее 30д' : '30d Rolling Avg',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          smooth: 0.25,
          lineStyle: { width: 2.2, color: CHART_THEME.accent },
          itemStyle: { color: CHART_THEME.accent },
          data: fundingSeries.map((pt) => pt.rolling30dAprPct),
          markLine: {
            silent: true,
            symbol: ['none', 'none'],
            data: [
              {
                yAxis: 0,
                lineStyle: { color: 'rgba(255,255,255,0.20)', type: 'dashed', width: 1 },
                label: { show: false },
              },
            ],
          },
        },
        {
          name: isRu ? 'Накопл. фандинг (%)' : 'Cumulative Short %',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 1.6, color: CHART_THEME.positive, type: 'dashed' },
          itemStyle: { color: CHART_THEME.positive },
          data: fundingSeries.map((pt) => pt.cumulativeShortPct),
        },
      ],
    };
  }, [fundingSeries, isRu]);

  const verdictTone =
    report.icVerdict === 'investable'
      ? 'positive'
      : report.icVerdict === 'conditional'
        ? 'warning'
        : 'negative';

  const verdictLabel =
    report.icVerdict === 'investable'
      ? isRu
        ? 'IC РЕЙТИНГ: ОДОБРЕНО'
        : 'IC RATING: INVESTABLE'
      : report.icVerdict === 'conditional'
        ? isRu
          ? 'IC РЕЙТИНГ: УСЛОВНО'
          : 'IC RATING: CONDITIONAL'
        : isRu
          ? 'IC РЕЙТИНГ: ОТКЛОНИТЬ'
          : 'IC RATING: REJECT';

  const landmarkCards: Array<{
    id: string;
    title: string;
    subtitle: string;
    bt: HistoricalBacktestResult;
    date: string;
    extreme: boolean;
  }> = [
    {
      id: 'bottom',
      title: isRu ? 'Вход на ДНЕ (ATL)' : 'Bought at BOTTOM (ATL)',
      subtitle: '2026-03-31 · $0.7783',
      bt: report.anchors.bottom,
      date: HISTORICAL_ANCHORS.bottom.date,
      extreme: true,
    },
    {
      id: 'launch',
      title: isRu ? 'Вход на СТАРТЕ' : 'Bought at LAUNCH',
      subtitle: '2026-01-02 · $2.6616',
      bt: report.anchors.launch,
      date: HISTORICAL_ANCHORS.launch.date,
      extreme: false,
    },
    {
      id: 'top',
      title: isRu ? 'Вход на ХАЕ (ATH)' : 'Bought at TOP (ATH)',
      subtitle: '2026-09-24 · $5.5632',
      bt: report.anchors.top,
      date: HISTORICAL_ANCHORS.top.date,
      extreme: true,
    },
  ];

  const selectAnchor = (date: string, extreme: boolean, entryPrice: number) => {
    const idx = LIGHTER_HISTORY.findIndex((b) => b.date === date);
    if (idx >= 0) setSelectedIdx(idx);
    setUseExtremePrice(extreme);
    onApplyParams({ litPrice: Number(entryPrice.toFixed(4)) });
  };

  return (
    <div className="space-y-6">
      {/* 1. Executive Investment Committee Verdict Banner */}
      <Surface padded={false}>
        <div className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <StatusPill tone={verdictTone}>{verdictLabel}</StatusPill>
              <span className="text-xs text-[#71717A]">
                {isRu
                  ? `Квантовый отчёт по ${report.cohorts.cohortsCount} историческим когортам входа (2 янв – 5 дек 2026)`
                  : `Quant IC Memo across ${report.cohorts.cohortsCount} real entry cohorts (Jan 2 – Dec 5, 2026)`}
              </span>
            </div>
            <div className="flex items-baseline gap-2 font-mono-num">
              <span className="text-[11px] text-[#71717A]">
                {isRu ? 'Интегральный риск-скор' : 'Composite Risk Score'}
              </span>
              <span
                className={`text-lg font-semibold ${
                  report.compositeRiskScore >= 65
                    ? 'text-[#F87171]'
                    : report.compositeRiskScore >= 38
                      ? 'text-[#FBBF24]'
                      : 'text-[#34D399]'
                }`}
              >
                <NumberFlow locales="en-US" value={report.compositeRiskScore} />
                <span className="text-xs text-[#52525B]">/100</span>
              </span>
            </div>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-[#D4D4D8]">
            {isRu ? report.verdictSummaryRu : report.verdictSummaryEn}
          </p>
        </div>

        {/* 4-Column Rolling Cohort Scorecard */}
        <div className="grid grid-cols-2 divide-y divide-white/[0.06] border-t border-white/[0.07] bg-[#0D0D0F] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="p-4">
            <div className="text-[11px] text-[#71717A]">
              {isRu ? 'Хедж (ребаланс) медиана APR' : 'Hedged (Rebal) Median APR'}
            </div>
            <div className="mt-1 flex items-baseline gap-2 font-mono-num">
              <span className="text-xl font-semibold text-[#34D399]">
                {fmtPct(report.cohorts.hedgedRebalMedianAprPct, 1, true)}
              </span>
              <span className="text-[11px] text-[#71717A]">
                Sharpe {report.cohorts.hedgedRebalMedianSharpe.toFixed(2)}
              </span>
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[#63636E]">
              Win {fmtPct(report.cohorts.hedgedRebalWinRatePct, 0)} · Med DD −
              {fmtPct(report.cohorts.hedgedRebalMedianMaxDdPct, 1)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-[#71717A]">
              {isRu ? 'Ист. доля ликвидаций (без доливки)' : 'Hist. Liq Rate (No Top-Up)'}
            </div>
            <div className="mt-1 flex items-baseline gap-2 font-mono-num">
              <span
                className={`text-xl font-semibold ${
                  report.cohorts.hedgedFixedLiqRatePct > 25
                    ? 'text-[#F87171]'
                    : report.cohorts.hedgedFixedLiqRatePct > 0
                      ? 'text-[#FBBF24]'
                      : 'text-[#34D399]'
                }`}
              >
                {fmtPct(report.cohorts.hedgedFixedLiqRatePct, 0)}
              </span>
              <span className="text-[11px] text-[#71717A]">
                @ {fmtNum(result.capital.effectiveLeverage || p.hedgeLeverage, 2)}x
              </span>
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[#63636E]">
              Max 3d pump +{report.max3dPumpPct.toFixed(1)}% ({report.max3dPumpDate.slice(5)})
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-[#71717A]">
              {isRu ? 'Без хеджа (все даты входа)' : 'Unhedged (All Entry Dates)'}
            </div>
            <div className="mt-1 flex items-baseline gap-2 font-mono-num">
              <span className="text-xl font-semibold text-[#FAFAFA]">
                {fmtPct(report.cohorts.unhedgedMedianAprPct, 1, true)}
              </span>
              <span className="text-[11px] text-[#71717A]">
                Win {fmtPct(report.cohorts.unhedgedWinRatePct, 0)}
              </span>
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[#63636E]">
              Min {fmtPct(report.cohorts.unhedgedWorstRoiPct, 1, true)} · Max{' '}
              {fmtPct(report.cohorts.unhedgedBestRoiPct, 1, true)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-[#71717A]">
              {isRu ? 'Пик кэша на доливку (x7.15 памп)' : 'Peak Rebal Cash Trap'}
            </div>
            <div className="mt-1 flex items-baseline gap-2 font-mono-num">
              <span className="text-xl font-semibold text-[#FAFAFA]">
                {fmtPct(report.cohorts.hedgedRebalWorstPeakTopUpPctOfLlp, 0)}
              </span>
              <span className="text-[11px] text-[#71717A]">{isRu ? 'от LLP' : 'of LLP'}</span>
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[#63636E]">
              LIT Vol {report.realizedLitAnnVolPct.toFixed(0)}% · Corr {report.corrLitLlp.toFixed(2)}
            </div>
          </div>
        </div>
      </Surface>

      {/* 2. Bottom vs Launch vs Top Real Historical Entry Comparison */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {landmarkCards.map((card) => {
          const { bt } = card;
          const isSelected = selectedBar.date === card.date;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => selectAnchor(card.date, card.extreme, bt.entryLitPrice)}
              className={`rounded-xl border p-4 text-left transition-colors ${
                isSelected
                  ? 'border-[#3B82F6]/60 bg-[#3B82F6]/[0.06]'
                  : 'border-white/[0.075] bg-[#111113] hover:border-white/[0.18]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#FAFAFA]">{card.title}</div>
                  <div className="mt-0.5 font-mono-num text-[11px] text-[#71717A]">
                    {card.subtitle} · {bt.daysHeld}
                    {isRu ? 'д' : 'd'}
                  </div>
                </div>
                <span
                  className={`font-mono-num text-[11px] font-medium ${
                    bt.litPriceChangePct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                  }`}
                >
                  LIT {fmtPct(bt.litPriceChangePct, 0, true)}
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between border-y border-white/[0.06] py-2 font-mono-num text-[11px] text-[#8E8E98]">
                <span>
                  {isRu ? 'Эфф. кап.' : 'Cap Eff'}:{' '}
                  <strong className="text-[#FAFAFA]">
                    {fmtPct(bt.capitalEfficiencyUnhedgedPct, 1)}
                  </strong>
                </span>
                <span>
                  LLP <strong className="text-[#34D399]">+{bt.llpRealizedReturnPct.toFixed(1)}%</strong>
                </span>
                <span>
                  Fund{' '}
                  <strong className={bt.realizedCumFundingPct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'}>
                    {fmtPct(bt.realizedCumFundingPct, 1, true)}
                  </strong>
                </span>
              </div>

              <div className="mt-3 space-y-2 text-xs font-mono-num">
                <div className="flex items-center justify-between">
                  <span className="font-sans text-[#8E8E98]">{isRu ? 'Без хеджа' : 'Unhedged'}</span>
                  <span
                    className={`font-semibold ${
                      bt.unhedged.totalRoiPct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                    }`}
                  >
                    {fmtPct(bt.unhedged.totalRoiPct, 1, true)}{' '}
                    <span className="text-[10px] font-normal text-[#71717A]">
                      ({fmtPct(bt.unhedged.annualizedAprPct, 0, true)}/yr)
                    </span>
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-sans text-[#8E8E98]">
                    {isRu ? 'Хедж (фикс)' : 'Hedged (Fixed)'}
                  </span>
                  {bt.hedgedFixed.liquidated ? (
                    <span className="text-[11px] font-medium text-[#F87171]">
                      LIQ {bt.hedgedFixed.liquidatedDate?.slice(5)} (@${bt.hedgedFixed.liquidatedPrice?.toFixed(2)})
                    </span>
                  ) : (
                    <span
                      className={
                        bt.hedgedFixed.totalRoiPct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                      }
                    >
                      {fmtPct(bt.hedgedFixed.totalRoiPct, 1, true)}{' '}
                      <span className="text-[10px] text-[#71717A]">
                        ({fmtPct(bt.hedgedFixed.annualizedAprPct, 0, true)}/yr)
                      </span>
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-sans text-[#8E8E98]">
                    {isRu ? 'Хедж (ребаланс)' : 'Hedged (Rebal)'}
                  </span>
                  <span className="font-semibold text-[#34D399]">
                    {fmtPct(bt.hedgedRebalanced.totalRoiPct, 1, true)}{' '}
                    <span className="text-[10px] font-normal text-[#71717A]">
                      ({fmtPct(bt.hedgedRebalanced.annualizedAprPct, 1, true)}/yr)
                    </span>
                  </span>
                </div>

                {bt.hedgedRebalanced.peakExtraTopUpUsd > 50 && (
                  <div className="flex items-center justify-between pt-0.5 text-[11px] text-[#71717A]">
                    <span className="font-sans">{isRu ? 'Пик доливки' : 'Peak top-up'}</span>
                    <span className="text-[#FBBF24]">
                      +{fmtUsd(bt.hedgedRebalanced.peakExtraTopUpUsd)} (ROC{' '}
                      {fmtPct(bt.hedgedRebalanced.roiOnPeakCapitalPct, 1, true)})
                    </span>
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. Interactive Real Historical Equity Backtest (Any Entry Date) */}
      <Surface>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[13px] font-medium text-[#FAFAFA]">
              {isRu
                ? `Исторический бэктест: вход ${activeBacktest.entryDate} по ${fmtPrice(activeBacktest.entryLitPrice, 4)} → ${activeBacktest.exitDate}`
                : `Historical Backtest: Entry ${activeBacktest.entryDate} @ ${fmtPrice(activeBacktest.entryLitPrice, 4)} → ${activeBacktest.exitDate}`}
            </h3>
            <p className="mt-0.5 text-xs text-[#71717A]">
              {isRu
                ? 'Реальный NAV LLP, реальный OHLC LIT (проверка ликвидации по intraday High) и реальный почасовой фандинг Lighter.'
                : 'Real Lighter LLP NAV, real LIT OHLC (intraday High liquidation check), and real aggregated hourly Lighter funding.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 font-mono-num text-[11px]">
            <StatusPill tone="neutral">
              {activeBacktest.daysHeld}
              {isRu ? 'д' : 'd'} · Fund {fmtPct(activeBacktest.realizedAvgFundingAprPct, 1, true)}/yr
            </StatusPill>
            {activeBacktest.hedgedFixed.liquidated && (
              <StatusPill tone="negative">
                LIQ {activeBacktest.hedgedFixed.liquidatedDate}
              </StatusPill>
            )}
          </div>
        </div>

        {/* Date Picker Slider */}
        <div className="mb-4 rounded-lg border border-white/[0.06] bg-[#0A0A0B] px-3.5 py-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="text-[#8E8E98]">
              {isRu ? 'Дата покупки LIT и входа в LLP' : 'LIT Purchase & LLP Entry Date'}
            </span>
            <span className="font-mono-num text-[#FAFAFA]">
              {selectedBar.date} · LIT {fmtPrice(activeBacktest.entryLitPrice, 4)} · LLP NAV{' '}
              {selectedBar.llpNav.toFixed(3)}
            </span>
          </div>
          <Slider
            value={clampedIdx}
            min={0}
            max={maxSelectableIdx}
            step={1}
            onValueChange={(v) => {
              setSelectedIdx(v);
              const b = LIGHTER_HISTORY[v];
              if (b) {
                setUseExtremePrice(
                  b.date === HISTORICAL_ANCHORS.bottom.date ||
                    b.date === HISTORICAL_ANCHORS.top.date
                );
              }
            }}
            accent="blue"
          />
        </div>

        <EChart option={backtestOption} height={310} />
      </Surface>

      {/* 4. Historical Lighter LIT Funding (337d · 8,079h) */}
      <Surface>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-[13px] font-medium text-[#FAFAFA]">
              {isRu
                ? 'Исторический фандинг LIT на Lighter (2 янв – 5 дек 2026 · 8,079 часов)'
                : 'Historical Lighter LIT Funding (Jan 2 – Dec 5, 2026 · 8,079 Hours)'}
            </h3>
            <p className="mt-0.5 text-xs text-[#71717A]">
              {isRu
                ? 'Прямые данные Lighter Mainnet API (/api/v1/fundings — первичный фид Loris Tools). Плюс = шорт получает, минус = шорт платит.'
                : 'Direct Lighter Mainnet API (/api/v1/fundings — primary feed indexed by Loris Tools). Positive = shorts earn, negative = shorts pay.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onApplyParams({ fundingAprPct: HISTORICAL_FUNDING_STATS.meanAprPct })}
              className="rounded-lg border border-white/[0.10] bg-[#0A0A0B] px-2.5 py-1 text-[11px] font-mono-num text-[#34D399] transition-colors hover:border-[#34D399]/50"
            >
              {isRu ? 'Применить средн. +13.0%' : 'Apply Mean +13.0%'}
            </button>
            <button
              type="button"
              onClick={() =>
                onApplyParams({ fundingAprPct: HISTORICAL_FUNDING_STATS.recent90dAvgAprPct })
              }
              className="rounded-lg border border-white/[0.10] bg-[#0A0A0B] px-2.5 py-1 text-[11px] font-mono-num text-[#FAFAFA] transition-colors hover:border-white/[0.25]"
            >
              {isRu ? 'Применить 90д +6.0%' : 'Apply 90d +6.0%'}
            </button>
          </div>
        </div>

        {/* Funding Stats Strip */}
        <div className="mb-4 grid grid-cols-2 gap-2 rounded-lg border border-white/[0.06] bg-[#0A0A0B] p-3 font-mono-num text-xs sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <div className="font-sans text-[10px] text-[#71717A]">
              {isRu ? 'Средний 337д' : '337d Mean'}
            </div>
            <div className="mt-0.5 font-semibold text-[#34D399]">
              +{HISTORICAL_FUNDING_STATS.meanAprPct}%
            </div>
          </div>
          <div>
            <div className="font-sans text-[10px] text-[#71717A]">
              {isRu ? 'Медиана' : 'Median'}
            </div>
            <div className="mt-0.5 font-semibold text-[#FAFAFA]">
              +{HISTORICAL_FUNDING_STATS.medianAprPct}%
            </div>
          </div>
          <div>
            <div className="font-sans text-[10px] text-[#71717A]">
              {isRu ? 'Посл. 90д (сжатие)' : 'Last 90d (Shift)'}
            </div>
            <div className="mt-0.5 font-semibold text-[#FBBF24]">
              +{HISTORICAL_FUNDING_STATS.recent90dAvgAprPct}%
            </div>
          </div>
          <div>
            <div className="font-sans text-[10px] text-[#71717A]">
              {isRu ? 'Накоплено (337д)' : 'Cumulative (337d)'}
            </div>
            <div className="mt-0.5 font-semibold text-[#34D399]">
              +{HISTORICAL_FUNDING_STATS.cumulativeShortFundingPct}%
            </div>
          </div>
          <div>
            <div className="font-sans text-[10px] text-[#71717A]">
              {isRu ? 'Часов шорт платил' : 'Hrs Short Paid'}
            </div>
            <div className="mt-0.5 font-semibold text-[#FAFAFA]">
              {HISTORICAL_FUNDING_STATS.pctHoursShortPays}%
            </div>
          </div>
          <div>
            <div className="font-sans text-[10px] text-[#71717A]">Min / Max (1h)</div>
            <div className="mt-0.5 text-[11px] text-[#A1A1AA]">
              <span className="text-[#F87171]">{HISTORICAL_FUNDING_STATS.minHourAprPct.toFixed(0)}%</span> /{' '}
              <span className="text-[#34D399]">+{HISTORICAL_FUNDING_STATS.maxHourAprPct.toFixed(0)}%</span>
            </div>
          </div>
        </div>

        <EChart option={fundingOption} height={280} />
      </Surface>

      {/* 5. 6-Pillar Quant Risk Decomposition Matrix */}
      <Surface>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-medium text-[#FAFAFA]">
            {isRu
              ? 'Декомпозиция 6 рисков стратегии (для инвесткомитета)'
              : '6-Pillar Compounding Risk Decomposition (IC Memo)'}
          </h3>
          <span className="font-mono-num text-[11px] text-[#71717A]">
            {isRu ? 'Шкала 0 (низкий) → 100 (критичный)' : 'Scale 0 (low) → 100 (critical)'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {report.pillars.map((pillar) => (
            <div
              key={pillar.id}
              className="flex flex-col justify-between rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-semibold text-[#FAFAFA]">
                    {isRu ? pillar.titleRu : pillar.titleEn}
                  </div>
                  <StatusPill tone={severityTone(pillar.severity)}>{pillar.score}</StatusPill>
                </div>

                <div className="mt-2 font-mono-num text-[11px] text-[#A1A1AA]">
                  {pillar.metricValue}
                </div>

                <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    style={{ width: `${Math.max(4, pillar.score)}%` }}
                    className={`h-full rounded-full ${severityBarColor(pillar.severity)}`}
                  />
                </div>

                <p className="mt-3 text-[11px] leading-relaxed text-[#8E8E98]">
                  {isRu ? pillar.detailRu : pillar.detailEn}
                </p>
              </div>

              <div className="mt-3 border-t border-white/[0.06] pt-2.5 text-[11px] text-[#D4D4D8]">
                <span className="text-[#63636E]">{isRu ? 'Контроль: ' : 'Control: '}</span>
                {isRu ? pillar.mitigationRu : pillar.mitigationEn}
              </div>
            </div>
          ))}
        </div>
      </Surface>
    </div>
  );
};
