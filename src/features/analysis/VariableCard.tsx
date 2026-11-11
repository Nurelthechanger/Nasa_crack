import { useState } from 'react';
import { CATALOG, type VarCode } from '../../data/catalog';
import { useT } from '../../content/i18n';
import { Term } from '../../components/Term';
import { Icon } from '../../components/Icon';
import { useStore } from '../../state/store';

/**
 * What the chosen variable is: one-line definition and source type always
 * visible, "why it may change" and source details one click away (open by
 * default inside Case Files, where a tour step points at them).
 */
export function VariableCard({ code }: { code: VarCode }) {
  const t = useT();
  const inCase = useStore((s) => s.mode === 'cases');
  const [open, setOpen] = useState(inCase);
  const meta = CATALOG[code];
  const v = t.vars[code];
  const src = t.sources[meta.source];
  return (
    <article aria-labelledby={`var-${code}`} data-tour="variable-card">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 id={`var-${code}`} className="text-[16px] font-semibold">
          {v.name}
        </h3>
        <span className="inline-block rounded border border-line px-1.5 py-px mono text-[10px] uppercase tracking-wider text-ink-2">
          {meta.source === 'srb-ceres' ? src.short : <Term id="reanalysis">{src.short}</Term>}
        </span>
        <span className="mono ml-auto text-[11px] text-ink-3">
          {code} · {meta.units}
        </span>
      </div>
      <p className="mt-1 text-[14px] text-ink-2">{v.definition}</p>
      <button type="button" className="mt-1.5 inline-flex items-center gap-1 text-[13px] text-accent hover:underline" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? t.explore.aboutVarHide : t.explore.aboutVar}
      </button>
      {open && (
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <div>
            <div className="eyebrow mb-1">{t.explore.whyChange}</div>
            <p className="text-[13px] text-ink-2">{v.why}</p>
          </div>
          <div>
            <div className="eyebrow mb-1">{t.explore.source}</div>
            <p className="text-[13px] text-ink-2">{src.detail}</p>
          </div>
        </div>
      )}
      {meta.homogeneousFrom && (
        <p className="mt-2 flex gap-2 text-[13px] text-ink-2">
          <Icon name="warning" size={16} className="mt-0.5 shrink-0 text-stamp-sug" />
          {t.solarStep}
        </p>
      )}
    </article>
  );
}
