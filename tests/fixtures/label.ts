import type { LabelAnswer } from '@komoda/server/features/capture/care-label.schema.ts';

export const aLabelAnswer = (details: Partial<LabelAnswer> = {}): LabelAnswer => ({
  text: null,
  parts: [],
  wash: null,
  temp: null,
  bars: null,
  tumble: null,
  iron: null,
  bleach: null,
  size: null,
  code: null,
  brand: null,
  dots: null,
  rules: null,
  numbers: null,
  maker: null,
  product: null,
  colour: null,
  origin: null,
  ...details,
});
