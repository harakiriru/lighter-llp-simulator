import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Check, Download, RefreshCw, Share2 } from 'lucide-react';
import {
  DEFAULT_LIGHTER_SNAPSHOT,
  DEFAULT_SIMULATION_PARAMS,
  LLP_POOL_URL,
  SCENARIO_PRESETS,
  calculateSimulation,
} from './engine';
import type { LighterLiveSnapshot, SimulationParams } from './engine';
import { fetchLiveLighterSnapshot } from './services/lighterApi';
import { fetchLiveHlpSnapshot } from './services/hlpApi';
import {
  DEFAULT_FUNDAMENTALS_BUNDLE,
  fetchLiveFundamentalsBundle,
} from './services/fundamentalsApi';
import type { FundamentalsLiveBundle } from './services/fundamentalsApi';
import { DEFAULT_HLP_SNAPSHOT } from './data/hlpHistory';
import type { HlpSnapshotMeta } from './data/hlpHistory';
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
import { TooltipProvider } from './components/ui/primitives';
import { SidebarControls } from './components/SidebarControls';
import { KpiStrip } from './components/KpiStrip';
import { QuantMemoTab } from './components/QuantMemoTab';
import { HlpCompareTab } from './components/HlpCompareTab';
import { FundamentalsTab } from './components/FundamentalsTab';
import { OverviewTab } from './components/OverviewTab';
import { StressTab } from './components/StressTab';
import { LiquidationTab } from './components/LiquidationTab';
import { HeatmapsTab } from './components/HeatmapsTab';
import { MonteCarloTab } from './components/MonteCarloTab';

type TabId =
  | 'quant'
  | 'hlp'
  | 'fundamentals'
  | 'overview'
  | 'stress'
  | 'liquidation'
  | 'heatmaps'
  | 'montecarlo';

const TAB_ROUTES: Record<TabId, string> = {
  quant: '/quant-memo',
  hlp: '/llp-vs-hlp',
  fundamentals: '/lit-vs-hype',
  overview: '/sizing-payback',
  stress: '/price-pnl',
  liquidation: '/liquidation',
  heatmaps: '/heatmaps',
  montecarlo: '/monte-carlo',
};

const ROUTE_ALIASES: Record<string, TabId> = {
  '/': 'quant',
  '/quant': 'quant',
  '/quant-memo': 'quant',
  '/hlp': 'hlp',
  '/llp-vs-hlp': 'hlp',
  '/fundamentals': 'fundamentals',
  '/lit-vs-hype': 'fundamentals',
  '/overview': 'overview',
  '/sizing-payback': 'overview',
  '/payback': 'overview',
  '/stress': 'stress',
  '/price-pnl': 'stress',
  '/liquidation': 'liquidation',
  '/heatmaps': 'heatmaps',
  '/montecarlo': 'montecarlo',
  '/monte-carlo': 'montecarlo',
};

function parseTabFromPath(pathname: string): TabId {
  const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  return ROUTE_ALIASES[clean] ?? 'quant';
}

const LANG_STORAGE_KEY = 'llp_sim_lang';

