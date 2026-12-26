import { useEffect, useState } from 'react';
import { CATALOG, VAR_CODES } from '../../data/catalog';
import type { Loaded, PointDataset } from '../../data/types';
import { useT } from '../../content/i18n';
import { Modal } from '../../components/Modal';
import { VerdictLabel } from '../../components/VerdictLabel';
import { YearBars } from '../../components/YearBars';
import { Term } from '../../components/Term';
import { Icon } from '../../components/Icon';
import { ProvenanceChip } from '../../components/ProvenanceChip';
import { downloadText, slug, toCsv } from '../../lib/download';
import { autoDecimals, changeUnits, fmt, fmtPEq, fmtSigned } from '../../lib/format';
import { toneColor, toneOf } from '../../lib/palette';
import { useCountUp } from '../../lib/useCountUp';
import { useStore } from '../../state/store';
import { analysisWorker } from '../../workers/client';
import type { ScanRow } from '../../workers/analysisCore';

function EvidenceCard({ row, onOpen }: { row: ScanRow; onOpen: () => void }) {
  const t = useT();
  const animated = useCountUp(row.perDecade);
  const color = toneColor(toneOf(row.perDecade, row.code));
  const insufficient = row.verdict === 'insufficient';
  const name = t.vars[row.code].name;
  return (
    <li className="tile group relative flex flex-col p-4 sm:p-5">
      <h3 className="flex items-start justify-between gap-2 text-[16px] font-semibold leading-snug">
        <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:rounded-2xl after:content-['']">
          {name}
          <span className="sr-only">. {t.scan.open}</span>
        </button>
        <Icon name="right" size={18} className="mt-0.5 text-ink-3 group-hover:text-ink-1" />
      </h3>
      {insufficient ? (
        <p className="mt-2 text-[14px] text-ink-3">{row.warnings.includes('constant') ? t.warnings.constant : t.verdict.explain.insufficient}</p>
      ) : (
        <>
          <p className="mt-1.5 text-[30px] font-semibold leading-tight tracking-[-0.03em]" style={{ color }}>
            {fmtSigned(animated, autoDecimals(row.perDecade))}
            <span className="ml-1.5 text-[13px] font-normal tracking-normal text-ink-3">
              {changeUnits(CATALOG[row.code].annualUnits)} {t.common.perDecade}
            </span>
          </p>
          <div className="mb-3 mt-2">
            <YearBars years={row.spark} code={row.code} verdict={row.verdict} height={56} label={t.scan.sparkLabel(name)} />
          </div>
          <VerdictLabel verdict={row.verdict} live={false} className="text-[14px]" />
          <p className="mt-0.5 text-[13px] text-ink-3">
            {row.from}–{row.to}, {fmtPEq(row.p)}, {fmtPEq(row.q, 'q')}, S/N {fmt(row.signalToNoise, 1)}
          </p>
        </>
      )}
      {row.warnings.includes('possible-step') && (
        <p className="mt-1.5 text-[13px] text-ink-1">
          <Icon name="warning" size={14} className="mr-1.5 inline -translate-y-px text-warn" />
          {t.scan.stepShort}
        </p>
      )}
      {row.verdict !== row.verdictRaw && !insufficient && <p className="mt-1.5 text-[13px] text-ink-3">{t.scan.unadjusted(t.verdict.label[row.verdictRaw])}</p>}
    </li>
  );
}

export default function EvidenceBoard({ loaded, placeName, onClose }: { loaded: Loaded<PointDataset>; placeName: string; onClose: () => void }) {
  const t = useT();
  const { setVar } = useStore();
  const [rows, setRows] = useState<ScanRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setRows(null);
    analysisWorker()
      .scan({ data: loaded.data })
      .then((r) => alive && setRows(r))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [loaded]);

  const sig = rows?.filter((r) => r.verdict === 'significant').length ?? 0;
  const sug = rows?.filter((r) => r.verdict === 'suggestive').length ?? 0;
  const tested = rows?.filter((r) => r.verdict !== 'insufficient').length ?? 0;

  const exportCsv = () => {
    if (!rows) return;
    const csv = toCsv([
      [`# ${t.app.name} — Detective Scan at ${placeName}, ${new Date().toISOString()}`],
      [`# ${t.footer.power}`],
      [`# Source request: ${loaded.data.url}`],
      ['variable', 'from', 'to', 'n_years', 'slope_per_decade', 'ci95_low', 'ci95_high', 'units', 'p_ar1_adjusted', 'q_bh', 'mk_p', 'signal_to_noise', 'verdict_q', 'warnings'],
      ...rows.map((r) => [r.code, r.from, r.to, r.n, r.perDecade, r.ciLow, r.ciHigh, `${CATALOG[r.code].annualUnits}/decade`, r.p, r.q, r.mkP, r.signalToNoise, r.verdict, r.warnings.join(' ')]),
    ]);
    downloadText(`etd-scan-${slug(placeName)}.csv`, csv);
  };

  return (
    <Modal title={t.scan.title} onClose={onClose} wide>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <p className="text-ink-2">{t.scan.subtitle(tested, placeName)}</p>
        <ProvenanceChip loaded={loaded} />
      </div>
      <p className="mb-5 max-w-[80ch] text-[14px] text-ink-3">
        <Term id="q-value">{t.scan.qValue}</Term>: {t.scan.qHelp(rows ? tested : VAR_CODES.length)}
      </p>
      {error && (
        <p role="alert" className="text-warn">
          {error}
        </p>
      )}
      {!rows && !error && (
        <div aria-busy="true">
          <p className="mb-3 text-ink-2">{t.scan.running}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="skeleton h-36" />
            ))}
          </div>
        </div>
      )}
      {rows && (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[17px] font-semibold" role="status">
              {t.scan.summary(sig, sug, tested)}
            </p>
            <button type="button" onClick={exportCsv} className="btn">
              <Icon name="download" size={18} />
              {t.scan.exportCsv}
            </button>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={t.scan.title}>
            {rows.map((r) => (
              <EvidenceCard
                key={r.code}
                row={r}
                onOpen={() => {
                  setVar(r.code);
                  onClose();
                }}
              />
            ))}
          </ul>
          <p className="mt-4 text-[13px] text-ink-3">{t.scan.sortedBy}</p>
        </>
      )}
    </Modal>
  );
}
