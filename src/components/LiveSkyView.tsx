import L from 'leaflet';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  ExternalLink,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  FlightIntent,
  LiveAircraft,
  LiveSnapshot,
  ThemeMode,
} from '../types';
import { formatAltitude, QUTUB_MINAR_M } from '../utils/format';
import { HorizonOrb } from './HorizonOrb';

interface LiveSkyViewProps {
  live: LiveSnapshot | null;
  theme: ThemeMode;
}

const DEFAULT_CENTER: [number, number] = [28.547, 77.156];
const IITD_LAT = 28.545;
const IITD_LON = 77.1926;
const DEG2RAD = Math.PI / 180;

function intentMeta(intent: FlightIntent, isDark: boolean) {
  switch (intent) {
    case 'landing_delhi':
      return {
        short: 'Landing at Delhi',
        dotClass: 'bg-amber-500 dark:bg-amber-400',
        color: isDark ? '#FBBF24' : '#D97706',
        fallbackTitle: 'Approaching Delhi Airport',
      };
    case 'takeoff_delhi':
      return {
        short: 'Taking off from Delhi',
        dotClass: 'bg-[#2D7A8A] dark:bg-sky-400',
        color: isDark ? '#38BDF8' : '#2D7A8A',
        fallbackTitle: 'Climbing out of Delhi',
      };
    case 'passing_over':
      return {
        short: 'Passing over Delhi',
        dotClass: 'bg-violet-500 dark:bg-violet-400',
        color: isDark ? '#A78BFA' : '#7C3AED',
        fallbackTitle: 'Passing over (not landing here)',
      };
    case 'on_ground':
      return {
        short: 'On runway',
        dotClass: 'bg-slate-400',
        color: '#64748b',
        fallbackTitle: 'At Delhi Airport',
      };
  }
}

function extrapolateLatLon(
  lat: number,
  lon: number,
  speedKmh: number | null,
  trackDeg: number | null,
  elapsedSec: number
): [number, number] {
  if (!speedKmh || speedKmh < 30 || trackDeg == null || elapsedSec <= 0) {
    return [lat, lon];
  }
  const distKm = (speedKmh / 3600) * Math.min(elapsedSec, 22);
  const rad = trackDeg * DEG2RAD;
  const dLat = (distKm * Math.cos(rad)) / 110.574;
  const dLon = (distKm * Math.sin(rad)) / (111.32 * Math.cos(lat * DEG2RAD));
  return [lat + dLat, lon + dLon];
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function createPlaneIcon(ac: LiveAircraft, selected: boolean, isDark: boolean) {
  const { color } = intentMeta(ac.intent, isDark);
  const stroke = isDark ? '#060a14' : '#ffffff';
  const rot = ac.trackDeg ?? 283;
  const size = selected ? 34 : 26;
  const glow = isDark
    ? selected
      ? `drop-shadow(0 0 12px ${color})`
      : `drop-shadow(0 0 5px ${color}88)`
    : selected
      ? 'drop-shadow(0 3px 8px rgba(15,23,42,0.38))'
      : 'drop-shadow(0 1px 3px rgba(15,23,42,0.28))';

  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `
      <div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">
        ${selected ? `<span style="position:absolute;inset:-6px;border-radius:9999px;border:2px solid ${color};opacity:0.9;"></span>` : ''}
        <svg viewBox="0 0 24 24" width="${size}" height="${size}" style="transform:rotate(${rot}deg);filter:${glow};">
          <path fill="${color}" stroke="${stroke}" stroke-width="1"
            d="M12 2.2c.75 0 1.3.7 1.3 1.75v4.6l6.7 4.2c.35.22.5.56.5.94v1.1c0 .34-.32.57-.64.46l-6.56-2.1v4.45l2.15 1.6c.22.16.35.42.35.7v.7c0 .28-.26.47-.53.39L12 19.95l-3.27 1.04c-.27.08-.53-.11-.53-.39v-.7c0-.28.13-.54.35-.7l2.15-1.6v-4.45l-6.56 2.1c-.32.11-.64-.12-.64-.46v-1.1c0-.38.15-.72.5-.94l6.7-4.2v-4.6C10.7 2.9 11.25 2.2 12 2.2z"/>
        </svg>
      </div>
    `,
  });
}

