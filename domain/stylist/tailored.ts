import { getSlot } from '../clothes/kinds.ts';
import type { Cut, Item, Slot, Tone } from '../types.ts';
import { judgePiece } from './judge.ts';
import type { Person } from './person.ts';
import { getCut } from './rules.ts';
import { getTone, TONES } from './tones.ts';

const PALETTE: Partial<Record<Slot, Tone[]>> = {
  top: ['white', 'navy', 'black', 'charcoal', 'sky', 'cream', 'olive', 'burgundy', 'brown'],
  mid: [
    'navy',
    'charcoal',
    'grey',
    'green',
    'burgundy',
    'cream',
    'brown',
    'olive',
    'black',
    'teal',
    'blue',
    'orange',
  ],
  outer: ['navy', 'black', 'charcoal', 'olive', 'brown', 'beige'],
  bottom: ['navy', 'black', 'charcoal', 'olive', 'brown', 'grey', 'beige'],
  shoes: ['black', 'brown', 'white'],
};

const NAMED: Partial<Record<Tone, string>> = { orange: 'Rust', green: 'Forest', sky: 'Pale blue' };
const CLEARLY = 0.3;

const keepsColour = (item: Item) =>
  ['jeans', 'dress', 'skirt', 'jumpsuit', 'sneaker'].includes(item.type) ||
  item.texture === 'linen' ||
  item.texture === 'satin';

const changeTone = (item: Item, tone: Tone): Item => ({
  ...item,
  hex: TONES[tone].hex,
  colour: NAMED[tone] ?? TONES[tone].name,
  ...(item.art && { art: { ...item.art, color: TONES[tone].hex } }),
});

export function tailorIdea(item: Item, person: Person): Item {
  const own = recut(item, person);

  if (keepsColour(item)) {
    return own;
  }

  const isPossible = (tone: Tone) =>
    tone !== getTone(own.hex) && (item.texture !== 'oxford' || ['white', 'sky'].includes(tone));
  let best = own;
  let verdict = judgePiece(own, person);

  for (const tone of (PALETTE[getSlot(item)] ?? []).filter(isPossible)) {
    const other = changeTone(own, tone);
    const otherVerdict = judgePiece(other, person);
    const isBetter = verdict.no || otherVerdict.v > verdict.v + CLEARLY;

    if (!otherVerdict.no && isBetter) {
      best = other;
      verdict = otherVerdict;
    }
  }

  return best;
}

const CUT_NAMES: Record<Cut, string> = { slim: 'Tapered', wide: 'Wide', straight: 'Straight' };

const changeCut = (item: Item, cut: Cut): Item => ({
  ...item,
  name: item.name.replace(/\b(tapered|slim|straight|wide)\b/i, CUT_NAMES[cut]),
  art: { ...item.art!, cut },
});

function recut(item: Item, person: Person): Item {
  const own = getCut(item);
  if (getSlot(item) !== 'bottom' || !own || !item.art) {
    return item;
  }

  let best = item;
  let value = judgePiece(item, person).v;

  for (const cut of (['straight', 'slim', 'wide'] as Cut[]).filter(one => one !== own)) {
    const other = changeCut(item, cut);
    const otherValue = judgePiece(other, person).v;

    if (otherValue > value + CLEARLY) {
      best = other;
      value = otherValue;
    }
  }

  return best;
}
