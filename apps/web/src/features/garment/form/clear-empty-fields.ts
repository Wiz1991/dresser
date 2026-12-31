import type { Item } from '@komoda/domain/types.ts';

export const clearEmptyFields = (change: Partial<Item>) =>
  Object.fromEntries(
    Object.entries(change).map(([field, value]) => [field, value === undefined ? null : value]),
  );
