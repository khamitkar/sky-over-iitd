import type { FlightIntent, ThemeMode } from '../types';

interface HorizonOrbProps {
  intent: FlightIntent;
  theme: ThemeMode;
  size?: number;
}

function pitchOffsetForIntent(intent: FlightIntent): number {
  switch (intent) {
    case 'landing_delhi':
      return 6;
    case 'takeoff_delhi':
      return -6;
    case 'passing_over':
    case 'on_ground':
      return 0;
  }
}

export function HorizonOrb({ intent, theme, size = 54 }: HorizonOrbProps) {
  const isDark = theme === 'dark';
  const pitchY = pitchOffsetForIntent(intent);

  const skyTop = isDark ? '#0284C7' : '#2D7A8A';
  const skyBot = isDark ? '#38BDF8' : '#74B2BF';
  const earthTop = isDark ? '#D97706' : '#C98348';
  const earthBot = isDark ? '#92400E' : '#8F5B35';
  const ringStroke = isDark ? 'rgba(148,163,184,0.35)' : 'rgba(17,24,39,0.2)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 60 60"
      className="shrink-0 select-none"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={`orb-clip-${theme}-${size}`}>
          <circle cx="30" cy="30" r="27" />
        </clipPath>
        <linearGradient id={`orb-sky-${theme}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={skyTop} />
          <stop offset="100%" stopColor={skyBot} />
        </linearGradient>
        <linearGradient id={`orb-earth-${theme}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={earthTop} />
          <stop offset="100%" stopColor={earthBot} />
        </linearGradient>
      </defs>

      <g clipPath={`url(#orb-clip-${theme}-${size})`}>
        <rect x="0" y={-12 + pitchY} width="60" height="42" fill={`url(#orb-sky-${theme})`} />
        <rect x="0" y={30 + pitchY} width="60" height="42" fill={`url(#orb-earth-${theme})`} />
        <line x1="2" y1={30 + pitchY} x2="58" y2={30 + pitchY} stroke="#FFFFFF" strokeOpacity="0.92" strokeWidth="1.4" />
        <path d="M 15 30 L 25 30 L 25 34 M 45 30 L 35 30 L 35 34" fill="none" stroke="#060913" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M 15 30 L 25 30 L 25 34 M 45 30 L 35 30 L 35 34" fill="none" stroke="#FDE047" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="30" cy="30" r="2.2" fill="#FDE047" stroke="#060913" strokeWidth="0.9" />
      </g>

      <circle cx="30" cy="30" r="27" fill="none" stroke={ringStroke} strokeWidth="1.5" />
    </svg>
  );
}
