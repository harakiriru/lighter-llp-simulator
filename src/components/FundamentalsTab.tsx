import React, { useMemo, useState } from 'react';
import NumberFlow from '@number-flow/react';
import type { EChartsCoreOption } from 'echarts/core';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { buildFundamentalsComparison } from '../engine';
import type {
  FundamentalMetricKey,
  FundamentalsTimeframe,
  ProtocolFundamentalSnapshot,
} from '../engine';
import type { FundamentalsLiveBundle } from '../services/fundamentalsApi';
import type { Lang } from '../i18n/translations';
import { fmtCompactUsd, fmtNum, fmtPct, fmtPrice } from '../utils/format';
import { BASE_TOOLTIP, CHART_THEME, EChart } from './charts/EChart';
import { InfoTooltip, SegmentedControl, Slider, StatusPill, Surface } from './ui/primitives';

interface FundamentalsTabProps {
  bundle: FundamentalsLiveBundle;
  syncing: boolean;
  onSync: () => void;
  lang: Lang;
}

type FocusView = 'both' | 'lighter' | 'hyperliquid';
type OverlayMode = FundamentalMetricKey | 'indexed';
type MultipleChartKey = 'pf' | 'ps' | 'tvl' | 'price';

function buildProtocolChartOption(
  snap: ProtocolFundamentalSnapshot,
  overlay: OverlayMode,
  isRu: boolean,
  accentColor: string
): EChartsCoreOption {
  const s = snap.series;
  const dates = s.map((pt) => pt.date.slice(5));
  const sym = snap.meta.symbol;

  if (overlay === 'indexed') {
    return {
      backgroundColor: 'transparent',
      grid: { top: 36, right: 16, bottom: 28, left: 48 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'cross', lineStyle: { color: 'rgba(255,255,255,0.16)', type: 'dashed' } },
        formatter: (paramsList: unknown) => {
          const list = Array.isArray(paramsList) ? paramsList : [];
          if (!list.length) return '';
          const pt = s[list[0].dataIndex ?? 0];
          if (!pt) return '';
          return `<div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#FAFAFA;margin-bottom:5px">${pt.date} · ${sym} ${fmtPrice(pt.price, 2)}</div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:11.5px;color:${accentColor}">${sym} Price: <strong>${pt.priceIdx.toFixed(0)}</strong> (${fmtPct(pt.priceIdx - 100, 1, true)})</div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:11.5px;color:#34D399;margin-top:2px">Fees 7d: <strong>${pt.fees7dIdx.toFixed(0)}</strong> (${fmtCompactUsd(pt.fees7dAvgUsd)}/d)</div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:11.5px;color:#FBBF24;margin-top:2px">Vol 7d: <strong>${pt.vol7dIdx.toFixed(0)}</strong> (${fmtCompactUsd(pt.vol7dAvgUsd)}/d)</div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:11.5px;color:#A1A1AA;margin-top:2px">TVL: <strong>${pt.tvlIdx.toFixed(0)}</strong> (${fmtCompactUsd(pt.tvlUsd)})</div>`;
        },
      },
      legend: {
        top: 0,
        right: 4,
        itemWidth: 12,
        itemHeight: 3,
        textStyle: { color: CHART_THEME.textSecondary, fontSize: 10.5 },
      },
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
        axisTick: { show: false },
        axisLabel: { color: CHART_THEME.textMuted, fontSize: 10, fontFamily: CHART_THEME.monoFont },
      },
      yAxis: {
        type: 'value',
        scale: true,
        splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
        axisLabel: {
          color: CHART_THEME.textMuted,
          fontSize: 10.5,
          fontFamily: CHART_THEME.monoFont,
          formatter: (v: number) => `${v}`,
        },
      },
      series: [
        {
          name: `${sym} ${isRu ? 'Цена' : 'Price'}`,
          type: 'line',
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 2.4, color: accentColor },
          itemStyle: { color: accentColor },
          data: s.map((pt) => pt.priceIdx),
          markLine: {
            silent: true,
            symbol: ['none', 'none'],
            data: [{ yAxis: 100, lineStyle: { color: 'rgba(255,255,255,0.16)', type: 'dashed' }, label: { show: false } }],
          },
        },
        {
          name: isRu ? 'Комиссии 7д' : 'Fees 7d',
          type: 'line',
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 1.7, color: CHART_THEME.positive },
          itemStyle: { color: CHART_THEME.positive },
          data: s.map((pt) => pt.fees7dIdx),
        },
        {
          name: isRu ? 'Объём 7д' : 'Vol 7d',
          type: 'line',
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 1.6, color: CHART_THEME.warning, type: 'dashed' },
          itemStyle: { color: CHART_THEME.warning },
          data: s.map((pt) => pt.vol7dIdx),
        },
        {
          name: 'TVL',
          type: 'line',
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 1.5, color: '#A1A1AA' },
          itemStyle: { color: '#A1A1AA' },
          data: s.map((pt) => pt.tvlIdx),
        },
      ],
    };
  }

  const isTvl = overlay === 'tvl';
  const metricLabel =
    overlay === 'fees'
      ? isRu
        ? 'Комиссии/день'
        : 'Daily Fees'
      : overlay === 'revenue'
        ? isRu
          ? 'Выручка/день'
          : 'Daily Revenue'
        : overlay === 'buybacks'
          ? isRu
            ? 'Байбэки/день'
            : 'Daily Buybacks'
          : overlay === 'volume'
            ? isRu
              ? 'Объём/день'
              : 'Daily Volume'
            : 'TVL';

  const rawMetricVals = s.map((pt) =>
    overlay === 'fees'
      ? pt.feesUsd
      : overlay === 'revenue'
        ? pt.revenueUsd
        : overlay === 'buybacks'
          ? pt.buybacksUsd
          : overlay === 'volume'
            ? pt.perpVolumeUsd
            : pt.tvlUsd
  );
  const avgMetricVals = s.map((pt) =>
    overlay === 'fees'
      ? pt.fees7dAvgUsd
      : overlay === 'revenue'
        ? pt.rev7dAvgUsd
        : overlay === 'buybacks'
          ? pt.buybacks7dAvgUsd
          : overlay === 'volume'
            ? pt.vol7dAvgUsd
            : pt.tvlUsd
  );

  return {
    backgroundColor: 'transparent',
    grid: { top: 36, right: 56, bottom: 28, left: 54 },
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
        return `<div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#FAFAFA;margin-bottom:5px">${pt.date}</div>
          <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:${accentColor}">${sym} Price: <strong>${fmtPrice(pt.price, sym === 'LIT' ? 3 : 2)}</strong> (MCap ${fmtCompactUsd(pt.mcapUsd)})</div>
          <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#34D399;margin-top:2px">${metricLabel}: <strong>${fmtCompactUsd(rawMetricVals[idx])}</strong>${!isTvl ? ` <span style="color:#71717A">(7d avg ${fmtCompactUsd(avgMetricVals[idx])})</span>` : ''}</div>
          <div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#A1A1AA;margin-top:3px">P/F ${pt.pfMcap ?? '—'}x · P/S ${pt.psMcap ?? '—'}x · MCap/TVL ${pt.mcapToTvl ?? '—'}x</div>`;
      },
    },
    legend: {
      top: 0,
      right: 4,
      itemWidth: 12,
      itemHeight: 3,
      textStyle: { color: CHART_THEME.textSecondary, fontSize: 10.5 },
    },
    xAxis: {
      type: 'category',
      data: dates,
      axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
      axisTick: { show: false },
      axisLabel: { color: CHART_THEME.textMuted, fontSize: 10, fontFamily: CHART_THEME.monoFont },
    },
    yAxis: [
      {
        type: 'value',
        scale: true,
        splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
        axisLabel: {
          color: accentColor,
          fontSize: 10.5,
          fontFamily: CHART_THEME.monoFont,
          formatter: (v: number) => `$${v >= 10 ? v.toFixed(0) : v.toFixed(2)}`,
        },
      },
      {
        type: 'value',
        splitLine: { show: false },
        axisLabel: {
          color: CHART_THEME.textMuted,
          fontSize: 10,
          fontFamily: CHART_THEME.monoFont,
          formatter: (v: number) => fmtCompactUsd(v),
        },
      },
    ],
    series: [
      ...(isTvl
        ? [
            {
              name: 'TVL',
              type: 'line',
              yAxisIndex: 1,
              showSymbol: false,
              smooth: 0.15,
              lineStyle: { width: 1.6, color: '#34D399' },
              itemStyle: { color: '#34D399' },
              areaStyle: { color: 'rgba(52, 211, 153, 0.12)' },
              data: rawMetricVals,
            },
          ]
        : [
            {
              name: metricLabel,
              type: 'bar',
              yAxisIndex: 1,
              barMaxWidth: 6,
              itemStyle: { color: 'rgba(52, 211, 153, 0.28)', borderRadius: [2, 2, 0, 0] },
              data: rawMetricVals,
            },
            {
              name: isRu ? 'Сред. 7д' : '7d MA',
              type: 'line',
              yAxisIndex: 1,
              showSymbol: false,
              smooth: 0.25,
              lineStyle: { width: 1.7, color: CHART_THEME.positive },
              itemStyle: { color: CHART_THEME.positive },
              data: avgMetricVals,
            },
          ]),
      {
        name: `${sym} ${isRu ? 'Цена ($)' : 'Price ($)'}`,
        type: 'line',
        yAxisIndex: 0,
        showSymbol: false,
        smooth: 0.12,
        z: 5,
        lineStyle: { width: 2.4, color: accentColor },
        itemStyle: { color: accentColor },
        data: s.map((pt) => pt.price),
      },
    ],
  };
}

