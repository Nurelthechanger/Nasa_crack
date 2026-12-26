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
    <article aria-labelledby={`var-${code}`} data-tour="variable-card" className="mt-4">
      <h3 id={`var-${code}`} className="sr-only">
        {v.name}
      </h3>
      <p className="max-w-[70ch] text-[16px] text-ink-1">{v.definition}</p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[14px] text-ink-3">
        <span>{meta.source === 'srb-ceres' ? src.short : <Term id="reanalysis">{src.short}</Term>}</span>
        <span>
          {code}, {meta.units}
        </span>
        <button type="button" className="link" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? t.explore.aboutVarHide : t.explore.aboutVar}
        </button>
      </p>
      {open && (
        <div className="mt-4 grid gap-x-8 gap-y-3 text-[14px] text-ink-2 sm:grid-cols-2">
          <div>
            <h4 className="mb-1 font-semibold text-ink-1">{t.explore.whyChange}</h4>
            <p>{v.why}</p>
          </div>
          <div>
            <h4 className="mb-1 font-semibold text-ink-1">{t.explore.source}</h4>
            <p>{src.detail}</p>
          </div>
        </div>
      )}
      {meta.homogeneousFrom && (
        <p className="mt-3 flex gap-2 text-[14px] text-ink-2">
          <Icon name="warning" size={16} className="mt-0.5 shrink-0 text-warn" />
          {t.solarStep}
        </p>
      )}
    </article>
  );
}
