import { getHsl } from '../clothes/colour.ts';
import type { Outfit } from '../outfits/outfit.ts';
import type { Item, Occasion } from '../types.ts';
import { getRegister } from './age-notes.ts';
import { getColourNotes } from './colour-notes.ts';
import { getNotesValue, judgePiece } from './judge.ts';
import { getDressAge, type Person } from './person.ts';

const known = new WeakMap<Person, WeakMap<Item, number>>();

export function getSuitability(item: Item, person: Person): number {
  let values = known.get(person);

  if (!values) {
    values = new WeakMap();
    known.set(person, values);
  }

  let value = values.get(item);

  if (value === undefined) {
    value = judgePiece(item, person, { owned: true, smart: true }).v * 0.5;
    values.set(item, value);
  }

  return value;
}

export function getWholeLookValue(outfit: Outfit, person: Person, style: Occasion): number {
  let value = 0;

  if (style !== 'smart' && style !== 'sporty') {
    value = scoreAge(value, outfit, person);
  }

  const face = outfit.mid ?? outfit.full ?? outfit.top;

  if (face) {
    const colour = getNotesValue(getColourNotes(face, person));
    value += colour < 0 ? colour * 1.6 : colour * 0.4;
  }

  return scoreProportions(value, outfit, person);
}

function scoreAge(value: number, outfit: Outfit, person: Person) {
  const { outer, mid, top, full, bottom, shoes } = outfit;
  const items = [outer, mid, top, full, bottom, shoes].filter((item): item is Item => !!item);
  const age = getDressAge(person);
  if (age === undefined || !items.length) {
    return value;
  }

  const register = items.reduce((sum, item) => sum + getRegister(item), 0) / items.length;
  if (age < 33 && register > 0.2) {
    value -= Math.min(1, (register - 0.2) * 3.5);
  }
  if (age >= 21 && register < -0.3) {
    value -= Math.min(0.8, (-0.3 - register) * (person.look.seems === 'younger' ? 4 : 2));
  }

  return value;
}

function scoreProportions(value: number, outfit: Outfit, { shape }: Person) {
  const above = outfit.mid ?? outfit.top;
  const isShort = shape.tall === 'short' || shape.legs === 'short';
  if (!isShort || !above || !outfit.bottom) {
    return value;
  }

  const contrast = Math.abs(getHsl(above.hex).l - getHsl(outfit.bottom.hex).l);
  if (contrast > 0.55) {
    return value - 0.25;
  }

  return contrast < 0.3 && contrast > 0.07 ? value + 0.15 : value;
}