function extendRunway(west: [number, number], east: [number, number], km: number): [number, number][] {
  const dLat = east[0] - west[0];
  const dLon = east[1] - west[1];
  const len = Math.sqrt(dLat * dLat + dLon * dLon) || 0.001;
  const deg = km / 104;
  return [east, [east[0] + (dLat / len) * deg, east[1] + (dLon / len) * deg]];
}

interface TrackedPlane {
  ac: LiveAircraft;
  marker: L.Marker;
  polyline: L.Polyline;
  baseLat: number;
  baseLon: number;
  blendFromLat: number;
  blendFromLon: number;
  curLat: number;
  curLon: number;
  receivedAtMs: number;
}

export function LiveSkyView({ live, theme }: LiveSkyViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tilesRef = useRef<L.LayerGroup | null>(null);
  const staticRef = useRef<L.LayerGroup | null>(null);
  const planesLayerRef = useRef<L.LayerGroup | null>(null);
  const trackersRef = useRef<Map<string, TrackedPlane>>(new Map());
  const listWrapRef = useRef<HTMLDivElement | null>(null);

  const [selectedHex, setSelectedHex] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [liveDistKm, setLiveDistKm] = useState<number | null>(null);
  const isDark = theme === 'dark';

  const airborne = useMemo(() => live?.aircraft || [], [live]);

  const activePlane = useMemo(() => {
    if (selectedHex) {
      const found = airborne.find((a) => a.icao24 === selectedHex);
      if (found) return found;
    }
    return airborne[0] || null;
  }, [airborne, selectedHex]);

  const activeIdx = useMemo(() => {
    if (!activePlane) return -1;
    return airborne.findIndex((a) => a.icao24 === activePlane.icao24);
  }, [airborne, activePlane]);

  const focusPlane = (ac: LiveAircraft) => {
    setSelectedHex(ac.icao24);
    setListOpen(false);
    const t = trackersRef.current.get(ac.icao24);
    const lat = t ? t.curLat : ac.lat;
    const lon = t ? t.curLon : ac.lon;
    mapRef.current?.panTo([lat, lon], { animate: true, duration: 0.6 });
  };

  const cyclePlane = (delta: number) => {
    if (airborne.length < 2) return;
    const nextIdx = (Math.max(0, activeIdx) + delta + airborne.length) % airborne.length;
    const target = airborne[nextIdx];
    if (target) focusPlane(target);
  };

  // Close nearby drawer when clicking outside
  useEffect(() => {
    if (!listOpen) return;
    const onDown = (e: MouseEvent) => {
      if (listWrapRef.current && !listWrapRef.current.contains(e.target as Node)) {
        setListOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [listOpen]);

  // Init Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const isNarrow = window.innerWidth < 640;
    const map = L.map(containerRef.current, {
      center: isNarrow ? [28.535, 77.152] : DEFAULT_CENTER,
      zoom: isNarrow ? 11 : 12,
      zoomControl: false,
      preferCanvas: true,
    });
    L.control.zoom({ position: 'topright' }).addTo(map);
    tilesRef.current = L.layerGroup().addTo(map);
    staticRef.current = L.layerGroup().addTo(map);
    planesLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      trackersRef.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Swap Day / Night Esri Canvas tiles
  useEffect(() => {
    const g = tilesRef.current;
    if (!g) return;
    g.clearLayers();
    const base = isDark ? 'World_Dark_Gray_Base' : 'World_Light_Gray_Base';
    const ref = isDark ? 'World_Dark_Gray_Reference' : 'World_Light_Gray_Reference';
    L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${base}/MapServer/tile/{z}/{y}/{x}`, {
      attribution: '&copy; Esri',
      maxZoom: 16,
    }).addTo(g);
    L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${ref}/MapServer/tile/{z}/{y}/{x}`, {
      maxZoom: 16,
      opacity: isDark ? 0.62 : 0.78,
    }).addTo(g);
  }, [isDark]);

  // Draw IIT Delhi, Delhi Airport runways, and approach corridor
  useEffect(() => {
    const campus = live?.campus;
    const g = staticRef.current;
    if (!campus || !g) return;
    g.clearLayers();

    const green = isDark ? '#34D399' : '#059669';
    const amber = isDark ? '#FBBF24' : '#C2690A';
    const shadow = isDark ? '0 1px 6px #000,0 0 10px #000' : '0 1px 4px #fff,0 0 8px #fff';

    L.polygon(campus.polygon, {
      color: green, weight: 2, fillColor: '#10B981', fillOpacity: isDark ? 0.24 : 0.22, interactive: false,
    }).addTo(g);

    L.marker([campus.center.lat, campus.center.lon], {
      interactive: false,
      icon: L.divIcon({
        className: '', iconSize: [24, 24], iconAnchor: [12, 12],
        html: `<div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;"><span class="animate-pulse-ring" style="position:absolute;width:16px;height:16px;border-radius:9999px;background:rgba(16,185,129,0.45);"></span><span style="width:9px;height:9px;border-radius:9999px;background:${green};border:2px solid ${isDark ? '#060a14' : '#ffffff'};"></span></div>`,
      }),
    }).addTo(g);

    L.marker([campus.center.lat + 0.009, campus.center.lon], {
      interactive: false,
      icon: L.divIcon({
        className: '', iconSize: [100, 20], iconAnchor: [50, 10],
        html: `<div style="text-align:center;font-size:11px;font-weight:800;color:${isDark ? '#6EE7B7' : '#047857'};text-shadow:${shadow};letter-spacing:0.05em;">IIT DELHI</div>`,
      }),
    }).addTo(g);

    L.marker([campus.delAirport.lat + 0.017, campus.delAirport.lon - 0.003], {
      interactive: false,
      icon: L.divIcon({
        className: '', iconSize: [130, 20], iconAnchor: [65, 10],
        html: `<div style="text-align:center;font-size:10px;font-weight:700;color:${isDark ? '#94A3B8' : '#334155'};text-shadow:${shadow};letter-spacing:0.05em;">DELHI AIRPORT</div>`,
      }),
    }).addTo(g);

    for (const rwy of campus.runways) {
      L.polyline([rwy.west, rwy.east], {
        color: rwy.overIITD ? amber : isDark ? '#475569' : '#64748b',
        weight: rwy.overIITD ? 3.5 : 2,
        opacity: rwy.overIITD ? 0.92 : 0.45,
        interactive: false,
      }).addTo(g);
      if (rwy.overIITD) {
        L.polyline(extendRunway(rwy.west, rwy.east, 18), {
          color: amber, weight: 1.5, dashArray: '5 9', opacity: isDark ? 0.48 : 0.62, interactive: false,
        }).addTo(g);
      }
    }
  }, [live?.campus, isDark]);

  // Sync imperative Leaflet markers with new telemetry without jumping
  useEffect(() => {
    const layer = planesLayerRef.current;
    if (!layer) return;
    const trackers = trackersRef.current;
    const nowMs = performance.now();
    const activeIds = new Set<string>();

    for (const ac of airborne) {
      activeIds.add(ac.icao24);
      const isSelected = activePlane?.icao24 === ac.icao24;
      const meta = intentMeta(ac.intent, isDark);
      const tooltipText = `<div style="font-size:11px;font-weight:600;">${ac.callsign} · ${ac.airlineName} · ${meta.short}</div>`;
      const existing = trackers.get(ac.icao24);

      if (existing) {
        // Blend smoothly from where the plane visually is right now to the new packet's track
        existing.blendFromLat = existing.curLat;
        existing.blendFromLon = existing.curLon;
        existing.baseLat = ac.lat;
        existing.baseLon = ac.lon;
        existing.receivedAtMs = nowMs - (ac.seenPosSec || 0) * 1000;
        existing.ac = ac;
        existing.marker.setIcon(createPlaneIcon(ac, isSelected, isDark));
        existing.marker.setZIndexOffset(isSelected ? 1000 : 100);
        existing.marker.setTooltipContent(tooltipText);
        existing.polyline.setStyle({
          color: meta.color,
          weight: isSelected ? 2.8 : 1.8,
          opacity: isSelected ? 0.9 : isDark ? 0.45 : 0.58,
        });
      } else {
        const polyline = L.polyline(ac.trail.length >= 2 ? ac.trail : [[ac.lat, ac.lon]], {
          color: meta.color,
          weight: isSelected ? 2.8 : 1.8,
          opacity: isSelected ? 0.9 : isDark ? 0.45 : 0.58,
          interactive: false,
        }).addTo(layer);

        const marker = L.marker([ac.lat, ac.lon], {
          icon: createPlaneIcon(ac, isSelected, isDark),
          zIndexOffset: isSelected ? 1000 : 100,
        })
          .bindTooltip(tooltipText, { direction: 'top', offset: [0, -14] })
          .on('click', () => setSelectedHex(ac.icao24))
          .addTo(layer);

        trackers.set(ac.icao24, {
          ac,
          marker,
          polyline,
          baseLat: ac.lat,
          baseLon: ac.lon,
          blendFromLat: ac.lat,
          blendFromLon: ac.lon,
          curLat: ac.lat,
          curLon: ac.lon,
          receivedAtMs: nowMs - (ac.seenPosSec || 0) * 1000,
        });
      }
    }

    for (const [id, tracker] of trackers.entries()) {
      if (!activeIds.has(id)) {
        layer.removeLayer(tracker.marker);
        layer.removeLayer(tracker.polyline);
        trackers.delete(id);
      }
    }
  }, [airborne, activePlane?.icao24, isDark]);

  // 60fps Dead-Reckoning Animation Loop — smooth continuous airplane & trail motion between polls
  useEffect(() => {
    let rafId = 0;
    let lastDistTick = 0;

    const tick = (nowMs: number) => {
      for (const t of trackersRef.current.values()) {
        const elapsedSec = Math.max(0, (nowMs - t.receivedAtMs) / 1000);
        const [predLat, predLon] = extrapolateLatLon(
          t.baseLat,
          t.baseLon,
          t.ac.speedKmh,
          t.ac.trackDeg,
          elapsedSec
        );
        // Smooth 650ms blend after each API update so there is never a teleport jump
        const blendT = Math.min(1, elapsedSec / 0.65);
        const eased = 1 - (1 - blendT) * (1 - blendT);
        t.curLat = t.blendFromLat + (predLat - t.blendFromLat) * eased;
        t.curLon = t.blendFromLon + (predLon - t.blendFromLon) * eased;

        t.marker.setLatLng([t.curLat, t.curLon]);
        if (t.ac.trail.length >= 1) {
          t.polyline.setLatLngs([...t.ac.trail, [t.curLat, t.curLon]]);
        }
      }

      // Gently refresh selected plane's live distance readout once per second
      if (nowMs - lastDistTick > 900) {
        lastDistTick = nowMs;
        const targetId = activePlane?.icao24;
        if (targetId) {
          const tr = trackersRef.current.get(targetId);
          if (tr) {
            setLiveDistKm(Number(haversineKm(tr.curLat, tr.curLon, IITD_LAT, IITD_LON).toFixed(1)));
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [activePlane?.icao24]);

  const flow = live?.flow;
  const isLandingFlow = flow?.mode !== 'eastbound_takeoffs';
  const activeMeta = activePlane ? intentMeta(activePlane.intent, isDark) : null;
  const qutubTimes =
    activePlane?.altitudeAglM != null && activePlane.altitudeAglM > 0
      ? Math.max(1, Math.round(activePlane.altitudeAglM / QUTUB_MINAR_M))
      : null;

  const routeHeadline = activePlane
    ? activePlane.origin && activePlane.destination
      ? `${activePlane.origin.city} → ${activePlane.destination.city}`
      : activeMeta?.fallbackTitle || activePlane.airlineName
    : '';

  const shownDistKm =
    liveDistKm != null && activePlane ? liveDistKm : activePlane?.distToIitdKm ?? 0;

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={containerRef} className="h-full w-full" />

      {/* Quiet Cockpit Compass Ticks */}
      <div className="pointer-events-none absolute inset-x-0 top-3 z-[410] hidden justify-center sm:flex">
        <span className="font-mono-num text-[10px] font-bold tracking-[0.2em] text-slate-500/80 dark:text-slate-400/70">N</span>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[410] hidden justify-center sm:flex">
        <span className="font-mono-num text-[10px] font-bold tracking-[0.2em] text-slate-500/80 dark:text-slate-400/70">S</span>
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-3 z-[410] hidden items-center sm:flex">
        <span className="font-mono-num text-[10px] font-bold text-slate-500/80 dark:text-slate-400/70">W</span>
      </div>
      <div className="pointer-events-none absolute inset-y-0 right-3 z-[410] hidden items-center sm:flex">
        <span className="font-mono-num text-[10px] font-bold text-slate-500/80 dark:text-slate-400/70">E</span>
      </div>

      {/* Top-Left: Live Truth Pill + Expandable Nearby Planes Drawer */}
      <div
        ref={listWrapRef}
        className="absolute left-3 top-3 z-[460] flex max-w-[calc(100%-64px)] flex-col items-start gap-2 sm:left-6 sm:top-5"
      >
        <div className="flex items-center gap-2">
          <button
            onClick={() => setListOpen((v) => !v)}
            className="hud-glass flex min-w-0 cursor-pointer items-center gap-2.5 rounded-2xl px-3 py-2 text-left transition hover:brightness-105 sm:px-3.5 sm:py-2.5"
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                isLandingFlow
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'bg-[#2D7A8A]/15 text-[#1E5C6A] dark:bg-sky-500/15 dark:text-sky-300'
              }`}
            >
              {isLandingFlow ? (
                <ArrowDownRight className="h-4 w-4 stroke-[2.4]" />
              ) : (
                <ArrowUpRight className="h-4 w-4 stroke-[2.4]" />
              )}
            </span>
            <div className="min-w-0 leading-tight">
              <div className="truncate font-display text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                {airborne.length} planes nearby
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {flow
                  ? `${flow.landing} landing · ${flow.takeoff} taking off${flow.passing > 0 ? ` · ${flow.passing} passing` : ''}`
                  : 'Scanning Delhi sky…'}
              </div>
            </div>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                listOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <button
            onClick={() => {
              setSelectedHex(null);
              const isNarrow = window.innerWidth < 640;
              mapRef.current?.setView(
                isNarrow ? [28.535, 77.152] : DEFAULT_CENTER,
                isNarrow ? 11 : 12,
                { animate: true }
              );
            }}
            title="Recenter on IIT Delhi"
            className="hud-glass flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-2xl text-emerald-700 transition hover:scale-105 sm:h-11 sm:w-11 dark:text-emerald-400"
          >
            <Crosshair className="h-4 w-4" />
          </button>
        </div>

        {/* Expandable Mini-List: What Every Nearby Plane Is Doing */}
        {listOpen && (
          <div className="hud-glass-strong w-[310px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl sm:w-[340px]">
            <div className="flex items-center justify-between border-b border-slate-900/8 px-3.5 py-2.5 text-[11px] font-semibold text-slate-500 dark:border-white/10 dark:text-slate-400">
              <span>What each nearby plane is doing</span>
              <button
                onClick={() => setListOpen(false)}
                aria-label="Close list"
                className="cursor-pointer rounded-md p-0.5 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="max-h-64 divide-y divide-slate-900/6 overflow-y-auto dark:divide-white/6">
              {airborne.map((ac) => {
                const m = intentMeta(ac.intent, isDark);
                const selected = activePlane?.icao24 === ac.icao24;
                const hasRoute = Boolean(ac.origin && ac.destination);
                const route = hasRoute ? `${ac.origin!.city} → ${ac.destination!.city}` : m.short;
                return (
                  <button key={ac.icao24} onClick={() => focusPlane(ac)} className={`flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs transition ${selected ? 'bg-slate-900/6 dark:bg-white/10' : 'hover:bg-slate-900/4 dark:hover:bg-white/5'}`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${m.dotClass}`} />
                        <span className="truncate font-semibold text-slate-900 dark:text-white">{route}</span>
                      </div>
                      <div className="mt-0.5 truncate pl-4 text-[11px] text-slate-500 dark:text-slate-400">
                        {ac.airlineName} · <span className="font-mono-num">{ac.callsign}</span>
                        {hasRoute ? ` · ${m.short}` : ''}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono-num text-[11px]">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {formatAltitude(ac.altitudeAglM)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {ac.distToIitdKm.toFixed(1)} km
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Bottom-Left: Simplified Cockpit Flight Card (Zero Jargon, Verifiable Flight Code) */}
      <div className="absolute bottom-3 left-3 right-3 z-[450] sm:bottom-6 sm:left-6 sm:right-auto sm:w-[390px]">
        {activePlane && activeMeta ? (
          <div className="hud-glass-strong rounded-3xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2 text-xs">
                <span className={`h-2 w-2 shrink-0 rounded-full ${activeMeta.dotClass}`} />
                <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                  {activePlane.airlineName}
                </span>
                <span className="text-slate-400 dark:text-slate-500">·</span>
                <span className="shrink-0 text-slate-500 dark:text-slate-400">
                  {activeMeta.short}
                </span>
              </div>

              {airborne.length > 1 && (
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    onClick={() => cyclePlane(-1)}
                    aria-label="Previous plane"
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-900/8 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="font-mono-num text-[10px] text-slate-400">
                    {activeIdx + 1}/{airborne.length}
                  </span>
                  <button
                    onClick={() => cyclePlane(1)}
                    aria-label="Next plane"
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-900/8 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="mt-3 flex items-center gap-3.5 sm:gap-4">
              <HorizonOrb intent={activePlane.intent} theme={theme} size={54} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl dark:text-white">
                  {routeHeadline}
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  {qutubTimes
                    ? `About ${qutubTimes}× as high as Qutub Minar`
                    : activePlane.aircraftDesc}
                </p>
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-3 gap-3 border-t border-slate-900/8 pt-3 dark:border-white/10">
              <div>
                <div className="font-mono-num text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                  {formatAltitude(activePlane.altitudeAglM)}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">high</div>
              </div>
              <div>
                <div className="font-mono-num text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                  {activePlane.speedKmh ? `${activePlane.speedKmh}` : '—'}
                  <span className="ml-0.5 text-xs font-normal text-slate-500">km/h</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">speed</div>
              </div>
              <div>
                <div className="font-mono-num text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                  {shownDistKm.toFixed(1)}
                  <span className="ml-0.5 text-xs font-normal text-slate-500">km</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">from IITD</div>
              </div>
            </div>

            {/* Clean Verifiable Flight Number + External Live Proof Link (Zero Raw Hex Clutter) */}
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-900/8 pt-2.5 text-[11px] dark:border-white/10">
              <span className="truncate text-slate-500 dark:text-slate-400">
                Flight{' '}
                <strong className="font-mono-num text-slate-900 dark:text-white">
                  {activePlane.callsign}
                </strong>
              </span>
              <a
                href={`https://globe.adsbexchange.com/?icao=${encodeURIComponent(activePlane.icao24)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#2D7A8A] transition hover:underline dark:text-sky-300"
              >
                Verify live
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        ) : (
          <div className="hud-glass-strong flex items-center gap-3 rounded-3xl px-5 py-4 text-sm text-slate-600 dark:text-slate-300">
            <span className="h-2.5 w-2.5 animate-ping rounded-full bg-emerald-500" />
            Scanning the sky above IIT Delhi…
          </div>
        )}
      </div>

      {/* Minimal Legend (Desktop) */}
      <div className="hud-glass pointer-events-none absolute bottom-6 right-6 z-[450] hidden items-center gap-4 rounded-2xl px-3.5 py-2 text-[11px] font-medium text-slate-600 md:flex dark:text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-500 dark:bg-amber-400" />
          Landing
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#2D7A8A] dark:bg-sky-400" />
          Taking off
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-violet-500 dark:bg-violet-400" />
          Passing over
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
          IIT Delhi
        </span>
      </div>
    </div>
  );
}
