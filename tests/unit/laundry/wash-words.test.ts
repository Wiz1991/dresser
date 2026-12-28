// A wash in words: what to select, how to dry, what to do before, and what to iron.
import { describe, expect, it } from 'vitest';
import { getIronHeat } from '../../../domain/laundry/ironing.ts';
import { formatSetting, getDryingSteps } from '../../../domain/laundry/wash-words.ts';
import { sortIntoWashes } from '../../../domain/laundry/washes.ts';
import { MACHINE } from '../../fakes/machine.ts';
import { DARK, getIds, getMade, inBasket, WHITE, WITH_DRYER } from '../../fixtures/laundry.ts';
import { aCareLabel } from '../../fixtures/wardrobe.ts';

describe('in words', () => {
  const tee = inBasket({
    hex: WHITE,
    care: aCareLabel({ mild: false, tumble: true, heat: 2 }),
  });
  const stainedShirt = inBasket({
    type: 'shirt',
    hex: WHITE,
    care: aCareLabel({ mild: false, iron: 2 }),
    tags: ['Stain on the collar'],
  });

  it('it is what to select in the order of the machine, then how to dry', () => {
    const [wash] = sortIntoWashes(
      [tee, { ...tee, id: 'second tee' }, stainedShirt],
      MACHINE,
      WITH_DRYER,
    );

    expect(formatSetting(wash)).toBe('Cottons · 40° · 1200 rpm · 2 h 35');
    expect(getDryingSteps(wash)).toEqual(['Then Cupboard Dry · 2 h 30', 'Hang 1']);
    expect(getDryingSteps(wash, true)[0]).toBe('Cupboard Dry · 2 h 30');
  });

  it('a stain comes first', () => {
    const [wash] = sortIntoWashes([tee, stainedShirt], MACHINE, WITH_DRYER);

    expect(wash.tips[0]).toEqual({ text: 'Treat stain', ids: [stainedShirt.id] });
  });

  it('it is the same in general without a machine', () => {
    const [wash] = sortIntoWashes([tee, stainedShirt], null, { dryer: true });

    expect(formatSetting(wash)).toBe('Cotton cycle · 40° · up to 1200 rpm');
    expect(getDryingSteps(wash)).toEqual(['Then tumble dry', 'Hang 1']);
  });

  it('it is one way to dry for all without a dryer', () => {
    const jumper = inBasket({ type: 'knit', hex: DARK, comp: getMade('wool') });

    expect(getDryingSteps(sortIntoWashes([tee, stainedShirt])[0])).toEqual(['Hang dry']);
    expect(getDryingSteps(sortIntoWashes([jumper])[0])).toEqual(['Dry flat']);
  });

  it('it says what to iron and how hot, and what not to', () => {
    const neverIroned = { ...stainedShirt, id: 'never', care: aCareLabel({ iron: 0 }) };
    const jeans = inBasket({ type: 'jeans' });

    const groups = getIronHeat([tee, stainedShirt, neverIroned, jeans]);

    expect(groups.map(group => [group.heat, getIds(group.items)])).toEqual([
      [2, [stainedShirt.id]],
      [0, ['never']],
    ]);
  });
});
