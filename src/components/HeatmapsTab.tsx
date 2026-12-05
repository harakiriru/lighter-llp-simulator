import React, { useMemo } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import { buildFundingLeverageHeatmap, buildPriceAprHeatmap } from '../engine';
import type { HeatmapMatrix, SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { fmtNum, fmtPct } from '../utils/format';
import { BASE_TOOLTIP, CHART_THEME, EChart } from './charts/EChart';
import { Surface } from './ui/primitives';

interface HeatmapsTabProps {
  result: SimulationResult;
  lang: Lang;
}

function buildEChartsHeatmapOption({
  matrix,
  xLabels,
  yLabels,
  xName,
  yName,
  riskFreeApr,
}: {
  matrix: HeatmapMatrix;
  xLabels: string[];
  yLabels: string[];
  xName: string;
  yName: string;
  riskFreeApr: number;
}): EChartsCoreOption {
  const flatData: Array<[number, number, number]> = [];
  let minVal = Infinity;
  let maxVal = -Infinity;

  matrix.values.forEach((row, rIdx) => {
    row.forEach((val, cIdx) => {
      const rounded = Number(val.toFixed(1));
      flatData.push([cIdx, rIdx, rounded]);
      if (rounded < minVal) minVal = rounded;
      if (rounded > maxVal) maxVal = rounded;
    });
  });

  const clampedMin = Math.min(-5, Math.floor(minVal));
  const clampedMax = Math.max(20, Math.ceil(maxVal));

  return {
    backgroundColor: 'transparent',
    grid: { top: 14, right: 16, bottom: 52, left: 74 },
    tooltip: {
      ...BASE_TOOLTIP,
      position: 'top',
      formatter: (p: { value: [number, number, number] }) => {
        const [cIdx, rIdx, val] = p.value;
        const spread = val - riskFreeApr;
        const color =
          val < 0 ? CHART_THEME.negative : val >= riskFreeApr ? CHART_THEME.positive : '#FAFAFA';
        return `<div style="font-size:11px;color:#A1A1AA">${yName}: <strong style="color:#FAFAFA">${yLabels[rIdx]}</strong> · ${xName}: <strong style="color:#FAFAFA">${xLabels[cIdx]}</strong></div>
          <div style="margin-top:4px;font-family:${CHART_THEME.monoFont};font-size:14px;font-weight:600;color:${color}">
            Net APR: ${val > 0 ? '+' : ''}${val.toFixed(1)}%
          </div>
          <div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#71717A;margin-top:2px">
            vs RF (${riskFreeApr}%): ${spread >= 0 ? '+' : ''}${spread.toFixed(1)}%
          </div>`;
      },
    },
    xAxis: {
      type: 'category',
      data: xLabels,
      splitArea: { show: false },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: CHART_THEME.textSecondary, fontSize: 11, fontFamily: CHART_THEME.monoFont },
    },
    yAxis: {
      type: 'category',
      data: yLabels,
      inverse: true,
      splitArea: { show: false },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: CHART_THEME.textSecondary, fontSize: 11, fontFamily: CHART_THEME.monoFont },
    },
    visualMap: {
      min: clampedMin,
      max: clampedMax,
      calculable: false,
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      itemWidth: 10,
      itemHeight: 160,
      text: [`+${clampedMax}%`, `${clampedMin}%`],
      textStyle: { color: CHART_THEME.textMuted, fontSize: 10, fontFamily: CHART_THEME.monoFont },
      inRange: {
        color: ['#4C1D24', '#2A181B', '#18181B', '#132A24', '#164E3E', '#1F7A5B'],
      },
    },
    series: [
      {
        type: 'heatmap',
        data: flatData,
        itemStyle: {
          borderColor: '#111113',
          borderWidth: 3,
          borderRadius: 5,
        },
        label: {
          show: true,
          fontFamily: CHART_THEME.monoFont,
          fontSize: 11,
          color: '#FAFAFA',
          formatter: (p: { value: [number, number, number] }) => {
            const v = p.value[2];
            return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
          },
        },
        emphasis: {
          itemStyle: {
            borderColor: '#FAFAFA',
            borderWidth: 1.5,
          },
        },
      },
    ],
  };
}

export const HeatmapsTab: React.FC<HeatmapsTabProps> = ({ result, lang }) => {
  const t = TRANSLATIONS[lang];
  const { params: p } = result;

  const hmFundingLev = useMemo(() => buildFundingLeverageHeatmap(p), [p]);
  const hmPriceApr = useMemo(() => buildPriceAprHeatmap(p), [p]);

  const hm1Option = useMemo(
    () =>
      buildEChartsHeatmapOption({
        matrix: hmFundingLev,
        xLabels: hmFundingLev.colLabels.map((l) => `${fmtNum(l, 1)}x`),
        yLabels: hmFundingLev.rowLabels.map((f) => `${f > 0 ? '+' : ''}${f.toFixed(1)}%`),
        xName: lang === 'ru' ? 'Плечо' : 'Leverage',
        yName: lang === 'ru' ? 'Фандинг' : 'Funding',
        riskFreeApr: p.riskFreeAprPct,
      }),
    [hmFundingLev, lang, p.riskFreeAprPct]
  );

  const hm2Option = useMemo(
    () =>
      buildEChartsHeatmapOption({
        matrix: hmPriceApr,
        xLabels: hmPriceApr.colLabels.map((apr) => `${apr.toFixed(1)}%`),
        yLabels: hmPriceApr.rowLabels.map((price) => `$${price.toFixed(2)}`),
        xName: 'LLP APR',
        yName: lang === 'ru' ? 'Цена LIT' : 'LIT Price',
        riskFreeApr: p.riskFreeAprPct,
      }),
    [hmPriceApr, lang, p.riskFreeAprPct]
  );

  return (
    <div className="space-y-6">
      <Surface>
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-medium text-[#FAFAFA]">{t.hm1Title}</h3>
          <span className="font-mono-num text-[11px] text-[#71717A]">
            RF {fmtPct(p.riskFreeAprPct, 1)} · 100% hedged
          </span>
        </div>
        <p className="mb-3 text-xs text-[#71717A]">{t.hm1Subtitle}</p>
        <EChart option={hm1Option} height={360} />
      </Surface>

      <Surface>
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-medium text-[#FAFAFA]">{t.hm2Title}</h3>
          <span className="font-mono-num text-[11px] text-[#71717A]">
            {p.hedgeEnabled
              ? `${p.hedgeRatioPct}% hedged @ ${fmtNum(result.capital.effectiveLeverage, 2)}x · Funding ${fmtPct(p.fundingAprPct, 1)}`
              : 'Unhedged'}
          </span>
        </div>
        <p className="mb-3 text-xs text-[#71717A]">{t.hm2Subtitle}</p>
        <EChart option={hm2Option} height={340} />
      </Surface>
    </div>
  );
};
