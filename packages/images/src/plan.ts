import { type Encoding } from './codecs.ts';
import type { Blend } from './draw-on.ts';
import { type Edges, type Filling } from './edges.ts';
import { type Box, type Colour, type Kernel } from './pixels.ts';

export type Ground = string | { r: number; g: number; b: number; alpha?: number };
export type Fit = 'cover' | 'contain' | 'fill' | 'inside' | 'outside';

export interface Size {
  width?: number;
  height?: number;
  fit?: Fit;
  background?: Ground;
  kernel?: Kernel;
  withoutEnlargement?: boolean;
}

export interface Layer {
  input: Buffer;
  left?: number;
  top?: number;
  gravity?: string;
  blend?: Blend;
}

export interface Start {
  raw?: { width: number; height: number; channels: number };
  create?: { width: number; height: number; channels: number; background: Ground };
  limitInputPixels?: number;
}

export interface Plan {
  isUpright?: boolean;
  trim?: { background?: Ground; threshold: number };
  cropFirst?: Box;
  size?: Size;
  ground?: Ground;
  isGrey?: boolean;
  turn?: { degrees: number; background?: Ground };
  cropLast?: Box;
  extend?: Edges & { filling: Filling; background?: Ground };
  blur?: number;
  sharpen?: number;
  layers?: Layer[];
  isNormal?: boolean;
  space?: string;
  alpha?: 'add' | 'remove';
  format?: string;
  encoding?: Encoding;
}

export interface Info {
  format: string;
  width: number;
  height: number;
  channels: number;
  size: number;
}

export const BLACK: Ground = { r: 0, g: 0, b: 0, alpha: 1 };

export function toColourValue(ground: Ground = BLACK): Colour {
  if (typeof ground !== 'string') {
    return [ground.r, ground.g, ground.b, (ground.alpha ?? 1) * 255];
  }

  let hex = ground.replace('#', '');

  if (ground === 'white' || ground === 'black') {
    hex = ground === 'white' ? 'fff' : '000';
  }
  if (hex.length < 6) {
    hex = [...hex].map(letter => letter + letter).join('');
  }

  const [r, g, b, alpha = 255] = Buffer.from(hex, 'hex');
  return [r, g, b, alpha];
}
