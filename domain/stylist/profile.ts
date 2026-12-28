// The person in a few lines, for every model that has to keep in mind who the clothes are for. Pure, no I/O.
// Conclusions only: no name, no measurements, no birth year. It still says more than a web search may know, so it never goes into one.

import { toOneLine } from '../text.ts';
import type { Advice, Look, State, Tone } from '../types.ts';
import { EYES, getContrast, getSkinDepth, HAIRS } from './colouring.ts';
import { getStyleGuide } from './guide.ts';
import { getPerson } from './person.ts';
import { getRuleName } from './rules.ts';
import { getNearestTone, TONES } from './tones.ts';

const LONGEST_NOTE = 400;
const DEPARTMENT = { any: '', men: "Wears men's clothes", women: "Wears women's clothes" };

const toneNames = (tones: Tone[]) => tones.map(tone => TONES[tone].name.toLowerCase()).join(', ');
const nameOf = (hex: string, list: [string, string][]) =>
  getNearestTone(hex, list, ([, colour]) => colour)[0].toLowerCase();

function getColouring(look: Look): string {
  const contrast = getContrast(look);
  return [
    look.skin && `${getSkinDepth(look.skin)} skin`,
    look.bald ? 'no hair' : look.hair && `${nameOf(look.hair, HAIRS)} hair`,
    look.eyes && `${nameOf(look.eyes, EYES)} eyes`,
    contrast && `${contrast} contrast`,
  ]
    .filter(Boolean)
    .join(', ');
}
const getRules = (look: Look, say: 'never' | 'love') =>
  (look.rules ?? [])
    .filter(rule => rule.say === say)
    .map(rule => getRuleName(rule).toLowerCase())
    .slice(0, 20)
    .join(', ');

/** What a stylist would remember about this person. Empty when nothing is known. What they said themselves comes first. */
export function describeProfile({
  items,
  settings,
  advice,
}: Pick<State, 'items' | 'settings'> & { advice?: Advice }): string {
  const { look, dept: department } = settings;
  const who = getPerson(items, settings);
  const { yes, no, best, worst } = getStyleGuide(who);
  const { tall, build } = who.shape;
  const suits = advice?.suits?.length ? advice.suits : yes;
  const avoid = advice?.avoid?.length ? advice.avoid : no;
  const lines: [label: string, words: string | undefined][] = [
    ['Never wears', getRules(look, 'never')],
    ['Likes', getRules(look, 'love')],
    ['In their own words', look.note && JSON.stringify(toOneLine(look.note, LONGEST_NOTE))],
    ['Looks they like', look.liked && toOneLine(look.liked.words, 500)],
    ['Looks they save', look.board && toOneLine(look.board.words, 500)],
    ['Department', DEPARTMENT[department]],
    ['Build', [tall === 'average' ? 'average height' : tall, build].filter(Boolean).join(', ')],
    ['Colouring', getColouring(look)],
    ['Suits them', suits.join(', ')],
    ['Works less on them', avoid.join(', ')],
    ['Best colours near the face', toneNames(best)],
    ['Weaker colours near the face', toneNames(worst)],
    ['A stylist said', advice?.sum && toOneLine(advice.sum, 600)],
  ];
  return lines
    .filter(([, words]) => words)
    .map(([label, words]) => `${label}: ${words!.replace(/\.$/, '')}.`)
    .join('\n');
}
