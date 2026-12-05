import React, { useMemo, useState } from 'react';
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
import { buildPriceScenarioCurve, evaluateStressScenario } from '../engine';
import type { SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { fmtPct, fmtPrice, fmtSignedUsd, fmtUsd } from '../utils/format';

interface StressTabProps {
  result: SimulationResult;
  lang: Lang;
}

export const StressTab: React.FC<StressTabProps> = ({ result, lang }) => {
  const t = TRANSLATIONS[lang];
  const { params: p, liquidation: l } = result;

  // Default to the real Dec 5, 2026 Discord case (-13.67% LIT drop in 1 day!)
  const [stressMovePct, setStressMovePct] = useState(-13.67);
  const [stressDays, setStressDays] = useState(1);

  const curve = useMemo(() => buildPriceScenarioCurve(p), [p]);
  const stress = useMemo(
    () => evaluateStressScenario(p, stressMovePct, stressDays),
    [p, stressMovePct, stressDays]
  );

  const presets = [
    { label: t.stressPresetDiscord, move: -13.67, days: 1 },
    { label: t.stressPresetUnstakePump, move: 40, days: 3 },
    { label: t.stressPresetBear, move: -60, days: 90 },
    { label: t.stressPresetMoon, move: 100, days: 30 },
  ];

  return (
    <div className="space-y-4">
      {/* Payoff Curve Chart */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">{t.stressTitle}</h3>
          <span className="text-xs font-mono-num text-slate-400">
            Horizon: {p.horizonDays}
            {t.daysUnit}
          </span>
        </div>
        <p className="mb-4 text-xs text-slate-400">{t.stressSubtitle}</p>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={curve} margin={{ top: 10, right: 18, left: 4, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis
                dataKey="litMovePct"
                type="number"
                domain={[-80, 200]}
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`}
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
                labelFormatter={(v) =>
                  `LIT ${Number(v) > 0 ? '+' : ''}${v}% (${fmtPrice(
                    p.litPrice * (1 + Number(v) / 100),
                    3
                  )})`
                }
                formatter={(val: number, name: string) => [fmtPct(val, 2, true), name]}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
              <ReferenceLine x={0} stroke="#475569" strokeDasharray="3 3" />
              {l.enabled && l.partialLiqMovePct !== null && l.partialLiqMovePct <= 200 && (
                <ReferenceLine
                  x={l.partialLiqMovePct}
                  stroke="#f43f5e"
                  strokeDasharray="4 4"
                  label={{
                    value: `Liq +${l.partialLiqMovePct.toFixed(0)}%`,
                    fill: '#fb7185',
                    fontSize: 11,
                    position: 'insideTopRight',
                  }}
                />
              )}
              <Line
                type="monotone"
                dataKey="hedgedRoiPct"
                name={lang === 'ru' ? 'Текущая стратегия ROI %' : 'Current Strategy ROI %'}
                stroke="#10b981"
                strokeWidth={2.5}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="unhedgedRoiPct"
                name={lang === 'ru' ? 'Без хеджа ROI %' : 'Unhedged ROI %'}
                stroke="#f59e0b"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Interactive Event Stress-Tester */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">{t.stressInteractiveTitle}</h3>
          {l.enabled && (
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                stress.wasClosedOut
                  ? 'border-rose-500/60 bg-rose-500/20 text-rose-300'
                  : stress.wasLiquidated
                    ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              }`}
            >
              {stress.wasClosedOut
                ? t.closeOutTriggeredBadge
                : stress.wasLiquidated
                  ? t.liqTriggeredBadge
                  : t.safeHedgeBadge}
            </span>
          )}
        </div>

        {/* Quick Stress Presets */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {presets.map((pr) => (
            <button
              key={pr.label}
              type="button"
              onClick={() => {
                setStressMovePct(pr.move);
                setStressDays(pr.days);
              }}
              className="rounded-lg border border-slate-700/80 bg-[#070a0f] px-2.5 py-1 text-xs text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300"
            >
              {pr.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{t.stressLitMove}</span>
                <span
                  className={`font-mono-num font-semibold ${
                    stressMovePct >= 0 ? 'text-emerald-300' : 'text-rose-400'
                  }`}
                >
                  {fmtPct(stressMovePct, 1, true)} ({fmtPrice(stress.endLitPrice, 3)})
                </span>
              </div>
              <input
                type="range"
                min={-85}
                max={200}
                step={1}
                value={stressMovePct}
                onChange={(e) => setStressMovePct(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{t.stressDays}</span>
                <span className="font-mono-num text-slate-100">
                  {stressDays} {t.daysUnit}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={365}
                step={1}
                value={stressDays}
                onChange={(e) => setStressDays(Number(e.target.value))}
                className="w-full"
              />
            </div>

            {l.enabled && (
              <div className="rounded-lg border border-slate-800 bg-[#070a0f] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">
                    {lang === 'ru' ? 'Остаток маржи шорта:' : 'Remaining Short Equity:'}
                  </span>
                  <span
                    className={`font-mono-num font-semibold ${
                      stress.wasLiquidated ? 'text-rose-400' : 'text-cyan-300'
                    }`}
                  >
                    {fmtUsd(stress.remainingHedgeMarginUsd, 2)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Itemized PnL Table */}
          <div className="rounded-lg border border-slate-800/80 bg-[#070a0f] p-3 text-xs lg:col-span-7">
            <div className="space-y-2 font-mono-num">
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
                <div
                  key={item.label}
                  className="flex items-center justify-between border-b border-slate-800/60 pb-1.5"
                >
                  <span className="font-sans text-slate-400">{item.label}</span>
                  <span
                    className={
                      item.val > 0
                        ? 'text-emerald-400'
                        : item.val < 0
                          ? 'text-rose-400'
                          : 'text-slate-400'
                    }
                  >
                    {fmtSignedUsd(item.val, 2)}
                  </span>
                </div>
              ))}

              <div className="flex items-center justify-between pt-1 text-sm font-semibold">
                <span className="font-sans text-slate-100">{t.legTotalHedged}</span>
                <span className={stress.totalPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {fmtSignedUsd(stress.totalPnlUsd, 2)} ({fmtPct(stress.totalRoiPct, 2, true)})
                </span>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-sans">{t.legTotalUnhedged}</span>
                <span
                  className={
                    stress.unhedgedTotalPnlUsd >= 0 ? 'text-amber-300' : 'text-rose-400/90'
                  }
                >
                  {fmtSignedUsd(stress.unhedgedTotalPnlUsd, 2)} (
                  {fmtPct(stress.unhedgedTotalRoiPct, 2, true)})
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
