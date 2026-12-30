import { blur, sharpen } from './blur.ts';
import { drawBoxes } from './boxes.ts';
import { askImages } from './cloudflare-images.ts';
import { canDecode, decode, type Encoding, encode } from './codecs.ts';
import { flatten, normalise, toColour, toGrey } from './colours.ts';
import { drawOn } from './draw-on.ts';
import { type Edges, extend, type Filling, trim } from './edges.ts';
import { giveWay } from './give-way.ts';
import { type Header, readHeader } from './header.ts';
import {
  type Box,
  createPixels,
  crop,
  ensureAlpha,
  hasAlpha,
  type Pixels,
  removeAlpha,
} from './pixels.ts';
import {
  BLACK,
  type Ground,
  type Info,
  type Layer,
  type Plan,
  type Size,
  type Start,
  toColourValue,
} from './plan.ts';
import { fitInside, planSize, resize } from './resize.ts';
import { shrink } from './scale.ts';
import { turn, turnUpright } from './turn.ts';

const MOST_PIXELS_HERE = 2.5e6;
const MOST_PIXELS_AT_A_TIME = 2e5;
const SMALL_COPY = 540;
const smallCopies = new WeakMap<Uint8Array, Pixels>();
const isSideways = ({ orientation }: Header) => orientation > 4 && orientation < 9;

const UNDO = [1, 1, 2, 3, 4, 5, 8, 7, 6];

const WRITTEN: Record<string, ImageOutputOptions['format']> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const getUprightSize = (header: Header) =>
  isSideways(header)
    ? { width: header.height, height: header.width }
    : { width: header.width, height: header.height };

export class Sharp {
  #input?: Uint8Array | Buffer;
  #start: Start;
  #plan: Plan = {};
  #header?: Header | null;

  constructor(input?: Uint8Array | Start, start: Start = {}) {
    if (input instanceof Uint8Array) {
      this.#input = input;
      this.#start = start;
    } else if (input instanceof ArrayBuffer) {
      this.#input = new Uint8Array(input);
      this.#start = start;
    } else {
      this.#start = input ?? {};
    }
  }

  clone() {
    const copy = new Sharp(this.#input ?? this.#start, this.#start);
    copy.#plan = { ...this.#plan };
    return copy;
  }

  #add(more: Plan) {
    Object.assign(this.#plan, more);
    return this;
  }

  rotate(degrees?: number, { background }: { background?: Ground } = {}) {
    return degrees === undefined
      ? this.#add({ isUpright: true })
      : this.#add({ turn: { degrees, background } });
  }

  autoOrient() {
    return this.#add({ isUpright: true });
  }

  trim({ background, threshold = 10 }: { background?: Ground; threshold?: number } = {}) {
    return this.#add({ trim: { background, threshold } });
  }

  extract(box: Box) {
    return this.#add(this.#plan.size || this.#plan.turn ? { cropLast: box } : { cropFirst: box });
  }

  resize(width?: number | null | Size, height?: number | null, more: Size = {}) {
    const size =
      width && typeof width === 'object'
        ? width
        : { ...more, ...(width && { width }), ...(height && { height }) };

    return this.#add({ size });
  }

  flatten({ background = BLACK }: { background?: Ground } = {}) {
    return this.#add({ ground: background });
  }

  extend({
    left = 0,
    top = 0,
    right = 0,
    bottom = 0,
    extendWith = 'background',
    background,
  }: Partial<Edges> & { extendWith?: Filling; background?: Ground }) {
    return this.#add({ extend: { left, top, right, bottom, filling: extendWith, background } });
  }

  greyscale() {
    return this.#add({ isGrey: true });
  }

  blur(sigma: number) {
    return this.#add({ blur: sigma });
  }

  sharpen({ sigma }: { sigma: number }) {
    return this.#add({ sharpen: sigma });
  }

  normalise() {
    return this.#add({ isNormal: true });
  }

  composite(layers: Layer[]) {
    return this.#add({ layers });
  }

  toColourspace(space: string) {
    return this.#add({ space });
  }

  ensureAlpha() {
    return this.#add({ alpha: 'add' });
  }

  removeAlpha() {
    return this.#add({ alpha: 'remove' });
  }

  raw() {
    return this.#add({ format: 'raw' });
  }

  png(encoding: Encoding = {}) {
    return this.#add({ format: 'png', encoding });
  }

  jpeg(encoding: Encoding = {}) {
    return this.#add({ format: 'jpeg', encoding });
  }

  webp(encoding: Encoding = {}) {
    return this.#add({ format: 'webp', encoding });
  }

  #getHeader(): Header {
    this.#header ??= readHeader(this.#input!);
    const { limitInputPixels = 268e6 } = this.#start;

    if (!this.#header) {
      throw new Error('Input buffer contains unsupported image format');
    }
    if (this.#header.width * this.#header.height > limitInputPixels) {
      throw new Error('Input image exceeds pixel limit');
    }

    return this.#header;
  }

