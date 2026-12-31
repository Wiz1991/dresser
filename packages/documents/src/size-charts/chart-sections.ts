import { getSlot } from '@komoda/domain/clothes/kinds.ts';
import type { GarmentType, Settings } from '@komoda/domain/types.ts';
import { findType, isUntracked } from '@komoda/domain/words/kind-words.ts';

export type Department = Settings['dept'];
type Section = 'men' | 'women' | 'kids';

const SECTION_WORDS: [Section, RegExp][] = [
  [
    'kids',
    /(?<!\p{L})(?:kids?|child(?:ren)?|bab(?:y|ies)|boys?|girls?|juniors?|toddlers?|newborn|kinder|jungen|mädchen|enfants?|niñ[oa]s?|bambin[oi]|dzie(?:ci|cko|cięce|wczynk\p{L}*)|chłop\p{L}+|niemowl\p{L}+)(?!\p{L})/iu,
  ],
  [
    'women',
    /(?<!\p{L})(?:wom[ae]n'?s?|womenswear|lad(?:y|ies)|female|she|her|damen|frauen|femmes?|mujer(?:es)?|donna|kobiet\p{L}*|damsk\p{L}+|ona)(?!\p{L})/iu,
  ],
  [
    'men',
    /(?<!\p{L})(?:m[ae]n'?s?|menswear|male|he|his|herren|männer|hommes?|hombres?|uomo|mężczy\p{L}+|mezczy\p{L}+|męsk\p{L}+|mesk\p{L}+)(?!\p{L})/iu,
  ],
];

const readable = (name: string) => name.replace(/[-_/]+/g, ' ').replace(/[’`]/g, "'");

const listSections = (name: string) =>
  SECTION_WORDS.filter(([, words]) => words.test(readable(name))).map(([section]) => section);

export function getDepartment(names: string[], preferred: Department): Department {
  for (const name of names) {
    const sections = listSections(name);
    if (sections.length === 1 && sections[0] !== 'kids') {
      return sections[0];
    }
  }

  return preferred;
}

export function isForDepartment(names: string[], department: Department) {
  const named = names.map(listSections).find(sections => sections.length === 1)?.[0];
  if (!named) {
    return true;
  }

  return named !== 'kids' && (department === 'any' || named === department);
}

const PARTS = { base: 'upper', top: 'upper', mid: 'upper', outer: 'upper' } as const;

export function getChartPart(type: GarmentType) {
  const slot = getSlot({ type });
  return slot in PARTS ? PARTS[slot as keyof typeof PARTS] : slot;
}

export const hasBodyParts = (type: GarmentType) =>
  ['upper', 'bottom', 'full'].includes(getChartPart(type));

export function scoreSection(names: string[], type: GarmentType): number {
  for (const name of names) {
    const pieces = readable(name.replace(/\//g, ',')).split(/[,;&|]|\s(?:and|und|et|i|oraz)\s/i);
    const types = pieces.map(findType).filter(found => found !== null);

    if (!types.length) {
      if (isUntracked(name)) {
        return -1;
      }

      continue;
    }

    if (types.includes(type)) {
      return 3;
    }
    if (types.some(found => getSlot({ type: found }) === getSlot({ type }))) {
      return 2;
    }

    return types.some(found => getChartPart(found) === getChartPart(type)) ? 1 : -1;
  }

  return 0;
}
