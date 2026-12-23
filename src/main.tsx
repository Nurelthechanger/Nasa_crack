import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import './styles/index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoadFailed } from './components/LoadFailed';
import { startUrlSync, useStore } from './state/store';

document.documentElement.dataset.theme = useStore.getState().theme;
startUrlSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={() => <LoadFailed className="h-full" />}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
