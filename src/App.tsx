import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  Download,
  ExternalLink,
  Flame,
  Grid3X3,
  LineChart as LineChartIcon,
  RefreshCw,
  Share2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_LIGHTER_SNAPSHOT,
  DEFAULT_SIMULATION_PARAMS,
  LLP_POOL_URL,
  SCENARIO_PRESETS,
  calculateSimulation,
} from './engine';
import type { LighterLiveSnapshot, SimulationParams } from './engine';
import { fetchLiveLighterSnapshot } from './services/lighterApi';
import { TRANSLATIONS } from './i18n/translations';
import type { Lang } from './i18n/translations';
import {
  decodeParamsFromSearch,
  downloadTextFile,
  encodeParamsToSearch,
  fmtCompactUsd,
  fmtPct,
  fmtPrice,
} from './utils/format';
import { SidebarControls } from './components/SidebarControls';
import { KpiStrip } from './components/KpiStrip';
import { OverviewTab } from './components/OverviewTab';
import { StressTab } from './components/StressTab';
import { LiquidationTab } from './components/LiquidationTab';
import { HeatmapsTab } from './components/HeatmapsTab';
import { MonteCarloTab } from './components/MonteCarloTab';

type TabId = 'overview' | 'stress' | 'liquidation' | 'heatmaps' | 'montecarlo';

function detectInitialLang(): Lang {
  if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('ru')) {
    return 'ru';
  }
  return 'en';
}