  async metadata() {
    const { raw, create } = this.#start;

    if (raw ?? create) {
      const { width, height, channels } = (raw ?? create)!;
      return { format: 'raw', width, height, channels, hasAlpha: channels === 4 };
    }

    const header = this.#getHeader();
    const format = header.format === 'avif' ? 'heif' : header.format;
    return { ...header, format, channels: header.hasAlpha ? 4 : 3, size: this.#input!.length };
  }

  async stats() {
    const picture = await this.#open();
    const { data, channels } = picture;
    const count = data.length / channels;

    const all = Array.from({ length: channels }, (_, channel) => {
      let min = 255;
      let max = 0;
      let sum = 0;
      let squares = 0;

      for (let at = channel; at < data.length; at += channels) {
        const value = data[at];
        min = Math.min(min, value);
        max = Math.max(max, value);
        sum += value;
        squares += value * value;
      }

      const mean = sum / count;
      return { min, max, sum, mean, stdev: Math.sqrt(Math.max(0, squares / count - mean ** 2)) };
    });

    return { channels: all, isOpaque: !hasAlpha(picture) || all.at(-1)!.min === 255 };
  }

  async toBuffer(options: { resolveWithObject: true }): Promise<{ data: Buffer; info: Info }>;
  async toBuffer(options?: { resolveWithObject?: false }): Promise<Buffer>;
  async toBuffer({ resolveWithObject = false } = {}): Promise<any> {
    await giveWay();
    const { data, info } = (await this.#askForAll()) ?? (await this.#finish(await this.#work()));
    return resolveWithObject ? { data, info: { ...info, size: data.length } } : data;
  }

  async #askForAll() {
    const { isUpright, size, ground, cropFirst, format, encoding, ...others } = this.#plan;
    if (!this.#input || this.#start.raw || Object.keys(others).length) {
      return null;
    }

    const header = this.#getHeader();
    const target = format ?? (header.format in WRITTEN ? header.format : 'png');
    const isOriented = header.orientation < 2 || isUpright;
    const isSmall = header.width * header.height <= MOST_PIXELS_HERE && canDecode(header.format);
    const canKeepShape =
      !size || (size.fit ?? 'inside') === 'inside' || !size.width || !size.height;
    if (isSmall || !isOriented || !(target in WRITTEN) || cropFirst || !canKeepShape) {
      return null;
    }

    const upright = getUprightSize(header);
    const box = size ? fitInside(upright, size) : upright;

    const data = await askImages(
      await this.#getReadable(header),
      [{ width: box.width, height: box.height, fit: 'squeeze' }],
      {
        format: WRITTEN[target],
        quality: encoding?.quality ?? 80,
        ...(ground && { background: `rgb(${toColourValue(ground).slice(0, 3).join(',')})` }),
      },
    );

    const made = readHeader(data)!;
    const channels = made.hasAlpha ? 4 : 3;

    return {
      data,
      info: { format: target, width: made.width, height: made.height, channels },
    };
  }

  async #getReadable(header: Header): Promise<Uint8Array> {
    if (header.format !== 'avif') {
      return this.#input!;
    }

    return encode(await decode(this.#input!, 'avif'), 'webp', { quality: 95 });
  }

  async #open(most?: { width: number; height: number }): Promise<Pixels> {
    const { raw, create } = this.#start;

    if (create) {
      const picture = createPixels(create.width, create.height, create.channels);
      const colour = toColourValue(create.background);

      for (let at = 0; at < picture.data.length; at++) {
        picture.data[at] = colour[at % create.channels];
      }

      return picture;
    }

    if (raw) {
      const { width, height, channels } = raw;
      return { data: this.#input!, width, height, channels };
    }

    const header = this.#getHeader();
    const isSmall = header.width * header.height <= MOST_PIXELS_HERE;

    if (canDecode(header.format) && (isSmall || header.format === 'avif')) {
      const copy = most && Math.max(most.width, most.height) * 2 <= SMALL_COPY;
      const own = (copy && smallCopies.get(this.#input!)) || (await this.#decode(header));
      return this.#plan.isUpright ? turnUpright(own, header.orientation) : own;
    }

    const upright = getUprightSize(header);
    const box = most ?? upright;
    const channels = header.hasAlpha ? 4 : 3;

    const data = await askImages(
      this.#input!,
      [{ width: box.width, height: box.height, fit: 'squeeze' }],
      { format: channels === 4 ? 'rgba' : 'rgb' },
    );

    if (data.length !== box.width * box.height * channels) {
      throw new Error('The picture came back in another size');
    }

    const picture = { data, width: box.width, height: box.height, channels };
    const isAsStored = this.#plan.isUpright || header.orientation < 2;
    return isAsStored ? picture : turnUpright(picture, UNDO[header.orientation]);
  }

  async #decode({ format, hasAlpha: isClear }: Header) {
    const picture = await decode(this.#input!, format);
    await giveWay();

    if (isClear) {
      return picture;
    }

    const own = removeAlpha(picture);
    const times = Math.trunc(Math.max(own.width, own.height) / SMALL_COPY);

    if (times > 1) {
      smallCopies.set(this.#input!, shrink(own, times));
    }

    return own;
  }

  #getMostNeeded() {
    const { size, trim: isTrimmed, cropFirst, isUpright } = this.#plan;
    if (!size || isTrimmed || cropFirst || !this.#input || this.#start.raw) {
      return undefined;
    }

    const header = this.#getHeader();
    if (!isUpright && header.orientation > 1) {
      return undefined;
    }

    const upright = getUprightSize(header);
    const box = planSize(upright, size);
    return box.width < upright.width ? { width: box.width, height: box.height } : undefined;
  }

  async #work(): Promise<Pixels> {
    const plan = this.#plan;
    let picture = await this.#open(this.#getMostNeeded());

    if (picture.width * picture.height > MOST_PIXELS_AT_A_TIME) {
      await giveWay();
    }

    if (plan.trim) {
      const { background, threshold } = plan.trim;
      picture = trim(picture, background ? toColourValue(background) : undefined, threshold);
    }

    if (plan.cropFirst) {
      picture = crop(picture, plan.cropFirst);
    }
    if (plan.isGrey) {
      picture = toGrey(picture);
    }
    if (plan.size) {
      picture = resize(picture, plan.size);
    }
    if (plan.ground) {
      picture = flatten(picture, toColourValue(plan.ground));
    }
    if (plan.turn) {
      picture = turn(picture, plan.turn.degrees, toColourValue(plan.turn.background));
    }
    if (plan.cropLast) {
      picture = crop(picture, plan.cropLast);
    }

    if (plan.extend) {
      const { filling, background, ...edges } = plan.extend;
      picture = extend(picture, edges, filling, toColourValue(background));
    }

    if (plan.blur) {
      picture = blur(picture, plan.blur);
    }
    if (plan.sharpen) {
      picture = sharpen(picture, plan.sharpen);
    }

    for (const layer of plan.layers ?? []) {
      picture = await placeLayer(picture, layer);
    }

    if (plan.isNormal) {
      picture = normalise(picture);
    }

    return changeColours(picture, plan);
  }

  async #finish(picture: Pixels) {
    if (picture.width * picture.height > MOST_PIXELS_AT_A_TIME) {
      await giveWay();
    }

    const isEncoded = this.#input && !this.#start.raw;
    const own = isEncoded ? this.#getHeader().format : 'raw';
    const format = this.#plan.format ?? (own in WRITTEN || own === 'raw' ? own : 'png');
    const { width, height, channels } = picture;
    const info = { format, width, height, channels };

    if (format === 'raw') {
      const { buffer, byteOffset, byteLength } = picture.data;
      return { data: Buffer.from(buffer, byteOffset, byteLength), info };
    }

    return { data: await encode(picture, format, this.#plan.encoding), info };
  }
}

async function placeLayer(ground: Pixels, { input, left, top, blend = 'over' }: Layer) {
  if (input.subarray(0, 4).toString() === '<svg') {
    return drawOn(ground, drawBoxes(input.toString(), ground), 0, 0, blend);
  }

  const { data, info } = await new Sharp(input).ensureAlpha().raw().toBuffer({
    resolveWithObject: true,
  });

  return drawOn(
    ground,
    { ...info, data },
    left ?? Math.floor((ground.width - info.width) / 2),
    top ?? Math.floor((ground.height - info.height) / 2),
    blend,
  );
}

function changeColours(picture: Pixels, { space, alpha, isGrey, format }: Plan): Pixels {
  let made = picture;

  if (space === 'b-w') {
    made = toGrey(made);
  } else if (!isGrey || space || format !== 'raw') {
    made = made.channels < 3 && space === 'srgb' ? toColour(made) : made;
  }

  if (alpha === 'add') {
    return ensureAlpha(made);
  }

  return alpha === 'remove' ? removeAlpha(made) : made;
}

const sharp = Object.assign(
  (input?: Uint8Array | Start, start?: Start) => new Sharp(input, start),
  { cache() {}, concurrency() {} },
);

export default sharp;
