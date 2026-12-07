import React, { useMemo, useState } from 'react';
import NumberFlow from '@number-flow/react';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import type { EChartsCoreOption } from 'echarts/core';
import type { Lang } from '../i18n/translations';
import type { FundamentalsLiveBundle } from '../services/fundamentalsApi';
import {
  buildFundamentalsComparison,
  classifyDivergence,
  computeMultipleSpreadStats,
  type DivergenceDiagnosis,
  type FundamentalsTimeframe,
  type ProtocolFundamentalSnapshot,
  type ValuationBasis,
} from '../engine/fundamentals';
import { fmtCompactUsd, fmtNum, fmtPct, fmtPrice } from '../utils/format';
import { InfoTooltip, SegmentedControl, Slider, Surface } from './ui/primitives';
import { BASE_TOOLTIP, CHART_THEME, EChart } from './charts/EChart';
import { PairBetaCalculator } from './PairBetaCalculator';

interface FundamentalsTabProps {
  bundle: FundamentalsLiveBundle;
  syncing: boolean;
  onSync: () => void;
  defaultLitFundingAprPct?: number;
  lang: Lang;
}

type OverlayMode = 'fees' | 'volume' | 'tvl' | 'buybacks' | 'indexed';
type ProtocolFocus = 'both' | 'lighter' | 'hyperliquid';
type MultipleChartKey = 'pf' | 'ps' | 'tvl' | 'price';
type SmoothWindow = '7d' | '30d';

const SYNC_GROUP = 'fundamentals-price-sync';

function formatAxisCompactUsd(v: number): string {
  if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (Math.abs(v) >= 1e3) return `$${(v / 1e3).toFixed(0)}k`;
  return `$${v.toFixed(0)}`;
}

function getMetricDeltaAndCorr(
  snap: ProtocolFundamentalSnapshot,
  overlay: OverlayMode
): {
  metricDeltaPct: number;
  corr: number;
  labelEn: string;
  labelRu: string;
  diagnosis: DivergenceDiagnosis;
} {
  if (overlay === 'volume') {
    return {
      metricDeltaPct: snap.vol7dChangeWindowPct,
      corr: snap.corrPriceVol7d,
      labelEn: 'Perp Vol (7d)',
      labelRu: 'Объём (7д)',
      diagnosis: classifyDivergence(snap.priceChangeWindowPct, snap.vol7dChangeWindowPct),
    };
  }
  if (overlay === 'tvl') {
    return {
      metricDeltaPct: snap.tvlChangeWindowPct,
      corr: snap.corrPriceTvl,
      labelEn: 'Protocol TVL',
      labelRu: 'TVL протокола',
      diagnosis: classifyDivergence(snap.priceChangeWindowPct, snap.tvlChangeWindowPct),
    };
  }
  if (overlay === 'buybacks') {
    return {
      metricDeltaPct: snap.buybacks7dChangeWindowPct,
      corr: snap.corrPriceBuybacks7d,
      labelEn: 'Buybacks (7d)',
      labelRu: 'Байбэки (7д)',
      diagnosis: classifyDivergence(snap.priceChangeWindowPct, snap.buybacks7dChangeWindowPct),
    };
  }
  return {
    metricDeltaPct: snap.fees7dChangeWindowPct,
    corr: snap.corrPriceFees7d,
    labelEn: 'Fees (7d)',
    labelRu: 'Комиссии (7д)',
    diagnosis: classifyDivergence(snap.priceChangeWindowPct, snap.fees7dChangeWindowPct),
  };
}

interface BulletGaugeProps {
  litVal: number;
  hypeVal: number;
  maxVal: number;
  lowerIsBetter?: boolean;
  isRu: boolean;
}

const BulletGauge: React.FC<BulletGaugeProps> = ({
  litVal,
  hypeVal,
  maxVal,
  lowerIsBetter = false,
  isRu,
}) => {
  const safeMax = Math.max(maxVal, litVal, hypeVal, 0.01) * 1.12;
  const litPct = Math.min(98, Math.max(2, (litVal / safeMax) * 100));
  const hypePct = Math.min(98, Math.max(2, (hypeVal / safeMax) * 100));

  return (
    <div className="mt-3 space-y-1.5">
      <div className="relative h-2 w-full rounded-full bg-white/[0.06]">
        {/* Gap highlight between LIT and HYPE */}
        <div
          className="absolute top-0.5 bottom-0.5 rounded-full bg-[#3B82F6]/25"
          style={{
            left: `${Math.min(litPct, hypePct)}%`,
            width: `${Math.max(1.5, Math.abs(hypePct - litPct))}%`,
          }}
        />
        {/* HYPE marker */}
        <span
          className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#0A0A0B] bg-[#FAFAFA]"
          style={{ left: `${hypePct}%` }}
          title="HYPE"
        />
        {/* LIT marker */}
        <span
          className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#0A0A0B] bg-[#3B82F6] shadow-[0_0_0_2px_rgba(59,130,246,0.28)]"
          style={{ left: `${litPct}%` }}
          title="LIT"
        />
      </div>
      <div className="flex items-center justify-between text-[10px] text-[#63636E]">
        <span className="inline-flex items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[#93C5FD]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#3B82F6]" />
            LIT
          </span>
          <span className="inline-flex items-center gap-1 text-[#D4D4D8]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FAFAFA]" />
            HYPE
          </span>
        </span>
        <span>
          {lowerIsBetter
            ? isRu
              ? '← дешевле'
              : '← cheaper'
            : isRu
              ? 'выше →'
              : 'higher →'}
        </span>
      </div>
    </div>
  );
};

