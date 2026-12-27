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
      <div className="mx-auto flex h-16 max-w-[1560px] items-center justify-between gap-1 px-3 sm:gap-6 sm:px-5">
        <a
          href="#explore"
          className="flex shrink-0 items-center gap-2.5 rounded-lg max-[359px]:hidden"
          onClick={(e) => {
            e.preventDefault();
            setMode('explore');
          }}
          aria-label={t.app.name}
        >
          <Logo size={28} />
          <span className="hidden text-[17px] font-semibold tracking-[-0.02em] lg:inline">{t.app.name}</span>
        </a>
        <nav aria-label="Modes" className="segments on-page max-sm:gap-0 max-sm:!p-[3px]">
          {NAV.map((n) => (
            <button key={n} type="button" onClick={() => setMode(n)} aria-current={mode === n ? 'page' : undefined} className="segment min-[360px]:max-sm:!px-[7px] max-[359px]:!px-[3px] max-sm:!text-[13px] sm:!px-4 sm:!text-[15px]" data-tour={`nav-${n}`}>
              {t.nav[n]}
            </button>
          ))}
        </nav>
        <button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className="icon-btn !bg-surface-1 hover:!bg-surface-3 max-[359px]:!w-10" aria-label={t.nav.themeToggle} title={theme === 'dark' ? t.nav.themeLight : t.nav.themeDark}>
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
      <div className="space-y-1.5 px-1">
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
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-press focus:px-4 focus:py-2 focus:text-on-press"
      >
        {t.app.skip}
      </a>
      <TopBar />
      <main id="main" className="flex-1 overflow-x-clip pt-2" tabIndex={-1}>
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
