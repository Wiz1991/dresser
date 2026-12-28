// The washing machine: setting it up from a photo or a model number, and correcting what was read. With `?of=dryer` every route is about the dryer beside it.
import { z } from 'zod';
import { Fail } from '../../../domain/fail.ts';
import { ask } from '../../ai/ask.ts';
import { hasAI, hasSearch } from '../../ai/language.ts';
import type { Dresser, Module } from '../../context.ts';
import { unnotify } from '../notifications/notifications.ts';
import { CALLED, machine as current, FABRICS, putMachine, type Which } from './machine.ts';
import { noMachine, SLOW_ROUTE, whichOf } from './machine-query.ts';
import { cancelReading, emptyMachine, handleReadings, startReading } from './machine-readings.ts';
import { manualRoutes } from './manual.routes.ts';
import { sharedMachineRoutes } from './shared-machines.routes.ts';

const Plate = z.object({
  brand: z.string().max(60).nullable(),
  model: z.string().max(80).nullable(),
  kg: z.number().nullable(),
  washer: z.boolean(),
});
const rules = (of: Which) =>
  `The photos show a ${CALLED[of]} or its type plate. Give the brand and the exact model number as printed.
- The plate is usually inside the door or on its frame. The model may be called Model, Mod., Type, E-Nr., PNC or Art. No. Take the one a shop would use, such as WX840-T2, not the serial number (S/N, FD).
- kg: the largest load, when it is printed.
- washer: false when this is not a ${of === 'dryer' ? 'tumble dryer' : 'washing machine or washer-dryer'}.
- null for whatever cannot be read. One wrong character finds the wrong manual, so do not guess.`;

/** Brand and model from a photo of the type plate or the front. */
async function identify(r: Dresser, photos: Buffer[], of: Which = 'machine') {
  const a = await ask(r, {
    what: 'identify-machine',
    job: 'think',
    effort: 'low',
    system: rules(of),
    images: photos,
    text: 'Which machine is this?',
    schema: Plate,
  });
  if (!a.washer && !a.model) {
    throw new Fail(422, 'no_machine', `No ${CALLED[of]} in this photo`);
  }
  if (!a.model) {
    throw new Fail(422, 'no_model', 'No model number in this photo');
  }
  return {
    brand: a.brand ?? '',
    model: a.model,
    ...(a.kg && a.kg > 2 && a.kg < 30 && { kg: a.kg }),
  };
}

const Amount = z.number().finite();
const EditedProgramme = z.object({
  id: z.string().min(1).max(60),
  name: z.string().trim().min(1, 'Give it a name').max(60),
  use: z.enum(['wash', 'dry', 'washdry', 'other']),
  fabrics: z.array(z.enum(FABRICS)).max(14),
  special: z.enum(FABRICS).optional(),
  action: z.enum(['normal', 'mild', 'verymild']),
  temps: z.array(Amount.min(0).max(95)).max(12),
  spin: Amount.min(0).max(2000).optional(),
  kg: Amount.min(0.5).max(30).optional(),
  minutes: Amount.min(5).max(600).optional(),
  level: z.enum(['iron', 'cupboard', 'extra', 'time']).optional(),
  quick: z.boolean().optional(),
  softener: z.boolean().optional(),
  about: z.string().max(200).optional(),
  page: Amount.optional(),
  unsure: z.array(z.enum(['name', 'temps', 'spin', 'kg', 'fabrics', 'level'])).max(6),
  by: z.enum(['manual', 'you', 'example']),
});
const EditedMachine = z.object({
  brand: z.string().trim().max(60).optional(),
  model: z.string().trim().max(80).optional(),
  kg: Amount.min(1).max(30).nullish(),
  dryKg: Amount.min(0.5).max(30).nullish(),
  spins: z.array(Amount.min(0).max(2000)).max(16).optional(),
  programmes: z.array(EditedProgramme).max(60).optional(),
});
const NewMachine = z.object({
  brand: z.string().trim().max(60),
  model: z.string().trim().min(2, 'Type the model').max(80),
  kg: Amount.min(1).max(30).optional(),
});

export const machine: Module = dresser => {
  const { app, store } = dresser;
  handleReadings(dresser);
  sharedMachineRoutes(dresser);
  manualRoutes(dresser);

  /** Brand and model from photos of the plate. Nothing is saved: the person sees it first. */
  app.post('/api/machine/photo', SLOW_ROUTE, async request => {
    if (!hasAI()) {
      throw new Fail(409, 'no_ai', 'Photos cannot be read on this server. Type the model.');
    }
    const photos: Buffer[] = [];
    for await (const part of request.parts()) {
      if (part.type === 'file') {
        photos.push(await part.toBuffer());
      }
    }
    if (!photos.length) {
      throw new Fail(400, 'no_file', 'Choose a photo first');
    }
    return { data: await identify(dresser, photos.slice(0, 4), whichOf(request)) };
  });

  /** Save brand and model. With a key the manual is looked for at once; without one the programmes are typed in. */
  app.post('/api/machine', SLOW_ROUTE, async request => {
    const chosen = NewMachine.parse(request.body);
    const which = whichOf(request);
    const before = current(dresser, which);
    const isSameModel = before?.model.toLowerCase() === chosen.model.toLowerCase();
    const changes = {
      ...chosen,
      sample: undefined,
      // nothing that was read about another model holds for this one
      ...(!isSameModel && {
        programmes: [],
        notes: [],
        manual: undefined,
        spins: [],
        drawer: {},
        found: undefined,
        kg: chosen.kg,
        dryKg: undefined,
      }),
    };
    if (hasSearch()) {
      return startReading(dresser, which, { from: 'find' }, changes);
    }
    return store.change(() => {
      putMachine(dresser, which, {
        ...emptyMachine(),
        ...before,
        ...changes,
        state: 'ready',
        error: undefined,
        step: undefined,
        at: Date.now(),
      });
      return current(dresser, which);
    }, 'Machine saved');
  });

  app.patch('/api/machine', async request => {
    const edited = EditedMachine.parse(request.body);
    const which = whichOf(request);
    const before = current(dresser, which);
    if (!before) {
      throw noMachine();
    }
    if (before.state === 'working') {
      throw new Fail(409, 'busy', 'The manual is still being read');
    }
    /** Null clears it, and left out it stays. */
    const amountAfter = (field: 'kg' | 'dryKg') =>
      edited[field] === null ? undefined : (edited[field] ?? before[field]);
    return store.change(() => {
      putMachine(dresser, which, {
        ...before,
        ...edited,
        sample: undefined,
        kg: amountAfter('kg'),
        dryKg: amountAfter('dryKg'),
        state: 'ready',
        error: undefined,
      });
      return current(dresser, which);
    }, 'Saved');
  });

  /** Stop reading and keep what was there. */
  app.post('/api/machine/stop', async request => {
    const which = whichOf(request);
    const before = current(dresser, which);
    if (!before) {
      throw noMachine();
    }
    return store.change(() => {
      cancelReading(dresser, which);
      store.setKv(which, {
        ...before,
        at: Date.now(),
        state: 'ready',
        step: undefined,
        error: undefined,
      });
      return current(dresser, which);
    });
  });

  /** Take the machine away. */
  app.delete('/api/machine', async request => {
    const which = whichOf(request);
    unnotify(dresser, which);
    return store.change(() => {
      cancelReading(dresser, which);
      store.setKv(which, null);
    }, 'Machine removed');
  });
};
