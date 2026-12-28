import type { CheckResult } from '../../../../../domain/types.ts';
import { removeFullStop } from '../../../lib/drop-full-stop.ts';
import { findAdvice } from '../../../lib/photo/check.ts';
import {
  getShotKind,
  getShotNumber,
  type QueuedPhoto,
  type ShotKind,
  type ShotSlot,
} from '../photo-queue/queue-types.ts';

export const SHOT_WORDS: Record<ShotKind, { name: string; tip: string }> = {
  front: { name: 'Front', tip: 'Flat on a plain sheet, in daylight' },
  texture: { name: 'Fabric', tip: 'One hand away, light from the side' },
  label: { name: 'Label', tip: 'Every part of it, flat and sharp' },
  back: { name: 'Back', tip: 'Optional' },
};

export function nameShot(slot: ShotSlot) {
  const number = getShotNumber(slot);
  return SHOT_WORDS[getShotKind(slot)].name + (number > 1 ? ` ${number}` : '');
}

type Advice = Pick<CheckResult, 'id' | 'state' | 'label'>;

function describeLight({ state, label }: Advice) {
  if (/bright/i.test(label)) {
    return state === 'bad' ? 'Too bright' : 'A bit bright';
  }
  if (/detail/i.test(label)) {
    return 'Needs more light';
  }

  return state === 'bad' ? 'Too dark' : 'A bit dark';
}

function describeText({ label }: Advice) {
  if (/blurred/i.test(label)) {
    return 'Blurred, hold still';
  }

  return /small/i.test(label) ? 'Move closer' : 'No text found';
}

function describeFrame({ label }: Advice) {
  if (/small/i.test(label)) {
    return 'Move closer';
  }

  return /find|background/i.test(label) ? 'Use a plain background' : 'Step back';
}

const DESCRIPTIONS: Record<CheckResult['id'], (advice: Advice) => string> = {
  light: describeLight,
  sharp: ({ state }) => (state === 'bad' ? 'Blurred, hold still' : 'Check the focus'),
  weave: () => 'Move closer',
  read: describeText,
  frame: describeFrame,
  cast: () => 'Use daylight',
  size: () => 'Photo is small',
};

export const describeAdvice = (advice?: Advice) => (advice ? DESCRIPTIONS[advice.id](advice) : '');

export const describePhoto = (photo: QueuedPhoto) =>
  photo.state === 'failed'
    ? removeFullStop(photo.error ?? 'Photo could not be opened')
    : describeAdvice(findAdvice(photo.check));

export const needsDecision = (photo?: QueuedPhoto) =>
  photo?.state === 'ask' || photo?.state === 'failed';
