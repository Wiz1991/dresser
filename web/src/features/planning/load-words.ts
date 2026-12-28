import type { LoadKey } from '../../../../domain/laundry/loads.ts';

export const getStartIcon = (load: LoadKey) =>
  load === 'clean' || load === 'wipe' ? ('ok' as const) : ('washing' as const);

export function getStartWord(load: LoadKey) {
  if (load === 'clean') {
    return 'Dropped off';
  }

  return load === 'wipe' ? 'Done' : 'Start wash';
}

export const keepOnOneLine = (text: string) => text.replaceAll(' ', '\u00a0');

export const keepTimesTogether = (text: string) =>
  text.replace(/\d+ (h|min)( \d+)?/g, keepOnOneLine).replaceAll(' ·', '\u00a0·');
