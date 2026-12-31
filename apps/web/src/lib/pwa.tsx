import { create } from 'zustand';
import { getLogoUrl } from '../components/Logo.tsx';
import { Button } from '../components/ui/button.tsx';
import { countEvent, noteAlertOpening } from './analytics.ts';
import { markUnattended } from './time-zone.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

const useWaitingWorker = create<{ worker?: ServiceWorker }>(() => ({}));
let isApplying = false;
let lastTouch = Date.now();

export const useUpdate = () => useWaitingWorker(({ worker }) => !!worker);

function applyUpdate() {
  isApplying = true;
  const { worker } = useWaitingWorker.getState();

  if (worker) {
    worker.postMessage('apply');
  } else {
    location.reload();
  }
}

export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true;

export const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const HEALED_KEY = 'dresser:healed';

const isServerThere = () =>
  fetch('/healthz', { cache: 'no-store' }).then(
    answer => answer.ok,
    () => false,
  );

async function waitForServer() {
  while (!(await isServerThere())) {
    await new Promise(resolve => setTimeout(resolve, 3 * SECOND));
  }
}

async function repairApp() {
  await waitForServer();
  sessionStorage.setItem(HEALED_KEY, String(Date.now()));

  if (useWaitingWorker.getState().worker) {
    applyUpdate();
    return;
  }

  if (navigator.serviceWorker?.controller) {
    for (const name of await caches.keys()) {
      if (name.startsWith('dresser-shell-')) {
        await caches.delete(name);
      }
    }
  }

  location.reload();
}

function repairOnMissingFiles() {
  let isHealing = false;

  addEventListener('vite:preloadError', event => {
    const healedAt = Number(sessionStorage.getItem(HEALED_KEY) ?? 0);
    if (Date.now() - healedAt < MINUTE) {
      return;
    }

    event.preventDefault();

    if (isHealing) {
      return;
    }

    isHealing = true;
    setTimeout(repairApp, 500);
  });
}

function listenToWorker(workers: ServiceWorkerContainer) {
  let hadController = !!workers.controller;

  workers.addEventListener('controllerchange', () => {
    if (hadController) {
      location.reload();
      return;
    }

    hadController = true;
    fetch('/api/session').catch(() => {});
    dispatchEvent(new Event('dresser:fresh'));
  });

  workers.addEventListener('message', ({ data }) => {
    if (data?.type === 'go' && typeof data.hash === 'string') {
      location.hash = data.hash || '#today';
      countEvent('alert opened', { kind: String(data.alert) });
    }

    if (data?.type === 'fresh') {
      dispatchEvent(new Event('dresser:fresh'));
    }
  });
}

function noteTouches() {
  const noteTouch = () => {
    lastTouch = Date.now();
  };

  for (const name of ['pointerdown', 'keydown'] as const) {
    addEventListener(name, noteTouch, { passive: true, capture: true });
  }
}

function watchInstalled(workers: ServiceWorkerContainer, registration: ServiceWorkerRegistration) {
  const findWaiting = () => {
    const worker = registration.waiting;
    if (worker && registration.active && workers.controller) {
      useWaitingWorker.setState({ worker });
    }
  };

  findWaiting();

  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;

    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') {
        findWaiting();
      }
    });
  });
}

function checkForUpdates(registration: ServiceWorkerRegistration) {
  let lastCheck = Date.now();

  const check = () => {
    if (document.hidden || Date.now() - lastCheck < 15 * MINUTE) {
      return;
    }

    lastCheck = Date.now();
    registration.update().catch(() => {});
  };

  document.addEventListener('visibilitychange', check);
  setInterval(check, 30 * MINUTE);
}

function updateWallByItself() {
  setInterval(() => {
    const isUntouched = Date.now() - lastTouch > 3 * MINUTE;

    if (
      useWaitingWorker.getState().worker &&
      !isApplying &&
      isUntouched &&
      location.hash.startsWith('#wall')
    ) {
      markUnattended();
      applyUpdate();
    }
  }, MINUTE);
}

