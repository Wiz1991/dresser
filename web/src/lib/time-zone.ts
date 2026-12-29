import { getDeviceZone } from '../../../domain/time.ts';
import type { State } from '../../../domain/types.ts';

export const isInOtherZone = ({ role, zones }: State) =>
  role === 'owner' && zones?.at(-1)?.zone !== getDeviceZone();

export const addDeviceZone = (state: State, movedAt: number): State => ({
  ...state,
  zones: [...(state.zones ?? []), { zone: getDeviceZone(), from: movedAt }],
});
