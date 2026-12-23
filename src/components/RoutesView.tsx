import { geoMercator, geoNaturalEarth1, geoPath } from 'd3-geo';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import type { AnalyticsResponse, CityStat, ThemeMode } from '../types';

interface RoutesViewProps {
  analytics: AnalyticsResponse | null;
  theme: ThemeMode;
}

const DEL_COORDS: [number, number] = [77.1, 28.5562];

function buildArc(p1: [number, number], p2: [number, number]): string {
  const [x1, y1] = p1;
  const [x2, y2] = p2;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.sqrt(dx * dx + dy * dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const offset = Math.min(70, dist * 0.2) * (ny <= 0 ? 1 : -1);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${(mx + nx * offset).toFixed(1)} ${(my + ny * offset).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

export function RoutesView({ analytics, theme }: RoutesViewProps) {
  const [mode, setMode] = useState<'arrival' | 'departure'>('arrival');
  const [zoom, setZoom] = useState<'world' | 'india'>('world');
  const [activeIata, setActiveIata] = useState<string | null>(null);
  const mapWrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dims, setDims] = useState(() => ({
    w: typeof window !== 'undefined' ? Math.min(window.innerWidth, 1280) : 1200,
    h: typeof window !== 'undefined' && window.innerWidth < 1024 ? 320 : 720,
  }));
  const isDark = theme === 'dark';

  useEffect(() => {
    const el = mapWrapRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setDims({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const countriesGeo = useMemo(() => {
    const topo = worldAtlas as unknown as Topology;
    return feature(topo, topo.objects.countries);
  }, []);

  const allCities = useMemo(() => {
    if (!analytics) return [];
    return mode === 'arrival' ? analytics.topOrigins : analytics.topDestinations;
  }, [analytics, mode]);

  const visibleCities = useMemo(() => {
    const withCoords = allCities.filter((c) => c.lat != null && c.lon != null);
    if (zoom === 'india') {
      return withCoords
        .filter(
          (c) =>
            c.domestic ||
            ((c.lon as number) >= 50 &&
              (c.lon as number) <= 106 &&
              (c.lat as number) >= 1 &&
              (c.lat as number) <= 36)
        )
        .slice(0, 16);
    }
    return withCoords.slice(0, 18);
  }, [allCities, zoom]);

  const topSix = useMemo(
    () => (zoom === 'india' ? visibleCities : allCities).slice(0, 6),
    [allCities, visibleCities, zoom]
  );
  const maxCount = Math.max(1, allCities[0]?.count || 1);
  const activeCity: CityStat | null = useMemo(
    () => allCities.find((c) => c.iata === activeIata) || null,
    [allCities, activeIata]
  );
  const isDesktop = dims.w >= 1024;

  const { projection, pathGen, delPt } = useMemo(() => {
    const { w, h } = dims;
    const padLeft = isDesktop ? 375 : 24;
    const padRight = isDesktop ? 56 : 24;
    const padTop = isDesktop ? 86 : 24;
    const padBottom = isDesktop ? 44 : 24;

    const coords: [number, number][] = [DEL_COORDS];
    for (const c of visibleCities) {
      if (c.lon != null && c.lat != null) coords.push([c.lon, c.lat]);
    }
    if (zoom === 'india') coords.push([68.0, 8.0], [93.0, 34.0]);
    else coords.push([-10.0, 52.0], [140.0, -25.0]);

    const fitObj = { type: 'MultiPoint' as const, coordinates: coords };
    const extent: [[number, number], [number, number]] = [
      [padLeft, padTop],
      [Math.max(padLeft + 100, w - padRight), Math.max(padTop + 100, h - padBottom)],
    ];
    const proj =
      zoom === 'india'
        ? geoMercator().fitExtent(extent, fitObj)
        : geoNaturalEarth1().fitExtent(extent, fitObj);
    const pg = geoPath(proj);
    const del = (proj(DEL_COORDS) || [w / 2, h / 2]) as [number, number];
    return { projection: proj, pathGen: pg, delPt: del };
  }, [dims, isDesktop, visibleCities, zoom]);

  const accent =
    mode === 'arrival'
      ? isDark
        ? '#FBBF24'
        : '#D97706'
      : isDark
        ? '#38BDF8'
        : '#2D7A8A';

  const routes = useMemo(() => {
    return visibleCities
      .map((c) => {
        const pt = projection([c.lon as number, c.lat as number]);
        if (!pt) return null;
        const fromPt = mode === 'arrival' ? (pt as [number, number]) : delPt;
        const toPt = mode === 'arrival' ? delPt : (pt as [number, number]);
        return {
          city: c,
          pt: pt as [number, number],
          d: buildArc(fromPt, toPt),
          strength: Math.max(0.25, c.count / maxCount),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [visibleCities, projection, delPt, mode, maxCount]);

  // Effortless mobile & desktop nearest-city tap snapping (within 36px radius!)
  const handleSvgTap = (e: MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * dims.w;
    const y = ((e.clientY - rect.top) / rect.height) * dims.h;

    let bestIata: string | null = null;
    let bestDist = isDesktop ? 26 : 38;
    for (const r of routes) {
      const dist = Math.hypot(r.pt[0] - x, r.pt[1] - y);
      if (dist < bestDist) {
        bestDist = dist;
        bestIata = r.city.iata;
      }
    }
    setActiveIata(bestIata);
  };

  const oceanBg = isDark ? '#060a14' : '#e6eff1';
  const landFill = isDark ? '#101a2e' : '#cfe0e4';
  const landStroke = isDark ? '#1e2e4a' : '#b2c8ce';
  const green = isDark ? '#34D399' : '#059669';
  const labelShadow = isDark
    ? '0 1px 6px #000'
    : '0 1px 3px rgba(255,255,255,0.95)';

  const provenanceLabel =
    analytics?.dataOrigin === 'recorded'
      ? `Based on ${analytics.recordedWindowCount.toLocaleString()} real IITD flights`
      : `Typical Delhi pattern${analytics && analytics.recordedAllTimeCount > 0 ? ` · ${analytics.recordedAllTimeCount} live logged` : ''}`;

  return (
    <div
      className="flex min-h-full w-full max-w-full flex-col overflow-x-hidden lg:relative lg:block lg:h-full lg:overflow-hidden"
      style={{ backgroundColor: oceanBg }}
    >
      {/* Controls Bar */}
      <div className="z-10 flex flex-wrap items-center justify-between gap-2 px-4 pt-4 lg:absolute lg:left-6 lg:top-5 lg:justify-start lg:p-0">
        <div className="hud-glass inline-flex rounded-2xl p-1 text-xs font-semibold">
          <button
            onClick={() => {
              setMode('arrival');
              setActiveIata(null);
            }}
            className={`cursor-pointer rounded-xl px-3 py-1.5 transition sm:px-3.5 sm:py-2 ${
              mode === 'arrival'
                ? 'bg-amber-600 text-white dark:bg-amber-500/25 dark:text-amber-200'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Coming to Delhi
          </button>
          <button
            onClick={() => {
              setMode('departure');
              setActiveIata(null);
            }}
            className={`cursor-pointer rounded-xl px-3 py-1.5 transition sm:px-3.5 sm:py-2 ${
              mode === 'departure'
                ? 'bg-[#2D7A8A] text-white dark:bg-sky-500/25 dark:text-sky-200'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Leaving Delhi
          </button>
        </div>

        <div className="hud-glass inline-flex rounded-2xl p-1 text-xs font-semibold">
          <button
            onClick={() => {
              setZoom('world');
              setActiveIata(null);
            }}
            className={`cursor-pointer rounded-xl px-3 py-1.5 transition sm:py-2 ${
              zoom === 'world'
                ? 'bg-slate-900 text-white dark:bg-white/15 dark:text-white'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            World
          </button>
          <button
            onClick={() => {
              setZoom('india');
              setActiveIata(null);
            }}
            className={`cursor-pointer rounded-xl px-3 py-1.5 transition sm:py-2 ${
              zoom === 'india'
                ? 'bg-slate-900 text-white dark:bg-white/15 dark:text-white'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            India
          </button>
        </div>
      </div>

      {/* Responsive Map Canvas with Easy Mobile Tap Snapping */}
      <div
        ref={mapWrapRef}
        className="relative mt-2 h-[300px] w-full max-w-full shrink-0 overflow-hidden sm:h-[400px] lg:mt-0 lg:h-full"
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${dims.w} ${dims.h}`}
          onClick={handleSvgTap}
          className="block h-full w-full max-w-full cursor-pointer select-none"
        >
          <defs>
            <radialGradient id={`delBeacon-${theme}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={green} stopOpacity="0.85" />
              <stop offset="100%" stopColor={green} stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width={dims.w} height={dims.h} fill={oceanBg} />
          <path
            d={pathGen(countriesGeo as never) || ''}
            fill={landFill}
            stroke={landStroke}
            strokeWidth="0.8"
          />

          {routes.map(({ city, d, strength }) => {
            const isAct = activeIata === city.iata;
            const dim = activeIata != null && !isAct;
            return (
              <g key={city.iata} className="pointer-events-none">
                <path
                  d={d}
                  fill="none"
                  stroke={accent}
                  strokeWidth={isAct ? 3.2 : 1 + strength * 2}
                  strokeOpacity={dim ? 0.08 : isAct ? 0.96 : 0.28 + strength * 0.48}
                  strokeLinecap="round"
                />
                {(isAct || strength > 0.5) && !dim && (
                  <path
                    d={d}
                    fill="none"
                    stroke={isDark ? '#ffffff' : '#fffbeb'}
                    strokeWidth={isAct ? 1.8 : 1.2}
                    strokeOpacity={isAct ? 0.92 : 0.48}
                    className="animate-arc-flow"
                  />
                )}
              </g>
            );
          })}

          {routes.map(({ city, pt, strength }) => {
            const isAct = activeIata === city.iata;
            const r = isAct ? 7 : isDesktop ? 3.4 + strength * 2.4 : 4.2 + strength * 2.2;
            const nearRightEdge = pt[0] > dims.w - 84;
            const placeLeft =
              nearRightEdge ||
              ['BLR', 'BOM', 'AMD', 'GOI', 'COK', 'DXB', 'DOH'].includes(city.iata);
            const showLabel =
              isAct || (isDesktop ? strength > 0.42 : strength > 0.65);

            return (
              <g
                key={`node-${city.iata}`}
                transform={`translate(${pt[0]}, ${pt[1]})`}
                onMouseEnter={() => isDesktop && setActiveIata(city.iata)}
                onMouseLeave={() => isDesktop && setActiveIata(null)}
              >
                {/* Generous invisible hit circle for easy tapping */}
                <circle r={isDesktop ? 16 : 24} fill="transparent" />
                <circle
                  r={r}
                  fill={isAct ? (isDark ? '#ffffff' : '#111827') : accent}
                  stroke={isDark ? '#060a14' : '#ffffff'}
                  strokeWidth="1.6"
                />
                {showLabel && (
                  <text
                    x={placeLeft ? -10 : 10}
                    y={4}
                    textAnchor={placeLeft ? 'end' : 'start'}
                    fill={
                      isAct
                        ? isDark
                          ? '#ffffff'
                          : '#111827'
                        : isDark
                          ? '#cbd5e1'
                          : '#1e293b'
                    }
                    fontSize={isAct ? '13' : isDesktop ? '11.5' : '11'}
                    fontWeight={isAct ? '700' : '600'}
                    className="pointer-events-none"
                    style={{ textShadow: labelShadow }}
                  >
                    {city.city}
                  </text>
                )}
              </g>
            );
          })}

          <g
            transform={`translate(${delPt[0]}, ${delPt[1]})`}
            className="pointer-events-none"
          >
            <circle r={22} fill={`url(#delBeacon-${theme})`} />
            <circle
              r={5.5}
              fill={green}
              stroke={isDark ? '#060a14' : '#ffffff'}
              strokeWidth="1.8"
            />
            <text
              x={9}
              y={-8}
              fill={isDark ? '#6EE7B7' : '#047857'}
              fontSize={isDesktop ? '12.5' : '11'}
              fontWeight="800"
              style={{ textShadow: labelShadow }}
            >
              IIT Delhi
            </text>
          </g>
        </svg>
      </div>

      {/* Top 6 Cities Panel (Fixed Height Footer — Zero Flicker, Honest Provenance) */}
      <div className="z-10 px-4 pb-8 pt-2 lg:absolute lg:bottom-6 lg:left-6 lg:w-[325px] lg:p-0">
        <div className="hud-glass-strong rounded-3xl p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
              {mode === 'arrival'
                ? 'Top cities flying in'
                : 'Top cities flying out'}
            </h2>
            <span className="font-mono-num text-xs font-semibold text-slate-500 dark:text-slate-400">
              {analytics ? `${analytics.summary.domesticPct}% India` : ''}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {provenanceLabel}
          </p>

          <div className="mt-3 space-y-2">
            {topSix.map((c) => {
              const isAct = activeIata === c.iata;
              const barW = Math.max(8, (c.count / maxCount) * 100);
              return (
                <div
                  key={c.iata}
                  onMouseEnter={() => isDesktop && setActiveIata(c.iata)}
                  onMouseLeave={() => isDesktop && setActiveIata(null)}
                  onClick={() =>
                    setActiveIata((prev) => (prev === c.iata ? null : c.iata))
                  }
                  className={`cursor-pointer rounded-xl px-2 py-1 transition ${
                    isAct ? 'bg-slate-900/6 dark:bg-white/8' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                      <span>{c.flag}</span>
                      <span>{c.city}</span>
                    </span>
                    <span className="font-mono-num text-slate-500 dark:text-slate-400">
                      {c.sharePct}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-900/8 dark:bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        mode === 'arrival'
                          ? 'bg-amber-500 dark:bg-amber-400'
                          : 'bg-[#2D7A8A] dark:bg-sky-400'
                      }`}
                      style={{ width: `${barW}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex h-8 items-center truncate border-t border-slate-900/8 pt-2.5 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
            {activeCity ? (
              <span className="truncate text-slate-700 dark:text-slate-200">
                <strong className="text-slate-900 dark:text-white">
                  {activeCity.city}
                </strong>{' '}
                · ~{activeCity.count} flights · avg {activeCity.avgAltM} m
              </span>
            ) : (
              <span>Tap or hover any city to inspect</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
