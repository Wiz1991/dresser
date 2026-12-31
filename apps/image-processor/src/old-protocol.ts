import { read } from '@komoda/documents/readers.ts';
import { cutOut } from '@komoda/garment-images/cutout/cut-out.ts';
import type { ImageProcessor } from './image-processor.ts';

type Work = (...args: any[]) => Promise<unknown>;

interface Failed {
  message?: string;
  status?: number;
  code?: string;
}

export async function answerOldServer(processor: ImageProcessor, request: Request) {
  const { work, args } = unpack(Buffer.from(await request.arrayBuffer()));
  return new Response((await perform(processor, work, args)) as BodyInit);
}

async function perform(processor: ImageProcessor, name: string, args: unknown[]) {
  const work = OLD_WORK[name] ?? (processor[name as 'makeTile'] as Work).bind(processor);

  try {
    return pack({ value: await work(...args) });
  } catch (error) {
    const { message, status, code } = error as Failed;
    return pack({ failed: { message: message ?? String(error), status, code } });
  }
}

const OLD_WORK: Record<string, Work> = {
  cutout: ({ id, photo, isQuick }) =>
    cutOut(photo, { isQuick }).then(
      ok => ({ id, ok }),
      error => ({ id, error: error.message }),
    ),
  reader: question =>
    read(question).then(
      value => ({ value }),
      () => ({ failed: true }),
    ),
};

const pack = (value: unknown): Buffer => Buffer.concat(packInParts(value));

function packInParts(value: unknown): Buffer[] {
  const parts: Buffer[] = [];

  const text = JSON.stringify(value, function (this: any, key, plain) {
    const original = this[key];

    if (ArrayBuffer.isView(original)) {
      parts.push(Buffer.from(original.buffer, original.byteOffset, original.byteLength));
      return { $bytes: original.byteLength, buffer: Buffer.isBuffer(original) };
    }

    return plain;
  });

  const head = Buffer.from(text ?? 'null');
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  return [size, head, ...parts];
}

function unpack(data: Buffer): any {
  const size = data.readUInt32LE(0);
  let at = 4 + size;

  const open = (value: any): any => {
    if (!value || typeof value !== 'object') {
      return value;
    }

    if ('$bytes' in value) {
      const part = data.subarray(at, at + value.$bytes);
      at += value.$bytes;
      return value.buffer ? part : new Uint8Array(part.buffer, part.byteOffset, part.length);
    }

    for (const key of Object.keys(value)) {
      value[key] = open(value[key]);
    }

    return value;
  };

  return open(JSON.parse(data.subarray(4, 4 + size).toString()));
}
