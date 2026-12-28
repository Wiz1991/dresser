import type { State } from '../../../../domain/types.ts';
import { chooseSize, type Sized } from '../../lib/fitcheck/best-size.ts';
import { type Judged, judgeFit } from '../../lib/fitcheck/judge.ts';
import { findReference } from '../../lib/fitcheck/reference.ts';
import { parseSizes } from '../../lib/fitcheck/sizes.ts';
import type { CheckDraft } from './check-draft.ts';

export interface JudgedSize extends Sized {
  judged: Judged;
}

export function listTypedSizes(draft: CheckDraft): Sized[] {
  const sizes = parseSizes(draft.sizes);
  return (sizes.length ? sizes : ['']).map(size => ({ size, fit: draft.typedFits[size] }));
}

function listMeasuredSizes(draft: CheckDraft): Sized[] | null {
  if (draft.mode !== 'numbers') {
    return draft.readFits;
  }

  const typed = listTypedSizes(draft);
  const hasNumbers = typed.some(({ fit }) => fit && Object.values(fit).some(Boolean));
  return hasNumbers ? typed : null;
}

export interface SizeVerdict {
  sizes: JudgedSize[];
  advice: { at: number; text: string } | null;
  selectedIndex: number;
  selected: JudgedSize;
  notes: string[];
}

export function judgeSizes(draft: CheckDraft, state: State): SizeVerdict | null {
  const { type } = draft;
  const measured = listMeasuredSizes(draft);
  if (!type || !measured) {
    return null;
  }

  const { body } = state.settings;
  const reference = findReference(state, { type });

  const sizes = measured.map(sized => ({
    ...sized,
    judged: judgeFit({ type, fit: sized.fit, bodyChart: sized.bodyChart }, body, reference),
  }));

  const advice = chooseSize(type, measured, body, reference);
  const selectedIndex = Math.min(draft.selectedIndex ?? advice?.at ?? 0, sizes.length - 1);

  const notes = measured
    .filter(sized => !sized.fit && !sized.bodyChart)
    .map(sized => sized.note)
    .filter((note): note is string => !!note);

  return {
    sizes,
    advice,
    selectedIndex,
    selected: sizes[selectedIndex],
    notes: [...new Set(notes)],
  };
}
