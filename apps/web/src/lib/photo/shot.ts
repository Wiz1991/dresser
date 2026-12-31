import type { CheckResult } from '@komoda/domain/types.ts';

export type ShotKind = 'front' | 'back' | 'texture' | 'label';

export type AddResult = (
  id: CheckResult['id'],
  state: CheckResult['state'],
  label: string,
  tip?: string,
) => void;
