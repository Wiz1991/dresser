import type { State } from '@komoda/domain/types.ts';
import { createTabStorage, readStored, writeStored } from '../../lib/stored.ts';
import type { FitDraft } from './fit-draft.ts';

export const STEP_COUNT = 4;
export const STEP_NAMES = ['first outfit', 'photos', 'fit', 'style', 'location'];
const STORAGE_KEY = 'dresser.welcome';

export type SavingFor = 'wear' | 'questions';

export interface WelcomeProgress {
  who: string;
  step: number;
  savingFor?: SavingFor;
  fit?: FitDraft;
}

export const FIRST_OUTFIT = 0;

export function readProgress(who: string, isOnboarded: boolean): WelcomeProgress {
  try {
    const stored = readStored(STORAGE_KEY, createTabStorage) ?? 'null';
    const progress = JSON.parse(stored) as WelcomeProgress | null;
    if (progress?.who === who && progress.step >= FIRST_OUTFIT && progress.step <= STEP_COUNT) {
      return progress;
    }
  } catch {}

  return { who, step: isOnboarded ? 1 : FIRST_OUTFIT };
}

export const saveProgress = (progress: WelcomeProgress) =>
  writeStored(STORAGE_KEY, JSON.stringify(progress), createTabStorage);

export const deleteProgress = () => writeStored(STORAGE_KEY, null, createTabStorage);

export const openFirstOutfit = (who: string, savingFor?: SavingFor) =>
  saveProgress({ who, step: FIRST_OUTFIT, savingFor });

export const hasAnswers = ({ bodyPhotos, settings: { body, look } }: State) =>
  bodyPhotos.length > 0 || !!body.height || !!look.note;
