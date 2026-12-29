import { getLocation } from '../../../domain/laundry/availability.ts';
import type { Item, State } from '../../../domain/types.ts';
import { drawGarmentArt } from './art/draw.ts';
import { getStatusText } from './words.ts';

interface ShownPhoto {
  id: string;
  kind: 'flat' | 'shop' | 'front' | 'back';
}

const PLAIN_GREY = '#8a8d94';

export function drawGarment(item: Item): string {
  return drawGarmentArt(
    item.art ?? {
      type: item.type,
      color: /^#[0-9a-f]{6}$/i.test(item.hex) ? item.hex : PLAIN_GREY,
      tex: item.pattern && item.pattern !== 'plain' ? item.pattern : item.texture,
      cut: 'straight',
    },
  );
}

export function findShownPhoto({ photos = {} }: Partial<Item>): ShownPhoto | null {
  const chosen = photos.shown === 'cut' ? undefined : photos.shown;
  const usual = photos.worn
    ? (['flat', 'front', 'back', 'shop'] as const)
    : (['flat', 'shop', 'front', 'back'] as const);

  for (const kind of [chosen, ...usual]) {
    const id = kind && photos[kind];
    if (id) {
      return { id, kind };
    }
  }

  return null;
}

export const getMediaUrl = (id: string, width?: number) =>
  `/media/${encodeURIComponent(id)}${width ? `?w=${width}` : ''}`;

export const getTileUrl = (id: string, width: number) =>
  `/media/${encodeURIComponent(id)}/tile?w=${width}`;

export const getAloneUrl = (id: string, width: number) =>
  `/media/${encodeURIComponent(id)}/alone?w=${width}`;

export const hasBackground = ({ kind }: ShownPhoto) => kind !== 'flat';

export const getLookPictureUrl = (id: string) => `/looks/${encodeURIComponent(id)}`;

export const getGarmentLink = (item: Item) => `#item-${encodeURIComponent(item.id)}`;

export function describeGarment(item: Item, state: Pick<State, 'again' | 'settings' | 'now'>) {
  const isReady = getLocation(item, state.now, state.settings).k === 'ready';

  return state.again.includes(item.id) && isReady
    ? 'Wear again'
    : getStatusText(item, state.settings);
}