function ProtocolPanel({
  snap,
  overlay,
  isRu,
  accentColor,
  chartHeight,
}: {
  snap: ProtocolFundamentalSnapshot;
  overlay: OverlayMode;
  isRu: boolean;
  accentColor: string;
  chartHeight: number;
}) {
  const option = useMemo(
    () => buildProtocolChartOption(snap, overlay, isRu, accentColor),
    [accentColor, isRu, overlay, snap]
  );

  const sym = snap.meta.symbol;
  const corrItems = [
    { label: isRu ? 'Корр. TVL' : 'Corr TVL', val: snap.corrPriceTvl },
    { label: isRu ? 'Корр. Fees 7д' : 'Corr Fees 7d', val: snap.corrPriceFees7d },
    { label: isRu ? 'Корр. Vol 7д' : 'Corr Vol 7d', val: snap.corrPriceVol7d },
    { label: isRu ? 'Корр. Buybacks' : 'Corr Buybacks', val: snap.corrPriceBuybacks7d },
  ];

  return (
    <Surface className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-[#FAFAFA]">
              {snap.meta.name} ({sym})
            </h3>
            <span className="font-mono-num text-sm font-semibold text-[#FAFAFA]">
              {fmtPrice(snap.latestPrice, sym === 'LIT' ? 3 : 2)}
            </span>
            <span
              className={`font-mono-num text-xs ${
                snap.priceChangeWindowPct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
              }`}
            >
              {fmtPct(snap.priceChangeWindowPct, 1, true)}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-num text-[11px] text-[#71717A]">
            <span>MCap {fmtCompactUsd(snap.mcapUsd)}</span>
            <span>FDV {fmtCompactUsd(snap.fdvUsd)}</span>
            <span>TVL {fmtCompactUsd(snap.tvlUsd)}</span>
            <span>Fees30d {fmtCompactUsd(snap.fees30dUsd)}</span>
          </div>
        </div>
        <a
          href={snap.meta.defiLlamaUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] px-2 py-1 text-[10px] text-[#8E8E98] hover:border-white/[0.20] hover:text-[#FAFAFA]"
        >
          DefiLlama <ArrowUpRight className="h-3 w-3" />
        </a>
      </div>

      <EChart option={option} height={chartHeight} />

      {/* Correlations & Divergence Strip */}
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-white/[0.06] bg-[#0A0A0B] p-2.5 font-mono-num text-[11px] sm:grid-cols-4">
        {corrItems.map((c) => (
          <div key={c.label}>
            <div className="font-sans text-[10px] text-[#71717A]">{c.label}</div>
            <div
              className={`mt-0.5 font-semibold ${
                Math.abs(c.val) >= 0.55
                  ? 'text-[#34D399]'
                  : Math.abs(c.val) >= 0.25
                    ? 'text-[#FAFAFA]'
                    : 'text-[#71717A]'
              }`}
            >
              {c.val >= 0 ? '+' : ''}
              {c.val.toFixed(2)}
            </div>
          </div>
        ))}
      </div>

      <p className="text-[10.5px] leading-relaxed text-[#63636E]">
        {isRu ? snap.meta.volumeNoteRu : snap.meta.volumeNoteEn}
      </p>
    </Surface>
  );
}

export const FundamentalsTab: React.FC<FundamentalsTabProps> = ({
  bundle,
  syncing,
  onSync,
  lang,
}) => {
  const isRu = lang === 'ru';
  const [focus, setFocus] = useState<FocusView>('both');
  const [timeframe, setTimeframe] = useState<FundamentalsTimeframe>('all');
  const [overlay, setOverlay] = useState<OverlayMode>('fees');
  const [multipleKey, setMultipleKey] = useState<MultipleChartKey>('pf');
  const [haircutPct, setHaircutPct] = useState<number>(35);

  const report = useMemo(
    () =>
      buildFundamentalsComparison(bundle.lighter, bundle.hyperliquid, {
        timeframe,
        valuationHaircutPct: haircutPct,
      }),
    [bundle.hyperliquid, bundle.lighter, haircutPct, timeframe]
  );

  const { lighter: L, hyperliquid: H, relative: R, impliedFairValue: FV } = report;

  // Multiples Comparison ECharts Option
  const multiplesOption = useMemo<EChartsCoreOption>(() => {
    const s = report.alignedMultiplesSeries;
    const isPrice = multipleKey === 'price';
    const unit = isPrice ? '' : 'x';

    const litData = s.map((pt) =>
      multipleKey === 'pf'
        ? pt.litPfMcap
        : multipleKey === 'ps'
          ? pt.litPsMcap
          : multipleKey === 'tvl'
            ? pt.litMcapTvl
            : pt.litPriceIdx
    );
    const hypeData = s.map((pt) =>
      multipleKey === 'pf'
        ? pt.hypePfMcap
        : multipleKey === 'ps'
          ? pt.hypePsMcap
          : multipleKey === 'tvl'
            ? pt.hypeMcapTvl
            : pt.hypePriceIdx
    );

    return {
      backgroundColor: 'transparent',
      grid: { top: 36, right: 18, bottom: 28, left: 50 },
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
          const lv = litData[idx];
          const hv = hypeData[idx];
          return `<div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#FAFAFA;margin-bottom:4px">${pt.date}</div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#3B82F6">LIT: <strong>${lv !== null ? lv.toFixed(2) + unit : '—'}</strong></div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#FAFAFA;margin-top:2px">HYPE: <strong>${hv !== null ? hv.toFixed(2) + unit : '—'}</strong></div>`;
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
        data: s.map((pt) => pt.date.slice(5)),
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
          formatter: (v: number) => `${v.toFixed(isPrice ? 0 : 1)}${unit}`,
        },
      },
      series: [
        {
          name: 'Lighter (LIT)',
          type: 'line',
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 2.3, color: CHART_THEME.accent },
          itemStyle: { color: CHART_THEME.accent },
          data: litData,
        },
        {
          name: 'Hyperliquid (HYPE)',
          type: 'line',
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 2.1, color: '#FAFAFA' },
          itemStyle: { color: '#FAFAFA' },
          data: hypeData,
        },
      ],
    };
  }, [multipleKey, report.alignedMultiplesSeries]);

  const compRows = [
    {
      label: isRu ? 'Цена токена (ATH просадка)' : 'Token Price (vs ATH)',
      lit: `${fmtPrice(L.latestPrice, 2)} (${fmtPct(((L.latestPrice - L.meta.athPrice) / L.meta.athPrice) * 100, 0)})`,
      hype: `${fmtPrice(H.latestPrice, 2)} (${fmtPct(((H.latestPrice - H.meta.athPrice) / H.meta.athPrice) * 100, 0)})`,
      ratio: '—',
    },
    {
      label: isRu ? 'Market Cap / FDV (Float)' : 'Market Cap / FDV (Float)',
      lit: `${fmtCompactUsd(L.mcapUsd)} / ${fmtCompactUsd(L.fdvUsd)} (25%)`,
      hype: `${fmtCompactUsd(H.mcapUsd)} / ${fmtCompactUsd(H.fdvUsd)} (25%)`,
      ratio: `${R.mcapShareOfHypePct.toFixed(1)}%`,
    },
    {
      label: 'TVL',
      lit: fmtCompactUsd(L.tvlUsd),
      hype: fmtCompactUsd(H.tvlUsd),
      ratio: `${R.tvlShareOfHypePct.toFixed(1)}%`,
    },
    {
      label: 'Open Interest',
      lit: fmtCompactUsd(L.meta.openInterestUsd),
      hype: fmtCompactUsd(H.meta.openInterestUsd),
      ratio: `${R.oiShareOfHypePct.toFixed(1)}%`,
    },
    {
      label: isRu ? 'Perp Объём (30д, DefiLlama)' : 'Perp Volume (30d, DefiLlama)',
      lit: fmtCompactUsd(L.meta.defiLlamaPerpVol30dUsd),
      hype: fmtCompactUsd(H.meta.defiLlamaPerpVol30dUsd),
      ratio: `${R.vol30dShareOfHypePct.toFixed(1)}%`,
    },
    {
      label: isRu ? 'Комиссии (30д / Год run-rate)' : 'Fees (30d / Ann. Run-Rate)',
      lit: `${fmtCompactUsd(L.fees30dUsd)} (${fmtCompactUsd(L.fees30dAnnUsd)}/yr)`,
      hype: `${fmtCompactUsd(H.fees30dUsd)} (${fmtCompactUsd(H.fees30dAnnUsd)}/yr)`,
      ratio: `${R.fees30dShareOfHypePct.toFixed(1)}%`,
    },
    {
      label: isRu ? 'Выручка протокола (30д)' : 'Protocol Revenue (30d)',
      lit: `${fmtCompactUsd(L.rev30dUsd)} (${fmtCompactUsd(L.rev30dAnnUsd)}/yr)`,
      hype: `${fmtCompactUsd(H.rev30dUsd)} (${fmtCompactUsd(H.rev30dAnnUsd)}/yr)`,
      ratio: `${R.rev30dShareOfHypePct.toFixed(1)}%`,
    },
    {
      label: isRu ? 'Байбэки токена (30д)' : 'Token Buybacks (30d)',
      lit: `${fmtCompactUsd(L.buybacks30dUsd)} (${fmtPct(L.buybackYieldMcapPct, 1)} yield)`,
      hype: `${fmtCompactUsd(H.buybacks30dUsd)} (${fmtPct(H.buybackYieldMcapPct, 1)} yield)`,
      ratio: `${((L.buybacks30dUsd / Math.max(1, H.buybacks30dUsd)) * 100).toFixed(1)}%`,
    },
    {
      label: isRu ? 'Монетизация (Take Rate)' : 'Effective Take Rate',
      lit: `${L.takeRateOfficialBps.toFixed(2)} bps`,
      hype: `${H.takeRateOfficialBps.toFixed(2)} bps`,
      ratio: `${R.takeRateRatioLitToHype.toFixed(2)}x`,
    },
    {
      label: 'P/F (MCap / FDV)',
      lit: `${L.pfMcap.toFixed(1)}x / ${L.pfFdv.toFixed(1)}x`,
      hype: `${H.pfMcap.toFixed(1)}x / ${H.pfFdv.toFixed(1)}x`,
      ratio: `${R.pfDiscountVsHypePct.toFixed(0)}%`,
    },
    {
      label: 'P/S (MCap / FDV)',
      lit: `${L.psMcap.toFixed(1)}x / ${L.psFdv.toFixed(1)}x`,
      hype: `${H.psMcap.toFixed(1)}x / ${H.psFdv.toFixed(1)}x`,
      ratio: `${R.psDiscountVsHypePct.toFixed(0)}%`,
    },
    {
      label: 'MCap / TVL (FDV / TVL)',
      lit: `${L.mcapToTvl.toFixed(2)}x (${L.fdvToTvl.toFixed(2)}x)`,
      hype: `${H.mcapToTvl.toFixed(2)}x (${H.fdvToTvl.toFixed(2)}x)`,
      ratio: `${R.tvlDiscountVsHypePct.toFixed(0)}%`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Control Header + Head-to-Head Multiples Ribbon */}
      <Surface padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[13px] font-semibold text-[#FAFAFA]">
              {isRu ? 'Фундаментал и мультипликаторы: LIT vs HYPE' : 'Token Price vs Fundamentals: LIT vs HYPE'}
            </span>
            <StatusPill tone={bundle.source === 'live' ? 'positive' : 'accent'}>
              {bundle.source === 'live' ? 'DEFILLAMA LIVE' : 'SNAPSHOT · DEC 7'}
            </StatusPill>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Timeframe Selector */}
            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#0A0A0B] p-0.5 text-[11px] font-mono-num">
              {(['30d', '90d', '180d', 'all'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`rounded-md px-2 py-1 uppercase transition-colors ${
                    timeframe === tf ? 'bg-[#1D1D21] text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#D4D4D8]'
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141417] px-2.5 py-1.5 text-[11px] font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.20] disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 text-[#8E8E98] ${syncing ? 'animate-spin' : ''}`} />
              <span>{isRu ? 'Обновить DefiLlama' : 'Sync DefiLlama'}</span>
            </button>
          </div>
        </div>

        {/* 4 Valuation Multiples Cards */}
        <div className="grid grid-cols-2 divide-y divide-white/[0.06] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="p-4">
            <div className="flex items-center justify-between text-[11px] text-[#8E8E98]">
              <span>P/F (MCap / 30d Fees)</span>
              <InfoTooltip
                content={
                  isRu
                    ? 'Отношение циркулирующей капитализации к годовым комиссиям (run-rate за 30д). Ниже = дешевле оценка.'
                    : 'Circulating Market Cap divided by 30-day annualized protocol fees. Lower = cheaper relative valuation.'
                }
              />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono-num">
              <span className="text-2xl font-semibold text-[#3B82F6]">
                <NumberFlow locales="en-US" value={L.pfMcap} format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} suffix="x" />
              </span>
              <span className="text-xs text-[#71717A]">vs HYPE {H.pfMcap.toFixed(1)}x</span>
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[#34D399]">
              LIT {fmtPct(R.pfDiscountVsHypePct, 0)} {isRu ? 'дисконт' : 'discount'}
            </div>
          </div>

          <div className="p-4">
            <div className="flex items-center justify-between text-[11px] text-[#8E8E98]">
              <span>P/S (MCap / 30d Rev)</span>
              <InfoTooltip
                content={
                  isRu
                    ? 'Капитализация к чистой годовой выручке протокола (без комиссий, уходящих в LLP/LP).'
                    : 'Circulating Market Cap divided by 30-day annualized net protocol revenue (excluding LP/LLP fees).'
                }
              />
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono-num">
              <span className="text-2xl font-semibold text-[#3B82F6]">
                <NumberFlow locales="en-US" value={L.psMcap} format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} suffix="x" />
              </span>
              <span className="text-xs text-[#71717A]">vs HYPE {H.psMcap.toFixed(1)}x</span>
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[#34D399]">
              LIT {fmtPct(R.psDiscountVsHypePct, 0)} {isRu ? 'дисконт' : 'discount'}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-[#8E8E98]">MCap / TVL</div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono-num">
              <span className="text-2xl font-semibold text-[#FAFAFA]">
                <NumberFlow locales="en-US" value={L.mcapToTvl} format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} suffix="x" />
              </span>
              <span className="text-xs text-[#71717A]">vs HYPE {H.mcapToTvl.toFixed(2)}x</span>
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[#34D399]">
              LIT {fmtPct(R.tvlDiscountVsHypePct, 0)} · Vol share {R.vol30dShareOfHypePct.toFixed(1)}%
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-[#8E8E98]">
              {isRu ? 'Buyback Yield / Take Rate' : 'Buyback Yield / Take Rate'}
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono-num">
              <span className="text-2xl font-semibold text-[#34D399]">
                <NumberFlow locales="en-US" value={L.buybackYieldMcapPct} format={{ maximumFractionDigits: 1 }} suffix="%" />
              </span>
              <span className="text-xs text-[#71717A]">vs HYPE {H.buybackYieldMcapPct.toFixed(1)}%</span>
            </div>
            <div className="mt-1 text-[11px] font-mono-num text-[#A1A1AA]">
              Take: {L.takeRateOfficialBps.toFixed(2)} vs {H.takeRateOfficialBps.toFixed(2)} bps
            </div>
          </div>
        </div>
      </Surface>

      {/* 2. Chart Controls: Protocol Focus + Fundamental Overlay Metric */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="w-full sm:w-80">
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

      {/* 3. Side-by-Side or Focused Token Price vs Fundamentals Charts */}
      <div className={focus === 'both' ? 'grid grid-cols-1 gap-6 xl:grid-cols-2' : 'space-y-6'}>
        {(focus === 'both' || focus === 'lighter') && (
          <ProtocolPanel
            snap={L}
            overlay={overlay}
            isRu={isRu}
            accentColor={CHART_THEME.accent}
            chartHeight={focus === 'both' ? 290 : 350}
          />
        )}
        {(focus === 'both' || focus === 'hyperliquid') && (
          <ProtocolPanel
            snap={H}
            overlay={overlay}
            isRu={isRu}
            accentColor="#FAFAFA"
            chartHeight={focus === 'both' ? 290 : 350}
          />
        )}
      </div>

      {/* 4. Historical Rolling Multiples Comparison (LIT vs HYPE) */}
      <Surface>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[13px] font-medium text-[#FAFAFA]">
              {isRu
                ? 'Динамика мультипликаторов оценки: LIT vs HYPE'
                : 'Historical Valuation Multiples: LIT vs HYPE'}
            </h3>
            <p className="mt-0.5 text-xs text-[#71717A]">
              {isRu
                ? 'Скользящие мультипликаторы по 30-дневным годовым комиссиям/выручке (MCap). Показывает, как сжималась оценка LIT относительно HYPE.'
                : 'Rolling multiples using 30d annualized fees/revenue (Circulating MCap), tracking LIT valuation compression vs HYPE.'}
            </p>
          </div>
          <div className="w-72">
            <SegmentedControl
              value={multipleKey}
              onChange={setMultipleKey}
              options={[
                { value: 'pf', label: 'P/F' },
                { value: 'ps', label: 'P/S' },
                { value: 'tvl', label: 'MCap/TVL' },
                { value: 'price', label: isRu ? 'Цена' : 'Price' },
              ]}
            />
          </div>
        </div>
        <EChart option={multiplesOption} height={275} />
      </Surface>

      {/* 5. Implied LIT Fair Value Model + Full Side-by-Side Table */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Surface className="space-y-4 xl:col-span-5">
          <div>
            <h3 className="text-[13px] font-medium text-[#FAFAFA]">
              {isRu
                ? 'Справедливая цена LIT по мультипликаторам HYPE'
                : 'Implied LIT Fair Value at HYPE Multiples'}
            </h3>
            <p className="mt-0.5 text-xs text-[#71717A]">
              {isRu
                ? 'Сколько бы стоил LIT при оценке как у HYPE с учётом дисконта за более низкий take rate и меньший Lindy.'
                : 'Implied LIT token price if re-rated to Hyperliquid’s multiples after applying a risk/take-rate haircut.'}
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#8E8E98]">
                {isRu ? 'Дисконт к мультипликаторам HYPE' : 'Haircut vs HYPE Multiples'}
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
            <div className="flex justify-between text-[10px] font-mono-num text-[#63636E]">
              <span>0% (Parity)</span>
              <span>35% (Base)</span>
              <span>75% (Bear)</span>
            </div>
          </div>

          <dl className="divide-y divide-white/[0.06] text-xs font-mono-num">
            {[
              { label: `P/F (${(H.pfMcap * (1 - haircutPct / 100)).toFixed(1)}x)`, px: FV.byPfPrice, up: FV.byPfUpsidePct },
              { label: `P/S (${(H.psMcap * (1 - haircutPct / 100)).toFixed(1)}x)`, px: FV.byPsPrice, up: FV.byPsUpsidePct },
              { label: `MCap/TVL (${(H.mcapToTvl * (1 - haircutPct / 100)).toFixed(2)}x)`, px: FV.byTvlPrice, up: FV.byTvlUpsidePct },
              { label: isRu ? 'По Buyback Yield' : 'By Buyback Yield', px: FV.byBuybackYieldPrice, up: FV.byBuybackYieldUpsidePct },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between py-2.5">
                <dt className="font-sans text-[#8E8E98]">{item.label}</dt>
                <dd className="flex items-baseline gap-2">
                  <span className="font-semibold text-[#FAFAFA]">
                    <NumberFlow
                      locales="en-US"
                      value={item.px}
                      format={{ style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }}
                    />
                  </span>
                  <span className={item.up >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'}>
                    {fmtPct(item.up, 0, true)}
                  </span>
                </dd>
              </div>
            ))}
          </dl>

          <div className="rounded-lg border border-white/[0.06] bg-[#0A0A0B] p-3 text-[11px] leading-relaxed text-[#8E8E98]">
            {isRu
              ? `Ключевой драйвер дисконта: Take Rate Lighter (${L.takeRateOfficialBps.toFixed(2)} bps) в ${fmtNum(H.takeRateOfficialBps / Math.max(0.01, L.takeRateOfficialBps), 1)}× ниже Hyperliquid (${H.takeRateOfficialBps.toFixed(2)} bps), но объём уже 26.3% от HL при капитализации всего 3.4%.`
              : `Key discount driver: Lighter’s take rate (${L.takeRateOfficialBps.toFixed(2)} bps) is ${fmtNum(H.takeRateOfficialBps / Math.max(0.01, L.takeRateOfficialBps), 1)}× below Hyperliquid (${H.takeRateOfficialBps.toFixed(2)} bps), yet Lighter already captures 26.3% of HL’s perp volume at just 3.4% of HYPE’s MCap.`}
          </div>
        </Surface>

        <Surface className="xl:col-span-7">
          <h3 className="mb-3 text-[13px] font-medium text-[#FAFAFA]">
            {isRu ? 'Сводная фундаментальная таблица (Dec 2026)' : 'Fundamental Valuation Scorecard (Dec 2026)'}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[11px] text-[#71717A]">
                  <th className="py-2 pr-3 font-medium">{isRu ? 'Метрика' : 'Metric'}</th>
                  <th className="px-2 py-2 text-right font-medium text-[#3B82F6]">Lighter (LIT)</th>
                  <th className="px-2 py-2 text-right font-medium text-[#FAFAFA]">Hyperliquid (HYPE)</th>
                  <th className="pl-2 py-2 text-right font-medium">{isRu ? 'Доля / Диск.' : 'Share / Disc.'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono-num text-[11px]">
                {compRows.map((row) => (
                  <tr key={row.label} className="hover:bg-white/[0.02]">
                    <td className="py-2 pr-3 font-sans text-[#8E8E98]">{row.label}</td>
                    <td className="px-2 py-2 text-right text-[#E4E4E7]">{row.lit}</td>
                    <td className="px-2 py-2 text-right text-[#D4D4D8]">{row.hype}</td>
                    <td
                      className={`pl-2 py-2 text-right font-medium ${
                        row.ratio.startsWith('-') ? 'text-[#34D399]' : 'text-[#A1A1AA]'
                      }`}
                    >
                      {row.ratio}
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
