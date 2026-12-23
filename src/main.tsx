import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import './styles/index.css';
import App from './App';
import { startUrlSync, useStore } from './state/store';

document.documentElement.dataset.theme = useStore.getState().theme;
startUrlSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
