import React, { useMemo } from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { buildFundingDecaySeries, buildPumpSurvivalFrontier } from '../engine';
import type { SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { fmtNum, fmtPct, fmtPrice, fmtUsd } from '../utils/format';

interface LiquidationTabProps {
  result: SimulationResult;
  lang: Lang;
}

export const LiquidationTab: React.FC<LiquidationTabProps> = ({ result, lang }) => {
  const t = TRANSLATIONS[lang];
  const { params: p, liquidation: l, capital: c } = result;

  const frontier = useMemo(() => buildPumpSurvivalFrontier(p), [p]);
  const decay = useMemo(() => buildFundingDecaySeries(p), [p]);

  if (!l.enabled) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#0d121a] p-12 text-center">
        <ShieldAlert className="mb-3 h-10 w-10 text-amber-400" />
        <p className="max-w-md text-sm text-slate-300">{t.noHedgeNotice}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 3-Day Unstake Lockup Alert + Exact 3-Tier Lighter Thresholds */}
      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div className="space-y-2 text-xs">
            <div className="font-semibold text-amber-200">{t.lockupWarningTitle}</div>
            <p className="leading-relaxed text-amber-100/80">{t.lockupWarningBody}</p>
            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3 font-mono-num">
              <div className="rounded-lg border border-amber-500/25 bg-[#070a0f]/80 px-3 py-2">
                <div className="text-[11px] text-slate-400">
                  Partial Liq (MMR {p.mmrPct}%)
                </div>
                <div className="text-sm font-bold text-rose-400">
                  {fmtPrice(l.partialLiqPrice, 4)}{' '}
                  <span className="text-xs">({fmtPct(l.partialLiqMovePct, 1, true)})</span>
                </div>
              </div>
              <div className="rounded-lg border border-amber-500/25 bg-[#070a0f]/80 px-3 py-2">
                <div className="text-[11px] text-slate-400">
                  Close-Out (CMR {p.cmrPct}%)
                </div>
                <div className="text-sm font-bold text-rose-300">
                  {fmtPrice(l.closeOutPrice, 4)}{' '}
                  <span className="text-xs">({fmtPct(l.closeOutMovePct, 1, true)})</span>
                </div>
              </div>
              <div className="rounded-lg border border-amber-500/25 bg-[#070a0f]/80 px-3 py-2">
                <div className="text-[11px] text-slate-400">Bankruptcy (0% Equity)</div>
                <div className="text-sm font-bold text-slate-200">
                  {fmtPrice(l.bankruptcyPrice, 4)}{' '}
                  <span className="text-xs">({fmtPct(l.bankruptcyMovePct, 1, true)})</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Chart 1: Funding Bleed Liquidation Decay */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">{t.decayTitle}</h3>
          <div className="flex items-center gap-3 text-xs font-mono-num">
            {l.daysUntilFundingLiquidation !== null && (
              <span className="rounded bg-rose-500/15 px-2 py-0.5 text-rose-300">
                {t.kpiDaysToFundLiq}: {fmtNum(l.daysUntilFundingLiquidation, 0)}
                {t.daysUnit}
              </span>
            )}
            {l.monthlyTopUpUsd > 0 && (
              <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-300">
                {t.kpiMonthlyTopUp}: {fmtUsd(l.monthlyTopUpUsd)}/mo
              </span>
            )}
          </div>
        </div>
        <p className="mb-4 text-xs text-slate-400">{t.decaySubtitle}</p>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={decay} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
              <defs>
                <linearGradient id="liqGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.02} />
                </linearGradient>
              </defs>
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
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <ReferenceLine
                y={0}
                stroke="#fb7185"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                label={{
                  value: lang === 'ru' ? 'Цена входа LIT (0%)' : 'Entry LIT Price (0%)',
                  fill: '#fda4af',
                  fontSize: 11,
                  position: 'insideBottomRight',
                }}
              />
              <Area
                type="monotone"
                dataKey="partialLiqMovePct"
                name={lang === 'ru' ? 'Запас до част. ликв. (%)' : 'Partial Liq Buffer (%)'}
                stroke="#f43f5e"
                fill="url(#liqGrad)"
                strokeWidth={2}
              />
              <Line
                type="monotone"
                dataKey="closeOutMovePct"
                name={lang === 'ru' ? 'Запас до Close-Out (%)' : 'Close-Out Buffer (%)'}
                stroke="#f59e0b"
                strokeDasharray="4 4"
                strokeWidth={1.8}
                dot={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Chart 2 + Table: Margin vs Pump Survival Frontier */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <h3 className="mb-1 text-sm font-semibold text-slate-100">{t.frontierTitle}</h3>
        <p className="mb-4 text-xs text-slate-400">{t.frontierSubtitle}</p>

        <div className="mb-5 h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={frontier} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis
                dataKey="targetPumpPct"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(v) => `+${v}%`}
              />
              <YAxis
                yAxisId="left"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(v) => `${v}%`}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(v) => `${v.toFixed(0)}%`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0b1018',
                  borderColor: '#334155',
                  borderRadius: '0.5rem',
                  fontSize: '12px',
                }}
                labelFormatter={(v) => `Survive +${v}% LIT Pump`}
                formatter={(val: number, name: string) => [fmtPct(val, 2), name]}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="requiredMarginPctOfNotional"
                name={lang === 'ru' ? 'Нужная маржа (% шорта)' : 'Required Margin (% Notional)'}
                stroke="#f59e0b"
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="llpCapitalEfficiencyPct"
                name={lang === 'ru' ? 'Эффективность капитала (%)' : 'LLP Capital Efficiency (%)'}
                stroke="#22d3ee"
                strokeWidth={2}
                dot={false}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="netBlendedAprPct"
                name={lang === 'ru' ? 'Чистый APR (%)' : 'Net Blended APR (%)'}
                stroke="#10b981"
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3 font-medium">{t.colTargetPump}</th>
                <th className="px-2 py-2 text-right font-medium">{t.colSafeLev}</th>
                <th className="px-2 py-2 text-right font-medium">{t.colMarginPct}</th>
                <th className="px-2 py-2 text-right font-medium">
                  {t.colMarginUsd} ({fmtUsd(c.llpDepositUsd)} LLP)
                </th>
                <th className="px-2 py-2 text-right font-medium">{t.colEff}</th>
                <th className="pl-2 py-2 text-right font-medium">{t.colApr}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono-num">
              {frontier.map((pt) => (
                <tr key={pt.targetPumpPct} className="text-slate-300 hover:bg-slate-800/30">
                  <td className="py-2 pr-3 font-semibold text-emerald-300">
                    +{pt.targetPumpPct}%
                  </td>
                  <td className="px-2 py-2 text-right">{fmtNum(pt.safeLeverage, 2)}x</td>
                  <td className="px-2 py-2 text-right text-amber-300">
                    {fmtPct(pt.requiredMarginPctOfNotional, 1)}
                  </td>
                  <td className="px-2 py-2 text-right">{fmtUsd(pt.requiredMarginUsd)}</td>
                  <td className="px-2 py-2 text-right text-cyan-300">
                    {fmtPct(pt.llpCapitalEfficiencyPct, 1)}
                  </td>
                  <td
                    className={`pl-2 py-2 text-right font-semibold ${
                      pt.netBlendedAprPct >= p.riskFreeAprPct
                        ? 'text-emerald-400'
                        : pt.netBlendedAprPct >= 0
                          ? 'text-amber-300'
                          : 'text-rose-400'
                    }`}
                  >
                    {fmtPct(pt.netBlendedAprPct, 2, true)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
