import { useSyncExternalStore } from 'react';
function subscribe(update: () => void) {
  window.addEventListener('popstate', update);
  window.addEventListener('hashchange', update);
  return () => { window.removeEventListener('popstate', update); window.removeEventListener('hashchange', update); };
}
function snapshot(): string { return window.location.href; }
export function useCinemaLocation() {
  // React checks the snapshot after subscribing, including redirects from child effects.
  const href = useSyncExternalStore(subscribe, snapshot, snapshot);
  const url = new URL(href);
  return { pathname: url.pathname, search: url.search };
}
