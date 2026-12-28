import { useState } from 'react';
import { createItem } from '../../../../../domain/clothes/item-from.ts';
import type { Item, Source } from '../../../../../domain/types.ts';

type SourcedField = keyof Item['src'];

const SOURCED_FIELDS: SourcedField[] = [
  'name',
  'brand',
  'type',
  'colour',
  'comp',
  'care',
  'size',
  'price',
  'fit',
  'code',
  'look',
  'styles',
];

const isSourced = (field: string): field is SourcedField =>
  SOURCED_FIELDS.includes(field as SourcedField);

export interface GarmentFormOptions {
  value: Partial<Item>;
  onChange: (change: Partial<Item>) => void;
  unsure?: string[];
  missing?: string[];
}

export function useGarmentForm({ value, onChange, unsure = [], missing = [] }: GarmentFormOptions) {
  const [touched, setTouched] = useState<string[]>([]);

  const change = (patch: Partial<Item>) => {
    const fields = Object.keys(patch);
    setTouched(earlier => [...new Set([...earlier, ...fields])]);
    const sourced = fields.filter(isSourced);

    if (!sourced.length) {
      onChange(patch);
      return;
    }

    const fromPerson = Object.fromEntries(sourced.map(field => [field, 'you' as Source]));
    onChange({ ...patch, src: { ...value.src, ...fromPerson } });
  };

  return {
    item: createItem(value),
    type: value.type,
    change,
    needsCheck: (field: string) => unsure.includes(field) && !touched.includes(field),
    isMissing: (field: string) => missing.includes(field),
  };
}

export type GarmentFormState = ReturnType<typeof useGarmentForm>;
