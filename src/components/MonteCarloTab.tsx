import React, { useMemo, useState } from 'react';
import { Download, Shuffle } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DEFAULT_MC_CONFIG, runMonteCarloSimulation } from '../engine';
import type { MonteCarloConfig, SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { downloadTextFile, fmtPct, fmtUsd } from '../utils/format';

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

  const handleExportCsv = () => {
    const header = 'day,p10_hedged_pct,p50_hedged_pct,p90_hedged_pct,p10_unhedged_pct,p50_unhedged_pct,p90_unhedged_pct';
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
    <div className="space-y-4">
      {/* Controls */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">{t.mcTitle}</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setMcConfig((prev) => ({ ...prev, seed: Math.floor(Math.random() * 99999) + 1 }))
              }
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070a0f] px-2.5 py-1 text-xs text-slate-200 hover:border-emerald-500/50"
            >
              <Shuffle className="h-3.5 w-3.5 text-emerald-400" />
              {t.mcSeed}: {mcConfig.seed}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070a0f] px-2.5 py-1 text-xs text-slate-200 hover:border-cyan-500/50"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              {t.mcExportCsv}
            </button>
          </div>
        </div>
        <p className="mb-4 text-xs text-slate-400">{t.mcSubtitle}</p>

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
              <label className="block text-[11px] text-slate-400">{field.label}</label>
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
                className="w-full rounded-lg border border-slate-800 bg-[#070a0f] px-2.5 py-1.5 text-xs font-mono-num text-slate-100 outline-none focus:border-emerald-500/60"
              />
            </div>
          ))}

          <div className="flex flex-col justify-end">
            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-[#070a0f] px-2.5 py-2 text-[11px] text-slate-300">
              <span className="leading-tight">{t.mcAutoRebal}</span>
              <input
                type="checkbox"
                checked={mcConfig.autoRebalance}
                onChange={(e) =>
                  setMcConfig((prev) => ({ ...prev, autoRebalance: e.target.checked }))
                }
                className="ml-2 h-4 w-4 accent-emerald-500"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#0d121a] p-3.5">
          <div className="text-[11px] text-slate-400">{t.mcHedgedMed}</div>
          <div
            className={`mt-1 text-xl font-bold font-mono-num ${
              summary.hedgedMedianRoiPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {fmtPct(summary.hedgedMedianRoiPct, 2, true)}
          </div>
          <div className="mt-1 text-[11px] font-mono-num text-slate-400">
            P10: {fmtPct(summary.hedgedP10RoiPct, 1, true)} | P90:{' '}
            {fmtPct(summary.hedgedP90RoiPct, 1, true)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0d121a] p-3.5">
          <div className="text-[11px] text-slate-400">{t.mcLiqProb}</div>
          <div
            className={`mt-1 text-xl font-bold font-mono-num ${
              summary.hedgedLiquidationProbPct > 25
                ? 'text-rose-400'
                : summary.hedgedLiquidationProbPct > 5
                  ? 'text-amber-300'
                  : 'text-emerald-400'
            }`}
          >
            {fmtPct(summary.hedgedLiquidationProbPct, 1)}
          </div>
          <div className="mt-1 text-[11px] font-mono-num text-slate-400">
            {mcConfig.autoRebalance
              ? `${t.mcMeanTopUp}: ${fmtUsd(summary.hedgedMeanRebalanceTopUpUsd)}`
              : `${t.mcMedianDd}: -${fmtPct(summary.hedgedMedianMaxDdPct, 1)}`}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0d121a] p-3.5">
          <div className="text-[11px] text-slate-400">{t.mcUnhedgedMed}</div>
          <div
            className={`mt-1 text-xl font-bold font-mono-num ${
              summary.unhedgedMedianRoiPct >= 0 ? 'text-amber-300' : 'text-rose-400'
            }`}
          >
            {fmtPct(summary.unhedgedMedianRoiPct, 2, true)}
          </div>
          <div className="mt-1 text-[11px] font-mono-num text-slate-400">
            P10: {fmtPct(summary.unhedgedP10RoiPct, 1, true)} | P90:{' '}
            {fmtPct(summary.unhedgedP90RoiPct, 1, true)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0d121a] p-3.5">
          <div className="text-[11px] text-slate-400">{t.mcUnhedgedLoss}</div>
          <div
            className={`mt-1 text-xl font-bold font-mono-num ${
              summary.unhedgedLossProbPct > 30 ? 'text-rose-400' : 'text-amber-300'
            }`}
          >
            {fmtPct(summary.unhedgedLossProbPct, 1)}
          </div>
          <div className="mt-1 text-[11px] font-mono-num text-slate-400">
            {t.mcMedianDd}: -{fmtPct(summary.unhedgedMedianMaxDdPct, 1)}
          </div>
        </div>
      </div>

      {/* Percentile Fan Chart */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-100">{t.mcFanTitle}</h3>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={summary.fanChart} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis
                dataKey="day"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(d) => `${d}d`}
              />
              <YAxis
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(v) => `${v > 0 ? '+' : ''}${v.toFixed(0)}%`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0b1018',
                  borderColor: '#334155',
                  borderRadius: '0.5rem',
                  fontSize: '12px',
                }}
                labelFormatter={(d) => `Day ${d}`}
                formatter={(val: number, name: string) => [fmtPct(val, 2, true), name]}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
              <Line
                type="monotone"
                dataKey="p90Hedged"
                name={lang === 'ru' ? 'Хедж P90 (оптим.)' : 'Hedged P90'}
                stroke="#34d399"
                strokeOpacity={0.6}
                strokeDasharray="3 3"
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="p50Hedged"
                name={lang === 'ru' ? 'Хедж медиана (P50)' : 'Hedged Median (P50)'}
                stroke="#10b981"
                strokeWidth={2.5}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="p10Hedged"
                name={lang === 'ru' ? 'Хедж P10 (риск)' : 'Hedged P10'}
                stroke="#22d3ee"
                strokeOpacity={0.75}
                strokeDasharray="3 3"
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="p50Unhedged"
                name={lang === 'ru' ? 'Без хеджа медиана (P50)' : 'Unhedged Median (P50)'}
                stroke="#f59e0b"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="p10Unhedged"
                name={lang === 'ru' ? 'Без хеджа P10 (просадка)' : 'Unhedged P10 (Downside)'}
                stroke="#f43f5e"
                strokeOpacity={0.8}
                strokeDasharray="5 4"
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
