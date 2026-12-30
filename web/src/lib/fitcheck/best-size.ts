import type { FitRow } from '../../../../domain/clothes/fit.ts';
import type {
  Body,
  BodyChart,
  GarmentFit,
  GarmentType,
  Item,
  Settings,
} from '../../../../domain/types.ts';
import { isBadRow, type Judged, judgeFit } from './judge.ts';

export interface Sized {
  size: string;
  fit?: GarmentFit;
  bodyChart?: BodyChart;
  guide?: { name: string; url: string; department: Settings['dept'] };
  note?: string;
  error?: string;
}

interface Candidate {
  at: number;
  size: string;
  judged: Judged;
}

export function chooseSize(
  type: GarmentType,
  sizes: Sized[],
  body: Body,
  reference?: Pick<Item, 'fit'>,
  comp?: Item['comp'],
): { at: number; text: string } | null {
  const candidates = sizes
    .map((sized, at): Candidate => {
      const { fit, bodyChart } = sized;
      const judged = judgeFit({ type, fit, comp, bodyChart }, body, reference);
      return { at, size: sized.size, judged };
    })
    .filter(({ judged }) => judged.k !== 'unknown')
    .sort((a, b) => a.judged.off - b.judged.off);
  if (!candidates.length) {
    return null;
  }

  const [best, second] = candidates;
  return { at: best.at, text: explainChoice(best, second) };
}

function explainChoice(best: Candidate, second: Candidate | undefined): string {
  const { judged, size } = best;
  const badRows = judged.rows.filter(isBadRow);

  if (judged.k === 'bad') {
    const reason = badRows[0] ? `, ${describeRow(badRows[0])}` : '';
    return second ? `None fits. ${size} is closest${reason}.` : `${size} doesn’t fit${reason}.`;
  }

  if (judged.k === 'warn' && judged.by === 'body') {
    return `${size} fits if altered at the ${badRows.map(row => row.part.toLowerCase()).join(' and ')}.`;
  }

  return `${size} fits.${second ? describeSecond(best, second) : ''}`;
}

function describeSecond(best: Candidate, second: Candidate): string {
  if (second.judged.k !== 'ok' && second.judged.rows.length) {
    const badRow = second.judged.rows.find(isBadRow);
    return badRow ? ` ${second.size} is ${describeRow(badRow)}.` : '';
  }

  return best.judged.ref && second.judged.ref ? '' : ` ${second.size} also fits.`;
}

const describeRow = (row: FitRow) => `${row.text.toLowerCase()} at the ${row.part.toLowerCase()}`;
