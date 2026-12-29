import { setWho } from './api.ts';
import { emptyOutbox } from './offline/outbox.ts';
import { findSubscription } from './push.ts';
import { clearStoredData } from './pwa.tsx';

const WHO_KEY = 'dresser.who';
const LEFT_KEY = 'dresser.left';
const NOBODY = '-';
const FIRST_PERSON = 'owner';
const DEVICE_KEYS = ['dresser.theme', 'dresser.unit', 'dresser.install'];
const UPLOAD_QUEUE = 'dresser-queue';

function tryStorage(change: () => void) {
  try {
    change();
  } catch {}
}

function clearStores(database: IDBDatabase, onDone: () => void) {
  const finish = () => {
    database.close();
    onDone();
  };

  const names = [...database.objectStoreNames];

  if (!names.length) {
    finish();
    return;
  }

  const transaction = database.transaction(names, 'readwrite');

  for (const name of names) {
    transaction.objectStore(name).clear();
  }

  transaction.oncomplete = finish;
  transaction.onerror = finish;
  transaction.onabort = finish;
}

const emptyDatabase = (name: string) =>
  new Promise<void>(resolve => {
    try {
      const request = indexedDB.open(name);
      request.onupgradeneeded = () => request.transaction!.abort();
      request.onerror = () => resolve();
      request.onblocked = () => resolve();
      request.onsuccess = () => clearStores(request.result, resolve);
    } catch {
      resolve();
    }
  });

async function listDatabases() {
  try {
    const databases = await indexedDB.databases?.();
    return databases?.map(database => database.name ?? '') ?? [];
  } catch {
    return [];
  }
}

async function emptyDatabases() {
  const names = new Set([UPLOAD_QUEUE, ...(await listDatabases())]);
  await Promise.all([...names].filter(name => name.startsWith('dresser')).map(emptyDatabase));
}

function clearStorage() {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('dresser') && !DEVICE_KEYS.includes(key)) {
      localStorage.removeItem(key);
    }
  }

  sessionStorage.clear();
}

async function clearDatabase() {
  tryStorage(clearStorage);
  emptyOutbox();
  await emptyDatabases();

  await findSubscription()
    .then(subscription => subscription?.unsubscribe())
    .catch(() => {});

  await clearStoredData();
}

export function startSignOut() {
  tryStorage(() => localStorage.setItem(LEFT_KEY, '1'));
  return () => tryStorage(() => localStorage.removeItem(LEFT_KEY));
}

export async function clearSignedOutPerson() {
  try {
    if (!localStorage.getItem(LEFT_KEY)) {
      return;
    }

    await clearDatabase();
    localStorage.setItem(WHO_KEY, NOBODY);
  } catch {}
}

function hasLeft() {
  try {
    return !!localStorage.getItem(LEFT_KEY);
  } catch {
    return false;
  }
}

function readLastPerson(fallback: string) {
  try {
    return localStorage.getItem(WHO_KEY) ?? FIRST_PERSON;
  } catch {
    return fallback;
  }
}

export function wasSomebodyElse(who: string) {
  try {
    return ![null, who].includes(localStorage.getItem(WHO_KEY));
  } catch {
    return false;
  }
}

export function isStillHere(who: string) {
  try {
    if (localStorage.getItem(WHO_KEY) !== who || localStorage.getItem(LEFT_KEY)) {
      return false;
    }
  } catch {
    return false;
  }

  setWho(who);
  return true;
}

export async function setSignedInPerson(who: string) {
  const before = readLastPerson(who);
  const isSamePerson = !hasLeft() && (before === who || before === NOBODY);
  if (!isSamePerson) {
    await clearDatabase();
  }

  setWho(who);

  try {
    localStorage.setItem(WHO_KEY, who);
  } catch {
    return true;
  }

  return isSamePerson;
}

export async function switchTabletPerson(who: string) {
  tryStorage(() => localStorage.setItem(WHO_KEY, who));
  setWho(who);
  await clearStoredData();
}
