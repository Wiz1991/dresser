import { getLocalDate } from '../../../domain/time.ts';
import type { Notice } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { createId } from '../../database/store/id.ts';
import { canReachPerson, sendMessage } from './delivery.ts';

export type NewNotice = Omit<Notice, 'id' | 'at'>;

export async function addNotice(
  context: AppContext,
  notice: NewNotice,
  options: { push?: boolean } = {},
) {
  const { store } = context;
  const old = store.getAll('notice').find(one => one.key === notice.key);
  const next: Notice = { ...notice, id: old?.id ?? createId('n'), at: old?.at ?? Date.now() };

  if (!old || JSON.stringify({ ...old, ...notice }) !== JSON.stringify(old)) {
    store.change(() => store.save('notice', next));
  }
  if (options.push) {
    await sendPush(context, next);
  }
}

export function removeNotice(context: AppContext, key: string) {
  const { store } = context;
  const notices = store.getAll('notice').filter(notice => notice.key === key);
  if (notices.length) {
    store.change(() => notices.forEach(notice => store.delete('notice', notice.id)));
  }
}

const NIGHT_FROM = 22 * 60;
const NIGHT_UNTIL = 7 * 60 + 30;

export const isNight = (now = Date.now()) => {
  const date = getLocalDate(now);
  const minute = date.getHours() * 60 + date.getMinutes();
  return minute >= NIGHT_FROM || minute < NIGHT_UNTIL;
};

const PUSHES_A_DAY = 3;
const HAS_DEADLINE: Notice['kind'][] = ['wash', 'trip', 'plan'];
const SENT_TODAY = 'push:count';
const getToday = () => getLocalDate(Date.now()).toDateString();

const setSentToday = ({ store }: AppContext, count: number) =>
  store.setValue(SENT_TODAY, { day: getToday(), n: count });

const WAITING = 'push:waiting';
const getWaiting = ({ store }: AppContext) => store.getValue<Record<string, number>>(WAITING) ?? {};

const keepWaiting = (context: AppContext, key: string, tries: number) =>
  context.store.setValue(WAITING, { ...getWaiting(context), [key]: tries });

const stopWaiting = (context: AppContext, key: string) => {
  const all = getWaiting(context);

  if (key in all) {
    const { [key]: _, ...others } = all;
    context.store.setValue(WAITING, Object.keys(others).length ? others : null);
  }
};

const getPushedKey = (key: string) => 'push:' + key;

async function sendPush(context: AppContext, notice: Notice) {
  const { store } = context;
  const { key } = notice;
  if (!canReachPerson(context) || store.isHandled(getPushedKey(key))) {
    return;
  }
  if (isNight()) {
    return keepWaiting(context, key, getWaiting(context)[key] ?? 0);
  }

  const lastCount = store.getValue<{ day: string; n: number }>(SENT_TODAY);
  const sentToday = lastCount?.day === getToday() ? lastCount.n : 0;
  const limit = HAS_DEADLINE.includes(notice.kind) ? PUSHES_A_DAY : PUSHES_A_DAY - 1;
  if (sentToday >= limit) {
    return;
  }

  store.markHandled(getPushedKey(key));
  setSentToday(context, sentToday + 1);
  const { sent, failed } = await sendMessage(context, notice);

  if (!sent) {
    const tries = getWaiting(context)[key] ?? 0;
    const countNow = store.getValue<{ n: number }>(SENT_TODAY)?.n ?? 1;
    setSentToday(context, Math.max(0, countNow - 1));
    store.clearHandled(getPushedKey(key));

    if (failed && tries < 3) {
      return keepWaiting(context, key, tries + 1);
    }
  }

  stopWaiting(context, key);
}

export async function sendWaiting(context: AppContext) {
  if (isNight()) {
    return;
  }

  const { store } = context;

  for (const key of Object.keys(getWaiting(context))) {
    const notice = store.getAll('notice').find(one => one.key === key);
    if (notice) {
      await sendPush(context, notice);
    }
    if (!notice || store.isHandled(getPushedKey(key))) {
      stopWaiting(context, key);
    }
  }
}
