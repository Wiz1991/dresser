import { env } from 'cloudflare:workers';
import { AppError } from '@komoda/domain/app-error.ts';
import { makeTile, readCodes, readDocument } from '@komoda/server/image-processor.ts';
import { afterEach, expect, it } from 'vitest';

const PROCESSORS = 8;
const MB = 2 ** 20;
const usual = env.IMAGE_PROCESSOR;
type Processor = ReturnType<typeof usual.getByName>;

const connect = (getByName: (name: string) => Partial<Processor>) => {
  env.IMAGE_PROCESSOR = { getByName } as typeof usual;
};

afterEach(() => {
  env.IMAGE_PROCESSOR = usual;
});

const shirt = Buffer.from('shirt');
const paint = async () => new Uint8Array(Buffer.from('tile')) as Buffer;

it('gives picture work to an image processor and brings the picture back', async () => {
  connect(() => ({ makeTile: paint }));
  const tile = await makeTile(shirt, 400);
  expect(tile).toEqual(Buffer.from('tile'));
});

it('says what was wrong with a picture, without trying again', async () => {
  let tries = 0;

  connect(() => ({
    async readCodes() {
      tries++;
      throw Object.assign(new Error('Not a picture'), { status: 415, code: 'bad_image' });
    },
  }));

  const reading = readCodes(shirt);
  await expect(reading).rejects.toBeInstanceOf(AppError);
  await expect(reading).rejects.toMatchObject({ status: 415, code: 'bad_image' });
  expect(tries).toBe(1);
});

it('tries once more when an image processor stops', async () => {
  let tries = 0;

  connect(() => ({
    async makeTile() {
      if (!tries++) {
        throw new Error('Network connection lost.');
      }

      return paint();
    },
  }));

  expect(String(await makeTile(shirt, 400))).toBe('tile');
});

it('keeps every image processor to one picture at a time', async () => {
  const atWork = new Map<string, number>();
  let most = 0;

  connect(name => ({
    async makeTile() {
      atWork.set(name, (atWork.get(name) ?? 0) + 1);
      most = Math.max(most, atWork.get(name)!);
      await new Promise(resolve => setTimeout(resolve, 2));
      atWork.set(name, atWork.get(name)! - 1);
      return paint();
    },
  }));

  const many = Array.from({ length: PROCESSORS * 3 }, () => makeTile(shirt, 400));

  expect(await Promise.all(many)).toHaveLength(PROCESSORS * 3);
  expect([atWork.size, most]).toEqual([PROCESSORS, 1]);
});

it('sends a file too large for one message in parts', async () => {
  const manual = new Uint8Array(40 * MB).fill(7);
  let sent: unknown;

  connect(() => ({
    async readDocument({ args }) {
      [sent] = args;
      const received = await new Response(sent as BodyInit).arrayBuffer();
      return Buffer.from(received).equals(manual);
    },
  }));

  expect(await readDocument({ what: 'pages', args: [manual] })).toBe(true);
  expect(sent).toBeInstanceOf(ReadableStream);
});
