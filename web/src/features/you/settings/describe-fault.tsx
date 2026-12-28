import type { Integration } from '../../../../../domain/types.ts';

export function describeFault(integration?: Integration) {
  if (integration?.state !== 'error') {
    return undefined;
  }

  const firstSentence = integration.detail?.split(/(?<=\.) /)[0].replace(/\.$/, '');
  return <span className="text-destructive">{firstSentence ?? 'Not working'}</span>;
}
