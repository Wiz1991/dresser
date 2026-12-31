import { AppError } from '@komoda/domain/app-error.ts';
import {
  connectImageProcessors,
  PROCESSORS,
  processImage,
  takeTask,
} from '@komoda/server/worker/bindings/image-processors.ts';
import { whenThereIsRoom } from '@komoda/server/worker/room.ts';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@komoda/server/worker/bindings/work.ts', () => ({
  WORK: {
    makeTile: async (picture: Buffer, width: number) => Buffer.from(`${picture} at ${width}`),
    readCodes: async () => {
      throw new AppError(415, 'bad_image', 'Not a picture');
    },
  },
}));

const MB = 2 ** 20;

async function doTask(task: ReadableStream) {
  const reply = await takeTask(Buffer.from(await new Response(task).arrayBuffer()));
  return new Response(new Uint8Array(reply));
}

afterEach(() => connectImageProcessors(undefined));

it('gives picture work to an image processor and brings the picture back', async () => {
  connectImageProcessors(() => doTask);
  const tile = await processImage('makeTile', [Buffer.from('shirt'), 400]);
  expect(String(tile)).toBe('shirt at 400');
});

it('says what was wrong with a picture', async () => {
  connectImageProcessors(() => doTask);

  await expect(processImage('readCodes', [])).rejects.toMatchObject({
    status: 415,
    code: 'bad_image',
  });
});

it('tries once more when an image processor stops', async () => {
  let tries = 0;

  connectImageProcessors(
    () => async task => (tries++ ? doTask(task) : new Response('gone', { status: 500 })),
  );

  expect(String(await processImage('makeTile', [Buffer.from('shirt'), 400]))).toBe('shirt at 400');
});

it('keeps every image processor to one picture at a time', async () => {
  const atWork = new Map<number, number>();
  let most = 0;

  connectImageProcessors(place => async task => {
    atWork.set(place, (atWork.get(place) ?? 0) + 1);
    most = Math.max(most, atWork.get(place)!);
    const answer = await doTask(task);
    atWork.set(place, atWork.get(place)! - 1);
    return answer;
  });

  const many = Array.from({ length: PROCESSORS * 3 }, () =>
    processImage('makeTile', [Buffer.from('shirt'), 400]),
  );

  expect(await Promise.all(many)).toHaveLength(PROCESSORS * 3);
  expect([atWork.size, most]).toEqual([PROCESSORS, 1]);
});

it('lets uploads in while there is room, and always lets one in', async () => {
  const order: string[] = [];
  const { promise: gate, resolve: open } = Promise.withResolvers<void>();

  const upload = (name: string, size: number) =>
    whenThereIsRoom(size, async () => {
      order.push(name);
      await gate;
    });

  const all = [upload('huge', 40 * MB), upload('small', MB), upload('other', MB)];
  await Promise.resolve();
  expect(order).toEqual(['huge']);
  open();
  await Promise.all(all);
  expect(order).toEqual(['huge', 'small', 'other']);
});
