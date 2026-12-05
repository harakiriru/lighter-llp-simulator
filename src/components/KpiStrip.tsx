import React from 'react';
import NumberFlow from '@number-flow/react';
import type { RiskRating, SimulationResult } from '../engine';
import type { Lang } from '../i18n/translations';
import { TRANSLATIONS } from '../i18n/translations';
import { fmtNum, fmtPct, fmtPrice, fmtSignedUsd, fmtUsd } from '../utils/format';
import { InfoTooltip, StatusPill } from './ui/primitives';

interface KpiStripProps {
  result: SimulationResult;
  lang: Lang;
}

function riskTone(rating: RiskRating): 'neutral' | 'positive' | 'warning' | 'negative' {
  switch (rating) {
    case 'low':
      return 'positive';
    case 'moderate':
      return 'neutral';
    case 'high':
      return 'warning';
    case 'critical':
      return 'negative';
    default:
      return 'neutral';
  }
}

export const KpiStrip: React.FC<KpiStripProps> = ({ result, lang }) => {
  const t = TRANSLATIONS[lang];
  const { capital: c, yields: y, liquidation: l, params: p } = result;

  const netColor =
    y.netBlendedAprPct < 0
      ? 'text-[#F87171]'
      : y.netBlendedAprPct >= p.riskFreeAprPct
        ? 'text-[#34D399]'
        : 'text-[#FAFAFA]';

  return (
    <section className="overflow-hidden rounded-xl border border-white/[0.075] bg-[#111113]">
      <div className="grid grid-cols-1 divide-y divide-white/[0.07] sm:grid-cols-2 sm:divide-y lg:grid-cols-5 lg:divide-x lg:divide-y-0">
        {/* 1. Hero Metric: Net Blended APR */}
        <div className="p-5">
          <div className="flex items-center justify-between gap-1.5 text-[11px] font-medium text-[#8E8E98]">
            <span>{t.kpiNetApr}</span>
            <InfoTooltip
              content={
                lang === 'ru'
                  ? 'Чистая годовая доходность на ВЕСЬ вложенный капитал (LLP + стейк LIT + маржа шорта + резерв) с учётом стейкинга, фандинга и комиссий.'
                  : 'Effective annualized return on TOTAL deployed capital (LLP + staked LIT + hedge margin + reserve), net of funding & friction.'
              }
            />
          </div>
          <div className={`mt-2.5 text-[28px] leading-none font-semibold tracking-tight font-mono-num ${netColor}`}>
            <NumberFlow
              locales="en-US"
              value={y.netBlendedAprPct}
              format={{ minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }}
              suffix="%"
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono-num text-[#71717A]">
            <span>{fmtSignedUsd(y.netAnnualUsd)}/yr</span>
            <span className={y.spreadOverRiskFreePct >= 0 ? 'text-[#34D399]/80' : 'text-[#F87171]/80'}>
              {fmtPct(y.spreadOverRiskFreePct, 1, true)} {t.kpiVsRf}
            </span>
          </div>
        </div>

        {/* 2. Capital Efficiency */}
        <div className="p-5">
          <div className="flex items-center justify-between gap-1.5 text-[11px] font-medium text-[#8E8E98]">
            <span>{t.kpiCapEff}</span>
            <InfoTooltip
              content={
                lang === 'ru'
                  ? 'Доля общего капитала, которая реально работает в пуле LLP (LLP USDC / Весь капитал). Остальное заморожено в LIT и марже.'
                  : 'Share of total capital actively earning in LLP (LLP USDC / Total Capital). Remainder is locked in staked LIT and hedge margin.'
              }
            />
          </div>
          <div className="mt-2.5 text-[28px] leading-none font-semibold tracking-tight font-mono-num text-[#FAFAFA]">
            <NumberFlow
              locales="en-US"
              value={c.llpCapitalEfficiencyPct}
              format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
              suffix="%"
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono-num text-[#71717A]">
            <span>{fmtNum(c.capitalOverheadMultiplier, 2)}x / $1 LLP</span>
            <span className="text-[#A1A1AA]">{fmtUsd(c.totalCapitalUsd)}</span>
          </div>
        </div>

        {/* 3. APR Discount / Haircut */}
        <div className="p-5">
          <div className="flex items-center justify-between gap-1.5 text-[11px] font-medium text-[#8E8E98]">
            <span>{t.kpiDiscount}</span>
            <InfoTooltip
              content={
                lang === 'ru'
                  ? 'Относительный дисконт (скидка) реального APR к витринной доходности LLP. Ниже также показан запас падения LIT без хеджа.'
                  : 'Relative haircut from headline LLP APR down to true blended APR. Bottom line shows unhedged LIT breakeven drop.'
              }
            />
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5 font-mono-num">
            <span className="text-[28px] leading-none font-semibold tracking-tight text-[#FAFAFA]">
              <NumberFlow
                locales="en-US"
                value={-y.discounts.aprDiscountPct}
                format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                suffix="%"
              />
            </span>
            <span className="text-[11px] text-[#71717A]">
              (−{fmtNum(y.discounts.aprHaircutPp, 1)}pp)
            </span>
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono-num text-[#71717A]">
            <span>LIT BE:</span>
            <span className="text-[#A1A1AA]">
              −{fmtPct(y.discounts.unhedgedBreakevenDropPct, 1)} ({fmtPrice(y.discounts.unhedgedBreakevenLitPrice, 2)})
            </span>
          </div>
        </div>

        {/* 4. Hedge Margin / Unhedged Delta */}
        <div className="p-5">
          <div className="flex items-center justify-between gap-1.5 text-[11px] font-medium text-[#8E8E98]">
            <span>{l.enabled ? t.kpiMargin : t.kpiUnhedgedDelta}</span>
            <InfoTooltip
              content={
                lang === 'ru'
                  ? 'Сколько USDC маржи нужно завести под шорт LIT при выбранном плече / целевом запасе роста.'
                  : 'USDC margin allocated to the short LIT perp leg at the selected leverage or target pump buffer.'
              }
            />
          </div>
          {l.enabled ? (
            <>
              <div className="mt-2.5 flex items-baseline gap-2 font-mono-num">
                <span className="text-[28px] leading-none font-semibold tracking-tight text-[#FAFAFA]">
                  <NumberFlow
                    locales="en-US"
                    value={c.hedgeMarginUsd}
                    format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }}
                  />
                </span>
                <span className="text-[11px] text-[#71717A]">{fmtNum(c.effectiveLeverage, 2)}x</span>
              </div>
              <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono-num text-[#71717A]">
                <span>IMR min {fmtUsd(c.minInitialMarginUsd)}</span>
                <span className="text-[#A1A1AA]">
                  {fmtPct((c.hedgeMarginUsd / Math.max(1, c.shortNotionalUsd)) * 100, 0)} not.
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="mt-2.5 text-[28px] leading-none font-semibold tracking-tight font-mono-num text-[#FAFAFA]">
                <NumberFlow
                  locales="en-US"
                  value={c.stakedLitUsd}
                  format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }}
                />
              </div>
              <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono-num text-[#71717A]">
                <span>{fmtNum(c.stakedLitQty, 0)} LIT</span>
                <span className="text-[#A1A1AA]">{fmtPct(c.litCapitalSharePct, 1)} cap.</span>
              </div>
            </>
          )}
        </div>

        {/* 5. Liquidation / Risk Level */}
        <div className="p-5 sm:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between gap-1.5 text-[11px] font-medium text-[#8E8E98]">
            <span>{t.kpiLiq}</span>
            <StatusPill tone={riskTone(l.riskRating)}>{t[`risk_${l.riskRating}`]}</StatusPill>
          </div>
          {l.enabled ? (
            <>
              <div className="mt-2.5 flex items-baseline gap-1.5 font-mono-num">
                <span className="text-[28px] leading-none font-semibold tracking-tight text-[#F87171]">
                  <NumberFlow
                    locales="en-US"
                    value={l.partialLiqPrice ?? 0}
                    format={{ style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 3 }}
                  />
                </span>
                <span className="text-xs font-medium text-[#F87171]/80">
                  {fmtPct(l.partialLiqMovePct, 1, true)}
                </span>
              </div>
              <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono-num text-[#71717A]">
                <span>BE fund {fmtPct(y.breakevens.breakevenFundingZeroAprPct, 0)}</span>
                <span
                  className={
                    (l.horizonEndPartialLiqMovePct ?? 0) <= 5 ? 'text-[#F87171]' : 'text-[#A1A1AA]'
                  }
                >
                  End {fmtPct(l.horizonEndPartialLiqMovePct, 1, true)}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="mt-2.5 text-lg font-medium text-[#A1A1AA]">{t.kpiNoHedge}</div>
              <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono-num text-[#71717A]">
                <span>−10% LIT recov.</span>
                <span className="text-[#A1A1AA]">
                  {y.breakevens.daysToRecoverTenPctLitDrop !== null
                    ? `${fmtNum(y.breakevens.daysToRecoverTenPctLitDrop, 0)}${t.daysUnit}`
                    : '—'}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
