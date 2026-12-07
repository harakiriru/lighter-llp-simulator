import React, { useEffect, useMemo, useRef, useState } from 'react';
import NumberFlow from '@number-flow/react';
import type { EChartsCoreOption } from 'echarts/core';
import type { FundamentalDayBar } from '../data/fundamentalsHistory';
import type { FundamentalsLiveTick } from '../services/fundamentalsApi';
import type { Lang } from '../i18n/translations';
import {
  buildPairBetaAnalysis,
  type PairLookback,
  type PairSizingMode,
} from '../engine/fundamentals';
import { fmtNum, fmtPct, fmtPrice, fmtUsd } from '../utils/format';
import { InfoTooltip, SegmentedControl, Slider, Surface } from './ui/primitives';
import { BASE_TOOLTIP, CHART_THEME, EChart } from './charts/EChart';

interface PairBetaCalculatorProps {
  lighterHistory: FundamentalDayBar[];
  hyperliquidHistory: FundamentalDayBar[];
  liveTick?: FundamentalsLiveTick;
  defaultLitFundingAprPct: number;
  defaultHypeFundingAprPct?: number;
  lang: Lang;
}

type BetaChartView = 'rolling' | 'backtest';

export const PairBetaCalculator: React.FC<PairBetaCalculatorProps> = ({
  lighterHistory,
  hyperliquidHistory,
  liveTick,
  defaultLitFundingAprPct,
  defaultHypeFundingAprPct = 10.95,
  lang,
}) => {
  const isRu = lang === 'ru';
  const [lookback, setLookback] = useState<PairLookback>('30d');
  const [sizingMode, setSizingMode] = useState<PairSizingMode>('vol_parity');
  const [customHedgeRatio, setCustomHedgeRatio] = useState<number>(1.2);
  const [totalMarginUsd, setTotalMarginUsd] = useState<number>(10_000);
  const [grossLeverage, setGrossLeverage] = useState<number>(2.0);
  const userEditedFundingRef = useRef(false);
  const [litFundingAprPct, setLitFundingAprPct] = useState<number>(
    Number(defaultLitFundingAprPct.toFixed(2))
  );
  const [hypeFundingAprPct, setHypeFundingAprPct] = useState<number>(
    Number(defaultHypeFundingAprPct.toFixed(2))
  );
  const [chartView, setChartView] = useState<BetaChartView>('rolling');

  useEffect(() => {
    if (!userEditedFundingRef.current) {
      setLitFundingAprPct(Number(defaultLitFundingAprPct.toFixed(2)));
      setHypeFundingAprPct(Number(defaultHypeFundingAprPct.toFixed(2)));
    }
  }, [defaultLitFundingAprPct, defaultHypeFundingAprPct]);

  const analysis = useMemo(
    () =>
      buildPairBetaAnalysis(
        lighterHistory,
        hyperliquidHistory,
        {
          lookback,
          sizingMode,
          customHedgeRatio,
          totalMarginUsd,
          grossLeverage,
          litFundingAprPct,
          hypeFundingAprPct,
        },
        liveTick
      ),
    [
      lighterHistory,
      hyperliquidHistory,
      liveTick,
      lookback,
      sizingMode,
      customHedgeRatio,
      totalMarginUsd,
      grossLeverage,
      litFundingAprPct,
      hypeFundingAprPct,
    ]
  );

  const modeLabels: Record<PairSizingMode, { en: string; ru: string; hintEn: string; hintRu: string }> = {
    vol_parity: {
      en: 'Vol-Parity',
      ru: 'Паритет волы',
      hintEn: 'Equal daily $ risk per leg (σ_LIT / σ_HYPE)',
      hintRu: 'Равный дневной $ риск на обе ноги (σ_LIT / σ_HYPE)',
    },
    downside_beta: {
      en: 'Downside-β',
      ru: 'Даунсайд-β',
      hintEn: 'Crash-day beta when HYPE < 0',
      hintRu: 'Бета именно в красные дни HYPE (< 0)',
    },
    ols_beta: {
      en: 'OLS-β',
      ru: 'OLS-β',
      hintEn: 'Minimum-variance linear regression beta',
      hintRu: 'Регрессионная бета минимума дисперсии',
    },
    dollar_neutral: {
      en: '1:1 Neutral',
      ru: '1:1 Доллары',
      hintEn: 'Equal notional on both legs',
      hintRu: 'Одинаковый номинал в долларах',
    },
    custom: {
      en: 'Custom',
      ru: 'Своя',
      hintEn: 'Manual HYPE short ratio per $1 LIT',
      hintRu: 'Ручной коэффициент шорта HYPE на $1 LIT',
    },
  };

  const chartOption = useMemo<EChartsCoreOption>(() => {
    const dates = analysis.rollingSeries.map((r) => r.date);

    if (chartView === 'rolling') {
      return {
        backgroundColor: 'transparent',
        animationDuration: 240,
        grid: { left: 46, right: 18, top: 34, bottom: 26 },
        tooltip: {
          ...BASE_TOOLTIP,
          trigger: 'axis',
          axisPointer: { type: 'line', lineStyle: { color: 'rgba(255,255,255,0.2)' } },
        },
        legend: {
          top: 0,
          right: 4,
          itemWidth: 10,
          itemHeight: 3,
          textStyle: { color: CHART_THEME.textSecondary, fontSize: 10 },
        },
        xAxis: {
          type: 'category',
          data: dates,
          boundaryGap: false,
          axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
          axisTick: { show: false },
          axisLabel: {
            color: CHART_THEME.textMuted,
            fontSize: 10,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: string) => v.slice(5),
          },
        },
        yAxis: {
          type: 'value',
          splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
          axisLabel: {
            color: CHART_THEME.textMuted,
            fontSize: 10,
            fontFamily: CHART_THEME.monoFont,
            formatter: (v: number) => `${v.toFixed(1)}×`,
          },
        },
        series: [
          {
            name: isRu ? 'Vol Ratio 30д (σ_LIT / σ_HYPE)' : '30d Vol Ratio (σ_LIT / σ_HYPE)',
            type: 'line',
            data: analysis.rollingSeries.map((r) => r.rolling30dVolRatio),
            showSymbol: false,
            smooth: 0.2,
            lineStyle: { width: 2, color: CHART_THEME.accent },
            itemStyle: { color: CHART_THEME.accent },
          },
          {
            name: isRu ? 'OLS Бета 30д (LIT к HYPE)' : '30d OLS Beta (LIT vs HYPE)',
            type: 'line',
            data: analysis.rollingSeries.map((r) => r.rolling30dBeta),
            showSymbol: false,
            smooth: 0.2,
            lineStyle: { width: 2, color: CHART_THEME.positive },
            itemStyle: { color: CHART_THEME.positive },
          },
          {
            name: isRu ? 'Корреляция 30д (r)' : '30d Return Corr (r)',
            type: 'line',
            data: analysis.rollingSeries.map((r) => r.rolling30dCorr),
            showSymbol: false,
            smooth: 0.2,
            lineStyle: { width: 1.5, color: CHART_THEME.warning, type: 'dashed' },
            itemStyle: { color: CHART_THEME.warning },
            markLine: {
              symbol: ['none', 'none'],
              silent: true,
              data: [
                {
                  yAxis: 1,
                  lineStyle: { color: 'rgba(255,255,255,0.16)', type: 'dashed' },
                  label: { show: false },
                },
              ],
            },
          },
        ],
      };
    }

    return {
      backgroundColor: 'transparent',
      animationDuration: 240,
      grid: { left: 50, right: 18, top: 34, bottom: 26 },
      tooltip: {
        ...BASE_TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: 'rgba(255,255,255,0.2)' } },
        valueFormatter: (v: unknown) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(1)}%`,
      },
      legend: {
        top: 0,
        right: 4,
        itemWidth: 10,
        itemHeight: 3,
        textStyle: { color: CHART_THEME.textSecondary, fontSize: 10 },
      },
      xAxis: {
        type: 'category',
        data: dates,
        boundaryGap: false,
        axisLine: { lineStyle: { color: CHART_THEME.axisLine } },
        axisTick: { show: false },
        axisLabel: {
          color: CHART_THEME.textMuted,
          fontSize: 10,
          fontFamily: CHART_THEME.monoFont,
          formatter: (v: string) => v.slice(5),
        },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: CHART_THEME.gridLine } },
        axisLabel: {
          color: CHART_THEME.textMuted,
          fontSize: 10,
          fontFamily: CHART_THEME.monoFont,
          formatter: (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(0)}%`,
        },
      },
      series: [
        {
          name: isRu
            ? `Выбранная пара (${analysis.activeHedgeRatio.toFixed(2)}×)`
            : `Selected Pair (${analysis.activeHedgeRatio.toFixed(2)}×)`,
          type: 'line',
          data: analysis.rollingSeries.map((r) => r.selectedPairRoiPct),
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 2.3, color: CHART_THEME.accent },
          itemStyle: { color: CHART_THEME.accent },
          markLine: {
            symbol: ['none', 'none'],
            silent: true,
            data: [
              {
                yAxis: 0,
                lineStyle: { color: 'rgba(255,255,255,0.16)', type: 'dashed' },
                label: { show: false },
              },
            ],
          },
        },
        {
          name: isRu ? 'Пара 1:1 (Доллары)' : '1:1 Dollar-Neutral',
          type: 'line',
          data: analysis.rollingSeries.map((r) => r.dollarNeutralRoiPct),
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 1.7, color: '#FAFAFA', type: 'dashed' },
          itemStyle: { color: '#FAFAFA' },
        },
        {
          name: isRu ? 'Голый Long LIT' : 'Unhedged Long LIT',
          type: 'line',
          data: analysis.rollingSeries.map((r) => r.unhedgedLitRoiPct),
          showSymbol: false,
          smooth: 0.15,
          lineStyle: { width: 1.4, color: '#71717A', type: 'dotted' },
          itemStyle: { color: '#71717A' },
        },
      ],
    };
  }, [analysis.rollingSeries, analysis.activeHedgeRatio, chartView, isRu]);

  const stressTitles: Record<string, { en: string; ru: string }> = {
    crash_beta: {
      en: 'Market Crash (Downside-β)',
      ru: 'Пролив рынка (по Даунсайд-β)',
    },
    lit_rerate: {
      en: 'LIT Re-Rate (+50% / HYPE flat)',
      ru: 'Ререйтинг LIT (+50% / HYPE 0%)',
    },
    hype_squeeze: {
      en: 'HYPE Squeeze (+40% / LIT +10%)',
      ru: 'Сквиз HYPE (+40% / LIT +10%)',
    },
    flat_carry: {
      en: 'Sideways 90d (Pure Funding Carry)',
      ru: 'Боковик 90д (Чистый фандинг)',
    },
  };

  return (
    <Surface className="space-y-5">
      {/* Header + Lookback Window Selector */}
      <div className="flex flex-col justify-between gap-3 xl:flex-row xl:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-[#FAFAFA]">
              {isRu
                ? 'Бета-калькулятор парной позиции: Long LIT / Short HYPE'
                : 'Beta-Neutral & Vol-Parity Pair Calculator: Long LIT / Short HYPE'}
            </h2>
            <span className="rounded-md border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-2 py-0.5 font-mono-num text-[10px] font-medium text-[#93C5FD]">
              {isRu ? `Реальная история ${analysis.daysUsed}д` : `Empirical ${analysis.daysUsed}d Returns`}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#71717A]">
            {isRu
              ? 'Считает точные размеры ног (в $ и монетах), фандинг-кэрри и стресс-тест по реальной волатильности и бете LIT к HYPE.'
              : 'Computes exact leg sizing ($ & tokens), dual-leg funding carry, and stress scenarios from empirical LIT/HYPE volatility and beta.'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="text-[11px] text-[#71717A]">
            {isRu ? 'Окно расчёта β:' : 'β Lookback:'}
          </span>
          <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#0A0A0B] p-0.5 font-mono-num text-[11px]">
            {(['30d', '60d', '90d', '180d', 'all'] as const).map((lb) => (
              <button
                key={lb}
                type="button"
                onClick={() => setLookback(lb)}
                className={`rounded-md px-2.5 py-1 uppercase transition-colors ${
                  lookback === lb
                    ? 'bg-white/[0.10] font-medium text-[#FAFAFA]'
                    : 'text-[#71717A] hover:text-[#D4D4D8]'
                }`}
              >
                {lb === 'all' ? 'YTD' : lb}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4 Empirical Risk Diagnostics Cards */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-3.5">
          <div className="flex items-center justify-between text-[11px] text-[#8E8E98]">
            <span>{isRu ? 'Отношение волатильности' : 'Volatility Ratio (σ_LIT / σ_HYPE)'}</span>
            <InfoTooltip
              content={
                isRu
                  ? 'Во сколько раз дневная волатильность LIT выше HYPE. Для равного $ риска на обе ноги шорт HYPE должен быть во столько же раз больше лонга LIT.'
                  : 'How many times more volatile LIT is than HYPE per dollar. Equal-risk (vol-parity) sizing shorts this multiple of HYPE per $1 LIT.'
              }
            />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono-num">
            <span className="text-xl font-semibold text-[#3B82F6]">
              {analysis.volRatio.toFixed(2)}×
            </span>
            <span className="text-[11px] text-[#71717A]">
              {analysis.annVolLitPct.toFixed(0)}% vs {analysis.annVolHypePct.toFixed(0)}%
            </span>
          </div>
          <div className="mt-1 text-[10px] text-[#63636E]">
            {isRu ? 'LIT в 1.5–1.6× волатильнее на доллар' : 'LIT moves ~1.5–1.6× harder per $1'}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-3.5">
          <div className="flex items-center justify-between text-[11px] text-[#8E8E98]">
            <span>{isRu ? 'Даунсайд-бета (HYPE < 0)' : 'Downside Beta (HYPE < 0)'}</span>
            <InfoTooltip
              content={
                isRu
                  ? 'Бета LIT к HYPE, посчитанная только по дням падения HYPE. Показывает реальную чувствительность LIT на проливах рынка.'
                  : 'OLS beta restricted to red HYPE days. Measures actual crash-day sensitivity when correlations spike.'
              }
            />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono-num">
            <span className="text-xl font-semibold text-[#FCD34D]">
              {analysis.downsideBeta.toFixed(2)}×
            </span>
            <span className="text-[11px] text-[#71717A]">
              OLS β {analysis.olsBeta.toFixed(2)}×
            </span>
          </div>
          <div className="mt-1 text-[10px] text-[#63636E]">
            {isRu ? 'На проливах бета выше обычной' : 'Crash-day sensitivity vs full-window β'}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-3.5">
          <div className="flex items-center justify-between text-[11px] text-[#8E8E98]">
            <span>{isRu ? 'Корреляция доходностей (r / R²)' : 'Return Correlation (r / R²)'}</span>
            <InfoTooltip
              content={
                isRu
                  ? 'R² показывает долю риска LIT, которую реально гасит шорт HYPE. Остальной % — собственный (идиосинкратический) риск LIT.'
                  : 'R² is the fraction of LIT variance explained by HYPE. The remainder is pure idiosyncratic LIT risk that HYPE cannot hedge.'
              }
            />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono-num">
            <span className="text-xl font-semibold text-[#FAFAFA]">
              {analysis.returnCorr >= 0 ? '+' : ''}
              {analysis.returnCorr.toFixed(2)}
            </span>
            <span className="text-[11px] text-[#71717A]">R² {analysis.rSquaredPct.toFixed(0)}%</span>
          </div>
          <div className="mt-1 text-[10px] text-[#FCD34D]">
            {isRu
              ? `${analysis.idiosyncraticRiskPct.toFixed(0)}% риска LIT — свой (не хеджируется HYPE)`
              : `${analysis.idiosyncraticRiskPct.toFixed(0)}% idiosyncratic risk unhedged by HYPE`}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-3.5">
          <div className="flex items-center justify-between text-[11px] text-[#8E8E98]">
            <span>{isRu ? 'Отношение LIT / HYPE (Z-score)' : 'LIT / HYPE Price Ratio (Z-score)'}</span>
            <InfoTooltip
              content={
                isRu
                  ? 'Отклонение текущего соотношения цены LIT/HYPE от среднего за выбранное окно в стандартных отклонениях (Z < -1 = LIT исторически дёшев к HYPE).'
                  : 'Standard deviations of the current LIT/HYPE price ratio from its window mean (negative Z = LIT cheap vs HYPE).'
              }
            />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2 font-mono-num">
            <span className="text-xl font-semibold text-[#34D399]">
              {analysis.currentRatio.toFixed(4)}
            </span>
            <span
              className={`text-[11px] font-medium ${
                analysis.ratioZScore <= -0.5
                  ? 'text-[#34D399]'
                  : analysis.ratioZScore >= 0.8
                    ? 'text-[#F87171]'
                    : 'text-[#A1A1AA]'
              }`}
            >
              Z {analysis.ratioZScore >= 0 ? '+' : ''}
              {analysis.ratioZScore.toFixed(2)}σ
            </span>
          </div>
          <div className="mt-1 text-[10px] text-[#63636E]">
            {isRu
              ? `Среднее за окно: ${analysis.ratioMean.toFixed(4)}`
              : `Window mean: ${analysis.ratioMean.toFixed(4)}`}
          </div>
        </div>
      </div>

      {/* Main 12-Col Controls + Live Execution Ticket */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left 5 Cols: Margin, Leverage, Sizing Regime & Funding Stress */}
        <div className="space-y-4 rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-4 xl:col-span-5">
          {/* Margin Capital */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="pair-margin-input" className="text-[#A1A1AA]">
                {isRu ? 'Суммарная маржа на пару (USDC)' : 'Total Margin Allocated (USDC)'}
              </label>
              <span className="font-mono-num text-[11px] text-[#71717A]">
                Gross: <strong className="text-[#FAFAFA]">{fmtUsd(analysis.grossNotionalUsd, 0)}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="pair-margin-input"
                type="number"
                min={500}
                step={500}
                value={totalMarginUsd}
                onChange={(e) => setTotalMarginUsd(Math.max(500, Number(e.target.value) || 500))}
                className="w-full rounded-lg border border-white/[0.10] bg-[#111113] px-3 py-1.5 font-mono-num text-sm font-semibold text-[#FAFAFA] outline-none focus:border-[#3B82F6]"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[5_000, 10_000, 25_000, 50_000, 100_000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setTotalMarginUsd(amt)}
                  className={`rounded-md border px-2 py-0.5 font-mono-num text-[10px] transition-colors ${
                    totalMarginUsd === amt
                      ? 'border-white/[0.22] bg-white/[0.10] text-[#FAFAFA]'
                      : 'border-white/[0.07] text-[#71717A] hover:text-[#D4D4D8]'
                  }`}
                >
                  ${amt / 1000}k
                </button>
              ))}
            </div>
          </div>

          {/* Gross Leverage */}
          <div className="space-y-2 border-t border-white/[0.06] pt-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A1A1AA]">
                {isRu ? 'Плечо на каждую ногу (Gross Leverage)' : 'Gross Leverage (Per-Leg)'}
              </span>
              <span className="font-mono-num font-semibold text-[#FAFAFA]">
                {grossLeverage.toFixed(1)}×
              </span>
            </div>
            <Slider
              value={grossLeverage}
              min={1}
              max={5}
              step={0.5}
              onValueChange={setGrossLeverage}
              accent="blue"
            />
            <div className="flex justify-between font-mono-num text-[10px] text-[#63636E]">
              <span>1.0× (No Liq Long)</span>
              <span>2.0× (Safe)</span>
              <span>3.0×</span>
              <span>5.0× (High Risk)</span>
            </div>
          </div>

          {/* Sizing Regime Selector */}
          <div className="space-y-2 border-t border-white/[0.06] pt-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A1A1AA]">
                {isRu ? 'Метод взвешивания ног' : 'Leg Weighting Regime'}
              </span>
              <span className="font-mono-num text-[11px] font-semibold text-[#93C5FD]">
                {analysis.activeHedgeRatio.toFixed(2)}× HYPE / $1 LIT
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {(['vol_parity', 'downside_beta', 'ols_beta', 'dollar_neutral', 'custom'] as const).map(
                (m) => {
                  const active = sizingMode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSizingMode(m)}
                      className={`rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors ${
                        active
                          ? 'border-[#3B82F6]/50 bg-[#3B82F6]/15 font-medium text-[#FAFAFA]'
                          : 'border-white/[0.07] bg-[#111113] text-[#8E8E98] hover:border-white/[0.15] hover:text-[#FAFAFA]'
                      }`}
                    >
                      {isRu ? modeLabels[m].ru : modeLabels[m].en}
                    </button>
                  );
                }
              )}
            </div>
            <p className="text-[10px] text-[#63636E]">
              {isRu ? modeLabels[sizingMode].hintRu : modeLabels[sizingMode].hintEn}
            </p>

            {sizingMode === 'custom' && (
              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between font-mono-num text-[10px] text-[#8E8E98]">
                  <span>{isRu ? 'Коэффициент шорта HYPE' : 'Custom Short HYPE Ratio'}</span>
                  <span className="text-[#FAFAFA]">{customHedgeRatio.toFixed(2)}×</span>
                </div>
                <Slider
                  value={customHedgeRatio}
                  min={0.3}
                  max={2.5}
                  step={0.05}
                  onValueChange={setCustomHedgeRatio}
                  accent="blue"
                />
              </div>
            )}
          </div>

          {/* Dual-Leg Funding Carry Inputs */}
          <div className="space-y-2.5 border-t border-white/[0.06] pt-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A1A1AA]">
                {isRu ? 'Ставки фандинга (%/год) · Кэрри пары' : 'Perp Funding Rates (%/yr) · Carry'}
              </span>
              <div className="flex items-center gap-2.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    userEditedFundingRef.current = false;
                    setLitFundingAprPct(Number(defaultLitFundingAprPct.toFixed(2)));
                    setHypeFundingAprPct(Number(defaultHypeFundingAprPct.toFixed(2)));
                  }}
                  className="text-[#93C5FD] underline-offset-2 hover:underline"
                >
                  Live
                </button>
                <button
                  type="button"
                  onClick={() => {
                    userEditedFundingRef.current = true;
                    setLitFundingAprPct(0);
                    setHypeFundingAprPct(0);
                  }}
                  className="text-[#71717A] underline-offset-2 hover:text-[#FAFAFA] hover:underline"
                >
                  {isRu ? 'Обнулить (0%)' : 'Zero out (0%)'}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[10px] text-[#71717A]">
                  LIT Funding (neg = Long earns)
                </label>
                <input
                  type="number"
                  step={1}
                  value={litFundingAprPct}
                  onChange={(e) => {
                    userEditedFundingRef.current = true;
                    setLitFundingAprPct(Number(e.target.value) || 0);
                  }}
                  className="w-full rounded-lg border border-white/[0.09] bg-[#111113] px-2.5 py-1 font-mono-num text-xs text-[#FAFAFA] outline-none focus:border-[#3B82F6]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] text-[#71717A]">
                  HYPE Funding (pos = Short earns)
                </label>
                <input
                  type="number"
                  step={1}
                  value={hypeFundingAprPct}
                  onChange={(e) => {
                    userEditedFundingRef.current = true;
                    setHypeFundingAprPct(Number(e.target.value) || 0);
                  }}
                  className="w-full rounded-lg border border-white/[0.09] bg-[#111113] px-2.5 py-1 font-mono-num text-xs text-[#FAFAFA] outline-none focus:border-[#3B82F6]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right 7 Cols: Exact Execution Ticket + 4-Mode Comparison Table */}
        <div className="space-y-4 xl:col-span-7">
          {/* Two Leg Execution Cards */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {/* LONG LIT LEG */}
            <div className="rounded-xl border border-[#34D399]/25 bg-[#34D399]/[0.04] p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#34D399]">
                  <span className="h-2 w-2 rounded-full bg-[#34D399]" />
                  LONG LIT
                </span>
                <span className="font-mono-num text-[11px] text-[#A1A1AA]">
                  {((analysis.longLitUsd / analysis.grossNotionalUsd) * 100).toFixed(1)}% gross
                </span>
              </div>

              <div className="mt-2 font-mono-num text-2xl font-semibold text-[#FAFAFA]">
                <NumberFlow
                  locales="en-US"
                  value={analysis.longLitUsd}
                  format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }}
                />
              </div>
              <div className="mt-0.5 font-mono-num text-xs text-[#93C5FD]">
                {fmtNum(analysis.longLitQty, 1)} LIT @ {fmtPrice(analysis.litPrice, 3)}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/[0.08] pt-2.5 font-mono-num text-[11px]">
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">
                    {isRu ? 'Маржа' : 'Margin'}
                  </div>
                  <div className="text-[#E4E4E7]">{fmtUsd(analysis.longMarginUsd, 0)}</div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">
                    {isRu ? 'Ликв. (isol)' : 'Est. Liq'}
                  </div>
                  <div className="text-[#F87171]">
                    {analysis.longLitLiqPrice ? fmtPrice(analysis.longLitLiqPrice, 2) : 'None (1×)'}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">
                    {isRu ? 'Кэрри/год' : 'Carry/yr'}
                  </div>
                  <div
                    className={
                      analysis.litCarryUsdYr >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                    }
                  >
                    {analysis.litCarryUsdYr >= 0 ? '+' : ''}
                    {fmtUsd(analysis.litCarryUsdYr, 0)}
                  </div>
                </div>
              </div>
            </div>

            {/* SHORT HYPE LEG */}
            <div className="rounded-xl border border-[#F87171]/25 bg-[#F87171]/[0.04] p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F87171]">
                  <span className="h-2 w-2 rounded-full bg-[#F87171]" />
                  SHORT HYPE
                </span>
                <span className="font-mono-num text-[11px] text-[#A1A1AA]">
                  {((analysis.shortHypeUsd / analysis.grossNotionalUsd) * 100).toFixed(1)}% gross
                </span>
              </div>

              <div className="mt-2 font-mono-num text-2xl font-semibold text-[#FAFAFA]">
                <NumberFlow
                  locales="en-US"
                  value={analysis.shortHypeUsd}
                  format={{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }}
                />
              </div>
              <div className="mt-0.5 font-mono-num text-xs text-[#D4D4D8]">
                {fmtNum(analysis.shortHypeQty, 2)} HYPE @ {fmtPrice(analysis.hypePrice, 2)}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/[0.08] pt-2.5 font-mono-num text-[11px]">
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">
                    {isRu ? 'Маржа' : 'Margin'}
                  </div>
                  <div className="text-[#E4E4E7]">{fmtUsd(analysis.shortMarginUsd, 0)}</div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">
                    {isRu ? 'Ликв. (isol)' : 'Est. Liq'}
                  </div>
                  <div className="text-[#F87171]">{fmtPrice(analysis.shortHypeLiqPrice, 2)}</div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-[#71717A]">
                    {isRu ? 'Кэрри/год' : 'Carry/yr'}
                  </div>
                  <div
                    className={
                      analysis.hypeCarryUsdYr >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                    }
                  >
                    {analysis.hypeCarryUsdYr >= 0 ? '+' : ''}
                    {fmtUsd(analysis.hypeCarryUsdYr, 0)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Net Portfolio Summary Strip */}
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-3 font-mono-num text-xs sm:grid-cols-4">
            <div>
              <div className="font-sans text-[10px] text-[#71717A]">
                {isRu ? 'Чистая экспозиция' : 'Net Exposure'}
              </div>
              <div className="mt-0.5 font-semibold text-[#FAFAFA]">
                {analysis.netExposureUsd >= 0 ? '+' : ''}
                {fmtUsd(analysis.netExposureUsd, 0)}{' '}
                <span className="text-[10px] font-normal text-[#8E8E98]">
                  ({fmtPct(analysis.netExposurePctOfGross, 0, true)})
                </span>
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-[#71717A]">
                {isRu ? 'Итого фандинг-кэрри' : 'Net Funding Carry'}
              </div>
              <div
                className={`mt-0.5 font-semibold ${
                  analysis.netCarryUsdYr >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                }`}
              >
                {fmtPct(analysis.netCarryAprOnMarginPct, 1, true)}/yr{' '}
                <span className="text-[10px] font-normal text-[#8E8E98]">
                  ({analysis.netCarryDailyUsd >= 0 ? '+' : ''}
                  {fmtUsd(analysis.netCarryDailyUsd, 1)}/d)
                </span>
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-[#71717A]">
                {isRu ? 'Вола пары (на маржу)' : 'Pair Vol (on Margin)'}
              </div>
              <div className="mt-0.5 font-semibold text-[#FAFAFA]">
                {analysis.spreadAnnVolPct.toFixed(0)}%/yr
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-[#71717A]">
                {isRu ? 'Дневной 95% VaR' : '1-Day 95% VaR'}
              </div>
              <div className="mt-0.5 font-semibold text-[#FCD34D]">
                ±{fmtUsd(analysis.dailyVar95Usd, 0)}
              </div>
            </div>
          </div>

          {/* 4-Regime Comparison Table (Click any row to apply!) */}
          <div className="overflow-x-auto rounded-xl border border-white/[0.06] bg-[#0A0A0B]/70">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-[10px] text-[#63636E]">
                  <th className="py-2 pr-2 pl-3 font-medium">
                    {isRu ? 'Режим (клик для выбора)' : 'Regime (click to select)'}
                  </th>
                  <th className="px-2 py-2 text-right font-medium">Ratio</th>
                  <th className="px-2 py-2 text-right font-medium text-[#34D399]">Long LIT</th>
                  <th className="px-2 py-2 text-right font-medium text-[#F87171]">Short HYPE</th>
                  <th className="px-2 py-2 text-right font-medium">Carry APR</th>
                  <th className="py-2 pr-3 pl-2 text-right font-medium">
                    {isRu ? `Бэктест ${analysis.daysUsed}д (MaxDD)` : `${analysis.daysUsed}d Price ROI (DD)`}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] font-mono-num text-[11px]">
                {analysis.modeComparison.map((row) => {
                  const selected = sizingMode === row.mode;
                  return (
                    <tr
                      key={row.mode}
                      onClick={() => setSizingMode(row.mode)}
                      className={`cursor-pointer transition-colors ${
                        selected ? 'bg-[#3B82F6]/12' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <td className="py-2 pr-2 pl-3 font-sans">
                        <span className={selected ? 'font-semibold text-[#FAFAFA]' : 'text-[#A1A1AA]'}>
                          {isRu ? modeLabels[row.mode].ru : modeLabels[row.mode].en}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right text-[#93C5FD]">
                        {row.hedgeRatio.toFixed(2)}×
                      </td>
                      <td className="px-2 py-2 text-right text-[#E4E4E7]">
                        {fmtUsd(row.longLitUsd, 0)}
                      </td>
                      <td className="px-2 py-2 text-right text-[#E4E4E7]">
                        {fmtUsd(row.shortHypeUsd, 0)}
                      </td>
                      <td
                        className={`px-2 py-2 text-right font-medium ${
                          row.netCarryAprOnMarginPct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                        }`}
                      >
                        {fmtPct(row.netCarryAprOnMarginPct, 1, true)}
                      </td>
                      <td className="py-2 pr-3 pl-2 text-right">
                        <span
                          className={
                            row.windowBacktestRoiPct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                          }
                        >
                          {fmtPct(row.windowBacktestRoiPct, 1, true)}
                        </span>{' '}
                        <span className="text-[10px] text-[#71717A]">
                          ({row.windowMaxDdPct.toFixed(0)}%)
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Bottom Row: Rolling Beta / Pair Backtest Chart + 4 Stress Scenarios */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-4 xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-[#FAFAFA]">
                {chartView === 'rolling'
                  ? isRu
                    ? 'Скользящая 30д Бета, Vol Ratio и корреляция (LIT к HYPE)'
                    : 'Rolling 30d Beta, Vol Ratio & Return Correlation (LIT vs HYPE)'
                  : isRu
                    ? `Бэктест пары за окно (${analysis.daysUsed}д, только цена без фандинга)`
                    : `Pair Backtest over Window (${analysis.daysUsed}d Price PnL ex-Funding)`}
              </h3>
            </div>
            <div className="w-60">
              <SegmentedControl
                value={chartView}
                onChange={setChartView}
                options={[
                  { value: 'rolling', label: isRu ? 'Бета 30д' : 'Rolling β' },
                  { value: 'backtest', label: isRu ? 'Бэктест PnL' : 'Backtest PnL' },
                ]}
              />
            </div>
          </div>
          <EChart option={chartOption} height={240} />
        </div>

        {/* 4 Stress Scenarios */}
        <div className="space-y-3 rounded-xl border border-white/[0.07] bg-[#0A0A0B] p-4 xl:col-span-5">
          <div>
            <h3 className="text-xs font-semibold text-[#FAFAFA]">
              {isRu
                ? 'Стресс-тест выбранной позиции (с учётом фандинга)'
                : 'Stress-Test Matrix (Active Position incl. Carry)'}
            </h3>
            <p className="mt-0.5 text-[11px] text-[#71717A]">
              {isRu
                ? `На маржу ${fmtUsd(totalMarginUsd, 0)} (${grossLeverage.toFixed(1)}×) при соотношении ${analysis.activeHedgeRatio.toFixed(2)}×.`
                : `On ${fmtUsd(totalMarginUsd, 0)} margin (${grossLeverage.toFixed(1)}×) at ${analysis.activeHedgeRatio.toFixed(2)}× hedge ratio.`}
            </p>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {analysis.stressScenarios.map((sc) => {
              const title = stressTitles[sc.id] ?? { en: sc.id, ru: sc.id };
              const pos = sc.totalPnlUsd >= 0;
              return (
                <div key={sc.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-[#E4E4E7]">
                      {isRu ? title.ru : title.en}
                    </span>
                    <span
                      className={`font-mono-num font-semibold ${
                        pos ? 'text-[#34D399]' : 'text-[#F87171]'
                      }`}
                    >
                      {pos ? '+' : ''}
                      {fmtUsd(sc.totalPnlUsd, 0)} ({fmtPct(sc.roiOnMarginPct, 1, true)})
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono-num text-[10px] text-[#71717A]">
                    <span>
                      LIT {fmtPct(sc.litMovePct, 0, true)}:{' '}
                      <strong className={sc.longLegPnlUsd >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'}>
                        {sc.longLegPnlUsd >= 0 ? '+' : ''}
                        {fmtUsd(sc.longLegPnlUsd, 0)}
                      </strong>
                    </span>
                    <span>
                      HYPE {fmtPct(sc.hypeMovePct, 0, true)}:{' '}
                      <strong className={sc.shortLegPnlUsd >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'}>
                        {sc.shortLegPnlUsd >= 0 ? '+' : ''}
                        {fmtUsd(sc.shortLegPnlUsd, 0)}
                      </strong>
                    </span>
                    <span>
                      Carry ({sc.days}d):{' '}
                      <strong className={sc.fundingPnlUsd >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'}>
                        {sc.fundingPnlUsd >= 0 ? '+' : ''}
                        {fmtUsd(sc.fundingPnlUsd, 0)}
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Surface>
  );
};