export function App() {
  const [lang, setLangState] = useState<Lang>(() => {
    if (typeof window === 'undefined') return 'en';
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    return saved === 'ru' || saved === 'en' ? saved : 'en';
  });
  const setLang = (next: Lang) => {
    setLangState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    }
  };
  const [snapshot, setSnapshot] = useState<LighterLiveSnapshot>(DEFAULT_LIGHTER_SNAPSHOT);
  const [hlpSnapshot, setHlpSnapshot] = useState<HlpSnapshotMeta>(DEFAULT_HLP_SNAPSHOT);
  const [syncingHlp, setSyncingHlp] = useState(false);
  const [fundamentalsBundle, setFundamentalsBundle] = useState<FundamentalsLiveBundle>(
    DEFAULT_FUNDAMENTALS_BUNDLE
  );
  const [syncingFundamentals, setSyncingFundamentals] = useState(false);
  const [params, setParams] = useState<SimulationParams>(() =>
    decodeParamsFromSearch(
      typeof window !== 'undefined' ? window.location.search : '',
      DEFAULT_SIMULATION_PARAMS
    )
  );
  const [activePreset, setActivePreset] = useState<string | null>('live_2x');
  const [activeTab, setActiveTabState] = useState<TabId>(() =>
    typeof window !== 'undefined' ? parseTabFromPath(window.location.pathname) : 'quant'
  );
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const selectTab = (id: TabId) => {
    setActiveTabState(id);
    if (typeof window !== 'undefined') {
      const targetPath = TAB_ROUTES[id];
      const nextUrl = `${targetPath}${window.location.search}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, '', nextUrl);
      }
    }
  };

  // Keep active tab synced with browser Back / Forward navigation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      setActiveTabState(parseTabFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const t = TRANSLATIONS[lang];
  const result = useMemo(() => calculateSimulation(params), [params]);

  const updateParams = (patch: Partial<SimulationParams>) => {
    setActivePreset(null);
    setParams((prev) => ({ ...prev, ...patch }));
  };

  const applyPreset = (id: string, patch: Partial<SimulationParams>) => {
    setActivePreset(id);
    setParams((prev) => ({ ...prev, ...patch }));
  };

  const handleSyncLive = async () => {
    setSyncing(true);
    setSyncingFundamentals(true);
    setSyncNotice(null);
    try {
      const [lighterRes, fundRes] = await Promise.allSettled([
        fetchLiveLighterSnapshot(),
        fetchLiveFundamentalsBundle(),
      ]);

      const noticeList: string[] = [];
      if (lighterRes.status === 'fulfilled') {
        const { snapshot: fresh, warnings } = lighterRes.value;
        setSnapshot(fresh);
        setActivePreset(null);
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
        if (warnings.length > 0) noticeList.push(warnings[0]);
      } else {
        noticeList.push('Lighter API unreachable from browser; using verified snapshot.');
      }

      if (fundRes.status === 'fulfilled') {
        setFundamentalsBundle(fundRes.value.bundle);
        if (fundRes.value.warning) noticeList.push(fundRes.value.warning);
      }

      if (noticeList.length > 0) {
        setSyncNotice(noticeList.join(' · '));
      }
    } finally {
      setSyncing(false);
      setSyncingFundamentals(false);
    }
  };

  const handleSyncHlp = async () => {
    setSyncingHlp(true);
    setSyncNotice(null);
    try {
      const { snapshot: freshHlp, warning } = await fetchLiveHlpSnapshot();
      setHlpSnapshot(freshHlp);
      if (warning) setSyncNotice(warning);
    } finally {
      setSyncingHlp(false);
    }
  };

  const handleSyncFundamentals = async () => {
    setSyncingFundamentals(true);
    setSyncNotice(null);
    try {
      const { bundle, warning } = await fetchLiveFundamentalsBundle();
      setFundamentalsBundle(bundle);
      if (bundle.liveTick?.litPrice || bundle.liveTick?.litFundingAprPct !== undefined) {
        setSnapshot((prev) => ({
          ...prev,
          source: 'live',
          fetchedAtIso: bundle.fetchedAtIso,
          litPrice: bundle.liveTick?.litPrice ?? prev.litPrice,
          litFundingAprPct: bundle.liveTick?.litFundingAprPct ?? prev.litFundingAprPct,
        }));
      }
      if (warning) setSyncNotice(warning);
    } finally {
      setSyncingFundamentals(false);
    }
  };

  // Auto-sync live market feeds silently on initial load so prices/TVL/funding are always fresh
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [lighterRes, fundRes] = await Promise.allSettled([
          fetchLiveLighterSnapshot(),
          fetchLiveFundamentalsBundle(),
        ]);
        if (!active) return;
        if (lighterRes.status === 'fulfilled' && lighterRes.value.snapshot.source === 'live') {
          const fresh = lighterRes.value.snapshot;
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
        }
        if (fundRes.status === 'fulfilled' && fundRes.value.bundle.source === 'live') {
          setFundamentalsBundle(fundRes.value.bundle);
        }
      } catch {
        // Silent fallback to verified snapshot on mount
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleShareUrl = async () => {
    const query = encodeParamsToSearch(params);
    const tabPath = TAB_ROUTES[activeTab];
    const fullUrl = `${window.location.origin}${tabPath}${query}`;
    window.history.replaceState(null, '', `${tabPath}${query}`);
    try {
      await navigator.clipboard.writeText(fullUrl);
    } catch {
      // URL bar already updated
    }
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const handleExportJson = () => {
    downloadTextFile(
      'lighter-llp-simulation.json',
      JSON.stringify({ snapshot, result }, null, 2),
      'application/json'
    );
  };

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'quant', label: t.tabQuant },
    { id: 'hlp', label: t.tabHlp },
    { id: 'fundamentals', label: t.tabFundamentals },
    { id: 'overview', label: t.tabOverview },
    { id: 'stress', label: t.tabStress },
    { id: 'liquidation', label: t.tabLiquidation },
    { id: 'heatmaps', label: t.tabHeatmaps },
    { id: 'montecarlo', label: t.tabMonteCarlo },
  ];

  return (
    <TooltipProvider>
      <div className="min-h-screen bg-[#0A0A0B] text-[#FAFAFA]">
        {/* Minimal Morpho / Chaos Labs Top Bar */}
        <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#0A0A0B]/90 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-[1920px] items-center justify-between gap-4 px-5 xl:px-8">
            <div className="flex items-center gap-3">
              {/* Crisp Geometric Mark */}
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                className="shrink-0 text-[#FAFAFA]"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="7" height="18" rx="1.5" fill="currentColor" />
                <rect x="13" y="10" width="8" height="11" rx="1.5" fill="#3B82F6" />
                <rect x="13" y="3" width="8" height="4.5" rx="1.5" fill="currentColor" fillOpacity="0.35" />
              </svg>
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-semibold tracking-tight text-[#FAFAFA]">
                  Lighter LLP
                </span>
                <span className="hidden text-xs text-[#52525B] sm:inline">/</span>
                <span className="hidden text-xs text-[#8E8E98] sm:inline">
                  {lang === 'ru' ? 'Риск-симулятор' : 'Risk Simulator'}
                </span>
              </div>
              <span className="hidden items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#111113] px-2.5 py-0.5 text-[10px] font-mono-num text-[#A1A1AA] md:inline-flex">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    snapshot.source === 'live' ? 'bg-[#34D399]' : 'bg-[#3B82F6]'
                  }`}
                />
                {snapshot.source === 'live' ? t.liveBadge : t.snapshotBadge}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSyncLive}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141417] px-3 py-1.5 text-xs font-medium text-[#FAFAFA] transition-colors hover:border-white/[0.20] hover:bg-[#1A1A1E] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#8E8E98] ${syncing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{syncing ? t.syncing : t.syncLive}</span>
              </button>

              <button
                type="button"
                onClick={handleShareUrl}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-transparent px-2.5 py-1.5 text-xs text-[#A1A1AA] transition-colors hover:border-white/[0.15] hover:text-[#FAFAFA]"
              >
                {copiedUrl ? (
                  <Check className="h-3.5 w-3.5 text-[#34D399]" />
                ) : (
                  <Share2 className="h-3.5 w-3.5" />
                )}
                <span className="hidden md:inline">{copiedUrl ? t.copiedUrl : t.shareScenario}</span>
              </button>

              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-transparent px-2.5 py-1.5 text-xs text-[#A1A1AA] transition-colors hover:border-white/[0.15] hover:text-[#FAFAFA]"
                title={t.exportJson}
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">JSON</span>
              </button>

              <a
                href={LLP_POOL_URL}
                target="_blank"
                rel="noreferrer"
                className="hidden items-center gap-1 rounded-lg border border-white/[0.07] px-2.5 py-1.5 text-xs text-[#A1A1AA] transition-colors hover:border-white/[0.15] hover:text-[#FAFAFA] sm:inline-flex"
              >
                <span>LLP</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>

              <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#111113] p-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setLang('ru')}
                  className={`rounded-md px-2 py-0.5 transition-colors ${
                    lang === 'ru' ? 'bg-white/[0.10] text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#D4D4D8]'
                  }`}
                >
                  RU
                </button>
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`rounded-md px-2 py-0.5 transition-colors ${
                    lang === 'en' ? 'bg-white/[0.10] text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#D4D4D8]'
                  }`}
                >
                  EN
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Quiet Single-Line Protocol Context Strip */}
        <div className="border-b border-white/[0.05] bg-[#0D0D0F]">
          <div className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2 text-[11px] font-mono-num text-[#71717A] xl:px-8">
            <span>
              LLP <strong className="font-medium text-[#E4E4E7]">{fmtPct(snapshot.llpAprPct)}</strong>
            </span>
            <span className="text-white/[0.12]">·</span>
            <span>
              TVL <strong className="font-medium text-[#E4E4E7]">{fmtCompactUsd(snapshot.llpTvlUsd)}</strong>
            </span>
            <span className="text-white/[0.12]">·</span>
            <span>
              LIT <strong className="font-medium text-[#E4E4E7]">{fmtPrice(snapshot.litPrice, 4)}</strong>{' '}
              <span className={snapshot.litChange24hPct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'}>
                {fmtPct(snapshot.litChange24hPct, 2, true)}
              </span>
            </span>
            <span className="text-white/[0.12]">·</span>
            <span>
              {lang === 'ru' ? 'Фандинг' : 'Funding'}{' '}
              <strong
                className={`font-medium ${
                  snapshot.litFundingAprPct < 0 ? 'text-[#F87171]' : 'text-[#34D399]'
                }`}
              >
                {fmtPct(snapshot.litFundingAprPct, 1, true)}/yr
              </strong>
            </span>
            <span className="text-white/[0.12]">·</span>
            <span>10 USDC / 1 LIT</span>
            <span className="text-white/[0.12]">·</span>
            <span>
              {t.stakingLabel} {fmtPct(snapshot.litStakingAprPct, 1)} ({snapshot.litUnstakeLockupDays}
              {t.daysUnit} {lang === 'ru' ? 'анстейк' : 'lockup'})
            </span>
          </div>
        </div>

        {/* Workspace Navigation Rail (fixed full-width, zero layout jump across LLP & Macro modes) */}
        <div className="border-b border-white/[0.07] bg-[#0A0A0B]">
          <nav className="mx-auto flex max-w-[1920px] items-center gap-6 overflow-x-auto px-5 xl:px-8">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              const isMacro = tab.id === 'fundamentals';
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectTab(tab.id)}
                  className={`relative inline-flex items-center gap-1.5 whitespace-nowrap py-3 text-xs font-medium outline-none transition-colors focus-visible:text-[#FAFAFA] ${
                    active ? 'text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#D4D4D8]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {isMacro && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-mono-num uppercase tracking-wider ${
                        active
                          ? 'bg-[#3B82F6]/20 text-[#93C5FD]'
                          : 'bg-white/[0.05] text-[#71717A]'
                      }`}
                    >
                      {lang === 'ru' ? 'Макро' : 'Macro'}
                    </span>
                  )}
                  {active && (
                    <span className="absolute right-0 bottom-0 left-0 h-[1.5px] bg-[#FAFAFA]" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Main Editorial Workspace */}
        <main className="mx-auto max-w-[1920px] space-y-6 px-5 py-6 xl:px-8">
          {syncNotice && (
            <div className="rounded-lg border border-[#FBBF24]/25 bg-[#FBBF24]/[0.06] px-3.5 py-2 text-xs text-[#FCD34D]">
              {syncNotice}
            </div>
          )}

          {activeTab === 'fundamentals' ? (
            /* Full-Canvas Macro Research Mode (100% width, zero unrelated LLP sidebar/KPI chrome) */
            <FundamentalsTab
              bundle={fundamentalsBundle}
              syncing={syncingFundamentals}
              onSync={handleSyncFundamentals}
              defaultLitFundingAprPct={snapshot.litFundingAprPct}
              lang={lang}
            />
          ) : activeTab === 'overview' ? (
            /* Full-Canvas Sizing & Payback Mode (100% width, zero distracting Hedge sidebar/KPI ribbon) */
            <OverviewTab
              result={result}
              poolTvlUsd={snapshot.llpTvlUsd}
              lang={lang}
              onApplyParams={updateParams}
            />
          ) : (
            <>
              {/* Editorial Title + Quiet Scenario Presets */}
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
                <div>
                  <h1 className="text-xl font-semibold tracking-tight text-[#FAFAFA]">
                    {lang === 'ru'
                      ? 'Модель доходности LLP и хеджирования LIT'
                      : 'LLP Yield, Capital Efficiency & LIT Hedge Model'}
                  </h1>
                  <p className="mt-1 text-xs text-[#8E8E98]">{t.appSubtitle}</p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {SCENARIO_PRESETS.map((preset) => {
                    const isActive = activePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.id, preset.patch)}
                        title={lang === 'ru' ? preset.descRu : preset.descEn}
                        className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                          isActive
                            ? 'border-white/[0.22] bg-white/[0.08] font-medium text-[#FAFAFA]'
                            : 'border-white/[0.07] bg-transparent text-[#8E8E98] hover:border-white/[0.15] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {lang === 'ru' ? preset.labelRu : preset.labelEn}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Unified Hero Metric Ribbon */}
              <KpiStrip result={result} lang={lang} />

              {/* Asymmetric 2-Column Research Layout (fixed 336px sidebar + fluid full-width charts) */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start xl:grid-cols-[336px_minmax(0,1fr)]">
                <div className="lg:sticky lg:top-20">
                  <SidebarControls
                    params={params}
                    result={result}
                    snapshot={snapshot}
                    lang={lang}
                    onChange={updateParams}
                  />
                </div>

                <div className="min-w-0 space-y-6">
                  {activeTab === 'quant' && (
                    <QuantMemoTab result={result} lang={lang} onApplyParams={updateParams} />
                  )}
                  {activeTab === 'hlp' && (
                    <HlpCompareTab
                      result={result}
                      hlpSnapshot={hlpSnapshot}
                      syncingHlp={syncingHlp}
                      onSyncHlp={handleSyncHlp}
                      lang={lang}
                    />
                  )}
                  {activeTab === 'stress' && <StressTab result={result} lang={lang} />}
                  {activeTab === 'liquidation' && <LiquidationTab result={result} lang={lang} />}
                  {activeTab === 'heatmaps' && <HeatmapsTab result={result} lang={lang} />}
                  {activeTab === 'montecarlo' && <MonteCarloTab result={result} lang={lang} />}
                </div>
              </div>
            </>
          )}
        </main>

        <footer className="mt-12 border-t border-white/[0.06] py-6 text-center text-[11px] text-[#52525B]">
          {lang === 'ru' ? (
            <>
              MIT Open Source · Симулятор пула Lighter LLP (
              <a
                href={LLP_POOL_URL}
                target="_blank"
                rel="noreferrer"
                className="text-[#8E8E98] underline-offset-4 hover:text-[#FAFAFA] hover:underline"
              >
                #281474976710654
              </a>
              ). Не является финансовой рекомендацией.
            </>
          ) : (
            <>
              MIT Open Source · Research simulator for Lighter LLP (
              <a
                href={LLP_POOL_URL}
                target="_blank"
                rel="noreferrer"
                className="text-[#8E8E98] underline-offset-4 hover:text-[#FAFAFA] hover:underline"
              >
                #281474976710654
              </a>
              ). For research & simulation only — not financial advice.
            </>
          )}
        </footer>
      </div>
    </TooltipProvider>
  );
}

export default App;
