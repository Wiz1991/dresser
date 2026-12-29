import type { State } from '../../../../domain/types.ts';
import type { IconName } from '../../components/ui/Icon.tsx';
import { hasAbility } from '../../lib/words.ts';

export interface Way {
  id: 'photos' | 'several' | 'barcode' | 'link' | 'receipt' | 'email';
  icon: IconName;
  name: string;
  shortName?: string;
}

export const PHOTOS: Way = { id: 'photos', icon: 'camera', name: 'Photos' };

export const OTHER_WAYS: Way[] = [
  { id: 'several', icon: 'worn', name: 'Several pieces', shortName: 'Several' },
  { id: 'barcode', icon: 'code', name: 'Barcode' },
  { id: 'link', icon: 'link', name: 'Shop link' },
  { id: 'receipt', icon: 'receipt', name: 'Receipt' },
  { id: 'email', icon: 'mail', name: 'Order emails', shortName: 'Emails' },
];

export const WAYS = [PHOTOS, ...OTHER_WAYS];

export const listWays = (ways: Way[], state: State) =>
  ways.filter(({ id }) => id !== 'several' || hasAbility(state, 'read'));

const OLD_IDS: Record<string, Way['id']> = { code: 'barcode', orders: 'email' };

export const findWay = (id: string) => WAYS.find(way => way.id === (OLD_IDS[id] ?? id));
