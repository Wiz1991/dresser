import { type Look } from '../../../lib/photo/check.ts';
import { type ShotKind } from '../../../lib/photo/shot.ts';

export type { ShotKind };

export const SHOTS: ShotKind[] = ['front', 'texture', 'label', 'back'];
export const MOST_AT_ONCE = 40;
export const MOST_OF_A_KIND = 6;

export type ShotSlot = ShotKind | `${ShotKind}-${number}`;
export const getShotKind = (slot: ShotSlot) => slot.split('-')[0] as ShotKind;
export const getShotNumber = (slot: ShotSlot) => Number(slot.split('-')[1] ?? 1);

const getSlotAt = (kind: ShotKind, number: number): ShotSlot =>
  number > 1 ? `${kind}-${number}` : kind;

export type PhotoState = 'checking' | 'ask' | 'ready' | 'sending' | 'sent' | 'failed';

export interface QueuedPhoto {
  id: string;
  file?: Blob;
  small?: Blob;
  url?: string;
  check?: Look;
  state: PhotoState;
  use?: boolean;
  media?: string;
  error?: string;
}

export interface QueuedGarment {
  id: string;
  created: number;
  shots: Partial<Record<ShotSlot, QueuedPhoto>>;
  closed: boolean;
  bulk?: boolean;
  noLabel?: boolean;
  draft?: string;
  error?: string;
  stuck?: boolean;
  tab?: string;
}

export const createId = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const listPhotos = (garment: QueuedGarment): QueuedPhoto[] =>
  Object.values(garment.shots).filter(photo => !!photo);

export const listSlots = ({ shots }: Pick<QueuedGarment, 'shots'>, kinds = SHOTS): ShotSlot[] =>
  (Object.keys(shots) as ShotSlot[])
    .filter(slot => kinds.includes(getShotKind(slot)))
    .sort(
      (a, b) =>
        kinds.indexOf(getShotKind(a)) - kinds.indexOf(getShotKind(b)) ||
        getShotNumber(a) - getShotNumber(b),
    );

export function findFreeSlot(
  garment: Pick<QueuedGarment, 'shots'> | undefined,
  kind: ShotKind,
): ShotSlot | undefined {
  const count = garment ? listSlots(garment, [kind]).length : 0;
  return count < MOST_OF_A_KIND ? getSlotAt(kind, count + 1) : undefined;
}

export function removeQueuedShot({ shots }: QueuedGarment, slot: ShotSlot): QueuedGarment['shots'] {
  const kind = getShotKind(slot);
  const left = listSlots({ shots }, [kind]).filter(other => other !== slot);
  const others = Object.entries(shots).filter(([other]) => getShotKind(other as ShotSlot) !== kind);

  return Object.fromEntries([
    ...others,
    ...left.map((other, index) => [getSlotAt(kind, index + 1), shots[other]]),
  ]);
}

export const mapPhotos = (
  { shots }: QueuedGarment,
  change: (photo: QueuedPhoto) => QueuedPhoto,
): QueuedGarment['shots'] =>
  Object.fromEntries((Object.keys(shots) as ShotSlot[]).map(slot => [slot, change(shots[slot]!)]));
