import { lazy, Suspense, useMemo, useState } from 'react';
import type { VariableMeta } from '../../data/catalog';
import { CsvParseError, parseCsvSeries, type ParsedSeries } from '../../data/csv';
import { useT } from '../../content/i18n';
import { Modal } from '../../components/Modal';
import { Icon } from '../../components/Icon';
import { ProvenanceChip } from '../../components/ProvenanceChip';
import { useStore } from '../../state/store';
import type { AnnualAggregation } from '../../stats';
import { buildModel } from '../analysis/model';
import { StatsPanel } from '../analysis/StatsPanel';

const TrendChart = lazy(() => import('../analysis/TrendChart'));

/** Analyse a user CSV in the browser (nothing is uploaded anywhere). */
export default function UploadModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { show, theme } = useStore();
  const [parsed, setParsed] = useState<ParsedSeries | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agg, setAgg] = useState<AnnualAggregation>('mean');
  const [units, setUnits] = useState('');
  const [period, setPeriod] = useState<[number, number] | null>(null);
  const [drag, setDrag] = useState(false);

  const readFile = async (f: File) => {
    setError(null);
    try {
      const p = parseCsvSeries(await f.text(), f.name);
      setParsed(p);
      setUnits(p.units);
      setPeriod(null);
    } catch (e) {
      setParsed(null);
      setError(e instanceof CsvParseError ? e.message : t.upload.genericError);
    }
  };

  const model = useMemo(() => {
    if (!parsed) return null;
    const meta = {
      units: units || '—',
      annualUnits: agg === 'sum' ? `${units || '—'}/yr` : units || '—',
      agg,
      validRange: [-Infinity, Infinity],
      firstYear: parsed.start,
      palette: 'neutral',
      decimals: 3,
    } as unknown as VariableMeta;
    const p: [number, number] = period ?? [parsed.start, parsed.end];
    return { meta, m: buildModel(parsed.records, meta, p, 'annual', true) };
  }, [parsed, agg, units, period]);

  return (
    <Modal title={t.upload.title} onClose={onClose} wide>
      <p className="mb-5 max-w-[70ch] text-ink-2">{t.upload.intro}</p>
      <label
        className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[20px] border-2 border-dashed bg-surface-2 p-8 text-center hover:border-ink-1 has-[:focus-visible]:border-ink-1 ${drag ? 'border-ink-1 bg-surface-3' : 'border-line-strong'}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files[0];
          if (f) void readFile(f);
        }}
      >
        <Icon name="upload" size={28} />
        <span className="text-[18px] font-semibold">{t.upload.drop}</span>
        <span className="max-w-[70ch] text-[13px] text-ink-3">{t.upload.formats}</span>
        <input type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" className="sr-only" onChange={(e) => e.target.files?.[0] && void readFile(e.target.files[0])} />
      </label>
      {error && (
        <p role="alert" className="mt-4 flex max-w-[70ch] gap-2.5">
          <Icon name="warning" size={17} className="mt-[3px] shrink-0 text-warn" />
          {error}
        </p>
      )}
      {parsed && model && (
        <div className="mt-7 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 text-[13px]">
            <div>
              <h3 className="display text-[24px] leading-tight">{parsed.name}</h3>
              <div className="mt-1 text-ink-3">{t.upload.summary(parsed.dateColumn, parsed.valueColumn, parsed.rowsUsed, parsed.rowsSkipped, parsed.resolution, parsed.start, parsed.end)}</div>
            </div>
            <ProvenanceChip loaded={{ provenance: 'uploaded' }} />
          </div>
          <div className="flex flex-wrap items-start gap-4 text-[13px]">
            <label className="text-ink-3">
              {t.upload.units}
              <input value={units} onChange={(e) => setUnits(e.target.value)} className="field mt-1 block w-36 text-[15px]" />
            </label>
            <label className="text-ink-3">
              {t.upload.agg}
              <select value={agg} onChange={(e) => setAgg(e.target.value as AnnualAggregation)} className="field mt-1 block text-[15px]">
                <option value="mean">{t.upload.aggMean}</option>
                <option value="sum">{t.upload.aggSum}</option>
              </select>
            </label>
          </div>
          <Suspense fallback={<div className="skeleton h-[320px]" />}>
            <TrendChart model={model.m.chart} show={show} units={units} decimals={3} theme={theme} onPeriodChange={setPeriod} height={320} ariaLabel={parsed.name} />
          </Suspense>
          <StatsPanel m={model.m} info={{ name: parsed.name, annualUnits: model.meta.annualUnits }} />
          {parsed.resolution === 'annual' && <p className="text-[13px] text-ink-3">{t.upload.annualNote}</p>}
        </div>
      )}
    </Modal>
  );
}