export function App() {
  const [lang, setLang] = useState<Lang>(detectInitialLang);
  const [snapshot, setSnapshot] = useState<LighterLiveSnapshot>(DEFAULT_LIGHTER_SNAPSHOT);
  const [params, setParams] = useState<SimulationParams>(() =>
    decodeParamsFromSearch(
      typeof window !== 'undefined' ? window.location.search : '',
      DEFAULT_SIMULATION_PARAMS
    )
  );
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const t = TRANSLATIONS[lang];
  const result = useMemo(() => calculateSimulation(params), [params]);

  const updateParams = (patch: Partial<SimulationParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  };

  const handleSyncLive = async () => {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const { snapshot: fresh, warnings } = await fetchLiveLighterSnapshot();
      setSnapshot(fresh);
      setParams((prev) => ({
        ...prev,
        llpAprPct: Number(fresh.llpAprPct.toFixed(2)),
        litPrice: Number(fresh.litPrice.toFixed(4)),
        fundingAprPct: Number(fresh.litFundingAprPct.toFixed(2)),
        imrPct: fresh.litImrPct,
        mmrPct: fresh.litMmrPct,
        cmrPct: fresh.litCmrPct,
        tradingFeePct: fresh.litTakerFeePct,
      }));
      if (warnings.length > 0) {
        setSyncNotice(warnings[0]);
      }
    } catch {
      setSyncNotice('Lighter API unreachable from browser (CORS/network); using verified snapshot.');
    } finally {
      setSyncing(false);
    }
  };

  const handleShareUrl = async () => {
    const query = encodeParamsToSearch(params);
    const fullUrl = `${window.location.origin}${window.location.pathname}${query}`;
    window.history.replaceState(null, '', query);
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback: URL bar is already updated
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  const handleExportJson = () => {
    downloadTextFile(
      'lighter-llp-simulation.json',
      JSON.stringify({ snapshot, result }, null, 2),
      'application/json'
    );
  };

  const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: t.tabOverview, icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'stress', label: t.tabStress, icon: <LineChartIcon className="h-4 w-4" /> },
    { id: 'liquidation', label: t.tabLiquidation, icon: <ShieldAlert className="h-4 w-4" /> },
    { id: 'heatmaps', label: t.tabHeatmaps, icon: <Grid3X3 className="h-4 w-4" /> },
    { id: 'montecarlo', label: t.tabMonteCarlo, icon: <Flame className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#070a0f] text-slate-100">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#070a0f]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">{t.appTitle}</h1>
                <span
                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold font-mono-num ${
                    snapshot.source === 'live'
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                  }`}
                >
                  {snapshot.source === 'live' ? t.liveBadge : t.snapshotBadge}
                </span>
              </div>
              <p className="text-xs text-slate-400">{t.appSubtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSyncLive}
              disabled={syncing}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? t.syncing : t.syncLive}
            </button>

            <button
              type="button"
              onClick={handleShareUrl}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d121a] px-2.5 py-1.5 text-xs text-slate-200 transition hover:border-slate-600"
            >
              {copiedUrl ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Share2 className="h-3.5 w-3.5 text-slate-400" />
              )}
              {copiedUrl ? t.copiedUrl : t.shareScenario}
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d121a] px-2.5 py-1.5 text-xs text-slate-200 transition hover:border-slate-600"
            >
              <Download className="h-3.5 w-3.5 text-slate-400" />
              {t.exportJson}
            </button>

            <a
              href={LLP_POOL_URL}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d121a] px-2.5 py-1.5 text-xs text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-300"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t.poolLink}
            </a>

            <div className="flex rounded-lg border border-slate-700 bg-[#0d121a] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setLang('ru')}
                className={`rounded-md px-2 py-1 transition ${
                  lang === 'ru' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                RU
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-md px-2 py-1 transition ${
                  lang === 'en' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </div>

        {/* Live Protocol Ticker Bar */}
        <div className="border-t border-slate-800/70 bg-[#0a0f17]">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-5 gap-y-1 px-4 py-1.5 text-[11px] font-mono-num text-slate-400">
            <span>
              {t.llpAprLabel}: <strong className="text-emerald-400">{fmtPct(snapshot.llpAprPct)}</strong>
            </span>
            <span>
              {t.tvlLabel}: <strong className="text-slate-200">{fmtCompactUsd(snapshot.llpTvlUsd)}</strong>
            </span>
            <span>
              {t.litPriceLabel}:{' '}
              <strong className="text-cyan-300">{fmtPrice(snapshot.litPrice, 4)}</strong>{' '}
              <span className={snapshot.litChange24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                ({fmtPct(snapshot.litChange24hPct, 2, true)})
              </span>
            </span>
            <span>
              {t.fundingLabel}:{' '}
              <strong className={snapshot.litFundingAprPct < 0 ? 'text-rose-400' : 'text-emerald-400'}>
                {fmtPct(snapshot.litFundingAprPct, 2, true)}/yr
              </strong>
            </span>
            <span>
              {t.stakingLabel}: <strong className="text-slate-200">{fmtPct(snapshot.litStakingAprPct, 1)}</strong>
            </span>
            <span>
              {t.ruleLabel}: <strong className="text-amber-300">{t.ruleValue}</strong>
            </span>
            <span>
              {t.lockupLabel}: <strong className="text-slate-200">{snapshot.litUnstakeLockupDays}{t.daysUnit}</strong>
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] px-4 py-5">
        {syncNotice && (
          <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {syncNotice}
          </div>
        )}

        {/* Quick Scenario Presets */}
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {SCENARIO_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => updateParams(preset.patch)}
              title={lang === 'ru' ? preset.descRu : preset.descEn}
              className="rounded-lg border border-slate-800 bg-[#0d121a] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-emerald-500/50 hover:bg-emerald-500/10 hover:text-emerald-200"
            >
              {lang === 'ru' ? preset.labelRu : preset.labelEn}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Sidebar Controls */}
          <div className="lg:col-span-4 xl:col-span-3">
            <SidebarControls
              params={params}
              result={result}
              snapshot={snapshot}
              lang={lang}
              onChange={updateParams}
            />
          </div>

          {/* Right Dashboard Workspace */}
          <div className="space-y-4 lg:col-span-8 xl:col-span-9">
            <KpiStrip result={result} lang={lang} />

            {/* Analytics Tab Switcher */}
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800/90 bg-[#0d121a] p-1.5">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition ${
                    activeTab === tab.id
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            {/* Active Tab Content */}
            <div>
              {activeTab === 'overview' && <OverviewTab result={result} lang={lang} />}
              {activeTab === 'stress' && <StressTab result={result} lang={lang} />}
              {activeTab === 'liquidation' && <LiquidationTab result={result} lang={lang} />}
              {activeTab === 'heatmaps' && <HeatmapsTab result={result} lang={lang} />}
              {activeTab === 'montecarlo' && <MonteCarloTab result={result} lang={lang} />}
            </div>
          </div>
        </div>
      </main>

      <footer className="mt-10 border-t border-slate-800/80 py-5 text-center text-xs text-slate-500">
        {lang === 'ru' ? (
          <>
            Опенсорс-симулятор (MIT) для пула Lighter LLP (
            <a
              href={LLP_POOL_URL}
              target="_blank"
              rel="noreferrer"
              className="text-slate-400 underline hover:text-emerald-400"
            >
              Пул #281474976710654
            </a>
            ). Не является финансовой рекомендацией — всегда проверяйте актуальные параметры на Lighter.
          </>
        ) : (
          <>
            Open-source MIT simulation tool for Lighter LLP (
            <a
              href={LLP_POOL_URL}
              target="_blank"
              rel="noreferrer"
              className="text-slate-400 underline hover:text-emerald-400"
            >
              Pool #281474976710654
            </a>
            ). Not financial advice — always verify live protocol parameters on Lighter before deploying capital.
          </>
        )}
      </footer>
    </div>
  );
}

export default App;
