import type { Draft, Item, Source } from '../../../../../domain/types.ts';

const FIRST_ASKED = ['type', 'name', 'colour', 'brand', 'size'];

const FIELD_WORDS: Record<string, string> = { comp: 'material', fit: 'measurements' };

export function hasValue(item: Partial<Item>, field: string) {
  const value = (item as Record<string, unknown>)[field];
  if (Array.isArray(value)) {
    return value.length > 0;
  }

  return value !== undefined && value !== null && value !== '';
}

const getSource = (item: Partial<Item>, field: string) =>
  (item.src as Record<string, Source> | undefined)?.[field];

export function listDoubts(draft: Draft, item: Partial<Item>): string[] {
  const doubts = draft.unsure.filter(
    field => getSource(item, field) !== 'you' || !hasValue(item, field),
  );

  for (const field of ['name', 'type']) {
    if (!hasValue(item, field) && !doubts.includes(field)) {
      doubts.unshift(field);
    }
  }

  const rank = (field: string) => FIRST_ASKED.indexOf(field) + 1 || 9;
  return [...new Set(doubts)].sort((a, b) => rank(a) - rank(b));
}

export function describeDoubts(fields: string[]) {
  if (fields.length > 2) {
    return 'Check details';
  }

  return fields.length
    ? `Check ${fields.map(field => FIELD_WORDS[field] ?? field).join(', ')}`
    : '';
}
