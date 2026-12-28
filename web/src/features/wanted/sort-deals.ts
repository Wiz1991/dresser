import type { Deal } from '../../../../domain/types.ts';

export const getFoundAt = (deal: Deal) => deal.found ?? deal.checked;

export const sortNewestFirst = (deals: Deal[]) =>
  [...deals].sort((a, b) => getFoundAt(b) - getFoundAt(a));
