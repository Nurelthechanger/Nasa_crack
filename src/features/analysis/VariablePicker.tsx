import { useState } from 'react';
import { ALL_CODES, CATALOG, THEMES, type Theme, type VarCode } from '../../data/catalog';
import { useT } from '../../content/i18n';

const codesOf = (th: Theme) => ALL_CODES.filter((c) => CATALOG[c].themes[0] === th);

/** Variables grouped by theme (one tab per theme); each variable appears under its first theme. */
export function VariablePicker({ value, onChange, id = 'var-picker' }: { value: VarCode; onChange: (v: VarCode) => void; id?: string }) {
  const t = useT();
  // the open tab follows the chosen variable (e.g. when a case file or Sherlock changes it)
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
        className="field h-11 w-full sm:hidden"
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
        <div className="flex flex-wrap gap-x-5 gap-y-1" role="group" aria-label={t.explore.themeHeading}>
          {THEMES.map((th) => {
            const on = th === theme;
            return (
              <button
                key={th}
                type="button"
                aria-pressed={on}
                onClick={() => setTheme(th)}
                className={`py-1 text-[15px] ${on ? 'font-semibold text-ink-1' : 'text-ink-3 hover:text-ink-1'}`}
              >
                {t.themes[th].label}
              </button>
            );
          })}
        </div>
        <div className="-ml-2.5 mt-1.5 flex flex-wrap gap-1" role="radiogroup" aria-label={t.explore.variableHeading}>
          {codesOf(theme).map((c) => {
            return (
              <button key={c} type="button" role="radio" aria-checked={c === value} onClick={() => onChange(c)} className="choice">
                {t.vars[c].name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
