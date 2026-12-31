import { useSyncExternalStore } from 'react';

const MOVED: Record<string, string> = {
  shop: 'wardrobe-wanted',
  'shop-saved': 'wardrobe-wanted',
  'fit-check': 'wardrobe-wanted',
  fit: 'you-size',
  'fit-style': 'you-style',
  'fit-tryon': 'you-photos',
  setup: 'you-settings',
};

export const getNewAddress = (address: string): string =>
  Object.hasOwn(MOVED, address)
    ? MOVED[address]
    : address
        .replace(/^setup-/, 'you-')
        .replace(/^you-photos\//, 'tryon-')
        .replace(/^fit-(.+)$/, 'item-$1/fit');

const readAddress = () => location.hash.slice(1);

type Turn = (from: string, to: string, show: () => void) => void;

let turn: Turn = (_from, _to, show) => show();

export const setPageTransition = (chosen: Turn) => {
  turn = chosen;
};

const watchers = new Set<() => void>();
let shown = '';
let isTurning = false;

function show() {
  isTurning = false;
  shown = readAddress();

  for (const onChange of watchers) {
    onChange();
  }
}

function followAddress() {
  isTurning = true;
  turn(shown, readAddress(), show);
}

function watchAddress(onChange: () => void) {
  if (!watchers.size) {
    shown = readAddress();
    addEventListener('hashchange', followAddress);
  }

  watchers.add(onChange);

  return () => {
    watchers.delete(onChange);

    if (!watchers.size) {
      removeEventListener('hashchange', followAddress);
    }
  };
}

const getShownAddress = () => (isTurning ? shown : readAddress());

export interface Route {
  name: string;
  id: string;
  part: string;
}

function decode(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function readRoute(written: string): Route {
  const address = getNewAddress(written || 'today');
  const dash = address.indexOf('-');
  if (dash < 0) {
    return { name: address, id: '', part: '' };
  }

  const [id, part = ''] = address.slice(dash + 1).split('/');
  return { name: address.slice(0, dash), id: decode(id), part };
}

export const useRoute = () => readRoute(useSyncExternalStore(watchAddress, getShownAddress));

export const openTryOn = (items: { id: string }[]) =>
  `#tryon-${items.map(item => encodeURIComponent(item.id)).join()}`;

export function watchLeaving() {
  const start = readAddress();
  return () => readAddress() !== start;
}

export function navigate(address: string) {
  location.hash = address;
}
