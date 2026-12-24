import type { Loaded, PointDataset, RegionalDataset } from '../data/types';
import { useT } from '../content/i18n';
import { relativeTime } from '../lib/format';

/** Where the data came from. A full dot = straight from NASA, a ring = a saved copy. */
export function ProvenanceChip({ loaded }: { loaded: Loaded<PointDataset | RegionalDataset> | { provenance: 'uploaded'; data?: undefined; fallbackReason?: string } }) {
  const t = useT();
  const p = loaded.provenance;
  const title = [t.provenance.describe[p], loaded.data?.fetchedAt ? t.provenance.fetched(relativeTime(loaded.data.fetchedAt)) : '', loaded.fallbackReason ? t.provenance.fallback(loaded.fallbackReason) : '']
    .filter(Boolean)
    .join(' ');
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-ink-3" title={title}>
      <span className={`h-[7px] w-[7px] rounded-full border border-current ${p === 'live' ? 'bg-current' : ''}`} aria-hidden="true" />
      <span className="sr-only">{t.provenance.label}: </span>
      {t.provenance[p]}
      {loaded.fallbackReason && <span aria-hidden="true">!</span>}
    </span>
  );
}
