import { getSlot, TYPES } from '../../../../domain/clothes/kinds.ts';
import type { GarmentFit, GarmentType, ShopPage, State } from '../../../../domain/types.ts';
import { type Sized } from '../../lib/fitcheck/best-size.ts';
import { FIT_SLOTS } from '../../lib/fitcheck/reference.ts';
import { listNeighbours } from '../../lib/fitcheck/sizes.ts';
import { groupTypes } from '../../lib/group-types.ts';

export type CheckMode = 'link' | 'chart' | 'numbers';

export interface CheckedPage {
  url: string;
  type?: GarmentType;
  sizes: string[];
  note?: string;
  about?: ShopPage;
}

export type FitsBySize = Record<string, GarmentFit>;

export interface CheckDraft {
  type: GarmentType;
  mode: CheckMode;
  url: string;
  chart: string;
  sizes: string;
  typedFits: FitsBySize;
  readFits: Sized[] | null;
  selectedIndex: number | null;
  page: CheckedPage | null;
  name: string;
}

export const TYPE_GROUPS = groupTypes(FIT_SLOTS);

export function findUsualSize({ items, settings }: State, type: GarmentType): string | undefined {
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

export const createDraft = (state: State): CheckDraft => ({
  type: 'tee',
  mode: 'link',
  url: '',
  chart: '',
  sizes: listNeighbours(findUsualSize(state, 'tee')).join(', '),
  typedFits: {},
  readFits: null,
  selectedIndex: null,
  page: null,
  name: '',
});

let keptDraft: CheckDraft | null = null;

export const getKeptDraft = () => keptDraft;

export function saveDraft(draft: CheckDraft) {
  keptDraft = draft;
  return draft;
}

export function deleteDraft() {
  keptDraft = null;
}
