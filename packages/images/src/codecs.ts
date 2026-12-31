import { crc32, deflateSync } from 'node:zlib';
import avifReader from '@jsquash/avif/codec/dec/avif_dec.wasm';
import decodeAvif, { init as startAvif } from '@jsquash/avif/decode.js';
import jpegReader from '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm';
import jpegWriter from '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm';
import decodeJpeg, { init as startJpegReader } from '@jsquash/jpeg/decode.js';
import encodeJpeg, { init as startJpegWriter } from '@jsquash/jpeg/encode.js';
import pngReader from '@jsquash/png/codec/pkg/squoosh_png_bg.wasm';
import decodePng, { init as startPng } from '@jsquash/png/decode.js';
import webpReader from '@jsquash/webp/codec/dec/webp_dec.wasm';
import webpWriter from '@jsquash/webp/codec/enc/webp_enc_simd.wasm';
import decodeWebp, { init as startWebpReader } from '@jsquash/webp/decode.js';
import encodeWebp, { init as startWebpWriter } from '@jsquash/webp/encode.js';
import { flatten, toColour } from './colours.ts';
import type { Pixels } from './pixels.ts';

class Picture {
  colorSpace = 'srgb';
  data: Uint8ClampedArray;
  width: number;
  height: number;

  constructor(data: Uint8ClampedArray, width: number, height = data.length / 4 / width) {
    this.data = data;
    this.width = width;
    this.height = height;
  }
}

(globalThis as any).ImageData ??= Picture;

const started = new Map<unknown, Promise<unknown>>();

async function start(init: (code: any) => Promise<unknown>, code: WebAssembly.Module) {
  if (!started.has(code)) {
    started.set(code, init(code));
  }

  await started.get(code);
}

const READERS: Record<string, (file: ArrayBuffer) => Promise<ImageData>> = {
  jpeg: async file => {
    await start(startJpegReader, jpegReader);
    return decodeJpeg(file);
  },
  png: async file => {
    await start(startPng, pngReader);
    return decodePng(file);
  },
  webp: async file => {
    await start(startWebpReader, webpReader);
    return decodeWebp(file);
  },
  avif: async file => {
    await start(startAvif, avifReader);
    return (await decodeAvif(file))!;
  },
};

export const canDecode = (format: string) => format in READERS;

export async function decode(file: Uint8Array, format: string): Promise<Pixels> {
  const { data, width, height } = await READERS[format](new Uint8Array(file).buffer);
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return { data: bytes, width, height, channels: 4 };
}

export interface Encoding {
  quality?: number;
  alphaQuality?: number;
  chromaSubsampling?: string;
  compressionLevel?: number;
}

export async function encode(from: Pixels, format: string, how: Encoding = {}): Promise<Buffer> {
  if (format === 'png') {
    return encodePng(from, how.compressionLevel ?? 6);
  }

  const colour = toColour(from);
  const isJpeg = format === 'jpeg';
  const picture = toPicture(isJpeg ? flatten(colour, [0, 0, 0, 255]) : colour);

  if (isJpeg) {
    await start(startJpegWriter, jpegWriter);

    return Buffer.from(
      await encodeJpeg(picture, {
        quality: how.quality ?? 80,
        progressive: false,
        auto_subsample: false,
        chroma_subsample: how.chromaSubsampling === '4:4:4' ? 1 : 2,
        quant_table: 0,
      }),
    );
  }

  await start(startWebpWriter, webpWriter);

  return Buffer.from(
    await encodeWebp(picture, {
      quality: how.quality ?? 80,
      alpha_quality: how.alphaQuality ?? 100,
      method: 2,
    }),
  );
}

function toPicture({ data, width, height, channels }: Pixels): ImageData {
  const rgba = new Uint8ClampedArray(width * height * 4);

  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = data[i * channels];
    rgba[i * 4 + 1] = data[i * channels + 1];
    rgba[i * 4 + 2] = data[i * channels + 2];
    rgba[i * 4 + 3] = channels === 4 ? data[i * channels + 3] : 255;
  }

  return new ImageData(rgba, width, height);
}

const START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COLOUR_KINDS = [0, 0, 4, 2, 6];
const UP = 2;

function encodePng({ data, width, height, channels }: Pixels, level: number): Buffer {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = COLOUR_KINDS[channels];
  const line = width * channels;
  const lines = Buffer.alloc((line + 1) * height);

  for (let y = 0; y < height; y++) {
    const at = y * (line + 1);
    lines[at] = y ? UP : 0;

    for (let i = 0; i < line; i++) {
      const above = y ? data[(y - 1) * line + i] : 0;
      lines[at + 1 + i] = data[y * line + i] - above;
    }
  }

  return Buffer.concat([
    START,
    buildChunk('IHDR', head),
    buildChunk('IDAT', deflateSync(lines, { level })),
    buildChunk('IEND', Buffer.alloc(0)),
  ]);
}

function buildChunk(name: string, body: Buffer): Buffer {
  const size = Buffer.alloc(4);
  const sum = Buffer.alloc(4);
  const named = Buffer.concat([Buffer.from(name), body]);
  size.writeUInt32BE(body.length);
  sum.writeUInt32BE(crc32(named));
  return Buffer.concat([size, named, sum]);
}
