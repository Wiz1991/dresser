// How far somebody is with the first steps. It stays in the tab, so a look at something else or a reload loses nothing.
import { createTabStorage, readStored, writeStored } from '../../lib/stored.ts';
import type { FitDraft } from './fit-draft.ts';

export const STEP_COUNT = 5;
const STORAGE_KEY = 'dresser.welcome';

export interface WelcomeProgress {
  who: string;
  step: number;
  /** What was typed in the step Fit and not saved yet. */
  fit?: FitDraft;
}

export function readProgress(who: string): WelcomeProgress {
  try {
    const stored = readStored(STORAGE_KEY, createTabStorage) ?? 'null';
    const progress = JSON.parse(stored) as WelcomeProgress | null;
    if (progress?.who === who && progress.step >= 1 && progress.step <= STEP_COUNT) {
      return progress;
    }
  } catch {
    /* starts again */
  }
  return { who, step: 1 };
}

export const saveProgress = (progress: WelcomeProgress) =>
  writeStored(STORAGE_KEY, JSON.stringify(progress), createTabStorage);

export const deleteProgress = () => writeStored(STORAGE_KEY, null, createTabStorage);
