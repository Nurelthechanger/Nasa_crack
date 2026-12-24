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

const NAV: Mode[] = ['explore', 'cases', 'compare', 'learn'];

function TopBar() {
  const t = useT();
  const { mode, setMode, theme, setTheme } = useStore(useShallow((s) => ({ mode: s.mode, setMode: s.setMode, theme: s.theme, setTheme: s.setTheme })));
  return (
    <header className="sticky top-0 z-40 bg-bg">
      <div className="mx-auto flex h-14 max-w-[1560px] items-center gap-4 px-3 max-[359px]:gap-2.5 sm:gap-8 sm:px-5">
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
          <span className="hidden text-[15px] font-semibold md:inline">{t.app.name}</span>
        </a>
        <nav aria-label="Modes" className="flex gap-3.5 max-[359px]:gap-2.5 sm:gap-6">
          {NAV.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setMode(n)}
              aria-current={mode === n ? 'page' : undefined}
              className={`whitespace-nowrap py-2 text-[14px] max-[359px]:text-[13px] sm:text-[15px] ${mode === n ? 'text-ink-1' : 'text-ink-3 hover:text-ink-1'}`}
              data-tour={`nav-${n}`}
            >
              {t.nav[n]}
            </button>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="-mr-2 ml-auto shrink-0 p-2 text-ink-3 hover:text-ink-1"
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
    <footer className="mx-auto mt-10 w-full max-w-[1560px] px-3 pb-8 text-[13px] text-ink-3 sm:px-5">
      <div className="space-y-1.5 border-t border-line pt-5">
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
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:bg-ink-1 focus:px-3 focus:py-1 focus:text-bg"
      >
        {t.app.skip}
      </a>
      <TopBar />
      <main id="main" className="flex-1 overflow-x-clip pt-3" tabIndex={-1}>
        <div key={mode}>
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
