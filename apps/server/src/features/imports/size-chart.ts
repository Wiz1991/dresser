import {
  type Field,
  mentionsMeasure,
  parseNumbers,
  toDresserMeasure,
} from '@komoda/documents/size-charts/chart-measures.ts';
import type { Department } from '@komoda/documents/size-charts/chart-sections.ts';
import {
  type Chart,
  createBodyAnswer,
  getFieldsFor,
  getShopNote,
} from '@komoda/documents/size-charts/read-chart.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { TYPES } from '@komoda/domain/clothes/kinds.ts';
import type { GarmentFit, GarmentType } from '@komoda/domain/types.ts';
import { z } from 'zod';
import { askAI } from '../../ai/ask.ts';
import { quoteUntrustedText } from '../../ai/attachments.ts';
import { hasAI } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';
import { readDocument } from '../../jobs/read-document.ts';

const ChartAnswer = z.object({
  kind: z.enum(['garment', 'body', 'unclear']),
  unit: z.enum(['cm', 'in']),
  values: z
    .array(
      z.object({
        field: z.enum([
          'chest',
          'shoulder',
          'length',
          'sleeve',
          'waist',
          'hip',
          'rise',
          'inseam',
          'hem',
        ]),
        label: z.string().max(80),
        value: z.number(),
        to: z.number().nullable(),
      }),
    )
    .max(12),
});

const INSTRUCTIONS =
  'Read a clothing size chart. kind: garment when the numbers are the garment itself (often called product or garment measurements, or measured flat), body when they say which body a size is for. label: the row or column name as written. value: the number exactly as written for the size asked for, not converted. to: the upper end when a range is written, else null. When a chart has parts for men and women or for several kinds of clothes, use the part that belongs to the garment. Leave out what is not listed for that size.';

export async function readSizeChart(
  context: AppContext,
  source: string,
  type: GarmentType,
  size: string,
  isHtml = false,
  department: Department = 'any',
): Promise<Chart> {
  const byRules = await readDocument('chart', source, type, size, isHtml, department);
  const allowed = getFieldsFor(type);
  if (byRules.kind !== 'none' || !hasAI(context) || !allowed.size) {
    return byRules;
  }

  const text = isHtml ? await readDocument('text', source) : source;
  if (!/\d{2}/.test(text) || !mentionsMeasure(text)) {
    return byRules;
  }

  try {
    const answer = await askAI(context, {
      what: 'sizechart',
      job: 'words',
      schema: ChartAnswer,
      system: INSTRUCTIONS,
      text: `Garment: ${TYPES[type].label}.${describeDepartment(department)} Size: ${size}.\n${quoteUntrustedText('chart', text.slice(0, 20_000))}`,
    });
    if (answer.kind === 'body') {
      return bodyFromAnswer(answer, text, type);
    }
    if (answer.kind === 'unclear') {
      return byRules;
    }

    const fit = fitFromAnswer(answer, text, allowed);

    return Object.keys(fit).length
      ? {
          fit,
          kind: 'garment',
          note: `${getShopNote(size, answer.unit)} Read by AI, so have a quick look.`,
        }
      : byRules;
  } catch (error) {
    if (error instanceof AppError) {
      return { ...byRules, note: `${byRules.note} ${error.message}` };
    }

    throw error;
  }
}

const describeDepartment = (department: Department) =>
  department === 'any' ? '' : ` For ${department}.`;

function bodyFromAnswer(
  { values, unit }: z.infer<typeof ChartAnswer>,
  text: string,
  type: GarmentType,
) {
  const inText = new Set(parseNumbers(text));

  const ranges = values
    .map(({ field, value, to }) => ({
      field,
      range: [value, to && to > value ? to : value] as [number, number],
    }))
    .filter(({ range }) => range.every(value => inText.has(value)));

  return createBodyAnswer(ranges, unit, type);
}

function fitFromAnswer(answer: z.infer<typeof ChartAnswer>, text: string, allowed: Set<Field>) {
  const inText = new Set(parseNumbers(text));
  const fit: GarmentFit = {};

  for (const { field, label, value } of answer.values) {
    if (!allowed.has(field) || !inText.has(value)) {
      continue;
    }

    const measure = toDresserMeasure(field, label, value, answer.unit, fit);
    if (measure !== null) {
      fit[field] = measure;
    }
  }

  return fit;
}
