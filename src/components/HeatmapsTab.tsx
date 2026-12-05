import React, { useMemo } from 'react';
import { buildFundingLeverageHeatmap, buildPriceAprHeatmap } from '../engine';
import type { SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { fmtNum, fmtPct } from '../utils/format';

interface HeatmapsTabProps {
  result: SimulationResult;
  lang: Lang;
}

function heatCellClass(apr: number, riskFreeApr: number): string {
  if (apr < 0) return 'bg-rose-500/30 text-rose-200 border-rose-500/30';
  if (apr < riskFreeApr) return 'bg-amber-500/20 text-amber-200 border-amber-500/25';
  if (apr < riskFreeApr + 5) return 'bg-emerald-500/15 text-emerald-200 border-emerald-500/25';
  if (apr < riskFreeApr + 12) return 'bg-emerald-500/30 text-emerald-100 border-emerald-500/35';
  return 'bg-emerald-500/45 text-white border-emerald-400/50 font-semibold';
}

export const HeatmapsTab: React.FC<HeatmapsTabProps> = ({ result, lang }) => {
  const t = TRANSLATIONS[lang];
  const { params: p } = result;

  const hmFundingLev = useMemo(() => buildFundingLeverageHeatmap(p), [p]);
  const hmPriceApr = useMemo(() => buildPriceAprHeatmap(p), [p]);

  return (
    <div className="space-y-4">
      {/* Heatmap 1: Funding Rate x Leverage */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">{t.hm1Title}</h3>
          <span className="text-xs font-mono-num text-slate-400">
            RF benchmark: {fmtPct(p.riskFreeAprPct, 1)}
          </span>
        </div>
        <p className="mb-4 text-xs text-slate-400">{t.hm1Subtitle}</p>

        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-1 text-center text-xs font-mono-num">
            <thead>
              <tr>
                <th className="px-2 py-1.5 text-left font-sans text-slate-400">
                  {lang === 'ru' ? 'Фандинг \\ Плечо' : 'Funding \\ Lev'}
                </th>
                {hmFundingLev.colLabels.map((lev) => (
                  <th key={lev} className="px-2 py-1.5 text-slate-300">
                    {fmtNum(lev, 1)}x
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {hmFundingLev.rowLabels.map((fund, rIdx) => (
                <tr key={fund}>
                  <td
                    className={`px-2 py-1.5 text-left font-semibold ${
                      fund < 0 ? 'text-rose-300' : fund > 0 ? 'text-emerald-300' : 'text-slate-300'
                    }`}
                  >
                    {fmtPct(fund, 1, true)}
                  </td>
                  {hmFundingLev.values[rIdx].map((apr, cIdx) => (
                    <td
                      key={cIdx}
                      className={`rounded-md border px-2 py-2 transition ${heatCellClass(
                        apr,
                        p.riskFreeAprPct
                      )}`}
                    >
                      {fmtPct(apr, 1, true)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Heatmap 2: LIT Entry Price x LLP APR */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">{t.hm2Title}</h3>
          <span className="text-xs font-mono-num text-slate-400">
            {p.hedgeEnabled
              ? `Hedged ${p.hedgeRatioPct}% @ ${fmtNum(result.capital.effectiveLeverage, 2)}x | Funding ${fmtPct(p.fundingAprPct, 1)}`
              : 'Unhedged'}
          </span>
        </div>
        <p className="mb-4 text-xs text-slate-400">{t.hm2Subtitle}</p>

        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-1 text-center text-xs font-mono-num">
            <thead>
              <tr>
                <th className="px-2 py-1.5 text-left font-sans text-slate-400">
                  {lang === 'ru' ? 'Цена LIT \\ LLP APR' : 'LIT Price \\ LLP'}
                </th>
                {hmPriceApr.colLabels.map((llpApr) => (
                  <th key={llpApr} className="px-2 py-1.5 text-slate-300">
                    {fmtPct(llpApr, 1)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {hmPriceApr.rowLabels.map((price, rIdx) => {
                const effUnhedged = (p.usdcPerLit / (p.usdcPerLit + price)) * 100;
                return (
                  <tr key={price}>
                    <td className="px-2 py-1.5 text-left text-cyan-300">
                      ${price.toFixed(2)}{' '}
                      <span className="text-[10px] text-slate-500">({effUnhedged.toFixed(0)}%)</span>
                    </td>
                    {hmPriceApr.values[rIdx].map((apr, cIdx) => (
                      <td
                        key={cIdx}
                        className={`rounded-md border px-2 py-2 transition ${heatCellClass(
                          apr,
                          p.riskFreeAprPct
                        )}`}
                      >
                        {fmtPct(apr, 1, true)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Legend */}
        <div className="mt-4 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-rose-500/40" /> &lt; 0% (Loss)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-amber-500/30" /> 0% – RF ({p.riskFreeAprPct}%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-emerald-500/25" /> RF – RF+5%
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-emerald-500/50" /> Strong Alpha
          </span>
        </div>
      </div>
    </div>
  );
};
