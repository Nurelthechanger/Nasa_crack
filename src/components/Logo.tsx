/** Our own mark: a magnifying glass with a rising trend line in it. */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="10.25" cy="10.25" r="8" />
      <path d="M16.1 16.1 22 22M5.9 12.6l3-2.5 2 1.6 3.7-4" />
    </svg>
  );
}
