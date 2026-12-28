// Everything that taps the person on the shoulder: notices inside the app, Web Push to phones, and an ntfy topic.
import type { Notice } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { createId } from '../../database/store/id.ts';
import { canReachPerson, sendMessage } from './delivery.ts';

export type NewNotice = Omit<Notice, 'id' | 'at'>;

/** One notice per key: calling again with the same key updates it quietly. `push` also sends it to phones, once per key. */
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
    await push(context, next);
  }
}
/** Take a notice back because it is no longer true. */
export function removeNotice(context: AppContext, key: string) {
  const { store } = context;
  const notices = store.getAll('notice').filter(notice => notice.key === key);
  if (notices.length) {
    store.change(() => notices.forEach(notice => store.delete('notice', notice.id)));
  }
}

/* ---------- not a nag ---------- */
const NIGHT_FROM = 22 * 60;
const NIGHT_UNTIL = 7 * 60 + 30;
export const isNight = (now = Date.now()) => {
  const date = new Date(now);
  const minute = date.getHours() * 60 + date.getMinutes();
  return minute >= NIGHT_FROM || minute < NIGHT_UNTIL;
};

const PUSHES_A_DAY = 3;
const HAS_DEADLINE: Notice['kind'][] = ['wash', 'trip', 'plan'];
const SENT_TODAY = 'push:count';
const today = () => new Date().toDateString();
const setSentToday = ({ store }: AppContext, count: number) =>
  store.setValue(SENT_TODAY, { day: today(), n: count });

const WAITING = 'push:waiting';
/** How often each waiting notice was tried, by key. */
const waiting = ({ store }: AppContext) => store.getValue<Record<string, number>>(WAITING) ?? {};
const keepWaiting = (context: AppContext, key: string, tries: number) =>
  context.store.setValue(WAITING, { ...waiting(context), [key]: tries });
const stopWaiting = (context: AppContext, key: string) => {
  const all = waiting(context);
  if (key in all) {
    const { [key]: _, ...others } = all;
    context.store.setValue(WAITING, Object.keys(others).length ? others : null);
  }
};

const pushedKey = (key: string) => 'push:' + key;
/** Once per key, three a day, none at night. What comes up at night waits for the morning and is dropped if it is no longer true by then. */
async function push(context: AppContext, notice: Notice) {
  const { store } = context;
  const { key } = notice;
  if (!canReachPerson(context) || store.isHandled(pushedKey(key))) {
    return;
  }
  if (isNight()) {
    return keepWaiting(context, key, waiting(context)[key] ?? 0);
  }
  const lastCount = store.getValue<{ day: string; n: number }>(SENT_TODAY);
  const sentToday = lastCount?.day === today() ? lastCount.n : 0;
  // the last one is kept for something with a deadline
  const limit = HAS_DEADLINE.includes(notice.kind) ? PUSHES_A_DAY : PUSHES_A_DAY - 1;
  if (sentToday >= limit) {
    return;
  }
  store.markHandled(pushedKey(key));
  setSentToday(context, sentToday + 1);
  const { sent, failed } = await sendMessage(context, notice);
  if (!sent) {
    const tries = waiting(context)[key] ?? 0;
    const countNow = store.getValue<{ n: number }>(SENT_TODAY)?.n ?? 1;
    setSentToday(context, Math.max(0, countNow - 1));
    store.clearHandled(pushedKey(key));
    if (failed && tries < 3) {
      return keepWaiting(context, key, tries + 1);
    }
  }
  stopWaiting(context, key);
}
/** Send what waited for the morning, or for the network, if it still holds. */
export async function sendWaiting(context: AppContext) {
  if (isNight()) {
    return;
  }
  const { store } = context;
  for (const key of Object.keys(waiting(context))) {
    const notice = store.getAll('notice').find(one => one.key === key);
    if (notice) {
      await push(context, notice);
    }
    if (!notice || store.isHandled(pushedKey(key))) {
      stopWaiting(context, key);
    }
  }
}
