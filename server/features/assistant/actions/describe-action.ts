import { findStyle, OCCASION_INFO } from '../../../../domain/clothes/occasions.ts';
import { STAINS } from '../../../../domain/laundry/stains.ts';
import type { AssistantAction } from './action.ts';
import { type ActionOfKind } from './action.ts';

const PUT: Record<ActionOfKind<'put'>['to'], string> = {
  again: 'Wear again',
  worn: 'Worn',
  basket: 'Laundry',
  washing: 'Washing',
  clean: 'Clean',
};
const AWAY: Record<ActionOfKind<'away'>['to'], string> = {
  away: 'Lent or stored',
  repair: 'In repair',
  ready: 'Back',
};
const FITS: Record<NonNullable<ActionOfKind<'set'>['fits']>, string> = {
  good: 'Fits',
  snug: 'Snug',
  small: 'Too small',
  loose: 'Loose',
  big: 'Too big',
};

/** What a card says under the garment. */
export function nameDeed(action: AssistantAction): string {
  switch (action.do) {
    case 'wear':
      return action.home ? 'At home' : 'Wearing';
    case 'put':
      return PUT[action.to];
    case 'away':
      return AWAY[action.to];
    case 'delete':
      return 'Deleted';
    case 'with':
      return 'Outfits';
    case 'set':
      return nameChange(action);
  }
}
function nameChange({ home, fits, style, stain }: ActionOfKind<'set'>): string {
  if (home) {
    return 'Only at home';
  }
  if (fits) {
    return FITS[fits];
  }
  if (stain) {
    return stain === 'none' ? 'Stain gone' : `Stain: ${STAINS[stain].label.toLowerCase()}`;
  }
  const occasion = style && findStyle(style);
  return occasion ? OCCASION_INFO[occasion].label : 'Saved';
}
