import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export interface MenuItem {
  key: string;
  label: string;
  icon?: IconName;
  onSelect: () => void;
  /** Shown as pressed (a tool that is currently open). */
  active?: boolean;
  disabled?: boolean;
  /** Explains a disabled item. */
  hint?: string;
  testId?: string;
}

/**
 * A button that opens a short list of actions (disclosure pattern: plain
 * buttons in a list, Escape and outside click close it). Used to keep rarely
 * needed tools one click away instead of always on screen.
 */
export function Menu({ label, icon, items, className = 'btn', align = 'left', children }: { label: string; icon?: MenuItem['icon']; items: MenuItem[]; className?: string; align?: 'left' | 'right'; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        root.current?.querySelector<HTMLElement>('button')?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);
  return (
    <div ref={root} className="relative inline-block">
      <button type="button" className={className} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        {icon && <Icon name={icon} size={18} />} {label}
        {children}
        <Icon name="down" size={16} className={`transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>
      <ul id={id} hidden={!open} className={`pop-in sheet absolute z-30 mt-2 min-w-[15rem] !rounded-2xl p-1.5 ${align === 'right' ? 'right-0' : 'left-0'}`}>
        {items.map((it) => (
          <li key={it.key}>
            <button
              type="button"
              disabled={it.disabled}
              title={it.hint}
              aria-pressed={it.active ?? undefined}
              data-testid={it.testId}
              onClick={() => {
                setOpen(false);
                it.onSelect();
              }}
              className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[15px] text-ink-1 hover:bg-surface-2 disabled:opacity-40"
            >
              {it.icon && <Icon name={it.icon} size={18} className="text-ink-3" />}
              <span className="flex-1">{it.label}</span>
              {it.active && <Icon name="check" size={17} />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
