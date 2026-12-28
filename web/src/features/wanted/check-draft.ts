import { getSlot, TYPES } from '../../../../domain/clothes/kinds.ts';
import type { GarmentFit, GarmentType, ShopPage, State } from '../../../../domain/types.ts';
import { type Sized } from '../../lib/fitcheck/best-size.ts';
import { canCheckFit, FIT_SLOTS } from '../../lib/fitcheck/reference.ts';
import { parseSizes, pickSizes } from '../../lib/fitcheck/sizes.ts';
import { groupTypes } from '../../lib/group-types.ts';
import type { ShopProduct } from './opened-product.ts';

export type CheckMode = 'link' | 'chart' | 'numbers';

export interface CheckedPage {
  sizes: string[];
  isOtherThing: boolean;
  name?: string;
  note?: string;
  about?: ShopPage;
}

export type FitsBySize = Record<string, GarmentFit>;

export interface CheckDraft {
  url: string;
  type?: GarmentType;
  mode: CheckMode;
  chart: string;
  sizes: string;
  typedFits: FitsBySize;
  readFits: Sized[] | null;
  selectedIndex: number | null;
  page: CheckedPage | null;
}

export const TYPE_GROUPS = groupTypes(FIT_SLOTS);

function findUsualSize({ items, settings }: State, type: GarmentType): string | undefined {
  const part = TYPES[type].slot;
  const votes = new Map<string, number>();

  for (const item of items) {
    if (item.size && getSlot(item) === part) {
      votes.set(item.size, (votes.get(item.size) ?? 0) + (item.type === type ? 3 : 1));
    }
  }

  const [mostOwned] = [...votes].sort(([, votesA], [, votesB]) => votesB - votesA);
  return settings.sizes[type] || settings.sizes[part] || mostOwned?.[0];
}

export const suggestSizes = (state: State, type: GarmentType, shopSizes: string[] = []) =>
  pickSizes(findUsualSize(state, type), shopSizes).join(', ');

export function createDraft(state: State, { url, item, size }: ShopProduct): CheckDraft {
  const type = item?.type && canCheckFit({ type: item.type }) ? item.type : undefined;
  const sizes = type ? suggestSizes(state, type) : '';

  return {
    url,
    type,
    mode: 'link',
    chart: '',
    sizes: size && !parseSizes(sizes).includes(size) ? size : sizes,
    typedFits: {},
    readFits: null,
    selectedIndex: null,
    page: null,
  };
}

let keptDraft: CheckDraft | null = null;

export const getKeptDraft = (url: string) => (keptDraft?.url === url ? keptDraft : null);

export function keepDraft(draft: CheckDraft | null) {
  keptDraft = draft;
}
