import { getDeviceZone } from '../../../domain/time.ts';
import type { State, ZoneChange } from '../../../domain/types.ts';

const MOVED_KEY = 'dresser:moved';
const UNATTENDED_KEY = 'dresser:unattended';

function tryStorage<T>(work: () => T): T | undefined {
  try {
    return work();
  } catch {
    return undefined;
  }
}

export const isInOtherZone = ({ role, zones }: State) =>
  role === 'owner' && zones?.at(-1)?.zone !== getDeviceZone();

export const addDeviceZone = (state: State, movedAt: number): State => ({
  ...state,
  zones: [...(state.zones ?? []), { zone: getDeviceZone(), from: movedAt }],
});

export function noteMove(): number {
  const zone = getDeviceZone();

  const noted = tryStorage(
    () => JSON.parse(localStorage.getItem(MOVED_KEY) ?? 'null') as ZoneChange | null,
  );
  if (noted?.zone === zone && noted.from <= Date.now()) {
    return noted.from;
  }

  const from = Date.now();
  tryStorage(() => localStorage.setItem(MOVED_KEY, JSON.stringify({ zone, from })));
  return from;
}

export const forgetMove = () => {
  tryStorage(() => localStorage.removeItem(MOVED_KEY));
};

export const markUnattended = () => {
  tryStorage(() => sessionStorage.setItem(UNATTENDED_KEY, '1'));
};

export function wasOpenedBySomebody() {
  const isUnattended = tryStorage(() => {
    const mark = sessionStorage.getItem(UNATTENDED_KEY);
    sessionStorage.removeItem(UNATTENDED_KEY);
    return !!mark;
  });

  return !isUnattended && !document.hidden;
}