export function startPwa() {
  noteAlertOpening();
  repairOnMissingFiles();

  if (isIos() && !isStandalone()) {
    addStartImages();
  }

  const workers = navigator.serviceWorker;
  if (!workers) {
    return;
  }

  if (!import.meta.env.PROD) {
    workers.getRegistrations().then(registrations => {
      for (const registration of registrations) {
        registration.unregister();
      }
    });

    return;
  }

  listenToWorker(workers);
  noteTouches();

  if (isStandalone()) {
    navigator.storage?.persist?.().catch(() => {});
  }

  workers
    .register('/sw.js', { updateViaCache: 'none' })
    .then(registration => {
      watchInstalled(workers, registration);

      if (!registration.waiting) {
        registration.active?.postMessage('fill');
      }

      checkForUpdates(registration);
      updateWallByItself();
    })
    .catch(() => {});
}

const askWorkerToForget = (worker: ServiceWorker) =>
  Promise.race([
    new Promise(resolve => {
      const channel = new MessageChannel();
      channel.port1.onmessage = resolve;
      worker.postMessage('forget', [channel.port2]);
    }),
    new Promise(resolve => setTimeout(resolve, 1.5 * SECOND)),
  ]);

export async function clearStoredData() {
  if (!('caches' in window)) {
    return;
  }

  const worker = navigator.serviceWorker?.controller;
  if (worker) {
    await askWorkerToForget(worker);
  }

  const names = ['dresser-data', 'dresser-media', 'dresser-shared'];
  await Promise.all(names.map(name => caches.delete(name))).catch(() => {});
}

const LOGO_SIZE = 88;

function addStartImages() {
  for (const isDark of [false, true]) {
    const logo = new Image();

    logo.onload = () => {
      addStartImage(logo, isDark, 'portrait');
      addStartImage(logo, isDark, 'landscape');
    };

    logo.src = getLogoUrl(isDark ? '#fafafa' : '#111', LOGO_SIZE * devicePixelRatio);
  }
}

function addStartImage(
  logo: HTMLImageElement,
  isDark: boolean,
  orientation: 'portrait' | 'landscape',
) {
  const short = Math.min(screen.width, screen.height);
  const long = Math.max(screen.width, screen.height);
  const [width, height] = orientation === 'portrait' ? [short, long] : [long, short];
  const href = drawStartImage(logo, isDark, width, height);
  if (!href) {
    return;
  }

  const link = document.createElement('link');
  link.rel = 'apple-touch-startup-image';

  link.media = [
    `(prefers-color-scheme: ${isDark ? 'dark' : 'light'})`,
    `(device-width: ${short}px)`,
    `(device-height: ${long}px)`,
    `(-webkit-device-pixel-ratio: ${devicePixelRatio})`,
    `(orientation: ${orientation})`,
  ].join(' and ');

  link.href = href;
  document.head.append(link);
}

function drawStartImage(logo: HTMLImageElement, isDark: boolean, width: number, height: number) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) {
    return undefined;
  }

  canvas.width = width * devicePixelRatio;
  canvas.height = height * devicePixelRatio;
  context.fillStyle = isDark ? '#0a0a0a' : '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const size = LOGO_SIZE * devicePixelRatio;
  const left = (canvas.width - size) / 2;
  const top = (canvas.height - size) / 2;
  context.drawImage(logo, left, top, size, size);
  return canvas.toDataURL('image/png');
}

export function UpdateBar() {
  const isReady = useUpdate();
  if (!isReady) {
    return null;
  }

  return (
    <div
      className="fixed bottom-[calc(5rem+var(--dock,0px)+env(safe-area-inset-bottom,0px))] left-1/2 z-[55] flex w-max -translate-x-1/2 items-center gap-3 rounded-md border bg-background py-1 pr-1 pl-4 text-sm lg:bottom-[calc(1.5rem+var(--dock,0px))]"
      role="status"
    >
      Update ready
      <Button variant="ghost" size="sm" onClick={applyUpdate}>
        Reload
      </Button>
    </div>
  );
}
