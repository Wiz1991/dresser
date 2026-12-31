import { join } from 'node:path';
import { ROOT, WORKER } from './places.ts';

interface FileSwap {
  filter: RegExp;
  path: string;
  isMeant?(importer: string): boolean;
}

const standIn = (name: string) => join(WORKER, 'stand-ins', name);

export const PACKAGES: Record<string, string> = {
  sharp: join(ROOT, 'packages/pictures/sharp.ts'),
  'onnxruntime-node': standIn('nothing.ts'),
  'node:child_process': standIn('child_process.ts'),
};

export const FILES: FileSwap[] = [
  {
    filter: /^\.\/model\.ts$/,
    path: standIn('cutout-model.ts'),
    isMeant: importer => importer.includes('/capture/cutout/'),
  },
];

export const ONLY_IN_IMAGE_PROCESSOR: FileSwap[] = [
  { filter: /^(unpdf|@cantoo\/pdf-lib)$/, path: standIn('nothing.ts') },
  {
    filter: /^\.\/work\.ts$/,
    path: standIn('no-work.ts'),
    isMeant: importer => importer.endsWith('/bindings/image-processors.ts'),
  },
];

export const DONE_BY_IMAGE_PROCESSORS: Record<string, string[]> = {
  'storage/prepare-picture.ts': ['preparePicture'],
  'features/capture/codes.ts': ['readCodes'],
  'features/capture/colour.ts': ['measureGarmentColour'],
  'features/pictures/tile-picture.ts': ['makeTile'],
  'features/pictures/lone-garment.ts': ['makeLoneGarment'],
  'features/pictures/cloth-colour.ts': ['matchClothColour'],
  'features/pictures/soft-shadow.ts': ['addSoftShadow'],
  'features/pictures/plain-ground.ts': ['cutFromPlainBackground'],
};
