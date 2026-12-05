import React, { useMemo, useState } from 'react';
import NumberFlow from '@number-flow/react';
import type { EChartsCoreOption } from 'echarts/core';
import { Download, Shuffle } from 'lucide-react';
import { DEFAULT_MC_CONFIG, runMonteCarloSimulation } from '../engine';
import type { MonteCarloConfig, SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { downloadTextFile, fmtPct, fmtUsd } from '../utils/format';
import { BASE_TOOLTIP, CHART_THEME, EChart } from './charts/EChart';
import { Surface, Switch } from './ui/primitives';

interface MonteCarloTabProps {
  result: SimulationResult;
  lang: Lang;
}

export const MonteCarloTab: React.FC<MonteCarloTabProps> = ({ result, lang }) => {
  const t = TRANSLATIONS[lang];
  const [mcConfig, setMcConfig] = useState<MonteCarloConfig>(DEFAULT_MC_CONFIG);

  const summary = useMemo(
    () => runMonteCarloSimulation(result.params, mcConfig),
    [result.params, mcConfig]
  );

  // ECharts True Confidence Band Fan Chart (stacked invisible P10 base + shaded P90-P10 band + crisp medians)
  const fanOption = useMemo<EChartsCoreOption>(() => {
    const days = summary.fanChart.map((pt) => `${pt.day}d`);
    const p10H = summary.fanChart.map((pt) => Number(pt.p10Hedged.toFixed(2)));
    const bandSpread = summary.fanChart.map((pt) =>
      Number(Math.max(0, pt.p90Hedged - pt.p10Hedged).toFixed(2))
    );
    const p50H = summary.fanChart.map((pt) => Number(pt.p50Hedged.toFixed(2)));
    const p50U = summary.fanChart.map((pt) => Number(pt.p50Unhedged.toFixed(2)));
    const p10U = summary.fanChart.map((pt) => Number(pt.p10Unhedged.toFixed(2)));

    return {
      backgroundColor: 'transparent',
      grid: { top: 36, right: 18, bottom: 30, left: 54 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: 'rgba(255,255,255,0.16)', type: 'dashed' } },
        formatter: (paramsList: unknown) => {
          const list = Array.isArray(paramsList) ? paramsList : [];
          if (!list.length) return '';
          const idx = list[0].dataIndex ?? 0;
          const pt = summary.fanChart[idx];
          if (!pt) return '';
          return `<div style="font-family:${CHART_THEME.monoFont};font-size:11px;color:#FAFAFA;margin-bottom:6px">Day ${pt.day}</div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#3B82F6">
              ${lang === 'ru' ? 'Хедж медиана' : 'Hedged P50'}: <strong>${fmtPct(pt.p50Hedged, 2, true)}</strong>
              <span style="color:#71717A"> (${fmtPct(pt.p10Hedged, 1, true)} .. ${fmtPct(pt.p90Hedged, 1, true)})</span>
            </div>
            <div style="font-family:${CHART_THEME.monoFont};font-size:12px;color:#D4D4D8;margin-top:3px">
              ${lang === 'ru' ? 'Без хеджа P50' : 'Unhedged P50'}: <strong>${fmtPct(pt.p50Unhedged, 2, true)}</strong>
              <span style="color:#F87171"> (P10: ${fmtPct(pt.p10Unhedged, 1, true)})</span>
            </div>`;
        },
      },
      legend: {
        top: 0,
        right: 8,
        itemWidth: 14,
        itemHeight: 3,
        textStyle: { color: CHART_THEME.textSecondary, fontSize: 11 },
        data: [
          lang === 'ru' ? 'Хедж медиана (P50)' : 'Hedged Median (P50)',
          lang === 'ru' ? 'Хедж коридор (P10–P90)' : 'Hedged Band (P10–P90)',
          lang === 'ru' ? 'Без хеджа медиана' : 'Unhedged Median',
          lang === 'ru' ? 'Без хеджа P10 (риск)' : 'Unhedged P10 (Downside)',
        ],
      },
      xAxis: {
        type: 'category',
        data: days,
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
          name: '_p10_base',
          type: 'line',
          stack: 'band',
          showSymbol: false,
          silent: true,
          lineStyle: { opacity: 0 },
          areaStyle: { opacity: 0 },
          data: p10H,
        },
        {
          name: lang === 'ru' ? 'Хедж коридор (P10–P90)' : 'Hedged Band (P10–P90)',
          type: 'line',
          stack: 'band',
          showSymbol: false,
          lineStyle: { width: 0 },
          itemStyle: { color: 'rgba(59, 130, 246, 0.35)' },
          areaStyle: { color: 'rgba(59, 130, 246, 0.14)' },
          data: bandSpread,
        },
        {
          name: lang === 'ru' ? 'Хедж медиана (P50)' : 'Hedged Median (P50)',
          type: 'line',
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 2.5, color: CHART_THEME.accent },
          itemStyle: { color: CHART_THEME.accent },
          data: p50H,
          markLine: {
            silent: true,
            symbol: ['none', 'none'],
            data: [
              {
                yAxis: 0,
                lineStyle: { color: 'rgba(255,255,255,0.16)', type: 'dashed', width: 1 },
                label: { show: false },
              },
            ],
          },
        },
        {
          name: lang === 'ru' ? 'Без хеджа медиана' : 'Unhedged Median',
          type: 'line',
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 1.8, color: '#D4D4D8' },
          itemStyle: { color: '#D4D4D8' },
          data: p50U,
        },
        {
          name: lang === 'ru' ? 'Без хеджа P10 (риск)' : 'Unhedged P10 (Downside)',
          type: 'line',
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 1.5, color: CHART_THEME.negative, type: 'dashed' },
          itemStyle: { color: CHART_THEME.negative },
          data: p10U,
        },
      ],
    };
  }, [lang, summary.fanChart]);

  const handleExportCsv = () => {
    const header =
      'day,p10_hedged_pct,p50_hedged_pct,p90_hedged_pct,p10_unhedged_pct,p50_unhedged_pct,p90_unhedged_pct';
    const rows = summary.fanChart.map(
      (pt) =>
        `${pt.day},${pt.p10Hedged.toFixed(4)},${pt.p50Hedged.toFixed(4)},${pt.p90Hedged.toFixed(
          4
        )},${pt.p10Unhedged.toFixed(4)},${pt.p50Unhedged.toFixed(4)},${pt.p90Unhedged.toFixed(4)}`
    );
    downloadTextFile(
      `lighter-llp-montecarlo-seed-${mcConfig.seed}.csv`,
      [header, ...rows].join('\n'),
      'text/csv'
    );
  };

  return (
    <div className="space-y-6">
      {/* Parameters Bar */}
      <Surface>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[13px] font-medium text-[#FAFAFA]">{t.mcTitle}</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setMcConfig((prev) => ({ ...prev, seed: Math.floor(Math.random() * 99999) + 1 }))
              }
              className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0A0A0B] px-2.5 py-1 text-[11px] font-mono-num text-[#D4D4D8] transition-colors hover:border-white/[0.18]"
            >
              <Shuffle className="h-3 w-3 text-[#71717A]" />
              seed {mcConfig.seed}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0A0A0B] px-2.5 py-1 text-[11px] text-[#D4D4D8] transition-colors hover:border-white/[0.18]"
            >
              <Download className="h-3 w-3 text-[#71717A]" />
              {t.mcExportCsv}
            </button>
          </div>
        </div>
        <p className="mb-4 text-xs text-[#71717A]">{t.mcSubtitle}</p>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {(
            [
              { key: 'paths', label: t.mcPaths, min: 100, max: 1500, step: 100 },
              { key: 'litAnnualVolPct', label: t.mcLitVol, min: 20, max: 250, step: 10 },
              { key: 'litAnnualDriftPct', label: t.mcLitDrift, min: -60, max: 100, step: 5 },
              { key: 'llpDailyVolPct', label: t.mcLlpVol, min: 0, max: 5, step: 0.25 },
              { key: 'fundingVolPct', label: t.mcFundVol, min: 0, max: 60, step: 5 },
            ] as const
          ).map((field) => (
            <div key={field.key} className="space-y-1">
              <label className="block text-[11px] text-[#8E8E98]">{field.label}</label>
              <input
                type="number"
                min={field.min}
                max={field.max}
                step={field.step}
                value={mcConfig[field.key]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    setMcConfig((prev) => ({ ...prev, [field.key]: v }));
                  }
                }}
                className="w-full rounded-lg border border-white/[0.08] bg-[#0A0A0B] px-2.5 py-1.5 text-xs font-mono-num text-[#FAFAFA] outline-none focus:border-[#3B82F6]/60"
              />
            </div>
          ))}

          <div className="flex flex-col justify-end">
            <div className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#0A0A0B] px-2.5 py-1.5 text-[11px] text-[#A1A1AA]">
              <span className="pr-2 leading-tight">{t.mcAutoRebal}</span>
              <Switch
                checked={mcConfig.autoRebalance}
                onCheckedChange={(checked) =>
                  setMcConfig((prev) => ({ ...prev, autoRebalance: checked }))
                }
                ariaLabel={t.mcAutoRebal}
              />
            </div>
          </div>
        </div>
      </Surface>

      {/* Summary Metric Strip */}
      <Surface padded={false}>
        <div className="grid grid-cols-2 divide-y divide-white/[0.07] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          <div className="p-4">
            <div className="text-[11px] text-[#8E8E98]">{t.mcHedgedMed}</div>
            <div
              className={`mt-1.5 text-2xl font-semibold font-mono-num ${
                summary.hedgedMedianRoiPct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
              }`}
            >
              <NumberFlow
                locales="en-US"
                value={summary.hedgedMedianRoiPct}
                format={{ minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' }}
                suffix="%"
              />
            </div>
            <div className="mt-1.5 text-[11px] font-mono-num text-[#71717A]">
              P10 {fmtPct(summary.hedgedP10RoiPct, 1, true)} · P90{' '}
              {fmtPct(summary.hedgedP90RoiPct, 1, true)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-[#8E8E98]">{t.mcLiqProb}</div>
            <div
              className={`mt-1.5 text-2xl font-semibold font-mono-num ${
                summary.hedgedLiquidationProbPct > 25
                  ? 'text-[#F87171]'
                  : summary.hedgedLiquidationProbPct > 5
                    ? 'text-[#FBBF24]'
                    : 'text-[#34D399]'
              }`}
            >
              <NumberFlow
                locales="en-US"
                value={summary.hedgedLiquidationProbPct}
                format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                suffix="%"
              />
            </div>
            <div className="mt-1.5 text-[11px] font-mono-num text-[#71717A]">
              {mcConfig.autoRebalance
                ? `${t.mcMeanTopUp} ${fmtUsd(summary.hedgedMeanRebalanceTopUpUsd)}`
                : `${t.mcMedianDd} −${fmtPct(summary.hedgedMedianMaxDdPct, 1)}`}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-[#8E8E98]">{t.mcUnhedgedMed}</div>
            <div className="mt-1.5 text-2xl font-semibold font-mono-num text-[#FAFAFA]">
              <NumberFlow
                locales="en-US"
                value={summary.unhedgedMedianRoiPct}
                format={{ minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' }}
                suffix="%"
              />
            </div>
            <div className="mt-1.5 text-[11px] font-mono-num text-[#71717A]">
              P10 {fmtPct(summary.unhedgedP10RoiPct, 1, true)} · P90{' '}
              {fmtPct(summary.unhedgedP90RoiPct, 1, true)}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] text-[#8E8E98]">{t.mcUnhedgedLoss}</div>
            <div
              className={`mt-1.5 text-2xl font-semibold font-mono-num ${
                summary.unhedgedLossProbPct > 30 ? 'text-[#F87171]' : 'text-[#FAFAFA]'
              }`}
            >
              <NumberFlow
                locales="en-US"
                value={summary.unhedgedLossProbPct}
                format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                suffix="%"
              />
            </div>
            <div className="mt-1.5 text-[11px] font-mono-num text-[#71717A]">
              {t.mcMedianDd} −{fmtPct(summary.unhedgedMedianMaxDdPct, 1)}
            </div>
          </div>
        </div>
      </Surface>

      {/* Fan Chart */}
      <Surface>
        <h3 className="mb-2 text-[13px] font-medium text-[#FAFAFA]">{t.mcFanTitle}</h3>
        <EChart option={fanOption} height={320} />
      </Surface>
    </div>
  );
};
