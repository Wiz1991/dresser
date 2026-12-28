import { getSlot } from '../clothes/kinds.ts';
import { getKindName } from '../clothes/names.ts';
import type { Item, StyleRule } from '../types.ts';
import { type GarmentType, type Tone } from '../types.ts';
import { getAgeNotes } from './age-notes.ts';
import { buildNotes } from './build-notes.ts';
import { getColourNotes } from './colour-notes.ts';
import type { Person } from './person.ts';
import { isLoudTone, isNearFace, isPaleTone } from './person.ts';
import { getRuleName, getRulePrecision, matchesRule } from './rules.ts';
import { getTone, TONES } from './tones.ts';

const ENOUGH_BOTTOMS = 3;
const ENOUGH_TOPS = 5;
const ENOUGH_FOR_PRINTS = 10;
const ENOUGH_FOR_KINDS = 12;

const PARTICULAR: GarmentType[] = [
  'blazer',
  'gilet',
  'cardigan',
  'roll',
  'heel',
  'skirt',
  'dress',
  'jumpsuit',
  'cap',
  'sandal',
];

const note = (value: number, text: string): Note => ({ k: 'habit', v: value, text });

const getShare = (worn: Map<Tone, number>, tone: Tone) =>
  (worn.get(tone) ?? 0) / [...worn.values()].reduce((sum, value) => sum + value, 0);

function getTrouserNote(tone: Tone, share: number): Note {
  const name = `${TONES[tone].name.toLowerCase()} trousers`;

  if (share > 0.2) {
    return note(0.25, `You wear ${name} a lot`);
  }
  if (share) {
    return note(0.1, `You wear ${name}`);
  }

  return note(isPaleTone(tone) || isLoudTone(tone) ? -0.9 : -0.2, `You own no ${name}`);
}

function getTopNote(tone: Tone, share: number, loudShare: number): Note | null {
  const name = TONES[tone].name.toLowerCase();

  if (share > 0.15) {
    return note(0.25, `You wear ${name} a lot`);
  }
  if (share) {
    return null;
  }

  const isUnlikeThem = isLoudTone(tone) && loudShare < 0.06;
  return note(isUnlikeThem ? -0.6 : -0.1, `You own nothing in ${name}`);
}

function getHabitNotes(item: Item, person: Person): Note[] {
  const tone = getTone(item.hex);
  const notes: (Note | null)[] = [];

  if (getSlot(item) === 'bottom' && person.bottoms >= ENOUGH_BOTTOMS) {
    notes.push(getTrouserNote(tone, getShare(person.low, tone)));
  }
  if (isNearFace(item) && person.tops >= ENOUGH_TOPS) {
    notes.push(getTopNote(tone, getShare(person.near, tone), person.loud));
  }

  const isNewKind = PARTICULAR.includes(item.type) && !person.kinds.get(item.type);
  if (isNewKind && person.own >= ENOUGH_FOR_KINDS) {
    notes.push(note(-0.35, `You own no ${getKindName(item)}`));
  }
  if (item.pattern === 'print' && person.own >= ENOUGH_FOR_PRINTS) {
    notes.push(note(-0.3, 'You wear almost no prints'));
  }

  return notes.filter(one => one !== null);
}

export interface Note {
  k: 'you' | 'colour' | 'build' | 'age' | 'habit';
  v: number;
  text: string;
}

export interface Verdict {
  v: number;
  notes: Note[];
  no?: string;
}

export const getNotesValue = (notes: Note[]) => notes.reduce((sum, { v }) => sum + v, 0);

const WORSE = -0.3;

function getRefusal(rule: StyleRule): Verdict {
  const text = `You said no to ${getRuleName(rule).toLowerCase()}`;
  return { v: -2, notes: [{ k: 'you', v: -2, text }], no: text };
}

export function judgePiece(
  item: Item,
  person: Person,
  { owned, smart }: { owned?: boolean; smart?: boolean } = {},
): Verdict {
  const rules = (person.look.rules ?? []).filter(rule => matchesRule(rule, item));
  const never = rules.find(rule => rule.say === 'never');
  const love = rules.find(rule => rule.say === 'love');
  if (never && !(love && getRulePrecision(love) > getRulePrecision(never))) {
    return getRefusal(never);
  }

  const notes: Note[] = [];

  if (love) {
    notes.push({ k: 'you', v: 0.8, text: `You like ${getRuleName(love).toLowerCase()}` });
  }

  notes.push(...getColourNotes(item, person), ...buildNotes(item, person));

  if (!smart) {
    notes.push(...getAgeNotes(item, person));
  }
  if (!owned) {
    notes.push(...getHabitNotes(item, person).filter(note => !love || note.v > 0));
  }

  const value = Math.max(-2, Math.min(2, getNotesValue(notes)));
  const worst = [...notes].sort((one, other) => one.v - other.v)[0];

  return {
    v: value,
    notes: notes.sort((one, other) => Math.abs(other.v) - Math.abs(one.v)),
    ...(!owned && value <= WORSE && { no: worst.text }),
  };
}

export const getMainReasons = ({ notes }: Verdict, most = 2) => {
  const good = notes.filter(note => note.v > 0);

  return good
    .filter(
      (note, index) => note.k !== 'habit' && good.findIndex(other => other.k === note.k) === index,
    )
    .slice(0, most)
    .map(note => note.text);
};
