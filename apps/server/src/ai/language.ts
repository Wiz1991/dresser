import { AppError } from '@komoda/domain/app-error.ts';
import type { AppContext } from '../context.ts';
import { getPlan } from '../features/session/plan.ts';
import { NOT_HERE } from './failures.ts';
import { getModelChoices } from './models.ts';
import { hasUsesLeft, isIncluded, requireUsesLeft } from './person-uses.ts';
import { hasPictureService } from './picture-models.ts';
import { runWithKeysOf } from './services.ts';

type WithStore = Pick<AppContext, 'store'>;

export const hasReader = ({ store }: WithStore) =>
  runWithKeysOf(getPlan(store), () => getModelChoices().length > 0);

const hasSearcher = ({ store }: WithStore) =>
  runWithKeysOf(getPlan(store), () => !!getModelChoices({ web: true })[0]?.can.web);

export const hasAI = (context: WithStore) =>
  hasReader(context) && isIncluded(context.store, 'readings');
export const hasSearch = (context: WithStore) =>
  hasSearcher(context) && isIncluded(context.store, 'searches');
export const hasChat = (context: WithStore) =>
  hasReader(context) && isIncluded(context.store, 'messages');

export const canSearchAndRead = (context: WithStore) =>
  hasSearcher(context) &&
  hasUsesLeft(context.store, 'searches') &&
  hasUsesLeft(context.store, 'readings');

const canDraw = ({ store }: WithStore, use: 'pictures' | 'tryons') =>
  runWithKeysOf(getPlan(store), hasPictureService) && isIncluded(store, use);

export const hasPictures = (context: WithStore) => canDraw(context, 'pictures');
export const hasTryOns = (context: WithStore) => canDraw(context, 'tryons');

export function requireAI(context: WithStore) {
  if (!hasReader(context)) {
    throw new AppError(409, 'no_ai', NOT_HERE);
  }

  requireUsesLeft(context.store, 'readings');
}

export function requireSearch(context: WithStore) {
  if (!hasSearcher(context)) {
    throw new AppError(409, 'no_ai', NOT_HERE);
  }

  requireUsesLeft(context.store, 'searches');
}
