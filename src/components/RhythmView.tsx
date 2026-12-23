import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { AnalyticsResponse, ThemeMode } from '../types';
import {
  formatHourIst,
  formatHourRangeIst,
  getCurrentIstHour,
  QUTUB_MINAR_M,
} from '../utils/format';

interface RhythmViewProps {
  analytics: AnalyticsResponse | null;
  theme: ThemeMode;
}

export function RhythmView({ analytics, theme }: RhythmViewProps) {
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const [selectedHour, setSelectedHour] = useState<number | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const scrubbingRef = useRef(false);
  const isDark = theme === 'dark';

  const s = analytics?.summary;
  const hourly = analytics?.hourly || [];
  const maxHour = Math.max(1, ...hourly.map((h) => h.total));
  const nowHour = getCurrentIstHour();

  const arrAlt = s?.medianArrAltM || 510;
  const depAlt = s?.medianDepAltM || 1180;
  const arrSpd = s?.medianArrSpeedKmh || 270;
  const depSpd = s?.medianDepSpeedKmh || 395;
  const arrQutub = Math.max(1, Math.round(arrAlt / QUTUB_MINAR_M));
  const depQutub = Math.max(1, Math.round(depAlt / QUTUB_MINAR_M));

  const activeHour = hoveredHour ?? selectedHour;
  const activeBar =
    activeHour != null ? hourly.find((h) => h.hour === activeHour) : null;

  const hourFromClientX = (clientX: number): number | null => {
    const el = chartRef.current;
    if (!el || hourly.length === 0) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const ratio = Math.max(0, Math.min(0.9999, (clientX - rect.left) / rect.width));
    const idx = Math.min(hourly.length - 1, Math.max(0, Math.floor(ratio * hourly.length)));
    return hourly[idx]?.hour ?? idx;
  };

  const handleChartPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const hr = hourFromClientX(e.clientX);
    if (hr == null) return;
    scrubbingRef.current = true;
    if (e.pointerType === 'mouse') {
      setSelectedHour((prev) => (prev === hr ? null : hr));
    } else {
      setHoveredHour(null);
      setSelectedHour(hr);
    }
  };

  const handleChartPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const hr = hourFromClientX(e.clientX);
    if (hr == null) return;
    if (e.pointerType === 'mouse') {
      setHoveredHour(hr);
    } else if (scrubbingRef.current) {
      setSelectedHour(hr);
    }
  };

  const handleChartPointerUp = () => {
    scrubbingRef.current = false;
  };

  const handleChartPointerLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    scrubbingRef.current = false;
    if (e.pointerType === 'mouse') {
      setHoveredHour(null);
    }
  };

  const skyTop = isDark ? '#081226' : '#d8e7eb';
  const skyBot = isDark ? '#060a14' : '#f4f8f9';
  const groundFill = isDark ? '#0f172a' : '#dce6e8';
  const ink = isDark ? '#f8fafc' : '#111827';
  const muted = isDark ? '#94a3b8' : '#526270';
  const amber = isDark ? '#FBBF24' : '#D97706';
  const teal = isDark ? '#38BDF8' : '#2D7A8A';
  const green = isDark ? '#34D399' : '#059669';

  const provenanceNote =
    analytics?.dataOrigin === 'recorded'
      ? `Measured from ${analytics.recordedWindowCount.toLocaleString()} real planes recorded over IIT Delhi.`
      : `Showing typical Delhi Airport pattern while real IIT Delhi history builds (${analytics?.recordedAllTimeCount ?? 0} live flyovers recorded so far).`;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col justify-start px-4 py-6 pb-10 sm:px-8 lg:justify-center lg:py-6">
      <div className="grid w-full grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-10">
        {/* LEFT: How Low & How Fast? */}
        <div className="flex flex-col justify-between">
          <div>
            <p className="font-mono-num text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400">
              Height &amp; Speed Above IIT Delhi
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
              Landing planes pass{' '}
              <span className="text-amber-600 dark:text-amber-300">
                {arrQutub}× higher
              </span>{' '}
              than Qutub Minar
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Delhi Airport sits 8.5 km west — its main runway points straight
              across IIT Delhi.
            </p>
          </div>

          <div className="hud-glass mt-5 overflow-hidden rounded-3xl p-3 sm:p-4">
            <svg
              viewBox="0 0 520 310"
              className="h-auto w-full select-none"
              role="img"
              aria-label="Illustration comparing takeoff height, landing height, Qutub Minar, and IIT Delhi"
            >
              <defs>
                <linearGradient id={`rhythm-sky-${theme}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={skyTop} />
                  <stop offset="100%" stopColor={skyBot} />
                </linearGradient>
              </defs>
              <rect x="0" y="0" width="520" height="262" rx="18" fill={`url(#rhythm-sky-${theme})`} />
              {!isDark && (
                <g fill="#ffffff" fillOpacity="0.82">
                  <path d="M 75 68 Q 84 52 102 58 Q 112 46 128 58 Q 140 58 142 68 Z" />
                  <path d="M 380 120 Q 388 108 402 112 Q 412 102 426 112 Q 436 113 438 120 Z" />
                </g>
              )}

              {/* TAKEOFF */}
              <path d="M 40 128 Q 250 94 490 54" fill="none" stroke={teal} strokeWidth="1.6" strokeDasharray="5 7" strokeOpacity="0.55" />
              <g transform="translate(278, 86) rotate(-10)">
                <path d="M-22 2 L14 -3 L22 -1 L15 3 L2 4 L-6 12 L-11 12 L-6 4 L-18 5 L-22 9 L-25 9 L-22 2 Z" fill={teal} />
              </g>
              <text x="318" y="62" fill={teal} fontSize="11" fontWeight="700" letterSpacing="0.04em">TAKING OFF</text>
              <text x="318" y="84" fill={ink} fontSize="20" fontWeight="800" fontFamily="JetBrains Mono, monospace">~{depAlt} m</text>
              <text x="318" y="101" fill={muted} fontSize="11.5">{depSpd} km/h · {depQutub}× Qutub Minar</text>

              {/* LANDING */}
              <path d="M 490 144 L 38 228" fill="none" stroke={amber} strokeWidth="1.8" strokeDasharray="6 7" strokeOpacity="0.65" />
              <g transform="translate(222, 191) rotate(-10) scale(-1, 1)">
                <path d="M-22 2 L14 -3 L22 -1 L15 3 L2 4 L-6 12 L-11 12 L-6 4 L-18 5 L-22 9 L-25 9 L-22 2 Z" fill={amber} />
              </g>
              <text x="318" y="192" fill={amber} fontSize="11" fontWeight="700" letterSpacing="0.04em">LANDING AT DELHI</text>
              <text x="318" y="212" fill={ink} fontSize="20" fontWeight="800" fontFamily="JetBrains Mono, monospace">~{arrAlt} m</text>
              <text x="318" y="227" fill={muted} fontSize="11.5">{arrSpd} km/h · {arrQutub}× Qutub Minar</text>

              <line x1="222" y1="204" x2="222" y2="262" stroke={amber} strokeWidth="1.2" strokeDasharray="2 4" strokeOpacity="0.5" />
              <rect x="0" y="262" width="520" height="48" rx="12" fill={groundFill} />
              <line x1="12" y1="262" x2="508" y2="262" stroke={green} strokeWidth="1.8" strokeOpacity="0.65" />
              <text x="20" y="286" fill={muted} fontSize="11" fontWeight="600">← Delhi Airport (8.5 km)</text>

              <g transform="translate(222, 262)">
                <rect x="-18" y="-11" width="36" height="11" rx="2" fill={green} fillOpacity="0.75" />
                <rect x="-5" y="-18" width="10" height="18" rx="1.5" fill={green} />
                <text x="0" y="24" textAnchor="middle" fill={isDark ? '#6EE7B7' : '#047857'} fontSize="11.5" fontWeight="800">IIT Delhi</text>
              </g>
              <g transform="translate(384, 262)">
                <polygon points="-4.5,0 4.5,0 2.2,-22 -2.2,-22" fill={amber} fillOpacity="0.82" />
                <text x="0" y="24" textAnchor="middle" fill={muted} fontSize="11" fontWeight="600">Qutub Minar (73 m)</text>
              </g>
            </svg>
          </div>

          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            {provenanceNote}
          </p>
        </div>

        {/* RIGHT: When Is the Sky Busiest? */}
        <div className="flex flex-col justify-between">
          <div>
            <p className="font-mono-num text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400">
              24-Hour Campus Sky Rhythm (IST)
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
              ~1 plane flies over IITD every{' '}
              <span className="text-[#2D7A8A] dark:text-sky-300">
                {s?.avgMinutesBetween ?? '2.7'} min
              </span>
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Around{' '}
              <strong className="font-mono-num text-slate-900 dark:text-slate-200">
                {s?.flightsPerDay.toLocaleString() || '525'}
              </strong>{' '}
              overhead passes a day —{' '}
              <strong className="text-amber-700 dark:text-amber-300">
                {s?.arrivalsSharePct ?? 72}% landing at Delhi
              </strong>
              ,{' '}
              <strong className="text-[#2D7A8A] dark:text-sky-300">
                {s?.departuresSharePct ?? 28}% taking off
              </strong>
              .
            </p>
          </div>

          <div className="hud-glass mt-5 rounded-3xl p-4 sm:p-5">
            <div className="flex h-6 items-center justify-between text-xs">
              {activeBar ? (
                <div className="font-semibold text-slate-900 dark:text-white">
                  {formatHourRangeIst(activeBar.hour)}{' '}
                  <span className="ml-1.5 font-mono-num font-normal text-slate-500 dark:text-slate-400">
                    ~{activeBar.avgPerDay} planes/hr
                  </span>
                </div>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  Tap or slide across any hour
                </span>
              )}
              <button
                type="button"
                onClick={() => setSelectedHour(nowHour)}
                className="flex cursor-pointer items-center gap-1.5 font-mono-num text-[11px] text-emerald-700 hover:underline dark:text-emerald-300"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                Now: {formatHourIst(nowHour)}
              </button>
            </div>

            <div
              ref={chartRef}
              onPointerDown={handleChartPointerDown}
              onPointerMove={handleChartPointerMove}
              onPointerUp={handleChartPointerUp}
              onPointerCancel={handleChartPointerUp}
              onPointerLeave={handleChartPointerLeave}
              className="mt-3 flex h-44 cursor-pointer select-none touch-pan-y items-end gap-[3px] pt-5 sm:h-48 sm:gap-1.5"
              role="group"
              aria-label="Hourly planes over IIT Delhi — tap or drag across bars to inspect an hour"
            >
              {hourly.map((slot) => {
                const hPct = Math.max(8, (slot.total / maxHour) * 100);
                const arrPct = slot.total ? (slot.arrivals / slot.total) * 100 : 0;
                const isNow = slot.hour === nowHour;
                const isActive = activeHour === slot.hour;
                return (
                  <div
                    key={slot.hour}
                    className="relative flex h-full flex-1 flex-col items-center justify-end"
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-[-2px] inset-y-0 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.07]"
                      />
                    )}
                    {isNow && (
                      <span className="absolute -top-3.5 h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981] dark:bg-emerald-400" />
                    )}
                    <div
                      className={`relative z-10 flex w-full flex-col justify-end overflow-hidden rounded-full transition-all duration-150 ${
                        isActive
                          ? 'scale-x-110 ring-2 ring-slate-900/50 dark:ring-white/75'
                          : isNow
                            ? 'ring-1 ring-emerald-500/80'
                            : activeHour != null
                              ? 'opacity-55'
                              : 'opacity-90'
                      }`}
                      style={{ height: `${hPct}%` }}
                    >
                      <div
                        className="w-full bg-[#2D7A8A] dark:bg-sky-400"
                        style={{ height: `${100 - arrPct}%` }}
                      />
                      <div
                        className="w-full bg-amber-500 dark:bg-amber-400"
                        style={{ height: `${arrPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-2.5 flex justify-between font-mono-num text-[10px] text-slate-400 dark:text-slate-500">
              <span>12 AM</span>
              <span>6 AM</span>
              <span>12 PM</span>
              <span>6 PM</span>
              <span>11 PM</span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4">
            <div className="hud-glass rounded-2xl px-4 py-3.5">
              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                Busiest Time
              </div>
              <div className="mt-1 font-display text-base font-extrabold text-slate-900 sm:text-lg dark:text-white">
                {s ? formatHourRangeIst(s.peakHourIst) : '8 PM – 9 PM'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                ~{s?.peakHourAvg ?? 34} planes/hr
              </div>
            </div>

            <div className="hud-glass rounded-2xl px-4 py-3.5">
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                Quietest Time
              </div>
              <div className="mt-1 font-display text-base font-extrabold text-slate-900 sm:text-lg dark:text-white">
                {s ? formatHourRangeIst(s.quietestHourIst) : '4 AM – 5 AM'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                ~{s?.quietestHourAvg ?? 7} planes/hr
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
