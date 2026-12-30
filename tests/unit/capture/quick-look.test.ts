import { describe, expect, it } from 'vitest';
import { findGarment } from '../../../server/features/capture/cutout/find-garment.ts';
import { MODEL_SIDE } from '../../../server/features/capture/cutout/model.ts';

type Box = [left: number, top: number, right: number, bottom: number];

const GARMENT: Box = [300, 200, 700, 700];
const CHAIR: Box = [400, 720, 600, 820];
const SPECK: Box = [500, 500, 520, 520];
const SIDE = 200;

const photo = { rgb: Buffer.alloc(SIDE * SIDE * 3, 200), width: SIDE, height: SIDE };

function modelThatSees(...boxes: Box[]) {
  const likelihood = new Float32Array(MODEL_SIDE * MODEL_SIDE);

  for (const [left, top, right, bottom] of boxes) {
    for (let y = top; y < bottom; y++) {
      likelihood.fill(1, y * MODEL_SIDE + left, y * MODEL_SIDE + right);
    }
  }

  const model = {
    looks: 0,
    infer: async () => {
      model.looks++;
      return { likelihood, ms: 1 };
    },
  };

  return model;
}

const countRows = (garment: Float32Array, from: number, to: number) =>
  garment.subarray(from * SIDE, to * SIDE).filter(value => value > 0.5).length;

const toRow = (y: number) => Math.round((y / MODEL_SIDE) * SIDE);

describe('a quick look at a photo, for the colour only', () => {
  it('is one look by the model, where a whole cut-out needs three', async () => {
    const whole = modelThatSees(GARMENT, CHAIR);
    const quick = modelThatSees(GARMENT, CHAIR);

    await findGarment(photo, whole.infer);
    await findGarment(photo, quick.infer, { isQuick: true });

    expect([whole.looks, quick.looks]).toEqual([3, 1]);
  });

  it('leaves out what lies next to the garment', async () => {
    const { infer } = modelThatSees(GARMENT, CHAIR);

    const { garment } = await findGarment(photo, infer, { isQuick: true });

    expect(countRows(garment, toRow(250), toRow(650))).toBeGreaterThan(0);
    expect(countRows(garment, toRow(720) + 1, SIDE)).toBe(0);
  });

  it('looks again when it finds next to nothing', async () => {
    const model = modelThatSees(SPECK);

    await findGarment(photo, model.infer, { isQuick: true });

    expect(model.looks).toBe(3);
  });
});
