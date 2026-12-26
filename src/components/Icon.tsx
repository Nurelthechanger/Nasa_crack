/** Stroke icons on a 24 px grid. They stand beside a word; only close, theme and arrows stand alone. */
const PATHS = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4.35-4.35',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-6v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z',
  warning: 'M12 4 2.5 20h19L12 4Zm0 6v4m0 3v.5',
  close: 'M6 6l12 12M18 6 6 18',
  down: 'M6 9.5l6 6 6-6',
  right: 'M9.5 6l6 6-6 6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  swap: 'M7 4 3.5 7.5 7 11M3.5 7.5H20M17 13l3.5 3.5L17 20m3.5-3.5H4',
  // tools
  scan: 'M4 6.5l1.5 1.5L8 5M4 12.5 5.5 14 8 11M4 18.5 5.5 20 8 17M12 7h8M12 13h8M12 19h8',
  map: 'M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16',
  time: 'M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4 4v3.5h3.5M12 8v4.3l3 1.7',
  building: 'M5 20.5V5l8-2v17.5M13 9.5h6v11M3 20.5h18M8.5 8.5h1M8.5 12h1M8.5 15.5h1',
  upload: 'M12 16V4.5M7.5 9 12 4.5 16.5 9M4 16v4h16v-4',
  download: 'M12 4v11.5M7.5 11l4.5 4.5 4.5-4.5M4 16v4h16v-4',
  share: 'M10 14 20 4M14 4h6v6M18 14v6H4V6h6',
  report: 'M6 3h8.5L19 7.5V21H6zM14 3v5h5M9 12.5h7M9 16.5h7',
  pin: 'M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.3 12 21 12 21Zm0-13.300a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.600Z',
  region: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 9h6v6H9z',
  table: 'M4 5h16v14H4zM4 10h16M10 5v14',
  sliders: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 5.500v5M9 13.500v5',
  // themes of the variables
  heat: 'M10 13.800V5a2 2 0 1 1 4 0v8.800a4 4 0 1 1-4 0ZM12 9v7',
  water: 'M12 3.500s6.5 6.7 6.5 11a6.5 6.5 0 0 1-13 0c0-4.3 6.5-11 6.5-11Z',
  snow: 'M12 3v18M4.2 7.500l15.6 9M19.8 7.500l-15.6 9M9.5 4.5 12 7l2.5-2.500M9.5 19.5 12 17l2.5 2.5',
  'sun-clouds': 'M8 5.500A3.5 3.5 0 0 0 5.6 11.500M8 2v1M2.5 8.500h1M3.8 4.300l.8.8M12.2 4.300l-.8.8M9.5 19.500h8a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.5-1 4 4 0 0 0 1.1 8Z',
  wind: 'M3 9h11a2.75 2.75 0 1 0-2.6-3.600M3 13h15.500a2.75 2.75 0 1 1-2.6 3.600M3 17h7a2 2 0 1 1-1.9 2.6',
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d={PATHS[name]} />
    </svg>
  );
}
