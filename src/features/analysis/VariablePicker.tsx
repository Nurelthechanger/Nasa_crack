import { useState } from 'react';
import { ALL_CODES, CATALOG, THEMES, type Theme, type VarCode } from '../../data/catalog';
import { useT } from '../../content/i18n';

const codesOf = (th: Theme) => ALL_CODES.filter((c) => CATALOG[c].themes[0] === th);

/** Variables grouped by theme (one tab per theme); each variable appears under its first theme. */
export function VariablePicker({ value, onChange, id = 'var-picker' }: { value: VarCode; onChange: (v: VarCode) => void; id?: string }) {
  const t = useT();
  // the open tab follows the chosen variable (e.g. when a case file or the wizard changes it)
  const [picked, setPicked] = useState<{ theme: Theme; forValue: VarCode } | null>(null);
  const theme = picked && picked.forValue === value ? picked.theme : CATALOG[value].themes[0];
  const setTheme = (th: Theme) => setPicked({ theme: th, forValue: value });
  return (
    <div className="space-y-2" data-tour="variable-picker">
      <label htmlFor={id} className="sr-only">
        {t.explore.variableHeading}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as VarCode)}
        className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-ink-1 sm:hidden"
      >
        {THEMES.map((th) => (
          <optgroup key={th} label={t.themes[th].label}>
            {ALL_CODES.filter((c) => CATALOG[c].themes[0] === th).map((c) => (
              <option key={c} value={c}>
                {t.vars[c].name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <div className="hidden sm:block">
        <div className="flex flex-wrap gap-x-1 gap-y-1 border-b border-line" role="group" aria-label={t.explore.themeHeading}>
          {THEMES.map((th) => {
            const on = th === theme;
            const holdsValue = CATALOG[value].themes[0] === th;
            return (
              <button
                key={th}
                type="button"
                aria-pressed={on}
                onClick={() => setTheme(th)}
                className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-2.5 pb-2 pt-1 text-[13px] transition-colors ${on ? 'border-accent text-ink-1' : 'border-transparent text-ink-3 hover:text-ink-1'}`}
              >
                {t.themes[th].label}
                <span className={`num rounded-full px-1.5 text-[10px] ${holdsValue ? 'bg-accent text-accent-ink' : 'bg-surface-3 text-ink-3'}`}>{codesOf(th).length}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t.explore.variableHeading}>
          {codesOf(theme).map((c) => {
            const active = c === value;
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange(c)}
                className={`rounded-full border px-3 py-1 text-[13px] transition-colors ${
                  active ? 'border-accent bg-accent font-medium text-accent-ink' : 'border-line text-ink-2 hover:border-line-strong hover:text-ink-1'
                }`}
              >
                {t.vars[c].name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
