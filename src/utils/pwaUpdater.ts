import { registerSW } from 'virtual:pwa-register';

export interface PWAUpdateState {
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  checking: boolean;
  updating: boolean;
  lastCheckedAt: number | null;
}

type Listener = (state: PWAUpdateState) => void;

const CURRENT_VERSION =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()
    ? __APP_VERSION__
    : 'dev';

let state: PWAUpdateState = {
  currentVersion: CURRENT_VERSION,
  latestVersion: null,
  hasUpdate: false,
  checking: false,
  updating: false,
  lastCheckedAt: null,
};

const listeners = new Set<Listener>();
let initialized = false;
let swRegistration: ServiceWorkerRegistration | null = null;
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let reloadingForControllerChange = false;
let lastCheckTimestamp = 0;

function emit() {
  for (const listener of listeners) {
    listener(state);
  }
}

function setState(patch: Partial<PWAUpdateState>) {
  state = { ...state, ...patch };
  emit();
}

export function getPWAUpdateState(): PWAUpdateState {
  return state;
}

export function subscribePWAUpdate(listener: Listener): () => void {
  listeners.add(listener);
  listener(state);
  return () => {
    listeners.delete(listener);
  };
}

function safeReloadPage() {
  if (reloadingForControllerChange) return;
  reloadingForControllerChange = true;
  // Prevent infinite reload loops if a proxy serves stale content
  try {
    const key = 'volant_last_auto_reload_at';
    const prev = Number(sessionStorage.getItem(key) || '0');
    const now = Date.now();
    if (now - prev < 8000) {
      reloadingForControllerChange = false;
      return;
    }
    sessionStorage.setItem(key, String(now));
  } catch {
    // Ignore storage restrictions
  }
  window.location.reload();
}

export async function checkForPWAUpdates(options?: {
  force?: boolean;
}): Promise<{ hasUpdate: boolean; latestVersion: string | null }> {
  const now = Date.now();
  if (!options?.force && now - lastCheckTimestamp < 12_000) {
    return { hasUpdate: state.hasUpdate, latestVersion: state.latestVersion };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { hasUpdate: state.hasUpdate, latestVersion: state.latestVersion };
  }

  lastCheckTimestamp = now;
  setState({ checking: true });

  let foundUpdate = state.hasUpdate;
  let latestVersion = state.latestVersion;

  try {
    // 1. Ask browser to check for a new Service Worker byte-for-byte
    if (swRegistration) {
      try {
        await swRegistration.update();
        if (swRegistration.waiting) {
          foundUpdate = true;
        }
      } catch {
        // Offline or transient SW check error
      }
    } else if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          swRegistration = reg;
          await reg.update();
          if (reg.waiting) {
            foundUpdate = true;
          }
        }
      } catch {
        // Ignore
      }
    }

    // 2. Compare deployed /version.json against bundled __APP_VERSION__
    // Works even if iOS/Android WebView delayed checking sw.js
    const resp = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
      },
    });
    if (resp.ok) {
      const data = (await resp.json().catch(() => null)) as {
        version?: string;
      } | null;
      if (data?.version && typeof data.version === 'string') {
        latestVersion = data.version;
        if (
          CURRENT_VERSION !== 'dev' &&
          data.version !== 'dev' &&
          data.version !== CURRENT_VERSION
        ) {
          foundUpdate = true;
        }
      }
    }
  } catch {
    // Ignore network errors while offline
  } finally {
    setState({
      checking: false,
      hasUpdate: foundUpdate,
      latestVersion,
      lastCheckedAt: Date.now(),
    });
  }

  return { hasUpdate: foundUpdate, latestVersion };
}

export async function applyPWAUpdateNow(): Promise<void> {
  if (state.updating) return;
  setState({ updating: true });

  try {
    // 1. Clear Workbox & browser Cache Storage (preserves localStorage login!)
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }

    // 2. Tell any waiting SW to activate immediately
    if (swRegistration?.waiting) {
      swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    } else if (updateSWFn) {
      try {
        await updateSWFn(false);
      } catch {
        // Fallback to manual reload below
      }
    }

    // 3. Re-check SW registration so fresh assets are picked up on reload
    if ('serviceWorker' in navigator) {
      const reg = swRegistration || (await navigator.serviceWorker.getRegistration());
      if (reg) {
        try {
          await reg.update();
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        } catch {
          // Ignore
        }
      }
    }
  } finally {
    // Give waiting SW a brief moment to claim clients before reloading
    setTimeout(() => {
      safeReloadPage();
    }, 250);
  }
}

export function initPWAUpdater(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const hadControllerAtBoot = Boolean(
    'serviceWorker' in navigator && navigator.serviceWorker.controller
  );

  // Auto-reload seamlessly when a newly installed SW claims control
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadControllerAtBoot) {
        safeReloadPage();
      }
    });
  }

  updateSWFn = registerSW({
    immediate: true,
    onNeedRefresh() {
      setState({ hasUpdate: true });
    },
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        swRegistration = registration;
        if (registration.waiting) {
          setState({ hasUpdate: true });
        }
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (
              installing.state === 'installed' &&
              navigator.serviceWorker.controller
            ) {
              setState({ hasUpdate: true });
            }
          });
        });
      }
    },
  });

  // Initial check shortly after mount
  setTimeout(() => {
    void checkForPWAUpdates({ force: true });
  }, 2000);

  // Check whenever user resumes the installed PWA from background (critical for iOS & Android!)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForPWAUpdates();
    }
  });

  // Check when restored from iOS Safari bfcache
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      void checkForPWAUpdates({ force: true });
    }
  });

  // Check when connectivity returns
  window.addEventListener('online', () => {
    void checkForPWAUpdates({ force: true });
  });

  // Periodic background check every 60 seconds while open
  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkForPWAUpdates();
    }
  }, 60_000);
}
