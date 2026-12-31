import { TextDecoder } from 'node:util';

export interface Header {
  format: string;
  width: number;
  height: number;
  hasAlpha: boolean;
  orientation: number;
}

const latin = new TextDecoder('latin1');
const read = (file: Uint8Array, from: number, to: number) => latin.decode(file.subarray(from, to));
const view = (file: Uint8Array) => new DataView(file.buffer, file.byteOffset, file.byteLength);

export function readHeader(file: Uint8Array): Header | null {
  try {
    return (
      readPng(file) ??
      readJpeg(file) ??
      readWebp(file) ??
      readGif(file) ??
      readHeif(file) ??
      readRest(file)
    );
  } catch {
    return null;
  }
}

function readPng(file: Uint8Array): Header | null {
  if (read(file, 1, 4) !== 'PNG') {
    return null;
  }

  const data = view(file);
  const colours = file[25];
  let hasAlpha = colours === 4 || colours === 6;

  for (let at = 8; at < file.length && !hasAlpha; at += data.getUint32(at) + 12) {
    const name = read(file, at + 4, at + 8);
    if (name === 'IDAT') {
      break;
    }

    hasAlpha = name === 'tRNS';
  }

  return {
    format: 'png',
    width: data.getUint32(16),
    height: data.getUint32(20),
    hasAlpha,
    orientation: 1,
  };
}

function readJpeg(file: Uint8Array): Header | null {
  if (file[0] !== 0xff || file[1] !== 0xd8) {
    return null;
  }

  const data = view(file);
  let orientation = 1;
  let at = 2;

  while (at < file.length - 9) {
    if (file[at] !== 0xff) {
      at++;
      continue;
    }

    const marker = file[at + 1];

    if (marker === 0xff || marker === 0 || marker === 1 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += marker === 0xff ? 1 : 2;
      continue;
    }

    const isExif = marker === 0xe1 && read(file, at + 4, at + 8) === 'Exif';
    const isSize = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

    if (isExif) {
      orientation = readOrientation(file.subarray(at + 10));
    } else if (isSize) {
      return {
        format: 'jpeg',
        width: data.getUint16(at + 7),
        height: data.getUint16(at + 5),
        hasAlpha: false,
        orientation,
      };
    }

    at += 2 + data.getUint16(at + 2);
  }

  return null;
}

function readOrientation(tiff: Uint8Array): number {
  try {
    const data = view(tiff);
    const isLittle = read(tiff, 0, 2) === 'II';
    const first = data.getUint32(4, isLittle);
    const count = data.getUint16(first, isLittle);

    for (let i = 0; i < count; i++) {
      const at = first + 2 + i * 12;

      if (data.getUint16(at, isLittle) === 0x0112) {
        return data.getUint16(at + 8, isLittle);
      }
    }
  } catch {}

  return 1;
}

function readWebp(file: Uint8Array): Header | null {
  if (read(file, 0, 4) !== 'RIFF' || read(file, 8, 12) !== 'WEBP') {
    return null;
  }

  const kind = read(file, 12, 16);
  const data = view(file);
  const common = { format: 'webp', orientation: 1 };

  if (kind === 'VP8X') {
    const width = 1 + (data.getUint32(24, true) & 0xffffff);
    const height = 1 + (data.getUint32(26, true) >>> 8);
    let orientation = 1;

    for (let at = 12; at + 8 < file.length; ) {
      const size = data.getUint32(at + 4, true);

      if (read(file, at, at + 4) === 'EXIF') {
        const body = file.subarray(at + 8, at + 8 + size);
        orientation = readOrientation(read(body, 0, 4) === 'Exif' ? body.subarray(6) : body);
      }

      at += 8 + size + (size & 1);
    }

    return { ...common, width, height, orientation, hasAlpha: !!(file[20] & 0x10) };
  }

  if (kind === 'VP8L') {
    const bits = data.getUint32(21, true);

    return {
      ...common,
      width: 1 + (bits & 0x3fff),
      height: 1 + ((bits >> 14) & 0x3fff),
      hasAlpha: !!((bits >> 28) & 1),
    };
  }

  return {
    ...common,
    width: data.getUint16(26, true) & 0x3fff,
    height: data.getUint16(28, true) & 0x3fff,
    hasAlpha: false,
  };
}

function readGif(file: Uint8Array): Header | null {
  if (read(file, 0, 4) !== 'GIF8') {
    return null;
  }

  const data = view(file);

  return {
    format: 'gif',
    width: data.getUint16(6, true),
    height: data.getUint16(8, true),
    hasAlpha: true,
    orientation: 1,
  };
}

function readHeif(file: Uint8Array): Header | null {
  if (read(file, 4, 8) !== 'ftyp') {
    return null;
  }

  const start = file.subarray(0, 64 * 1024);
  const text = latin.decode(start);
  const data = view(start);
  let width = 0;
  let height = 0;

  for (let at = text.indexOf('ispe'); at >= 0; at = text.indexOf('ispe', at + 4)) {
    const wide = data.getUint32(at + 8);
    const high = data.getUint32(at + 12);

    if (wide * high > width * height) {
      width = wide;
      height = high;
    }
  }

  if (!width) {
    return null;
  }

  const turned = text.indexOf('irot');
  const isSideways = turned >= 0 && !!(file[turned + 4] & 1);

  return {
    format: read(file, 8, 12).startsWith('avi') ? 'avif' : 'heif',
    width: isSideways ? height : width,
    height: isSideways ? width : height,
    hasAlpha: text.includes('auxid:1') || text.includes('auxiliary:alpha'),
    orientation: 1,
  };
}

function readRest(file: Uint8Array): Header | null {
  const start = read(file, 0, 1000);

  if (/<svg[\s>]/.test(start)) {
    return { format: 'svg', width: 1, height: 1, hasAlpha: true, orientation: 1 };
  }
  if (!/^(II\*\0|MM\0\*)/.test(start)) {
    return null;
  }

  const data = view(file);
  const isLittle = start.startsWith('II');
  const first = data.getUint32(4, isLittle);
  const tags = new Map<number, number>();

  for (let i = 0; i < data.getUint16(first, isLittle); i++) {
    const at = first + 2 + i * 12;
    const isShort = data.getUint16(at + 2, isLittle) === 3;
    const value = isShort ? data.getUint16(at + 8, isLittle) : data.getUint32(at + 8, isLittle);
    tags.set(data.getUint16(at, isLittle), value);
  }

  return {
    format: 'tiff',
    width: tags.get(256) ?? 0,
    height: tags.get(257) ?? 0,
    hasAlpha: tags.get(277) === 4,
    orientation: tags.get(274) ?? 1,
  };
}
