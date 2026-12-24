import { lazy, Suspense, useEffect } from 'react';
import { useT } from './content/i18n';
import { Icon } from './components/Icon';
import { Logo } from './components/Logo';
import { useStore } from './state/store';
import type { Mode } from './state/url';
import { ExploreView } from './features/explore/ExploreView';
import { useShallow } from 'zustand/react/shallow';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoadFailed } from './components/LoadFailed';

const CaseFilesView = lazy(() => import('./features/case-files/CaseFilesView'));
const CompareView = lazy(() => import('./features/compare/CompareView'));
const LearnView = lazy(() => import('./features/learn/LearnView'));

const NAV: { mode: Mode; icon: string }[] = [
  { mode: 'explore', icon: 'globe' },
  { mode: 'cases', icon: 'folder' },
  { mode: 'compare', icon: 'compare' },
  { mode: 'learn', icon: 'book' },
];

function TopBar() {
  const t = useT();
  const { mode, setMode, theme, setTheme } = useStore(useShallow((s) => ({ mode: s.mode, setMode: s.setMode, theme: s.theme, setTheme: s.setTheme })));
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-[color-mix(in_srgb,var(--bg)_97%,transparent)]">
      <div className="mx-auto flex h-14 max-w-[1560px] items-center gap-2 px-3 sm:px-5">
        <a
          href="#explore"
          className="flex shrink-0 items-center gap-2.5"
          onClick={(e) => {
            e.preventDefault();
            setMode('explore');
          }}
          aria-label={t.app.name}
        >
          <Logo />
          <span className="display hidden text-[17px] font-bold text-ink-1 sm:inline">{t.app.name}</span>
        </a>
        <nav aria-label="Modes" className="ml-auto flex h-full items-stretch sm:ml-6 sm:gap-1">
          {NAV.map((n) => (
            <button
              key={n.mode}
              type="button"
              onClick={() => setMode(n.mode)}
              aria-current={mode === n.mode ? 'page' : undefined}
              className={`nav-item inline-flex min-w-[3.25rem] flex-col items-center justify-center gap-0.5 px-1.5 text-[10px] md:flex-row md:gap-2 md:px-3 md:text-[14px] ${mode === n.mode ? 'text-ink-1' : 'text-ink-3 hover:text-ink-1'}`}
              data-tour={`nav-${n.mode}`}
            >
              <Icon name={n.icon} size={17} />
              <span>{t.nav[n.mode]}</span>
            </button>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="press shrink-0 rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-ink-1 sm:ml-auto"
          aria-label={t.nav.themeToggle}
          title={theme === 'dark' ? t.nav.themeLight : t.nav.themeDark}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
      </div>
    </header>
  );
}

function Footer() {
  const t = useT();
  return (
    <footer className="border-t border-line px-3 py-6 text-[12px] text-ink-3 sm:px-5">
      <div className="mx-auto max-w-[1560px] space-y-1">
        <p>{t.footer.power}</p>
        <p>{t.footer.gibs}</p>
        <p>{t.footer.detail}</p>
        <p>{t.footer.disclaimer}</p>
      </div>
    </footer>
  );
}

export default function App() {
  const t = useT();
  const { mode, theme } = useStore(useShallow((s) => ({ mode: s.mode, theme: s.theme })));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    document.title = `${t.app.name} — ${t.nav[mode]}`;
  }, [mode, t]);
  return (
    <div className="flex min-h-full flex-col">
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          (document.getElementById('analysis') ?? document.getElementById('main'))?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-1 focus:text-accent-ink">
        {t.app.skip}
      </a>
      <TopBar />
      <main id="main" className="flex-1 overflow-x-clip pt-4" tabIndex={-1}>
        <div key={mode} className="view-enter">
          <ErrorBoundary fallback={() => <LoadFailed className="min-h-[50vh]" />}>
            {mode === 'explore' && <ExploreView />}
            <Suspense fallback={<div className="mx-auto max-w-5xl p-6"><div className="skeleton h-64" /></div>}>
              {mode === 'cases' && <CaseFilesView />}
              {mode === 'compare' && <CompareView />}
              {mode === 'learn' && <LearnView />}
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>
      <Footer />
    </div>
  );
}
