import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { buildComparisonMatrix } from '../engine';
import type { SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { fmtNum, fmtPct, fmtPrice, fmtSignedUsd, fmtUsd } from '../utils/format';

interface OverviewTabProps {
  result: SimulationResult;
  lang: Lang;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({ result, lang }) => {
  const t = TRANSLATIONS[lang];
  const { capital: c, yields: y, params: p } = result;

  const comparison = useMemo(() => buildComparisonMatrix(p), [p]);

  const waterfallData = [
    { name: t.wfLlp, value: y.llpYieldAnnualUsd, color: '#10b981' },
    { name: t.wfStake, value: y.stakingYieldAnnualUsd, color: '#22d3ee' },
    {
      name: t.wfFunding,
      value: y.fundingAnnualUsd,
      color: y.fundingAnnualUsd >= 0 ? '#34d399' : '#f43f5e',
    },
    ...(c.rebalanceReserveUsd > 0
      ? [{ name: t.wfReserve, value: y.reserveYieldAnnualUsd, color: '#818cf8' }]
      : []),
    ...(y.annualizedFrictionUsd > 0.01
      ? [{ name: t.wfFriction, value: -y.annualizedFrictionUsd, color: '#f59e0b' }]
      : []),
    {
      name: t.wfNet,
      value: y.netAnnualUsd,
      color: y.netAnnualUsd >= 0 ? '#38bdf8' : '#e11d48',
    },
  ];

  const allocationSegments = [
    {
      label: t.capLlp,
      usd: c.llpDepositUsd,
      pct: c.llpCapitalEfficiencyPct,
      color: 'bg-emerald-500',
      dot: 'bg-emerald-400',
    },
    {
      label: `${t.capLit} (${fmtNum(c.stakedLitQty, 1)} LIT)`,
      usd: c.stakedLitUsd,
      pct: c.litCapitalSharePct,
      color: 'bg-cyan-500',
      dot: 'bg-cyan-400',
    },
    ...(c.hedgeMarginUsd > 0
      ? [
          {
            label: `${t.capMargin} (${fmtNum(c.effectiveLeverage, 2)}x)`,
            usd: c.hedgeMarginUsd,
            pct: c.marginCapitalSharePct,
            color: 'bg-amber-500',
            dot: 'bg-amber-400',
          },
        ]
      : []),
    ...(c.rebalanceReserveUsd > 0
      ? [
          {
            label: t.capReserve,
            usd: c.rebalanceReserveUsd,
            pct: c.reserveCapitalSharePct,
            color: 'bg-indigo-500',
            dot: 'bg-indigo-400',
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      {/* Capital Allocation Stacked Bar */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">{t.capAllocTitle}</h3>
          <span className="text-xs font-mono-num text-slate-400">
            {t.kpiTotalCap}: <strong className="text-slate-100">{fmtUsd(c.totalCapitalUsd)}</strong>
          </span>
        </div>

        <div className="flex h-5 w-full overflow-hidden rounded-lg bg-slate-900">
          {allocationSegments.map((seg) => (
            <div
              key={seg.label}
              style={{ width: `${Math.max(1, seg.pct)}%` }}
              className={`${seg.color} transition-all duration-300`}
              title={`${seg.label}: ${fmtUsd(seg.usd)} (${fmtPct(seg.pct, 1)})`}
            />
          ))}
        </div>

        <div
          className={`mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 ${
            allocationSegments.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
          }`}
        >
          {allocationSegments.map((seg) => (
            <div
              key={seg.label}
              className="rounded-lg border border-slate-800/80 bg-[#070a0f] px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2 text-slate-400">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${seg.dot}`} />
                <span className="leading-snug">{seg.label}</span>
              </div>
              <div className="mt-1 flex items-baseline justify-between font-mono-num">
                <span className="text-sm font-semibold text-slate-100">{fmtUsd(seg.usd)}</span>
                <span className="text-slate-400">{fmtPct(seg.pct, 1)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Yield Waterfall + Discount Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4 lg:col-span-7">
          <h3 className="mb-3 text-sm font-semibold text-slate-100">{t.yieldWaterfallTitle}</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={waterfallData} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={{ stroke: '#1e293b' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `$${Math.round(v)}`}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0b1018',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                  formatter={(v: number) => [fmtSignedUsd(v, 2), 'USD/yr']}
                />
                <ReferenceLine y={0} stroke="#475569" />
                <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={54}>
                  {waterfallData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Discount & Subsidy Summary Card */}
        <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4 lg:col-span-5">
          <h3 className="mb-3 text-sm font-semibold text-slate-100">{t.discountBoxTitle}</h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800/70 pb-2">
              <span className="text-slate-400">{t.discHeadlineApr}</span>
              <span className="font-mono-num font-semibold text-emerald-300">
                {fmtPct(p.llpAprPct, 2)}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-800/70 pb-2">
              <span className="text-slate-400">{t.discEffectiveApr}</span>
              <span
                className={`font-mono-num font-semibold ${
                  y.netBlendedAprPct >= 0 ? 'text-cyan-300' : 'text-rose-400'
                }`}
              >
                {fmtPct(y.netBlendedAprPct, 2, true)}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-800/70 pb-2">
              <span className="text-slate-400">{t.discHaircutPp}</span>
              <span className="font-mono-num font-semibold text-amber-300">
                -{fmtNum(y.discounts.aprHaircutPp, 2)} pp
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-800/70 pb-2">
              <span className="text-slate-400">{t.discRelativePct}</span>
              <span className="font-mono-num font-semibold text-amber-300">
                -{fmtPct(y.discounts.aprDiscountPct, 1)}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-800/70 pb-2">
              <span className="text-slate-400">{t.discUnhedgedBe}</span>
              <span className="font-mono-num font-semibold text-emerald-400">
                -{fmtPct(y.discounts.unhedgedBreakevenDropPct, 1)} (
                {fmtPrice(y.discounts.unhedgedBreakevenLitPrice, 3)})
              </span>
            </div>
            <div className="flex items-center justify-between pt-0.5">
              <span className="text-slate-400">{t.discExcessBe}</span>
              <span className="font-mono-num font-semibold text-emerald-300">
                -{fmtPct(y.discounts.excessYieldImpliedLitDiscountPct, 1)} (
                {fmtPrice(y.discounts.excessYieldImpliedLitPrice, 3)})
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Strategy Matrix Table */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">{t.compTitle}</h3>
          <span className="text-xs font-mono-num text-slate-400">
            LLP = {fmtUsd(c.llpDepositUsd)} | {fmtNum(c.stakedLitQty, 1)} LIT
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3 font-medium">{t.colStrategy}</th>
                <th className="px-2 py-2 text-right font-medium">{t.colTotalCap}</th>
                <th className="px-2 py-2 text-right font-medium">{t.colMargin}</th>
                <th className="px-2 py-2 text-right font-medium">{t.colCapEff}</th>
                <th className="px-2 py-2 text-right font-medium">{t.colAprDisc}</th>
                <th className="px-2 py-2 text-right font-medium">{t.colNetApr}</th>
                <th className="px-2 py-2 text-right font-medium">{t.colPartialLiq}</th>
                <th className="px-2 py-2 text-right font-medium">{t.colCloseOut}</th>
                <th className="pl-2 py-2 text-right font-medium">{t.colEndLiq}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono-num">
              {comparison.map((row) => {
                const isCurrent = row.id === 'current';
                const labelKey = `strat_${row.labelKey}` as keyof typeof t;
                return (
                  <tr
                    key={row.id}
                    className={
                      isCurrent
                        ? 'bg-emerald-500/10 text-slate-100'
                        : 'text-slate-300 hover:bg-slate-800/30'
                    }
                  >
                    <td className="py-2.5 pr-3 font-sans font-medium">
                      {t[labelKey]}
                      {isCurrent && (
                        <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          ACTIVE
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right">{fmtUsd(row.totalCapitalUsd)}</td>
                    <td className="px-2 py-2.5 text-right">
                      {row.hedgeEnabled ? fmtUsd(row.hedgeMarginUsd) : '—'}
                    </td>
                    <td className="px-2 py-2.5 text-right text-cyan-300">
                      {fmtPct(row.llpCapitalEfficiencyPct, 1)}
                    </td>
                    <td className="px-2 py-2.5 text-right text-amber-300">
                      -{fmtPct(row.aprDiscountPct, 1)}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-right font-semibold ${
                        row.netBlendedAprPct >= p.riskFreeAprPct
                          ? 'text-emerald-400'
                          : row.netBlendedAprPct >= 0
                            ? 'text-amber-300'
                            : 'text-rose-400'
                      }`}
                    >
                      {fmtPct(row.netBlendedAprPct, 2, true)}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-right ${
                        row.partialLiqMovePct === null
                          ? 'text-slate-500'
                          : row.partialLiqMovePct < 15
                            ? 'text-rose-400 font-semibold'
                            : row.partialLiqMovePct < 35
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                      }`}
                    >
                      {row.partialLiqMovePct !== null ? fmtPct(row.partialLiqMovePct, 1, true) : '—'}
                    </td>
                    <td className="px-2 py-2.5 text-right text-slate-400">
                      {row.closeOutMovePct !== null ? fmtPct(row.closeOutMovePct, 1, true) : '—'}
                    </td>
                    <td
                      className={`pl-2 py-2.5 text-right ${
                        row.horizonEndPartialLiqMovePct === null
                          ? 'text-slate-500'
                          : row.horizonEndPartialLiqMovePct <= 5
                            ? 'text-rose-400 font-semibold'
                            : 'text-slate-300'
                      }`}
                    >
                      {row.horizonEndPartialLiqMovePct !== null
                        ? fmtPct(row.horizonEndPartialLiqMovePct, 1, true)
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
