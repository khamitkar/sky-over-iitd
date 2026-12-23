import { Moon, Sun } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { LiveSkyView } from './components/LiveSkyView';
import { RhythmView } from './components/RhythmView';
import { RoutesView } from './components/RoutesView';
import type {
  AnalyticsResponse,
  Horizon,
  LiveSnapshot,
  ThemeMode,
} from './types';

type TabView = 'live' | 'routes' | 'rhythm';

const HORIZONS: { id: Horizon; label: string }[] = [
  { id: '24h', label: '24h' },
  { id: '7d', label: '7d' },
  { id: '30d', label: '30d' },
];

const TABS: { id: TabView; label: string; short: string }[] = [
  { id: 'live', label: 'Live Sky', short: 'Live' },
  { id: 'routes', label: 'Routes', short: 'Routes' },
  { id: 'rhythm', label: 'Rhythm', short: 'Rhythm' },
];

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('sky-iitd-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {}
  return 'dark';
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [tab, setTab] = useState<TabView>('live');
  const [horizon, setHorizon] = useState<Horizon>('24h');
  const [live, setLive] = useState<LiveSnapshot | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(theme);
    try {
      localStorage.setItem('sky-iitd-theme', theme);
    } catch {}
  }, [theme]);

  const fetchLive = useCallback(async () => {
    try {
      const res = await fetch('/api/live');
      if (res.ok) setLive(await res.json());
    } catch {}
  }, []);

  const fetchAnalytics = useCallback(async (h: Horizon) => {
    try {
      const res = await fetch(`/api/analytics?horizon=${h}`);
      if (res.ok) setAnalytics(await res.json());
    } catch {}
  }, []);

  useEffect(() => {
    void fetchLive();
    const t = setInterval(() => void fetchLive(), 10000);
    return () => clearInterval(t);
  }, [fetchLive]);

  useEffect(() => {
    if (tab === 'live') return;
    void fetchAnalytics(horizon);
    const t = setInterval(() => void fetchAnalytics(horizon), 30000);
    return () => clearInterval(t);
  }, [tab, horizon, fetchAnalytics]);

  const isDark = theme === 'dark';

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden transition-colors duration-300">
      <header
        className="z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-900/10 px-3 backdrop-blur-xl sm:px-6 dark:border-white/10"
        style={{ backgroundColor: 'var(--surface-bar)' }}
      >
        {/* Left: Calm Brand */}
        <div className="flex min-w-0 items-center gap-2">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75 dark:bg-emerald-400" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
          </span>
          <span className="truncate font-display text-sm font-extrabold tracking-tight text-slate-900 sm:text-base dark:text-white">
            <span className="hidden sm:inline">Sky Over IITD</span>
            <span className="sm:hidden">IITD Sky</span>
          </span>
        </div>

        {/* Center: 3 Focused Cockpit Views */}
        <nav
          aria-label="Views"
          className="inline-flex shrink-0 items-center rounded-2xl border border-slate-900/10 bg-slate-900/[0.04] p-0.5 sm:p-1 dark:border-white/10 dark:bg-white/[0.04]"
        >
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-semibold transition sm:px-4 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-sky-500/20 dark:text-sky-100 dark:ring-1 dark:ring-sky-400/40'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <span className="hidden sm:inline">{t.label}</span>
                <span className="sm:hidden">{t.short}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Horizon Selector (ONLY on Routes/Rhythm!) + Day/Night Switch */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {tab !== 'live' && (
            <div className="hidden items-center gap-0.5 rounded-xl border border-slate-900/10 bg-slate-900/[0.04] p-0.5 md:inline-flex dark:border-white/10 dark:bg-white/[0.04]">
              {HORIZONS.map((h) => {
                const active = horizon === h.id;
                return (
                  <button
                    key={h.id}
                    onClick={() => setHorizon(h.id)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 font-mono-num text-[11px] font-semibold transition ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {h.label}
                  </button>
                );
              })}
            </div>
          )}

          <button
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={isDark ? 'Daylight Mode' : 'Night Cockpit Mode'}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-900/12 bg-white/80 text-slate-700 transition hover:text-slate-950 dark:border-white/12 dark:bg-white/[0.06] dark:text-sky-300 dark:hover:bg-white/12"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Mobile-only horizon bar (ONLY on Routes & Rhythm!) */}
      {tab !== 'live' && (
        <div
          className="flex shrink-0 items-center justify-center border-b border-slate-900/8 py-1.5 md:hidden dark:border-white/8"
          style={{ backgroundColor: 'var(--surface-bar)' }}
        >
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-900/10 bg-slate-900/[0.04] p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
            {HORIZONS.map((h) => {
              const active = horizon === h.id;
              return (
                <button
                  key={h.id}
                  onClick={() => setHorizon(h.id)}
                  className={`cursor-pointer rounded-lg px-3 py-1 font-mono-num text-[11px] font-semibold transition ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-white/15 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {h.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <main
        className={`relative min-h-0 flex-1 ${
          tab === 'live'
            ? 'overflow-hidden'
            : 'overflow-y-auto lg:overflow-hidden'
        }`}
      >
        {tab === 'live' && <LiveSkyView live={live} theme={theme} />}
        {tab === 'routes' && <RoutesView analytics={analytics} theme={theme} />}
        {tab === 'rhythm' && <RhythmView analytics={analytics} theme={theme} />}
      </main>
    </div>
  );
}
