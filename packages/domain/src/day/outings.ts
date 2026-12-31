import { getDayEnd, getWardrobeDay, HOUR } from '../time.ts';
import type { Item, Outing, WearLog } from '../types.ts';
import type { DayStore } from './day-store.ts';
import { learnChoice } from './learn-choice.ts';
import { isLater, type Pieces } from './pieces.ts';

const PUT_ON_LATE = 2 * HOUR;

export function getOutingEnd({ at, end, home }: Pick<Outing, 'at' | 'end' | 'home'>): number {
  const nextTurn = getDayEnd(at);
  const isPutOnLate = !home && nextTurn - at < PUT_ON_LATE;
  const isStillOn = end === undefined || end > nextTurn;
  return isPutOnLate && isStillOn ? getDayEnd(nextTurn) : nextTurn;
}

export function isOutingOn(outing: Outing, time: number): boolean {
  const day = getWardrobeDay(time);

  return [
    getWardrobeDay(outing.at),
    getWardrobeDay(outing.at, time),
    getWardrobeDay(getOutingEnd(outing) - 1),
  ].includes(day);
}

export type Outings = ReturnType<typeof getOutings>;
type NewOuting = Pick<Outing, 'ids' | 'occ' | 'planId' | 'home' | 'passed'>;

export function getOutings(store: DayStore, pieces: Pieces) {
  const today = () => store.getValue<Outing[]>('day') ?? [];
  const saveToday = (outings: Outing[]) => store.setValue('day', outings.length ? outings : null);
  const current = (outings: Outing[]) => outings.findLast(outing => !outing.end && !outing.home);

  const learnFrom = (outing: Outing) => {
    if (!outing.passed) {
      return;
    }

    const findAll = (ids: string[]) => ids.flatMap(itemId => store.get('item', itemId) ?? []);
    const { likes } = store.getSettings();
    store.setSettings({ likes: learnChoice(likes, findAll(outing.ids), findAll(outing.passed)) });
    delete outing.passed;
  };

  const finish = (outing: Outing, more: Partial<WearLog> = {}) => {
    outing.end ??= store.now();

    if (outing.home) {
      return;
    }

    learnFrom(outing);
    const logId = 'w' + outing.id;

    store.addLog({
      ...store.getWearLog(outing.at).find(entry => entry.id === logId),
      id: logId,
      at: outing.at,
      ids: outing.ids,
      occ: outing.occ,
      ...more,
    });
  };

  const finishAll = (outings: Outing[], except?: Outing) => {
    for (const outing of outings) {
      if (!outing.end && outing !== except) {
        finish(outing);
      }
    }
  };

  const putAwayTheRest = (outing: Outing) => {
    for (const itemId of outing.ids) {
      if (!outing.did[itemId]) {
        pieces.putAwayAsUsual(outing, itemId);
      }
    }
  };

  const putOnPiece = (outings: Outing[], outing: Outing, itemId: string) => {
    const item = pieces.settle(store.getOrFail('item', itemId));
    const wornIn = outings.filter(
      other => other !== outing && other.ids.includes(itemId) && !other.did[itemId],
    );

    if (item.status !== 'ready') {
      outing.was = { ...outing.was, [itemId]: getPlaceBefore(item) };
    }

    const worn = bringBack(item);
    const wornSince = wornIn[0]?.at ?? (outing.home ? store.now() : undefined);
    pieces.save(wornSince === undefined ? worn : pieces.countWearing(worn, wornSince));
    pieces.setAgain(itemId, false);

    for (const other of wornIn) {
      other.did = { ...other.did, [itemId]: 'worn' };
      other.moved = [...(other.moved ?? []), itemId];
    }
  };

  const putOn = (outings: Outing[], outing: Outing, itemIds: string[]) => {
    for (const itemId of itemIds) {
      putOnPiece(outings, outing, itemId);
    }
  };

  const takeOffPiece = (outings: Outing[], outing: Outing, itemId: string) => {
    const placeBefore = outing.was?.[itemId];

    if (placeBefore) {
      const item = store.get('item', itemId);
      if (item?.status === 'ready') {
        pieces.save({ ...item, ...placeBefore });
      }

      delete outing.was![itemId];
    }

    const takenFrom = outings.findLast(other => other !== outing && other.moved?.includes(itemId));
    if (!takenFrom) {
      return;
    }

    takenFrom.did = removeFromOutings(takenFrom.did, itemId);
    takenFrom.moved = takenFrom.moved!.filter(other => other !== itemId);

    if (!takenFrom.moved.length) {
      delete takenFrom.moved;
    }
  };

  const takeOff = (outings: Outing[], outing: Outing, itemIds: string[]) => {
    for (const itemId of itemIds) {
      takeOffPiece(outings, outing, itemId);
    }
  };

  const start = ({ ids, occ: occasion, planId, home, passed }: NewOuting) => {
    const outings = today();

    const outing: Outing = {
      id: store.newId('o'),
      at: store.now(),
      ids,
      occ: occasion,
      ...(planId !== undefined && { planId }),
      ...(home !== undefined && { home }),
      ...(passed?.length && { passed }),
      did: {},
    };

    finishAll(outings);
    putOn(outings, outing, ids);
    saveToday([...outings, outing]);
  };

  const isOvertaken = (outings: Outing[]) =>
    outings.some(outing => isLater(outing.at, store.now()));

  const startEarlier = ({ ids, occ: occasion, planId, passed }: NewOuting) => {
    const outings = today();
    const at = store.now();
    const next = outings.find(outing => isLater(outing.at, at))!;

    const outing: Outing = {
      id: store.newId('o'),
      at,
      ids: ids.filter(itemId => store.get('item', itemId)),
      occ: occasion,
      ...(planId !== undefined && { planId }),
      ...(passed?.length && { passed }),
      did: {},
    };

    const isSameDay = getWardrobeDay(at) === getWardrobeDay(next.at);

    for (const itemId of outing.ids) {
      const item = store.getOrFail('item', itemId);
      const isOnSince = outings.some(
        other => other.at > at && other.ids.includes(itemId) && !other.did[itemId],
      );

      if (isOnSince || pieces.isWashedSince(item)) {
        pieces.save(pieces.countWearing(item, at));
        outing.did[itemId] = 'worn';
      } else if (isSameDay) {
        pieces.save(pieces.countWearing(item, at));
      } else {
        pieces.putAwayAsUsual(outing, itemId);
      }
    }

    outing.end = next.at;
    finish(outing);

    if (isSameDay) {
      saveToday(outings.toSpliced(outings.indexOf(next), 0, outing));
    }
  };

  const endHome = () => {
    const outings = today();

    for (const outing of outings) {
      if (outing.home && !outing.end) {
        putAwayTheRest(outing);
        outing.end = store.now();
      }
    }

    saveToday(outings);
  };

  const isFromToday = (outing: Outing) => isOutingOn(outing, store.now());

  const closeYesterday = () => {
    const outings = today();
    const isOver = (outing: Outing) => !isFromToday(outing);

    if (!outings.some(isOver)) {
      return;
    }

    for (const outing of outings.filter(isOver)) {
      putAwayTheRest(outing);

      if (!outing.end) {
        finish(outing);
      }
    }

    saveToday(outings.filter(isFromToday));
  };

  const closeUnlessOvertaken = () => {
    if (!isOvertaken(today())) {
      closeYesterday();
    }
  };

  return {
    today,
    saveToday,
    current,
    finish,
    finishAll,
    putOn,
    takeOff,
    start,
    isOvertaken,
    startEarlier,
    endHome,
    closeYesterday,
    closeUnlessOvertaken,
    isFromToday,
  };
}

const getPlaceBefore = ({ status, washAt, washMin, load, wears }: Item): Partial<Item> => ({
  status,
  washAt,
  washMin,
  load,
  wears,
});

const bringBack = (item: Item): Item =>
  item.status === 'ready'
    ? item
    : {
        ...item,
        status: 'ready',
        wears: item.status === 'washing' ? 0 : item.wears,
        washAt: undefined,
        washMin: undefined,
        load: undefined,
      };

export function removeFromOutings<T>(record: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _left, ...rest } = record;
  return rest;
}
