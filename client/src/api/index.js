// Two stores behind the same functions:
//  - remote store: the real Express + SQLite API (when the server is running)
//  - local store:  everything in the browser (the static demo on GitHub Pages, where there is no server)
// connect() asks the API for a health check and picks one. The rest of the app never needs to know which.
import { createRemoteStore } from './remoteStore.js';

export { ApiError, fieldErrors } from './errors.js';

export async function connect() {
  // The static demo build (npm run build:demo) has no server to ask: go straight to browser storage,
  // so there is no failing request to /api/health (it would show as a 404 in the console).
  if (import.meta.env.VITE_DEMO_ONLY === 'true') return openLocalStore();
  try {
    const res = await fetch('api/health', { signal: AbortSignal.timeout(2000), headers: { Accept: 'application/json' } });
    const data = res.ok ? await res.json() : null;
    if (data?.ok && data.service === 'booking-desk') return createRemoteStore();
  } catch {
    // No API answering (static hosting): fall through to browser storage.
  }
  return openLocalStore();
}

// Loaded on demand: the remote build does not need the demo seed and hashing code up front.
async function openLocalStore() {
  const { createLocalStore } = await import('./localStore.js');
  return createLocalStore({ storage: window.localStorage });
}
