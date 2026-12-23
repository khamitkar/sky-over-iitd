export const QUTUB_MINAR_M = 73;

export function formatHourIst(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

export function formatHourRangeIst(hour: number): string {
  return `${formatHourIst(hour)} – ${formatHourIst((hour + 1) % 24)}`;
}

export function getCurrentIstHour(): number {
  return new Date(Date.now() + 5.5 * 3600 * 1000).getUTCHours();
}

export function formatAltitude(meters: number | null | undefined): string {
  if (meters == null || meters <= 0) return '—';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}
