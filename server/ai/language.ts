import { AppError } from '../../domain/app-error.ts';
import type { AppContext } from '../context.ts';
import { NOT_HERE } from './failures.ts';
import { getModelChoices } from './models.ts';
import { hasUsesLeft, isIncluded, requireUsesLeft } from './person-uses.ts';
import { hasPictureService } from './picture-models.ts';

type WithStore = Pick<AppContext, 'store'>;

export const hasReader = () => getModelChoices().length > 0;
const hasSearcher = () => !!getModelChoices({ web: true })[0]?.can.web;

export const hasAI = ({ store }: WithStore) => hasReader() && isIncluded(store, 'readings');
export const hasSearch = ({ store }: WithStore) => hasSearcher() && isIncluded(store, 'searches');
export const hasChat = ({ store }: WithStore) => hasReader() && isIncluded(store, 'messages');

export const canSearchAndRead = ({ store }: WithStore) =>
  hasSearcher() && hasUsesLeft(store, 'searches') && hasUsesLeft(store, 'readings');

export const hasPictures = ({ store }: WithStore) =>
  hasPictureService() && isIncluded(store, 'pictures');

export function requireAI({ store }: WithStore) {
  if (!hasReader()) {
    throw new AppError(409, 'no_ai', NOT_HERE);
  }

  requireUsesLeft(store, 'readings');
}

export function requireSearch({ store }: WithStore) {
  if (!hasSearcher()) {
    throw new AppError(409, 'no_ai', NOT_HERE);
  }

  requireUsesLeft(store, 'searches');
}
