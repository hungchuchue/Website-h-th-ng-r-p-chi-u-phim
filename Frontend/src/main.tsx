import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { isCinemaPath } from './utils/cinema-routing';

// Each application owns its styles and session. Navigation across their boundary
// loads a document; Cinema's internal routes continue to use the History API.
const SelectedApp = lazy(isCinemaPath(window.location.pathname)
  ? () => import('./CinemaApp')
  : () => import('./CmsApp'));

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Application root element is missing.');
const root = createRoot(rootElement);
root.render(
  <StrictMode>
    <Suspense fallback={<p role="status">Đang tải…</p>}><SelectedApp /></Suspense>
  </StrictMode>,
);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
