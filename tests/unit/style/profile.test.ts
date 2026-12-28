import { describe, expect, it } from 'vitest';
import { createSampleWardrobe } from '../../../domain/sample.ts';
import { describeProfile } from '../../../domain/stylist/profile.ts';
import type { Look } from '../../../domain/types.ts';

const base = createSampleWardrobe();

const getProfile = (look: Look, body = {}) =>
  describeProfile({
    items: [],
    settings: { ...base.settings, dept: 'men', body, look } as never,
  });

describe('the person in words', () => {
  it('says how they are built and coloured without a single number', () => {
    const words = getProfile(
      { skin: '#a07e56', hair: '#1d1a19', eyes: '#3b2418', born: 2001 },
      { height: 190, chest: 92, waist: 76 },
    );

    expect(words).toContain('Build: tall, slim.');
    expect(words).toMatch(/Colouring: medium skin, black hair, dark brown eyes/);
    expect(words).not.toMatch(/\d/);
  });

  it('puts what they said themselves before what suits them', () => {
    const words = getProfile({
      build: 'slim',
      note: 'Nothing tight',
      rules: [{ id: 'a', say: 'never', type: 'polo', at: 1 }],
    });

    expect(words.indexOf('Never wears: polo')).toBe(0);
    expect(words.indexOf('Nothing tight')).toBeLessThan(words.indexOf('Suits them'));
  });

  it('takes the advice of the stylist instead of the general rules', () => {
    const words = describeProfile({
      items: [],
      settings: { ...base.settings, look: { build: 'slim' } } as never,
      advice: { at: 1, ideas: [], why: {}, suits: ['Boxy knits'], avoid: ['Long tees'] },
    });

    expect(words).toContain('Suits them: Boxy knits.');
    expect(words).toContain('Works less on them: Long tees.');
    expect(words).not.toContain('Skinny jeans');
  });

  it('is empty when nothing is known', () => {
    const words = describeProfile({
      items: [],
      settings: { ...base.settings, dept: 'any', body: {}, look: {} } as never,
    });

    expect(words).toBe('');
  });
});
