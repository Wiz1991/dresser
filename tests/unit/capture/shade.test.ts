import { describe, expect, it } from 'vitest';
import { chooseShade } from '../../../server/features/capture/shade.ts';

describe('the swatch of a garment', () => {
  it('follows the named colour when the picture shows a whole outfit', () => {
    expect(chooseShade('Dark green', { hex: '#152122', name: 'black' })).toEqual({
      hex: '#2f4a3b',
      fits: false,
    });
  });

  it('is the measured colour when that fits the name', () => {
    expect(chooseShade('Navy', { hex: '#212136', name: 'navy' })).toEqual({
      hex: '#212136',
      fits: true,
    });

    expect(chooseShade('Blue', { hex: '#6f8fc0', name: 'blue' }).fits).toBe(true);
  });

  it('is the measured colour when there is no name, or one that says nothing', () => {
    expect(chooseShade(undefined, { hex: '#5a3522', name: 'brown' })).toEqual({
      hex: '#5a3522',
      fits: true,
    });

    expect(chooseShade('Fjord mist', { hex: '#8899aa', name: 'grey' }).fits).toBe(true);
  });
});