const ProtocolPanel: React.FC<{
  snap: ProtocolFundamentalSnapshot;
  overlay: OverlayMode;
  smoothWindow: SmoothWindow;
  clampSpikes: boolean;
  valuationBasis: ValuationBasis;
  isRu: boolean;
  accentColor: string;
  chartHeight?: number;
  syncGroup?: string;
}> = ({
  snap,
  overlay,
  smoothWindow,
  clampSpikes,
  valuationBasis,
  isRu,
  accentColor,
  chartHeight = 320,
  syncGroup,
}) => {
  const isLighter = snap.meta.id === 'lighter';
  const dates = useMemo(() => snap.series.map((s) => s.date), [snap.series]);
  const capValue = valuationBasis === 'fdv' ? snap.fdvUsd : snap.mcapUsd;
  const capLabel = valuationBasis === 'fdv' ? 'FDV' : 'MCap';

  const metricInfo = useMemo(() => getMetricDeltaAndCorr(snap, overlay), [snap, overlay]);

  // Historical regime milestone vertical markers inside active date range
  const milestoneLines = useMemo(() => {
    const dateSet = new Set(dates);
    const candidates = isLighter
      ? [
          { date: '2026-03-31', label: 'ATL $0.78' },
          { date: '2026-06-15', label: 'RH Perps' },
          { date: '2026-09-24', label: 'ATH $5.56' },
        ]
      : [
          { date: '2026-03-31', label: 'Q1 Low' },
          { date: '2026-09-24', label: 'Q3 Peak' },
        ];

    return candidates
      .filter((m) => dateSet.has(m.date))
      .map((m) => ({
        xAxis: m.date,
        label: {
          formatter: m.label,
          position: 'end' as const,
          color: '#71717A',
          fontSize: 9,
          fontFamily: CHART_THEME.monoFont,
          distance: 4,
        },
        lineStyle: {
          color: 'rgba(255,255,255,0.14)',
          type: 'dashed' as const,
          width: 1,
        },
      }));
  }, [dates, isLighter]);

  const option = useMemo<EChartsCoreOption>(() => {
    const commonAxis = {
      type: 'category' as const,
      data: dates,
      boundaryGap: false,
      axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
      axisTick: { show: false },
      axisLabel: {
        color: CHART_THEME.textMuted,
        fontSize: 10,
        fontFamily: CHART_THEME.monoFont,
        formatter: (v: string) => v.slice(5),
      },
    };

    if (overlay === 'indexed') {
      return {
        backgroundColor: 'transparent',
        animationDuration: 260,
        grid: { left: 48, right: 20, top: 34, bottom: 26 },
        tooltip: {
          ...BASE_TOOLTIP,
          trigger: 'axis',
          axisPointer: { type: 'line', lineStyle: { color: 'rgba(255,255,255,0.22)' } },
          formatter: (params: unknown) => {
            const items = params as Array<{ seriesName: string; value: number; color: string; axisValue: string }>;
            if (!items?.length) return '';
            const rows = items
              .map(
                (it) =>
                  `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:2px;">
                    <span style="color:${it.color}">${it.seriesName}</span>
                    <span style="font-family:${CHART_THEME.monoFont};font-weight:600">${Number(it.value).toFixed(1)}</span>
                  </div>`
              )
              .join('');
            return `<div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#A1A1AA;margin-bottom:4px">${items[0].axisValue} (Base = 100)</div>${rows}`;
          },
        },
        legend: {
          top: 0,
          right: 4,
          itemWidth: 10,
          itemHeight: 3,
          textStyle: { color: CHART_THEME.textSecondary, fontSize: 10 },
        },
        xAxis: commonAxis,
        yAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
          axisLabel: {
            color: CHART_THEME.textMuted,
            fontSize: 10,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: number) => `${v.toFixed(0)}`,
          },
        },
        series: [
          {
            name: `${snap.meta.symbol} ${isRu ? 'Цена' : 'Price'}`,
            type: 'line',
            data: snap.series.map((s) => s.priceIdx),
            showSymbol: false,
            smooth: 0.15,
            lineStyle: { width: 2.2, color: accentColor },
            itemStyle: { color: accentColor },
            markLine: {
              symbol: ['none', 'none'],
              silent: true,
              data: [
                {
                  yAxis: 100,
                  lineStyle: { color: 'rgba(255,255,255,0.18)', type: 'dashed' },
                  label: { show: false },
                },
                ...milestoneLines,
              ],
            },
          },
          {
            name: isRu ? 'Комиссии (7д)' : 'Fees (7d)',
            type: 'line',
            data: snap.series.map((s) => s.fees7dIdx),
            showSymbol: false,
            smooth: 0.25,
            lineStyle: { width: 1.7, color: CHART_THEME.positive },
            itemStyle: { color: CHART_THEME.positive },
          },
          {
            name: isRu ? 'Объём (7д)' : 'Volume (7d)',
            type: 'line',
            data: snap.series.map((s) => s.vol7dIdx),
            showSymbol: false,
            smooth: 0.25,
            lineStyle: { width: 1.5, color: CHART_THEME.warning, type: 'dashed' },
            itemStyle: { color: CHART_THEME.warning },
          },
          {
            name: 'TVL',
            type: 'line',
            data: snap.series.map((s) => s.tvlIdx),
            showSymbol: false,
            smooth: 0.2,
            lineStyle: { width: 1.4, color: '#A1A1AA', type: 'dotted' },
            itemStyle: { color: '#A1A1AA' },
          },
        ],
      };
    }

    // De-noised Price (Left Y) vs Clean Rolling Run-Rate Area + Faint Optional Clamped Daily Bars (Right Y)
    const isTvl = overlay === 'tvl';
    const metricTitle =
      overlay === 'fees'
        ? isRu
          ? 'Комиссии'
          : 'Fees'
        : overlay === 'volume'
          ? isRu
            ? 'Перп-объём'
            : 'Perp Vol'
          : overlay === 'buybacks'
            ? isRu
              ? 'Байбэки'
              : 'Buybacks'
            : 'TVL';

    const smoothLabel = isTvl
      ? 'TVL'
      : `${metricTitle} (${smoothWindow === '30d' ? (isRu ? '30д ср.' : '30d MA') : isRu ? '7д ср.' : '7d MA'})`;

    const rawDaily = snap.series.map((s) => {
      if (overlay === 'fees') return s.feesUsd;
      if (overlay === 'volume') return s.perpVolumeUsd;
      if (overlay === 'buybacks') return s.buybacksUsd;
      return s.tvlUsd;
    });

    const smoothVals = snap.series.map((s) => {
      if (overlay === 'fees') return smoothWindow === '30d' ? s.fees30dAvgUsd : s.fees7dAvgUsd;
      if (overlay === 'volume') return smoothWindow === '30d' ? s.vol30dAvgUsd : s.vol7dAvgUsd;
      if (overlay === 'buybacks') {
        return smoothWindow === '30d' ? s.buybacks30dAvgUsd : s.buybacks7dAvgUsd;
      }
      return s.tvlUsd;
    });

    const capLimit =
      overlay === 'fees'
        ? snap.p98Caps.feesUsd
        : overlay === 'volume'
          ? snap.p98Caps.perpVolumeUsd
          : overlay === 'buybacks'
            ? snap.p98Caps.buybacksUsd
            : undefined;

    const maxSmooth = Math.max(...smoothVals, 1) * 1.18;
    const rightYMax = !isTvl && clampSpikes && capLimit ? Math.max(capLimit, maxSmooth) : undefined;

    const barColor =
      overlay === 'fees'
        ? 'rgba(52, 211, 153, 0.14)'
        : overlay === 'buybacks'
          ? 'rgba(251, 191, 36, 0.14)'
          : 'rgba(161, 161, 170, 0.14)';

    const smoothColor =
      overlay === 'fees'
        ? CHART_THEME.positive
        : overlay === 'buybacks'
          ? CHART_THEME.warning
          : overlay === 'tvl'
            ? '#A1A1AA'
            : '#34D399';

    const smoothAreaFill =
      overlay === 'fees'
        ? 'rgba(52, 211, 153, 0.14)'
        : overlay === 'buybacks'
          ? 'rgba(251, 191, 36, 0.12)'
          : overlay === 'tvl'
            ? 'rgba(161, 161, 170, 0.13)'
            : 'rgba(52, 211, 153, 0.12)';

    return {
      backgroundColor: 'transparent',
      animationDuration: 260,
      grid: { left: 54, right: 62, top: 42, bottom: 26 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: 'rgba(255,255,255,0.22)' } },
        formatter: (params: unknown) => {
          const items = params as Array<{ dataIndex: number; axisValue: string }>;
          if (!items?.length) return '';
          const idx = items[0].dataIndex;
          const pt = snap.series[idx];
          if (!pt) return '';
          const rawVal = rawDaily[idx];
          const smVal = smoothVals[idx];
          const wasClamped = !isTvl && rightYMax !== undefined && rawVal > rightYMax;
          const activePf = valuationBasis === 'fdv' ? pt.pfFdv : pt.pfMcap;
          const activePs = valuationBasis === 'fdv' ? pt.psFdv : pt.psMcap;
          return `
            <div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#A1A1AA;margin-bottom:5px">${pt.date} · ${snap.meta.symbol}</div>
            <div style="display:flex;justify-content:space-between;gap:14px;">
              <span style="color:${accentColor}">${snap.meta.symbol} ${isRu ? 'Цена' : 'Price'}</span>
              <span style="font-family:${CHART_THEME.monoFont};font-weight:600">${fmtPrice(pt.price, pt.price < 10 ? 3 : 2)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;gap:14px;margin-top:2px;">
              <span style="color:${smoothColor}">${smoothLabel}</span>
              <span style="font-family:${CHART_THEME.monoFont};font-weight:600">${fmtCompactUsd(smVal)}</span>
            </div>
            ${
              !isTvl
                ? `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:2px;">
                    <span style="color:#8E8E98">${isRu ? 'Факт за день' : 'Daily Actual'}${wasClamped ? ' (spike)' : ''}</span>
                    <span style="font-family:${CHART_THEME.monoFont};color:#D4D4D8">${fmtCompactUsd(rawVal)}</span>
                  </div>`
                : ''
            }
            <div style="margin-top:6px;padding-top:5px;border-top:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;gap:14px;font-size:11px;color:#8E8E98">
              <span>${capLabel} P/F · P/S</span>
              <span style="font-family:${CHART_THEME.monoFont};color:#FAFAFA">${activePf ? `${activePf.toFixed(1)}x` : '—'} · ${activePs ? `${activePs.toFixed(1)}x` : '—'}</span>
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
      xAxis: commonAxis,
      yAxis: [
        {
          type: 'value',
          position: 'left',
          scale: true,
          splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
          axisLabel: {
            color: accentColor,
            fontSize: 10,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: number) => `$${v < 10 ? v.toFixed(2) : v.toFixed(0)}`,
          },
        },
        {
          type: 'value',
          position: 'right',
          min: 0,
          max: rightYMax,
          splitLine: { show: false },
          axisLabel: {
            color: CHART_THEME.textMuted,
            fontSize: 10,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: number) => formatAxisCompactUsd(v),
          },
        },
      ],
      series: [
        ...(!isTvl
          ? [
              {
                name: isRu ? 'День (фон)' : 'Daily (bg)',
                type: 'bar',
                yAxisIndex: 1,
                data: rawDaily.map((v) => (rightYMax !== undefined ? Math.min(v, rightYMax) : v)),
                barMaxWidth: 4,
                itemStyle: { color: barColor, borderRadius: [1, 1, 0, 0] },
                z: 1,
              },
            ]
          : []),
        {
          name: smoothLabel,
          type: 'line',
          yAxisIndex: 1,
          data: smoothVals,
          showSymbol: false,
          smooth: 0.25,
          lineStyle: { width: 1.8, color: smoothColor },
          itemStyle: { color: smoothColor },
          areaStyle: { color: smoothAreaFill },
          z: 2,
        },
        {
          name: `${snap.meta.symbol} ${isRu ? 'Цена ($)' : 'Price ($)'}`,
          type: 'line',
          yAxisIndex: 0,
          data: snap.series.map((s) => s.price),
          showSymbol: false,
          smooth: 0.14,
          lineStyle: { width: 2.3, color: accentColor },
          itemStyle: { color: accentColor },
          markLine: {
            symbol: ['none', 'none'],
            silent: true,
            data: milestoneLines,
          },
          z: 3,
        },
      ],
    };
  }, [
    snap,
    dates,
    overlay,
    smoothWindow,
    clampSpikes,
    valuationBasis,
    capLabel,
    isRu,
    accentColor,
    milestoneLines,
  ]);

  const regimeBadge =
    metricInfo.diagnosis.regime === 'compression'
      ? {
          cls: 'border-[#34D399]/30 bg-[#34D399]/[0.09] text-[#34D399]',
          text: isRu
            ? 'Сжатие оценки · Цена отстала от бизнеса'
            : 'Multiple Compression · Price Lagged Business',
        }
      : metricInfo.diagnosis.regime === 'expansion'
        ? {
            cls: 'border-[#FBBF24]/30 bg-[#FBBF24]/[0.09] text-[#FCD34D]',
            text: isRu
              ? 'Расширение оценки · Цена опережает бизнес'
              : 'Multiple Expansion · Price Outpaced Business',
          }
        : {
            cls: 'border-white/[0.12] bg-white/[0.05] text-[#D4D4D8]',
            text: isRu
              ? 'Синхронно · Цена движется с фундаменталом'
              : 'Aligned · Price Tracking Fundamentals',
          };

  return (
    <Surface className="space-y-3.5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accentColor }} />
            <h3 className="text-sm font-semibold text-[#FAFAFA]">{snap.meta.name}</h3>
            <span className="font-mono-num text-sm font-semibold text-[#FAFAFA]">
              {fmtPrice(snap.latestPrice, snap.latestPrice < 10 ? 3 : 2)}
            </span>
            <span
              className={`font-mono-num text-xs font-medium ${
                snap.priceChangeWindowPct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
              }`}
            >
              {fmtPct(snap.priceChangeWindowPct, 1, true)}
            </span>
          </div>
          <p className="mt-1 font-mono-num text-[11px] text-[#71717A]">
            {capLabel} {fmtCompactUsd(capValue)} · TVL {fmtCompactUsd(snap.tvlUsd)} · 30d Fees{' '}
            {fmtCompactUsd(snap.fees30dUsd)} · 30d Vol {fmtCompactUsd(snap.meta.defiLlamaPerpVol30dUsd)}
          </p>
        </div>
        <a
          href={snap.meta.defiLlamaUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-md border border-white/[0.07] px-2 py-1 text-[10px] text-[#8E8E98] transition-colors hover:border-white/[0.18] hover:text-[#FAFAFA]"
        >
          <span>DefiLlama</span>
          <ArrowUpRight className="h-3 w-3" />
        </a>
      </div>

      {/* Synchronized De-Noised Chart */}
      <EChart option={option} height={chartHeight} group={syncGroup} />

      {/* Cognitive Divergence Diagnosis Bar (Replaces Dry Raw Correlation Boxes) */}
      <div className="rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${regimeBadge.cls}`}
          >
            {regimeBadge.text}
          </span>
          <div className="flex items-center gap-1.5 text-[11px] font-mono-num text-[#71717A]">
            <span>
              {isRu ? 'Разрыв' : 'Gap'}:{' '}
              <strong
                className={
                  metricInfo.diagnosis.gapPp <= -15
                    ? 'text-[#34D399]'
                    : metricInfo.diagnosis.gapPp >= 20
                      ? 'text-[#FBBF24]'
                      : 'text-[#D4D4D8]'
                }
              >
                {metricInfo.diagnosis.gapPp >= 0 ? '+' : ''}
                {metricInfo.diagnosis.gapPp.toFixed(0)} pp
              </strong>
            </span>
            <span className="text-white/[0.15]">·</span>
            <span>r = {metricInfo.corr >= 0 ? `+${metricInfo.corr.toFixed(2)}` : metricInfo.corr.toFixed(2)}</span>
            <InfoTooltip
              content={
                isRu
                  ? 'Разрыв (pp) = изменение цены токена минус изменение выбранной фундаментальной метрики за окно. Отрицательный разрыв означает, что бизнес опережает цену (сжатие мультипликатора). r — корреляция Пирсона по уровням внутри окна (на годовом отрезке у LIT искажена пост-TGE распродажей в Q1).'
                  : 'Gap (pp) = Token price change minus fundamental metric change over the selected window. Negative gap = business outpaced price (multiple compression). r is linear Pearson correlation on levels inside the window (distorted for LIT over YTD by Q1 post-TGE unlock selling).'
              }
            />
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4 font-mono-num text-[11px]">
          {[
            {
              label: isRu ? 'Δ Цена' : 'Δ Price',
              val: snap.priceChangeWindowPct,
              highlight: true,
            },
            {
              label: isRu ? 'Δ Комиссии (7д)' : 'Δ Fees (7d)',
              val: snap.fees7dChangeWindowPct,
              highlight: overlay === 'fees' || overlay === 'indexed',
            },
            {
              label: isRu ? 'Δ Объём (7д)' : 'Δ Vol (7d)',
              val: snap.vol7dChangeWindowPct,
              highlight: overlay === 'volume',
            },
            {
              label: 'Δ TVL',
              val: snap.tvlChangeWindowPct,
              highlight: overlay === 'tvl',
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className={`rounded-lg border px-2.5 py-1.5 ${
                stat.highlight
                  ? 'border-white/[0.12] bg-[#141417]'
                  : 'border-white/[0.05] bg-[#111113]/60'
              }`}
            >
              <div className="font-sans text-[10px] text-[#71717A]">{stat.label}</div>
              <div
                className={`mt-0.5 text-xs font-semibold ${
                  stat.val > 3
                    ? 'text-[#34D399]'
                    : stat.val < -3
                      ? 'text-[#F87171]'
                      : 'text-[#D4D4D8]'
                }`}
              >
                {fmtPct(stat.val, 1, true)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Surface>
  );
};

export const FundamentalsTab: React.FC<FundamentalsTabProps> = ({
  bundle,
  syncing,
  onSync,
  defaultLitFundingAprPct = -35.92,
  lang,
}) => {
  const isRu = lang === 'ru';
  const [timeframe, setTimeframe] = useState<FundamentalsTimeframe>('all');
  const [valuationBasis, setValuationBasis] = useState<ValuationBasis>('mcap');
  const [overlay, setOverlay] = useState<OverlayMode>('fees');
  const [smoothWindow, setSmoothWindow] = useState<SmoothWindow>('7d');
  const [clampSpikes, setClampSpikes] = useState<boolean>(true);
  const [focus, setFocus] = useState<ProtocolFocus>('both');
  const [multipleKey, setMultipleKey] = useState<MultipleChartKey>('ps');
  const [haircutPct, setHaircutPct] = useState<number>(35);
  const [targetTakeRateBps, setTargetTakeRateBps] = useState<number | null>(null);

  const report = useMemo(
    () =>
      buildFundamentalsComparison(bundle.lighter, bundle.hyperliquid, {
        timeframe,
        valuationBasis,
        valuationHaircutPct: haircutPct,
        targetTakeRateBps: targetTakeRateBps ?? undefined,
        liveTick: bundle.liveTick,
      }),
    [
      bundle.lighter,
      bundle.hyperliquid,
      bundle.liveTick,
      timeframe,
      valuationBasis,
      haircutPct,
      targetTakeRateBps,
    ]
  );

  const L = report.lighter;
  const H = report.hyperliquid;
  const R = report.relative;
  const FV = report.impliedFairValue;
  const isFdv = valuationBasis === 'fdv';
  const basisLabel = isFdv ? 'FDV' : 'MCap';

  const activeLitPf = isFdv ? L.pfFdv : L.pfMcap;
  const activeHypePf = isFdv ? H.pfFdv : H.pfMcap;
  const activePfDisc = isFdv ? R.pfFdvDiscountVsHypePct : R.pfDiscountVsHypePct;

  const activeLitPs = isFdv ? L.psFdv : L.psMcap;
  const activeHypePs = isFdv ? H.psFdv : H.psMcap;
  const activePsDisc = isFdv ? R.psFdvDiscountVsHypePct : R.psDiscountVsHypePct;

  const activeLitTvlMult = isFdv ? L.fdvToTvl : L.mcapToTvl;
  const activeHypeTvlMult = isFdv ? H.fdvToTvl : H.mcapToTvl;
  const activeTvlDisc = isFdv ? R.tvlFdvDiscountVsHypePct : R.tvlDiscountVsHypePct;

  const activeLitBbYield = isFdv ? L.buybackYieldFdvPct : L.buybackYieldMcapPct;
  const activeHypeBbYield = isFdv ? H.buybackYieldFdvPct : H.buybackYieldMcapPct;
  const activeCapShare = isFdv ? R.fdvShareOfHypePct : R.mcapShareOfHypePct;

  const currentTakeRateInput = targetTakeRateBps ?? Number(L.takeRateOfficialBps.toFixed(2));
  const takeRateGapMultiple = H.takeRateOfficialBps / Math.max(0.01, L.takeRateOfficialBps);

  // Proportional Funnel Rows (LIT as % of Hyperliquid — 3-second comprehension!)
  const funnelMaxScale = Math.max(30, Math.ceil(R.vol30dShareOfHypePct / 5) * 5);
  const funnelSteps = [
    {
      step: '01',
      label: isRu ? 'Объём торгов (30д Perp Vol)' : 'Perp Trading Volume (30d)',
      litVal: fmtCompactUsd(L.meta.defiLlamaPerpVol30dUsd),
      hypeVal: fmtCompactUsd(H.meta.defiLlamaPerpVol30dUsd),
      sharePct: R.vol30dShareOfHypePct,
      barColor: '#3B82F6',
      note: isRu ? 'Уже >¼ объёма лидера рынка' : 'Already >¼ of market leader volume',
      noteTone: 'text-[#93C5FD]',
    },
    {
      step: '02',
      label: isRu ? 'Ликвидность пулов (TVL / OI)' : 'Protocol Liquidity (TVL / OI)',
      litVal: `${fmtCompactUsd(L.tvlUsd)} · OI ${fmtCompactUsd(L.meta.openInterestUsd)}`,
      hypeVal: `${fmtCompactUsd(H.tvlUsd)} · OI ${fmtCompactUsd(H.meta.openInterestUsd)}`,
      sharePct: R.tvlShareOfHypePct,
      barColor: '#60A5FA',
      note: isRu
        ? `Оборот капитала ${fmtNum(L.volToTvlAnnualized / Math.max(1, H.volToTvlAnnualized), 1)}× интенсивнее HL`
        : `${fmtNum(L.volToTvlAnnualized / Math.max(1, H.volToTvlAnnualized), 1)}× higher capital velocity vs HL`,
      noteTone: 'text-[#A1A1AA]',
    },
    {
      step: '03',
      label: isRu ? 'Валовые комиссии (30д Fees)' : 'Gross Protocol Fees (30d)',
      litVal: fmtCompactUsd(L.fees30dUsd),
      hypeVal: fmtCompactUsd(H.fees30dUsd),
      sharePct: R.fees30dShareOfHypePct,
      barColor: '#A1A1AA',
      note: isRu
        ? `Сужение №1: Take Rate ${L.takeRateOfficialBps.toFixed(2)} vs ${H.takeRateOfficialBps.toFixed(2)} bps`
        : `Narrowing #1: Take rate ${L.takeRateOfficialBps.toFixed(2)} vs ${H.takeRateOfficialBps.toFixed(2)} bps`,
      noteTone: 'text-[#FCD34D]',
    },
    {
      step: '04',
      label: isRu ? 'Чистая выручка и Байбэки (30д)' : 'Net Revenue & Buybacks (30d)',
      litVal: `${fmtCompactUsd(L.rev30dUsd)} · BB ${fmtCompactUsd(L.buybacks30dUsd)}`,
      hypeVal: `${fmtCompactUsd(H.rev30dUsd)} · BB ${fmtCompactUsd(H.buybacks30dUsd)}`,
      sharePct: R.rev30dShareOfHypePct,
      barColor: '#71717A',
      note: isRu
        ? `Сужение №2: ${(100 - L.revCaptureOfFeesPct).toFixed(0)}% комиссий уходит в LLP`
        : `Narrowing #2: ${(100 - L.revCaptureOfFeesPct).toFixed(0)}% of fees paid to LLP LPs`,
      noteTone: 'text-[#FCD34D]',
    },
    {
      step: '05',
      label: isRu ? `Оценка токена (${basisLabel})` : `Token Valuation (${basisLabel})`,
      litVal: fmtCompactUsd(isFdv ? L.fdvUsd : L.mcapUsd),
      hypeVal: fmtCompactUsd(isFdv ? H.fdvUsd : H.mcapUsd),
      sharePct: activeCapShare,
      barColor: '#34D399',
      note: isRu
        ? `Рынок оценивает LIT на ${Math.abs(activePsDisc).toFixed(0)}% дешевле даже чистой выручки`
        : `Market prices LIT ${Math.abs(activePsDisc).toFixed(0)}% below even its net revenue share`,
      noteTone: 'text-[#34D399]',
    },
  ];

  // Historical Rolling Multiples Series & Spread Stats (respects MCap / FDV + Timeframe!)
  const multiplesPoints = useMemo(
    () =>
      report.alignedMultiplesSeries.map((d) => ({
        date: d.date,
        lit:
          multipleKey === 'pf'
            ? isFdv
              ? d.litPfFdv
              : d.litPfMcap
            : multipleKey === 'ps'
              ? isFdv
                ? d.litPsFdv
                : d.litPsMcap
              : multipleKey === 'tvl'
                ? isFdv
                  ? d.litFdvTvl
                  : d.litMcapTvl
                : d.litPriceIdx,
        hype:
          multipleKey === 'pf'
            ? isFdv
              ? d.hypePfFdv
              : d.hypePfMcap
            : multipleKey === 'ps'
              ? isFdv
                ? d.hypePsFdv
                : d.hypePsMcap
              : multipleKey === 'tvl'
                ? isFdv
                  ? d.hypeFdvTvl
                  : d.hypeMcapTvl
                : d.hypePriceIdx,
      })),
    [report.alignedMultiplesSeries, multipleKey, isFdv]
  );

  const multipleSpreadStats = useMemo(
    () => computeMultipleSpreadStats(multiplesPoints),
    [multiplesPoints]
  );

  // Historical Rolling Multiples Chart (respects MCap / FDV toggle!)
  const multiplesOption = useMemo<EChartsCoreOption>(() => {
    const dates = multiplesPoints.map((d) => d.date);
    const litSeries = multiplesPoints.map((d) => d.lit);
    const hypeSeries = multiplesPoints.map((d) => d.hype);
    const unit = multipleKey === 'price' ? '' : 'x';

    return {
      backgroundColor: 'transparent',
      animationDuration: 260,
      grid: { left: 54, right: 20, top: 34, bottom: 26 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: 'rgba(255,255,255,0.2)' } },
        formatter: (params: unknown) => {
          const items = params as Array<{ seriesName: string; value: number | null; color: string; axisValue: string }>;
          if (!items?.length) return '';
          const litV = items[0]?.value;
          const hypeV = items[1]?.value;
          const spreadHtml =
            multipleKey !== 'price' && litV != null && hypeV != null && hypeV > 0
              ? `<div style="margin-top:6px;padding-top:5px;border-top:1px solid rgba(255,255,255,0.08);display:flex;justify-content:space-between;gap:14px;font-size:11px;color:#8E8E98">
                   <span>${isRu ? 'Дисконт LIT к HYPE' : 'LIT vs HYPE Spread'}</span>
                   <span style="font-family:${CHART_THEME.monoFont};color:${litV < hypeV ? '#34D399' : '#F87171'}">${(((litV / hypeV) - 1) * 100).toFixed(0)}%</span>
                 </div>`
              : '';
          const rows = items
            .map(
              (it) =>
                `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:2px;">
                  <span style="color:${it.color}">${it.seriesName}</span>
                  <span style="font-family:${CHART_THEME.monoFont};font-weight:600">${
                    it.value == null ? '—' : `${Number(it.value).toFixed(multipleKey === 'tvl' ? 2 : 1)}${unit}`
                  }</span>
                </div>`
            )
            .join('');
          return `<div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#A1A1AA;margin-bottom:4px">${items[0].axisValue} (${basisLabel})</div>${rows}${spreadHtml}`;
        },
      },
      legend: {
        top: 0,
        right: 4,
        itemWidth: 10,
        itemHeight: 3,
        textStyle: { color: CHART_THEME.textSecondary, fontSize: 11 },
      },
      xAxis: {
        type: 'category',
        data: dates,
        boundaryGap: false,
        axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
        axisTick: { show: false },
        axisLabel: {
          color: CHART_THEME.textMuted,
          fontSize: 10,
          fontFamily: CHART_THEME.monoFont,
          formatter: (v: string) => v.slice(5),
        },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
        axisLabel: {
          color: CHART_THEME.textMuted,
          fontSize: 10,
          fontFamily: CHART_THEME.monoFont,
          formatter: (v: number) => `${v.toFixed(multipleKey === 'tvl' ? 1 : 0)}${unit}`,
        },
      },
      series: [
        {
          name: `Lighter (LIT)`,
          type: 'line',
          data: litSeries,
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 2.3, color: CHART_THEME.accent },
          itemStyle: { color: CHART_THEME.accent },
          areaStyle: { color: 'rgba(59, 130, 246, 0.08)' },
        },
        {
          name: `Hyperliquid (HYPE)`,
          type: 'line',
          data: hypeSeries,
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 2, color: '#FAFAFA', type: 'dashed' },
          itemStyle: { color: '#FAFAFA' },
        },
      ],
    };
  }, [multiplesPoints, multipleKey, basisLabel, isRu]);

  // Valuation targets for visual range bars
  const valuationTargets = [
    {
      key: 'ps',
      label: `P/S (${(activeHypePs * (1 - haircutPct / 100)).toFixed(1)}x ${basisLabel})`,
      hint: isRu ? 'По чистой выручке' : 'Net protocol revenue',
      px: FV.byPsPrice,
      up: FV.byPsUpsidePct,
    },
    {
      key: 'pf',
      label: `P/F (${(activeHypePf * (1 - haircutPct / 100)).toFixed(1)}x ${basisLabel})`,
      hint: isRu ? 'По валовым комиссиям' : 'Gross protocol fees',
      px: FV.byPfPrice,
      up: FV.byPfUpsidePct,
    },
    {
      key: 'bb',
      label: isRu ? `Buyback Yield (${basisLabel})` : `Buyback Yield (${basisLabel})`,
      hint: isRu ? 'По доходности выкупа' : 'Annualized buyback yield',
      px: FV.byBuybackYieldPrice,
      up: FV.byBuybackYieldUpsidePct,
    },
    {
      key: 'tvl',
      label: `${basisLabel}/TVL (${(activeHypeTvlMult * (1 - haircutPct / 100)).toFixed(2)}x)`,
      hint: isRu ? 'По оценке к TVL (без Take Rate)' : 'TVL multiple (independent of take rate)',
      px: FV.byTvlPrice,
      up: FV.byTvlUpsidePct,
    },
  ];
  const maxTargetBarPx = Math.max(L.latestPrice * 1.4, ...valuationTargets.map((t) => t.px)) * 1.08;
  const currentPxPct = Math.min(95, (L.latestPrice / maxTargetBarPx) * 100);

  // 3-Group Structured Scorecard
  const scorecardGroups: Array<{
    title: string;
    rows: Array<{
      label: string;
      lit: string;
      hype: string;
      ratio: string;
      barPct?: number;
      positive?: boolean;
    }>;
  }> = [
    {
      title: isRu ? '1. Масштаб и активность биржи' : '1. Exchange Scale & Activity',
      rows: [
        {
          label: isRu ? 'Перп-объём 30д (DefiLlama)' : '30d Perp Volume (DefiLlama)',
          lit: fmtCompactUsd(L.meta.defiLlamaPerpVol30dUsd),
          hype: fmtCompactUsd(H.meta.defiLlamaPerpVol30dUsd),
          ratio: `${R.vol30dShareOfHypePct.toFixed(1)}% HL`,
          barPct: R.vol30dShareOfHypePct,
        },
        {
          label: isRu ? 'Открытый интерес (OI)' : 'Open Interest (OI)',
          lit: fmtCompactUsd(L.meta.openInterestUsd),
          hype: fmtCompactUsd(H.meta.openInterestUsd),
          ratio: `${R.oiShareOfHypePct.toFixed(1)}% HL`,
          barPct: R.oiShareOfHypePct,
        },
        {
          label: 'Protocol TVL',
          lit: fmtCompactUsd(L.tvlUsd),
          hype: fmtCompactUsd(H.tvlUsd),
          ratio: `${R.tvlShareOfHypePct.toFixed(1)}% HL`,
          barPct: R.tvlShareOfHypePct,
        },
        {
          label: isRu ? 'Оборот капитала (Годовой Vol / TVL)' : 'Capital Velocity (Ann. Vol / TVL)',
          lit: `${fmtNum(L.volToTvlAnnualized, 0)}x`,
          hype: `${fmtNum(H.volToTvlAnnualized, 0)}x`,
          ratio: `${fmtNum(L.volToTvlAnnualized / Math.max(1, H.volToTvlAnnualized), 2)}× HL`,
          positive: true,
        },
      ],
    },
    {
      title: isRu ? '2. Монетизация и денежный поток' : '2. Monetization & Cash Flow',
      rows: [
        {
          label: isRu ? 'Take Rate (комиссия с объёма)' : 'Effective Take Rate (Fees / Vol)',
          lit: `${L.takeRateOfficialBps.toFixed(2)} bps`,
          hype: `${H.takeRateOfficialBps.toFixed(2)} bps`,
          ratio: `${(R.takeRateRatioLitToHype * 100).toFixed(0)}% HL`,
          barPct: R.takeRateRatioLitToHype * 100,
        },
        {
          label: isRu ? 'Валовые комиссии 30д (годовые)' : '30d Gross Fees (Annualized)',
          lit: `${fmtCompactUsd(L.fees30dUsd)} (${fmtCompactUsd(L.fees30dAnnUsd)})`,
          hype: `${fmtCompactUsd(H.fees30dUsd)} (${fmtCompactUsd(H.fees30dAnnUsd)})`,
          ratio: `${R.fees30dShareOfHypePct.toFixed(1)}% HL`,
          barPct: R.fees30dShareOfHypePct,
        },
        {
          label: isRu ? 'Чистая выручка протокола 30д' : '30d Net Protocol Revenue',
          lit: `${fmtCompactUsd(L.rev30dUsd)} (${L.revCaptureOfFeesPct.toFixed(0)}% fees)`,
          hype: `${fmtCompactUsd(H.rev30dUsd)} (${H.revCaptureOfFeesPct.toFixed(0)}% fees)`,
          ratio: `${R.rev30dShareOfHypePct.toFixed(1)}% HL`,
          barPct: R.rev30dShareOfHypePct,
        },
        {
          label: isRu ? 'Байбэки 30д (Доходность к капе)' : '30d Token Buybacks (Ann. Yield)',
          lit: `${fmtCompactUsd(L.buybacks30dUsd)} (${activeLitBbYield.toFixed(1)}%)`,
          hype: `${fmtCompactUsd(H.buybacks30dUsd)} (${activeHypeBbYield.toFixed(1)}%)`,
          ratio: `${R.buybacks30dShareOfHypePct.toFixed(1)}% HL`,
          barPct: R.buybacks30dShareOfHypePct,
          positive: activeLitBbYield > activeHypeBbYield,
        },
      ],
    },
    {
      title: isRu ? `3. Токеномика и мультипликаторы (${basisLabel})` : `3. Tokenomics & Multiples (${basisLabel})`,
      rows: [
        {
          label: isRu ? 'Цена токена / Float в рынке' : 'Token Price / Circulating Float',
          lit: `${fmtPrice(L.latestPrice, 3)} · ${L.floatPct.toFixed(1)}%`,
          hype: `${fmtPrice(H.latestPrice, 2)} · ${H.floatPct.toFixed(1)}%`,
          ratio: `${fmtPct(L.priceChangeWindowPct, 0, true)} vs ${fmtPct(H.priceChangeWindowPct, 0, true)}`,
        },
        {
          label: `${basisLabel} (Circulating / Full)`,
          lit: `${fmtCompactUsd(L.mcapUsd)} / ${fmtCompactUsd(L.fdvUsd)}`,
          hype: `${fmtCompactUsd(H.mcapUsd)} / ${fmtCompactUsd(H.fdvUsd)}`,
          ratio: `${activeCapShare.toFixed(1)}% HL`,
          barPct: activeCapShare,
        },
        {
          label: `P/F (${basisLabel} / Ann. Fees)`,
          lit: `${activeLitPf.toFixed(1)}x`,
          hype: `${activeHypePf.toFixed(1)}x`,
          ratio: fmtPct(activePfDisc, 0, true),
          positive: activePfDisc < 0,
        },
        {
          label: `P/S (${basisLabel} / Ann. Net Rev)`,
          lit: `${activeLitPs.toFixed(1)}x`,
          hype: `${activeHypePs.toFixed(1)}x`,
          ratio: fmtPct(activePsDisc, 0, true),
          positive: activePsDisc < 0,
        },
        {
          label: `${basisLabel} / TVL`,
          lit: `${activeLitTvlMult.toFixed(2)}x`,
          hype: `${activeHypeTvlMult.toFixed(2)}x`,
          ratio: fmtPct(activeTvlDisc, 0, true),
          positive: activeTvlDisc < 0,
        },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Editorial Macro Header + Global Controls (MCap/FDV, Timeframe, Live Sync) */}
      <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-[#FAFAFA]">
              {isRu
                ? 'LIT vs HYPE — Фундаментальная оценка и монетизация'
                : 'LIT vs HYPE — Protocol Fundamentals & Valuation'}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#111113] px-2.5 py-0.5 text-[10px] font-mono-num text-[#A1A1AA]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  bundle.source === 'live' ? 'bg-[#34D399]' : 'bg-[#3B82F6]'
                }`}
              />
              {bundle.source === 'live'
                ? `Live · ${new Date(bundle.fetchedAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : `Verified · ${L.latestDate}`}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#8E8E98]">
            {isRu
              ? 'Сравнение масштаба бизнеса, монетизации (Take Rate), байбэков и мультипликаторов оценки Lighter и Hyperliquid.'
              : 'Side-by-side comparison of exchange scale, take-rate monetization, token buybacks, and valuation multiples for Lighter vs Hyperliquid.'}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {/* Global Valuation Basis Switch: MCap vs FDV */}
          <div className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#111113] p-0.5 text-[11px] font-mono-num">
            {(
              [
                { id: 'mcap', label: 'MCap (25%)' },
                { id: 'fdv', label: 'FDV (100%)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setValuationBasis(opt.id)}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  valuationBasis === opt.id
                    ? 'bg-[#3B82F6]/20 font-medium text-[#93C5FD]'
                    : 'text-[#71717A] hover:text-[#D4D4D8]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Timeframe Selector */}
          <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#111113] p-0.5 text-[11px] font-mono-num">
            {(['30d', '90d', '180d', 'all'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`rounded-md px-2.5 py-1 uppercase transition-colors ${
                  timeframe === tf ? 'bg-white/[0.10] font-medium text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#D4D4D8]'
                }`}
              >
                {tf === 'all' ? 'YTD' : tf}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onSync}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141417] px-3 py-1.5 text-[11px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.20] disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 text-[#8E8E98] ${syncing ? 'animate-spin' : ''}`} />
            <span>{isRu ? 'Обновить DefiLlama' : 'Sync DefiLlama'}</span>
          </button>
        </div>
      </div>

      {/* 2. 3-Second Visual Funnel: "Anatomy of the Discount (LIT as % of HYPE)" */}
      <Surface className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#FAFAFA]">
                {isRu
                  ? 'Воронка масштаба и монетизации: Lighter как % от Hyperliquid'
                  : 'Scale & Monetization Funnel: Lighter as % of Hyperliquid'}
              </h2>
              <p className="mt-0.5 text-xs text-[#71717A]">
                {isRu
                  ? 'За 3 секунды видно, где именно теряется оценка LIT от объёма торгов до капитализации токена.'
                  : 'See in 3 seconds where valuation narrows from exchange trading volume down to token market cap.'}
              </p>
            </div>
            <span className="font-mono-num text-[10px] text-[#63636E]">
              {isRu ? `Шкала: 0% → ${funnelMaxScale}% от HL` : `Scale: 0% → ${funnelMaxScale}% of HL`}
            </span>
          </div>

          <div className="space-y-3">
            {funnelSteps.map((row) => {
              const barWidthPct = Math.min(100, Math.max(2, (row.sharePct / funnelMaxScale) * 100));
              return (
                <div key={row.step} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-[10px] text-[#52525B]">{row.step}</span>
                      <span className="font-medium text-[#E4E4E7]">{row.label}</span>
                    </div>
                    <div className="flex items-baseline gap-2.5 font-mono-num text-[11px]">
                      <span className="text-[#A1A1AA]">
                        <strong className="text-[#FAFAFA]">{row.litVal}</strong>
                        <span className="text-[#52525B]"> vs </span>
                        {row.hypeVal}
                      </span>
                      <span
                        className="w-12 text-right font-semibold"
                        style={{ color: row.barColor }}
                      >
                        {row.sharePct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/[0.05]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${barWidthPct}%`, backgroundColor: row.barColor }}
                    />
                  </div>
                  <div className={`text-[11px] ${row.noteTone}`}>{row.note}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Executive Takeaway Box */}
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-4 xl:col-span-5">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#8E8E98]">
                {isRu ? 'Главный вывод (TL;DR)' : 'Executive Takeaway (TL;DR)'}
              </span>
              <span className="rounded-md bg-[#34D399]/10 px-2 py-0.5 font-mono-num text-[10px] font-medium text-[#34D399]">
                {isRu ? `Дисконт P/S ${activePsDisc.toFixed(0)}%` : `P/S Discount ${activePsDisc.toFixed(0)}%`}
              </span>
            </div>

            <div className="space-y-3 text-xs leading-relaxed text-[#A1A1AA]">
              <div className="flex gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#3B82F6]" />
                <p>
                  {isRu ? (
                    <>
                      <strong className="text-[#FAFAFA]">Бизнес крупнее оценки:</strong> Lighter уже
                      держит <strong className="font-mono-num text-[#FAFAFA]">{R.vol30dShareOfHypePct.toFixed(1)}%</strong>{' '}
                      объёма Hyperliquid и <strong className="font-mono-num text-[#FAFAFA]">{R.fees30dShareOfHypePct.toFixed(1)}%</strong>{' '}
                      его комиссий, но токен стоит всего{' '}
                      <strong className="font-mono-num text-[#34D399]">{activeCapShare.toFixed(1)}%</strong> от {basisLabel} HYPE.
                    </>
                  ) : (
                    <>
                      <strong className="text-[#FAFAFA]">Scale outstrips valuation:</strong> Lighter already
                      captures <strong className="font-mono-num text-[#FAFAFA]">{R.vol30dShareOfHypePct.toFixed(1)}%</strong>{' '}
                      of Hyperliquid’s perp volume and <strong className="font-mono-num text-[#FAFAFA]">{R.fees30dShareOfHypePct.toFixed(1)}%</strong>{' '}
                      of gross fees, yet trades at just{' '}
                      <strong className="font-mono-num text-[#34D399]">{activeCapShare.toFixed(1)}%</strong> of HYPE’s {basisLabel}.
                    </>
                  )}
                </p>
              </div>

              <div className="flex gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FBBF24]" />
                <p>
                  {isRu ? (
                    <>
                      <strong className="text-[#FAFAFA]">Почему часть дисконта справедлива:</strong>{' '}
                      Take Rate Lighter (<span className="font-mono-num text-[#FAFAFA]">{L.takeRateOfficialBps.toFixed(2)} bps</span>) в{' '}
                      <span className="font-mono-num text-[#FAFAFA]">{takeRateGapMultiple.toFixed(1)}×</span> ниже HL из-за
                      zero-fee модели, плюс <span className="font-mono-num text-[#FAFAFA]">{(100 - L.revCaptureOfFeesPct).toFixed(0)}%</span>{' '}
                      валовых комиссий (включая ликвидации) уходят провайдерам LLP, а не в токен.
                    </>
                  ) : (
                    <>
                      <strong className="text-[#FAFAFA]">Why part of the discount is rational:</strong>{' '}
                      Lighter’s take rate (<span className="font-mono-num text-[#FAFAFA]">{L.takeRateOfficialBps.toFixed(2)} bps</span>) is{' '}
                      <span className="font-mono-num text-[#FAFAFA]">{takeRateGapMultiple.toFixed(1)}×</span> below HL due to zero-fee
                      retail flow, and <span className="font-mono-num text-[#FAFAFA]">{(100 - L.revCaptureOfFeesPct).toFixed(0)}%</span>{' '}
                      of gross fees (including liquidations) go to LLP LPs rather than token holders.
                    </>
                  )}
                </p>
              </div>

              <div className="flex gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#34D399]" />
                <p>
                  {isRu ? (
                    <>
                      <strong className="text-[#FAFAFA]">Чистый остаток оценки:</strong> даже после
                      учёта низкого Take Rate и доли LLP, LIT стоит{' '}
                      <strong className="font-mono-num text-[#FAFAFA]">{activeLitPs.toFixed(1)}x P/S</strong> против{' '}
                      <strong className="font-mono-num text-[#FAFAFA]">{activeHypePs.toFixed(1)}x</strong> у HYPE и даёт
                      более высокую доходность байбэков (<strong className="font-mono-num text-[#34D399]">{activeLitBbYield.toFixed(1)}%</strong> vs{' '}
                      <span className="font-mono-num">{activeHypeBbYield.toFixed(1)}%</span>/год).
                    </>
                  ) : (
                    <>
                      <strong className="text-[#FAFAFA]">Net residual cheapness:</strong> even after
                      stripping out LLP fees and lower take rate, LIT trades at{' '}
                      <strong className="font-mono-num text-[#FAFAFA]">{activeLitPs.toFixed(1)}x P/S</strong> vs HYPE’s{' '}
                      <strong className="font-mono-num text-[#FAFAFA]">{activeHypePs.toFixed(1)}x</strong>, while delivering a higher
                      annualized buyback yield (<strong className="font-mono-num text-[#34D399]">{activeLitBbYield.toFixed(1)}%</strong> vs{' '}
                      <span className="font-mono-num">{activeHypeBbYield.toFixed(1)}%</span>/yr).
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-3 font-mono-num text-[11px]">
            <div className="rounded-lg bg-[#111113] px-3 py-2">
              <div className="font-sans text-[10px] text-[#71717A]">
                {isRu ? 'Float в рынке (Оба)' : 'Circulating Float (Both)'}
              </div>
              <div className="mt-0.5 text-[#FAFAFA]">
                LIT {L.floatPct.toFixed(1)}% · HYPE {H.floatPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded-lg bg-[#111113] px-3 py-2">
              <div className="font-sans text-[10px] text-[#71717A]">
                {isRu ? 'Медианная цель (текущий сценарий)' : 'Median Target (Current Levers)'}
              </div>
              <div className="mt-0.5 font-semibold text-[#34D399]">
                {fmtPrice(FV.medianTargetPrice, 2)} ({fmtPct(FV.medianUpsidePct, 0, true)})
              </div>
            </div>
          </div>
        </div>
      </Surface>

      {/* 3. Institutional Term Cards with Plain-Language Decoding + Visual Bullet Gauges */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: P/F */}
        <Surface className="flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#FAFAFA]">
                P/F <span className="font-normal text-[#71717A]">({basisLabel} / 30d Fees)</span>
              </span>
              <InfoTooltip
                content={
                  isRu
                    ? 'Price-to-Fees: отношение капитализации к годовым валовым комиссиям биржи (run-rate за последние 30 дней). Показывает, за сколько лет комиссий окупается вся оценка.'
                    : 'Price-to-Fees: Valuation divided by 30-day annualized gross exchange fees. Lower means faster payback.'
                }
              />
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[#71717A]">
              {isRu
                ? 'За сколько лет валовых комиссий окупается оценка'
                : 'Years of gross protocol fees to equal valuation'}
            </p>
            <div className="mt-3 flex items-baseline gap-2 font-mono-num">
              <span className="text-2xl font-semibold text-[#3B82F6]">
                <NumberFlow
                  locales="en-US"
                  value={activeLitPf}
                  format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                  suffix="x"
                />
              </span>
              <span className="text-xs text-[#71717A]">vs HYPE {activeHypePf.toFixed(1)}x</span>
              <span className="ml-auto rounded bg-[#34D399]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#34D399]">
                {fmtPct(activePfDisc, 0)}
              </span>
            </div>
          </div>
          <BulletGauge
            litVal={activeLitPf}
            hypeVal={activeHypePf}
            maxVal={Math.max(activeLitPf, activeHypePf)}
            lowerIsBetter
            isRu={isRu}
          />
        </Surface>

        {/* Card 2: P/S */}
        <Surface className="flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#FAFAFA]">
                P/S <span className="font-normal text-[#71717A]">({basisLabel} / 30d Rev)</span>
              </span>
              <InfoTooltip
                content={
                  isRu
                    ? 'Price-to-Sales: оценка к чистой годовой выручке самого протокола (за вычетом комиссий, которые уходят поставщикам ликвидности LLP/HLP).'
                    : 'Price-to-Sales: Valuation divided by 30-day annualized net protocol revenue retained after LP/LLP fee splits.'
                }
              />
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[#71717A]">
              {isRu
                ? 'За сколько лет чистой выручки протокола (без доли LP)'
                : 'Years of net protocol revenue (ex-LP share)'}
            </p>
            <div className="mt-3 flex items-baseline gap-2 font-mono-num">
              <span className="text-2xl font-semibold text-[#3B82F6]">
                <NumberFlow
                  locales="en-US"
                  value={activeLitPs}
                  format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                  suffix="x"
                />
              </span>
              <span className="text-xs text-[#71717A]">vs HYPE {activeHypePs.toFixed(1)}x</span>
              <span className="ml-auto rounded bg-[#34D399]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#34D399]">
                {fmtPct(activePsDisc, 0)}
              </span>
            </div>
          </div>
          <BulletGauge
            litVal={activeLitPs}
            hypeVal={activeHypePs}
            maxVal={Math.max(activeLitPs, activeHypePs)}
            lowerIsBetter
            isRu={isRu}
          />
        </Surface>

        {/* Card 3: Take Rate & Token Capture */}
        <Surface className="flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#FAFAFA]">
                Take Rate <span className="font-normal text-[#71717A]">(bps / $10k)</span>
              </span>
              <InfoTooltip
                content={
                  isRu
                    ? '1 bps = 0.01% = $1 комиссии с каждых $10,000 объёма торгов. Ниже — доля валовых комиссий, которая доходит до байбэка токена.'
                    : '1 bps = 0.01% = $1 in fees per $10,000 traded. Below shows what % of gross fees reaches token buybacks.'
                }
              />
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[#71717A]">
              {isRu
                ? `Комиссия с $10k объёма · В байбэк: ${L.buybackCaptureOfFeesPct.toFixed(0)}% vs ${H.buybackCaptureOfFeesPct.toFixed(0)}%`
                : `Fee earned per $10k vol · To buybacks: ${L.buybackCaptureOfFeesPct.toFixed(0)}% vs ${H.buybackCaptureOfFeesPct.toFixed(0)}%`}
            </p>
            <div className="mt-3 flex items-baseline gap-2 whitespace-nowrap font-mono-num">
              <span className="inline-flex items-baseline text-2xl font-semibold text-[#FAFAFA]">
                <NumberFlow
                  locales="en-US"
                  value={L.takeRateOfficialBps}
                  format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
                />
                <span className="ml-1 text-xs font-normal text-[#8E8E98]">bps</span>
              </span>
              <span className="text-xs text-[#71717A]">vs {H.takeRateOfficialBps.toFixed(2)}</span>
              <span className="ml-auto shrink-0 rounded bg-[#FBBF24]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#FCD34D]">
                {takeRateGapMultiple.toFixed(1)}× {isRu ? 'ниже' : 'lower'}
              </span>
            </div>
          </div>
          <BulletGauge
            litVal={L.takeRateOfficialBps}
            hypeVal={H.takeRateOfficialBps}
            maxVal={Math.max(L.takeRateOfficialBps, H.takeRateOfficialBps)}
            isRu={isRu}
          />
        </Surface>

        {/* Card 4: Buyback Yield */}
        <Surface className="flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#FAFAFA]">
                Buyback Yield <span className="font-normal text-[#71717A]">({basisLabel})</span>
              </span>
              <InfoTooltip
                content={
                  isRu
                    ? 'Годовой темп выкупа токенов (30д байбэки × 12.17), делённый на капитализацию. Аналог дивидендной доходности на рынке акций.'
                    : 'Annualized token buybacks (30d buybacks × 12.17) divided by valuation. Equivalent to equity buyback yield.'
                }
              />
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[#71717A]">
              {isRu
                ? '% оценки, выкупаемый с рынка за год текущим темпом'
                : '% of valuation repurchased per year at 30d pace'}
            </p>
            <div className="mt-3 flex items-baseline gap-2 font-mono-num">
              <span className="text-2xl font-semibold text-[#34D399]">
                <NumberFlow
                  locales="en-US"
                  value={activeLitBbYield}
                  format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                  suffix="%"
                />
              </span>
              <span className="text-xs text-[#71717A]">vs HYPE {activeHypeBbYield.toFixed(1)}%</span>
              <span className="ml-auto rounded bg-[#34D399]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#34D399]">
                +{(activeLitBbYield - activeHypeBbYield).toFixed(1)} pp
              </span>
            </div>
          </div>
          <BulletGauge
            litVal={activeLitBbYield}
            hypeVal={activeHypeBbYield}
            maxVal={Math.max(activeLitBbYield, activeHypeBbYield)}
            isRu={isRu}
          />
        </Surface>
      </div>

      {/* 3.5. Actionable Beta-Neutral & Vol-Parity Pair Calculator (Long LIT / Short HYPE) */}
      <PairBetaCalculator
        lighterHistory={bundle.lighter}
        hyperliquidHistory={bundle.hyperliquid}
        liveTick={bundle.liveTick}
        defaultLitFundingAprPct={bundle.liveTick?.litFundingAprPct ?? defaultLitFundingAprPct}
        defaultHypeFundingAprPct={bundle.liveTick?.hypeFundingAprPct ?? 10.95}
        lang={lang}
      />

      {/* 4. Synchronized, De-Noised Price vs Fundamentals Charts */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-72">
              <SegmentedControl
                value={focus}
                onChange={setFocus}
                options={[
                  { value: 'both', label: isRu ? 'Оба рядом' : 'Side-by-Side' },
                  { value: 'lighter', label: 'Lighter (LIT)' },
                  { value: 'hyperliquid', label: 'HL (HYPE)' },
                ]}
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'fees', en: 'Fees', ru: 'Комиссии' },
                  { id: 'volume', en: 'Perp Volume', ru: 'Объём' },
                  { id: 'tvl', en: 'TVL', ru: 'TVL' },
                  { id: 'buybacks', en: 'Buybacks', ru: 'Байбэки' },
                  { id: 'indexed', en: 'All Indexed (100)', ru: 'Все (=100)' },
                ] as const
              ).map((item) => {
                const active = overlay === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setOverlay(item.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                      active
                        ? 'border-white/[0.22] bg-white/[0.09] font-medium text-[#FAFAFA]'
                        : 'border-white/[0.07] bg-[#111113] text-[#8E8E98] hover:border-white/[0.15] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {isRu ? item.ru : item.en}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Signal Clarity Controls (Smoothing + Outlier P98 Clamp) */}
          {overlay !== 'indexed' && overlay !== 'tvl' && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#111113] p-0.5 font-mono-num">
                {(['7d', '30d'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setSmoothWindow(w)}
                    className={`rounded-md px-2 py-1 transition-colors ${
                      smoothWindow === w
                        ? 'bg-white/[0.10] text-[#FAFAFA]'
                        : 'text-[#71717A] hover:text-[#D4D4D8]'
                    }`}
                  >
                    {w === '7d' ? (isRu ? '7д ср.' : '7d MA') : isRu ? '30д ср.' : '30d MA'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setClampSpikes((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition-colors ${
                  clampSpikes
                    ? 'border-[#3B82F6]/35 bg-[#3B82F6]/10 text-[#93C5FD]'
                    : 'border-white/[0.08] bg-[#111113] text-[#71717A] hover:text-[#D4D4D8]'
                }`}
                title={
                  isRu
                    ? 'Ограничивает ось Y по 98-му перцентилю, чтобы одиночный пик ликвидаций не сплющивал весь год (в тултипе всегда точное значение)'
                    : 'Caps Y-axis at 98th percentile so a single liquidation spike does not flatten the entire year (exact raw value stays in tooltip)'
                }
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${clampSpikes ? 'bg-[#3B82F6]' : 'bg-[#52525B]'}`}
                />
                <span>{isRu ? 'Сгладить пики (P98)' : 'Clamp Spikes (P98)'}</span>
              </button>
            </div>
          )}
        </div>

        <div className={focus === 'both' ? 'grid grid-cols-1 gap-6 xl:grid-cols-2' : 'space-y-6'}>
          {(focus === 'both' || focus === 'lighter') && (
            <ProtocolPanel
              snap={L}
              overlay={overlay}
              smoothWindow={smoothWindow}
              clampSpikes={clampSpikes}
              valuationBasis={valuationBasis}
              isRu={isRu}
              accentColor={CHART_THEME.accent}
              chartHeight={focus === 'both' ? 320 : 380}
              syncGroup={focus === 'both' ? SYNC_GROUP : undefined}
            />
          )}
          {(focus === 'both' || focus === 'hyperliquid') && (
            <ProtocolPanel
              snap={H}
              overlay={overlay}
              smoothWindow={smoothWindow}
              clampSpikes={clampSpikes}
              valuationBasis={valuationBasis}
              isRu={isRu}
              accentColor="#FAFAFA"
              chartHeight={focus === 'both' ? 320 : 380}
              syncGroup={focus === 'both' ? SYNC_GROUP : undefined}
            />
          )}
        </div>
      </div>

      {/* 5. Historical Rolling Multiples Comparison (Synced with MCap/FDV toggle) */}
      <Surface className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#FAFAFA]">
              {isRu
                ? `Динамика мультипликаторов оценки (${basisLabel}): LIT vs HYPE`
                : `Historical Valuation Multiples (${basisLabel}): LIT vs HYPE`}
            </h3>
            <p className="mt-0.5 text-xs text-[#71717A]">
              {isRu
                ? 'Показывает, как сжималась оценка LIT относительно Hyperliquid в течение окна. Ниже линия = дешевле токен.'
                : 'Tracks LIT multiple compression relative to Hyperliquid across the window. Lower line = cheaper valuation.'}
            </p>
          </div>
          <div className="w-80">
            <SegmentedControl
              value={multipleKey}
              onChange={setMultipleKey}
              options={[
                { value: 'ps', label: 'P/S' },
                { value: 'pf', label: 'P/F' },
                { value: 'tvl', label: `${basisLabel}/TVL` },
                { value: 'price', label: isRu ? 'Цена' : 'Price' },
              ]}
            />
          </div>
        </div>

        {/* Spread Distribution Stats: Mean, Median, Min, Max & Days Near Parity / Deep Discount */}
        {multipleSpreadStats && (() => {
          const ms = multipleSpreadStats;
          const unit = multipleKey === 'price' ? '' : 'x';
          const dec = multipleKey === 'tvl' ? 2 : 1;
          const rangeSpan = Math.max(1, ms.discountMaxPct - ms.discountMinPct);
          const nowPosPct = Math.min(98, Math.max(2, ((ms.discountNowPct - ms.discountMinPct) / rangeSpan) * 100));
          const avgPosPct = Math.min(98, Math.max(2, ((ms.discountMeanPct - ms.discountMinPct) / rangeSpan) * 100));

          return (
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
              {/* 1. LIT Avg / Min / Max */}
              <div className="rounded-xl border border-white/[0.06] bg-[#0A0A0B] p-3">
                <div className="flex items-center justify-between text-[10px] text-[#71717A]">
                  <span className="font-medium text-[#93C5FD]">LIT ({ms.totalDays}{isRu ? 'д' : 'd'})</span>
                  <span className="font-mono-num">
                    {isRu ? 'Мед' : 'Med'} {ms.litMedian.toFixed(dec)}{unit}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 font-mono-num">
                  <span className="text-base font-semibold text-[#FAFAFA]">
                    {ms.litMean.toFixed(dec)}{unit}
                  </span>
                  <span className="text-[10px] text-[#71717A]">{isRu ? 'средн.' : 'avg'}</span>
                </div>
                <div className="mt-1 flex items-center justify-between font-mono-num text-[10px] text-[#71717A]">
                  <span>Min <strong className="text-[#D4D4D8]">{ms.litMin.toFixed(dec)}{unit}</strong></span>
                  <span>Max <strong className="text-[#D4D4D8]">{ms.litMax.toFixed(dec)}{unit}</strong></span>
                </div>
              </div>

              {/* 2. HYPE Avg / Min / Max */}
              <div className="rounded-xl border border-white/[0.06] bg-[#0A0A0B] p-3">
                <div className="flex items-center justify-between text-[10px] text-[#71717A]">
                  <span className="font-medium text-[#E4E4E7]">HYPE ({ms.totalDays}{isRu ? 'д' : 'd'})</span>
                  <span className="font-mono-num">
                    {isRu ? 'Мед' : 'Med'} {ms.hypeMedian.toFixed(dec)}{unit}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 font-mono-num">
                  <span className="text-base font-semibold text-[#FAFAFA]">
                    {ms.hypeMean.toFixed(dec)}{unit}
                  </span>
                  <span className="text-[10px] text-[#71717A]">{isRu ? 'средн.' : 'avg'}</span>
                </div>
                <div className="mt-1 flex items-center justify-between font-mono-num text-[10px] text-[#71717A]">
                  <span>Min <strong className="text-[#D4D4D8]">{ms.hypeMin.toFixed(dec)}{unit}</strong></span>
                  <span>Max <strong className="text-[#D4D4D8]">{ms.hypeMax.toFixed(dec)}{unit}</strong></span>
                </div>
              </div>

              {/* 3. LIT Discount vs HYPE (Now / Avg / Min / Max + Range Bar) */}
              <div className="rounded-xl border border-white/[0.06] bg-[#0A0A0B] p-3">
                <div className="flex items-center justify-between text-[10px] text-[#71717A]">
                  <span>{isRu ? 'Дисконт LIT к HYPE' : 'LIT Spread vs HYPE'}</span>
                  <span className="font-mono-num">
                    {isRu ? 'Средн.' : 'Avg'} {fmtPct(ms.discountMeanPct, 0, true)}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 font-mono-num">
                  <span
                    className={`text-base font-semibold ${
                      ms.discountNowPct <= -35 ? 'text-[#34D399]' : 'text-[#FAFAFA]'
                    }`}
                  >
                    {fmtPct(ms.discountNowPct, 1, true)}
                  </span>
                  <span className="text-[10px] text-[#71717A]">
                    P{ms.discountPercentilePct.toFixed(0)}
                  </span>
                </div>
                <div className="mt-1.5 space-y-1">
                  <div className="relative h-1.5 w-full rounded-full bg-white/[0.06]">
                    <span
                      className="absolute top-0 bottom-0 w-[1.5px] bg-white/40"
                      style={{ left: `${avgPosPct}%` }}
                      title={`Avg ${fmtPct(ms.discountMeanPct, 1, true)}`}
                    />
                    <span
                      className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#34D399]"
                      style={{ left: `${nowPosPct}%` }}
                      title={`Now ${fmtPct(ms.discountNowPct, 1, true)}`}
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono-num text-[9px] text-[#63636E]">
                    <span>{fmtPct(ms.discountMinPct, 0, true)}</span>
                    <span>{fmtPct(ms.discountMaxPct, 0, true)}</span>
                  </div>
                </div>
              </div>

              {/* 4. Days Near Parity (Discount >= -15%) */}
              <div className="rounded-xl border border-white/[0.06] bg-[#0A0A0B] p-3">
                <div className="flex items-center justify-between text-[10px] text-[#71717A]">
                  <span>{isRu ? 'Дней у паритета (≥−15%)' : 'Days Near Parity (≥−15%)'}</span>
                  <InfoTooltip
                    content={
                      isRu
                        ? 'Сколько дней за выбранное окно дисконт LIT к HYPE сходился до −15% и выше (линии почти пересекались).'
                        : 'Number of days in the window where LIT traded within −15% of HYPE (or at a premium).'
                    }
                  />
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 font-mono-num">
                  <span className="text-base font-semibold text-[#FAFAFA]">
                    {ms.daysNearParity}{isRu ? 'д' : 'd'}
                  </span>
                  <span className="text-[11px] text-[#8E8E98]">
                    / {ms.totalDays}{isRu ? 'д' : 'd'} ({ms.pctTimeNearParity.toFixed(0)}%)
                  </span>
                </div>
                <div className="mt-1 text-[10px] text-[#63636E]">
                  {isRu ? 'Время схождения линий' : 'Time spent near convergence'}
                </div>
              </div>

              {/* 5. Longest Deep-Discount Streak (<= -35%) + Half-Life */}
              <div className="col-span-2 rounded-xl border border-white/[0.06] bg-[#0A0A0B] p-3 lg:col-span-1">
                <div className="flex items-center justify-between text-[10px] text-[#71717A]">
                  <span>{isRu ? 'Серия дисконта ≤−35%' : 'Deep Discount (≤−35%)'}</span>
                  <InfoTooltip
                    content={
                      isRu
                        ? 'Максимальная непрерывная серия дней с дисконтом глубже −35% и период полураспада (Half-Life) возврата к среднему спреду.'
                        : 'Longest unbroken streak of days below −35% discount, plus Ornstein-Uhlenbeck mean-reversion half-life.'
                    }
                  />
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 font-mono-num">
                  <span className="text-base font-semibold text-[#FCD34D]">
                    {ms.longestDeepDiscountStreakDays}{isRu ? 'д' : 'd'}
                  </span>
                  <span className="text-[10px] text-[#8E8E98]">
                    {isRu ? 'подряд' : 'streak'}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between font-mono-num text-[10px] text-[#71717A]">
                  <span>
                    {isRu ? 'Всего' : 'Total'}: <strong className="text-[#D4D4D8]">{ms.daysDeepDiscount}{isRu ? 'д' : 'd'}</strong>
                  </span>
                  {ms.ouHalfLifeDays !== null && (
                    <span>
                      HL <strong className="text-[#D4D4D8]">~{ms.ouHalfLifeDays.toFixed(0)}{isRu ? 'д' : 'd'}</strong>
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        <EChart option={multiplesOption} height={275} />
      </Surface>

      {/* 6. 2-Factor Interactive Re-Rating Matrix ("What Should LIT Be Worth?") + 3-Block Scorecard */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Surface className="space-y-4 xl:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#FAFAFA]">
                {isRu
                  ? 'Сколько должен стоить LIT? (2 бизнес-рычага)'
                  : 'What Should LIT Be Worth? (2 Fundamental Levers)'}
              </h3>
              <p className="mt-0.5 text-xs text-[#71717A]">
                {isRu
                  ? 'Смоделируй рост монетизации (Take Rate) и целевой мультипликатор к HYPE.'
                  : 'Stress-test Lighter’s take-rate monetization and valuation multiple relative to HYPE.'}
              </p>
            </div>
            <div className="shrink-0 rounded-lg border border-[#34D399]/25 bg-[#34D399]/[0.08] px-2.5 py-1.5 text-right font-mono-num">
              <div className="font-sans text-[10px] text-[#8E8E98]">
                {isRu ? 'Медиана цели' : 'Median Target'}
              </div>
              <div className="text-sm font-semibold text-[#34D399]">
                <NumberFlow
                  locales="en-US"
                  value={FV.medianTargetPrice}
                  format={{ style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }}
                />
              </div>
            </div>
          </div>

          {/* Lever 1: Take Rate Monetization */}
          <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A1A1AA]">
                {isRu ? 'Рычаг 1 · Целевой Take Rate Lighter' : 'Lever 1 · Target Lighter Take Rate'}
              </span>
              <span className="font-mono-num font-semibold text-[#FAFAFA]">
                {currentTakeRateInput.toFixed(2)} bps{' '}
                <span className="text-[11px] font-normal text-[#8E8E98]">
                  ({FV.takeRateMultiplier.toFixed(2)}×)
                </span>
              </span>
            </div>
            <Slider
              value={currentTakeRateInput}
              min={0.8}
              max={3.7}
              step={0.05}
              onValueChange={(v) => setTargetTakeRateBps(Number(v.toFixed(2)))}
              accent="emerald"
            />
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: isRu ? `Текущий (${L.takeRateOfficialBps.toFixed(2)})` : `Now (${L.takeRateOfficialBps.toFixed(2)})`, val: Number(L.takeRateOfficialBps.toFixed(2)) },
                { label: isRu ? 'Умеренный (2.00)' : 'Modest (2.00)', val: 2.0 },
                { label: isRu ? `Уровень HL (${H.takeRateOfficialBps.toFixed(2)})` : `HL Parity (${H.takeRateOfficialBps.toFixed(2)})`, val: Number(H.takeRateOfficialBps.toFixed(2)) },
              ].map((p) => {
                const active = Math.abs(currentTakeRateInput - p.val) < 0.04;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setTargetTakeRateBps(p.val)}
                    className={`rounded-md border px-2 py-0.5 font-mono-num text-[10px] transition-colors ${
                      active
                        ? 'border-[#34D399]/40 bg-[#34D399]/15 text-[#34D399]'
                        : 'border-white/[0.07] text-[#71717A] hover:text-[#D4D4D8]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-between border-t border-white/[0.05] pt-2 font-mono-num text-[10px] text-[#71717A]">
              <span>
                {isRu ? 'Годовые комиссии:' : 'Sim. Ann. Fees:'}{' '}
                <strong className="text-[#D4D4D8]">{fmtCompactUsd(FV.simulatedFeesAnnUsd)}</strong>
              </span>
              <span>
                {isRu ? 'Чистая выручка:' : 'Sim. Net Rev:'}{' '}
                <strong className="text-[#D4D399]">{fmtCompactUsd(FV.simulatedRevAnnUsd)}</strong>
              </span>
            </div>
          </div>

          {/* Lever 2: Multiple Haircut vs HYPE */}
          <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A1A1AA]">
                {isRu ? 'Рычаг 2 · Дисконт мультипликатора к HYPE' : 'Lever 2 · Multiple Haircut vs HYPE'}
              </span>
              <span className="font-mono-num font-semibold text-[#FAFAFA]">−{haircutPct}%</span>
            </div>
            <Slider
              value={haircutPct}
              min={0}
              max={75}
              step={5}
              onValueChange={setHaircutPct}
              accent="blue"
            />
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: isRu ? '0% Паритет' : '0% Parity', val: 0 },
                { label: isRu ? '−35% База' : '−35% Base', val: 35 },
                { label: isRu ? '−60% Стресс' : '−60% Bear', val: 60 },
              ].map((p) => (
                <button
                  key={p.val}
                  type="button"
                  onClick={() => setHaircutPct(p.val)}
                  className={`rounded-md border px-2 py-0.5 font-mono-num text-[10px] transition-colors ${
                    haircutPct === p.val
                      ? 'border-[#3B82F6]/40 bg-[#3B82F6]/15 text-[#93C5FD]'
                      : 'border-white/[0.07] text-[#71717A] hover:text-[#D4D4D8]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Visual Fair-Value Price Bars with Current LIT Reference Marker */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between text-[10px] font-mono-num text-[#71717A]">
              <span>{isRu ? 'Модель оценки' : 'Valuation Anchor'}</span>
              <span>
                {isRu ? 'Текущая цена LIT:' : 'Current LIT:'}{' '}
                <strong className="text-[#FAFAFA]">{fmtPrice(L.latestPrice, 2)}</strong>
              </span>
            </div>

            {valuationTargets.map((item) => {
              const barPct = Math.min(100, Math.max(3, (item.px / maxTargetBarPx) * 100));
              const isUpside = item.up >= 0;
              return (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <div>
                      <span className="font-medium text-[#E4E4E7]">{item.label}</span>
                      <span className="ml-2 hidden text-[10px] text-[#63636E] sm:inline">
                        {item.hint}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2 font-mono-num">
                      <span className="font-semibold text-[#FAFAFA]">
                        <NumberFlow
                          locales="en-US"
                          value={item.px}
                          format={{
                            style: 'currency',
                            currency: 'USD',
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          }}
                        />
                      </span>
                      <span
                        className={`w-14 text-right text-[11px] font-medium ${
                          isUpside ? 'text-[#34D399]' : 'text-[#F87171]'
                        }`}
                      >
                        {fmtPct(item.up, 0, true)}
                      </span>
                    </div>
                  </div>
                  <div className="relative h-2 w-full rounded-full bg-white/[0.05]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${barPct}%`,
                        backgroundColor: isUpside ? '#3B82F6' : '#F87171',
                      }}
                    />
                    {/* Current LIT Price Vertical Marker */}
                    <span
                      className="absolute -top-0.5 -bottom-0.5 w-[1.5px] bg-[#FAFAFA]/80"
                      style={{ left: `${currentPxPct}%` }}
                      title={`Current LIT ${fmtPrice(L.latestPrice, 2)}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Surface>

        {/* 3-Block Structured Fundamental Scorecard */}
        <Surface className="space-y-5 xl:col-span-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#FAFAFA]">
                {isRu
                  ? 'Сводный Scorecard: Lighter vs Hyperliquid'
                  : 'Structured Fundamental Scorecard: Lighter vs Hyperliquid'}
              </h3>
              <p className="mt-0.5 text-xs text-[#71717A]">
                {isRu
                  ? 'Сгруппировано по 3 осям: масштаб биржи → монетизация → оценка токена.'
                  : 'Grouped across 3 axes: exchange scale → cash-flow capture → token valuation.'}
              </p>
            </div>
            <span className="font-mono-num text-[11px] text-[#71717A]">
              {isRu ? 'База:' : 'Basis:'} <strong className="text-[#FAFAFA]">{basisLabel}</strong>
            </span>
          </div>

          <div className="space-y-5">
            {scorecardGroups.map((group) => (
              <div key={group.title} className="space-y-1.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                  {group.title}
                </div>
                <div className="overflow-x-auto rounded-xl border border-white/[0.06] bg-[#0A0A0B]/70">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.06] text-[10px] text-[#63636E]">
                        <th className="py-2 pr-3 pl-3 font-medium">
                          {isRu ? 'Метрика' : 'Metric'}
                        </th>
                        <th className="px-2 py-2 text-right font-medium text-[#3B82F6]">
                          Lighter (LIT)
                        </th>
                        <th className="px-2 py-2 text-right font-medium text-[#FAFAFA]">
                          Hyperliquid (HYPE)
                        </th>
                        <th className="py-2 pr-3 pl-2 text-right font-medium">
                          {isRu ? 'Отношение / Диск.' : 'Share / Spread'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] font-mono-num text-[11px]">
                      {group.rows.map((row) => (
                        <tr key={row.label} className="transition-colors hover:bg-white/[0.02]">
                          <td className="py-2 pr-3 pl-3 font-sans text-[#A1A1AA]">{row.label}</td>
                          <td className="px-2 py-2 text-right font-medium text-[#FAFAFA]">
                            {row.lit}
                          </td>
                          <td className="px-2 py-2 text-right text-[#D4D4D8]">{row.hype}</td>
                          <td className="py-2 pr-3 pl-2 text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              {row.barPct !== undefined && (
                                <span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-white/[0.06] sm:inline-block">
                                  <span
                                    className="block h-full rounded-full bg-[#3B82F6]/80"
                                    style={{ width: `${Math.min(100, Math.max(4, row.barPct * 2.5))}%` }}
                                  />
                                </span>
                              )}
                              <span
                                className={`font-medium ${
                                  row.positive ? 'text-[#34D399]' : 'text-[#A1A1AA]'
                                }`}
                              >
                                {row.ratio}
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
};
