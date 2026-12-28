// The words a garment can be found by, tidied up after the model wrote them.
import { describe, expect, it } from 'vitest';
import type { AnsweredLabels } from '../../../server/features/wardrobe/describer.agent.ts';
import { cleanLabels } from '../../../server/features/wardrobe/describer.agent.ts';

const answered = (details: Partial<AnsweredLabels>): AnsweredLabels => ({
  says: [],
  logos: [],
  shows: [],
  shade: [],
  surface: [],
  wear: [],
  details: [],
  kinds: [],
  ...details,
});

describe('garment labels', () => {
  it('keeps lettering exactly as it is printed, and where', () => {
    const says = [
      { text: ' Google ', where: 'chest' },
      { text: 'NYC', where: null },
    ];
    expect(cleanLabels(answered({ says })).says).toEqual([
      { text: 'Google', where: 'chest' },
      { text: 'NYC' },
    ]);
  });
  it('writes ordinary words in lower case, once, and names as they are', () => {
    const labels = cleanLabels(
      answered({ details: ['Crew neck', 'crew  neck'], logos: ['The North Face'] }),
    );
    expect(labels).toEqual({ details: ['crew neck'], logos: ['The North Face'] });
  });
  it('leaves out materials, which a picture cannot show', () => {
    expect(cleanLabels(answered({ surface: ['Soft cotton', 'ribbed'] })).surface).toEqual([
      'ribbed',
    ]);
  });
  it('is empty when nothing was seen', () => {
    expect(cleanLabels(null)).toEqual({});
  });
});
