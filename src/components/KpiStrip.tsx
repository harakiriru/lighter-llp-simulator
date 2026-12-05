import React from 'react';
import { Activity, AlertOctagon, Flame, Percent, ShieldCheck, Wallet } from 'lucide-react';
import type { RiskRating, SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { fmtNum, fmtPct, fmtPrice, fmtSignedUsd, fmtUsd } from '../utils/format';

interface KpiStripProps {
  result: SimulationResult;
  lang: Lang;
}

function riskBadgeStyle(rating: RiskRating): string {
  switch (rating) {
    case 'low':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    case 'moderate':
      return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40';
    case 'high':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    case 'critical':
      return 'bg-rose-500/20 text-rose-300 border-rose-500/50';
    default:
      return 'bg-slate-700/40 text-slate-300 border-slate-600/50';
  }
}

export const KpiStrip: React.FC<KpiStripProps> = ({ result, lang }) => {
  const t = TRANSLATIONS[lang];
  const { capital: c, yields: y, liquidation: l, params: p } = result;

  const netPositive = y.netBlendedAprPct >= p.riskFreeAprPct;
  const netUnderZero = y.netBlendedAprPct < 0;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {/* 1. Net Blended APR */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>{t.kpiNetApr}</span>
          <Activity className="h-4 w-4 text-emerald-400" />
        </div>
        <div
          className={`mt-2 text-2xl font-bold font-mono-num ${
            netUnderZero
              ? 'text-rose-400'
              : netPositive
                ? 'text-emerald-400'
                : 'text-amber-300'
          }`}
        >
          {fmtPct(y.netBlendedAprPct, 2, true)}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-xs font-mono-num text-slate-400">
          <span>{fmtSignedUsd(y.netAnnualUsd)}/yr</span>
          <span
            className={
              y.spreadOverRiskFreePct >= 0 ? 'text-emerald-400/90' : 'text-rose-400/90'
            }
          >
            {fmtPct(y.spreadOverRiskFreePct, 2, true)} {t.kpiVsRf}
          </span>
        </div>
      </div>

      {/* 2. Capital Efficiency */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>{t.kpiCapEff}</span>
          <Wallet className="h-4 w-4 text-cyan-400" />
        </div>
        <div className="mt-2 text-2xl font-bold font-mono-num text-cyan-300">
          {fmtPct(c.llpCapitalEfficiencyPct, 1)}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-xs font-mono-num text-slate-400">
          <span>
            {fmtNum(c.capitalOverheadMultiplier, 2)}x {t.kpiOverhead}
          </span>
          <span className="text-slate-300">{fmtUsd(c.totalCapitalUsd)}</span>
        </div>
      </div>

      {/* 3. APR Discount ("Сколько скидка") */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>{t.kpiDiscount}</span>
          <Percent className="h-4 w-4 text-amber-400" />
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-2xl font-bold font-mono-num text-amber-300">
            -{fmtPct(y.discounts.aprDiscountPct, 1)}
          </span>
          <span className="text-xs font-mono-num text-slate-400">
            (-{fmtNum(y.discounts.aprHaircutPp, 2)} pp)
          </span>
        </div>
        <div className="mt-1.5 flex items-center justify-between text-xs font-mono-num text-slate-400">
          <span>{t.kpiImpliedLitDisc}:</span>
          <span className="text-emerald-300">
            -{fmtPct(y.discounts.unhedgedBreakevenDropPct, 1)} ({fmtPrice(y.discounts.unhedgedBreakevenLitPrice, 2)})
          </span>
        </div>
      </div>

      {/* 4. Required Hedge Margin & Total Capital */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>{l.enabled ? t.kpiMargin : t.kpiUnhedgedDelta}</span>
          <ShieldCheck className="h-4 w-4 text-indigo-400" />
        </div>
        {l.enabled ? (
          <>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono-num text-slate-100">
                {fmtUsd(c.hedgeMarginUsd)}
              </span>
              <span className="text-xs font-mono-num text-cyan-300">
                @ {fmtNum(c.effectiveLeverage, 2)}x
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs font-mono-num text-slate-400">
              <span>
                IMR min: {fmtUsd(c.minInitialMarginUsd)}
              </span>
              <span>
                {fmtPct((c.hedgeMarginUsd / Math.max(1, c.shortNotionalUsd)) * 100, 0)} notional
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="mt-2 text-2xl font-bold font-mono-num text-amber-300">
              {fmtUsd(c.stakedLitUsd)}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs font-mono-num text-slate-400">
              <span>{fmtNum(c.stakedLitQty, 1)} LIT</span>
              <span>{fmtPct(c.litCapitalSharePct, 1)} {t.kpiTotalCap}</span>
            </div>
          </>
        )}
      </div>

      {/* 5. Liquidation Price & Buffer */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>{t.kpiLiq}</span>
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ${riskBadgeStyle(
              l.riskRating
            )}`}
          >
            {t[`risk_${l.riskRating}`]}
          </span>
        </div>
        {l.enabled ? (
          <>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono-num text-rose-400">
                {fmtPrice(l.partialLiqPrice, 3)}
              </span>
              <span className="text-sm font-semibold font-mono-num text-rose-300">
                ({fmtPct(l.partialLiqMovePct, 1, true)})
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs font-mono-num text-slate-400">
              <span>Close-Out: {fmtPrice(l.closeOutPrice, 3)}</span>
              <span>
                {t.kpiHorizonLiq}:{' '}
                <strong
                  className={
                    (l.horizonEndPartialLiqMovePct ?? 0) <= 5 ? 'text-rose-400' : 'text-slate-200'
                  }
                >
                  {fmtPct(l.horizonEndPartialLiqMovePct, 1, true)}
                </strong>
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="mt-2 text-lg font-semibold text-slate-300">{t.kpiNoHedge}</div>
            <div className="mt-1.5 flex items-center justify-between text-xs font-mono-num text-slate-400">
              <span>-10% LIT recovery:</span>
              <span className="text-amber-300">
                {y.breakevens.daysToRecoverTenPctLitDrop !== null
                  ? `${fmtNum(y.breakevens.daysToRecoverTenPctLitDrop, 0)} ${t.daysUnit}`
                  : '—'}
              </span>
            </div>
          </>
        )}
      </div>

      {/* 6. Breakeven Funding & Bleed */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0d121a] p-4">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>{t.kpiBreakevenFund}</span>
          {l.enabled && (l.daysUntilFundingLiquidation ?? 9999) < p.horizonDays ? (
            <AlertOctagon className="h-4 w-4 text-rose-400" />
          ) : (
            <Flame className="h-4 w-4 text-orange-400" />
          )}
        </div>
        {l.enabled ? (
          <>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono-num text-slate-100">
                {fmtPct(y.breakevens.breakevenFundingZeroAprPct, 1)}
              </span>
              <span className="text-[11px] text-slate-500">{t.kpiZeroApr}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-xs font-mono-num text-slate-400">
              <span>
                {t.kpiBeatsRf}: {fmtPct(y.breakevens.breakevenFundingRiskFreeAprPct, 1)}
              </span>
              {l.monthlyTopUpUsd > 0 ? (
                <span className="text-rose-300">
                  {t.kpiMonthlyTopUp}: {fmtUsd(l.monthlyTopUpUsd)}
                </span>
              ) : (
                <span className="text-emerald-400">Funding +</span>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="mt-2 text-2xl font-bold font-mono-num text-emerald-300">
              {fmtPct(y.discounts.excessYieldImpliedLitDiscountPct, 1)}
            </div>
            <div className="mt-1.5 text-xs text-slate-400">
              {t.discExcessBe} ({p.horizonDays}
              {t.daysUnit})
            </div>
          </>
        )}
      </div>
    </div>
  );
};
