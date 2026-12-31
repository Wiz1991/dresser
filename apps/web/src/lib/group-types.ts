import { SLOT_NAMES, TYPES } from '@komoda/domain/clothes/kinds.ts';
import type { GarmentType, Slot } from '@komoda/domain/types.ts';

export const groupTypes = (slots: readonly Slot[]) =>
  slots.map(slot => {
    const types = (Object.keys(TYPES) as GarmentType[]).filter(type => TYPES[type].slot === slot);
    return [SLOT_NAMES[slot], types.map(type => [type, TYPES[type].label] as const)] as const;
  });
