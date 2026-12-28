// What people say about their own clothes: "never white trousers", "I love wide jeans".
import { getSlot, TYPES } from '../clothes/kinds.ts';
import type { Cut, Item, Pattern, Slot, StyleRule } from '../types.ts';
import { getTone, TONES } from './tones.ts';

/** The cut, as far as the name or the drawing says. */
export const getCut = ({ name, art }: Item): Cut | undefined => {
  if (/\bskinny\b/i.test(name)) {
    return 'slim';
  }
  return art?.cut ?? cutInName(name);
};
function cutInName(name: string): Cut | undefined {
  if (/\b(slim|tapered)\b/i.test(name)) {
    return 'slim';
  }
  if (/\b(wide|relaxed|baggy|loose|barrel)\b/i.test(name)) {
    return 'wide';
  }
  return /\bstraight\b/i.test(name) ? 'straight' : undefined;
}

/** Everything the rule names has to be so, and it has to name something. */
export const matchesRule = (rule: StyleRule, item: Item) =>
  (!rule.slot || rule.slot === getSlot(item)) &&
  (!rule.type || rule.type === item.type) &&
  (!rule.tone || rule.tone === getTone(item.hex)) &&
  (!rule.cut || rule.cut === getCut(item)) &&
  (!rule.pattern || rule.pattern === item.pattern) &&
  !!(rule.slot || rule.type || rule.tone || rule.cut || rule.pattern);
/** The more a rule names, the more it counts. */
export const getRulePrecision = (rule: StyleRule) =>
  Number(!!rule.slot) +
  Number(!!rule.type) * 2 +
  Number(!!rule.tone) +
  Number(!!rule.cut) +
  Number(!!rule.pattern);

const PLACES: Partial<Record<Slot, string>> = {
  bottom: 'trousers',
  top: 'tops',
  mid: 'jumpers',
  outer: 'coats',
  shoes: 'shoes',
  full: 'dresses',
  extra: 'accessories',
};
const PATTERNS: Record<Pattern, string> = {
  plain: 'plain',
  stripe: 'striped',
  check: 'checked',
  print: 'printed',
  colourblock: 'colour-block',
};
type RuleContent = Omit<StyleRule, 'id' | 'at' | 'say'>;
function getNoun({ type, slot: place }: RuleContent) {
  if (type) {
    return TYPES[type].label.toLowerCase().replace(/^t-shirt/, 'T-shirt');
  }
  return place ? (PLACES[place] ?? '') : '';
}
/** "White trousers", "Slim jeans", "Hoodies". */
export function getRuleName(rule: RuleContent): string {
  const noun = getNoun(rule);
  const isPlural = !noun || /(s|ops)$/i.test(noun);
  const name = [
    rule.tone && TONES[rule.tone].name.toLowerCase(),
    rule.cut,
    rule.pattern && PATTERNS[rule.pattern],
    isPlural ? noun : `${noun}s`,
  ]
    .filter(Boolean)
    .join(' ');
  return name ? name[0].toUpperCase() + name.slice(1) : '';
}
