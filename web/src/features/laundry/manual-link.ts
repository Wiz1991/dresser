import type { Machine } from '../../../../domain/types.ts';

export function getManualLink(
  machine?: Machine | null,
  page?: number,
  kind: 'machine' | 'dryer' = 'machine',
) {
  const manual = machine?.manual;
  const anchor = page ? `#page=${page}` : '';

  if (manual?.file) {
    return `/api/machine/manual${kind === 'dryer' ? '?of=dryer' : ''}${anchor}`;
  }

  const isWebAddress = manual?.url && /^https?:/i.test(manual.url);
  return isWebAddress ? manual.url + anchor : undefined;
}
