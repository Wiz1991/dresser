import { join } from 'node:path';
import { ROOT, WORKER } from './places.ts';

interface FileSwap {
  filter: RegExp;
  path: string;
  isMeant?(importer: string): boolean;
}

const standIn = (name: string) => join(WORKER, 'stand-ins', name);

export const PACKAGES: Record<string, string> = {
  'better-sqlite3': standIn('better-sqlite3.ts'),
  'drizzle-orm/better-sqlite3/migrator': standIn('migrator.ts'),
  'drizzle-orm/migrator': standIn('migrator.ts'),
  sharp: join(ROOT, 'packages/pictures/sharp.ts'),
  '@fastify/compress': standIn('compress.ts'),
  'onnxruntime-node': standIn('nothing.ts'),
  undici: standIn('undici.ts'),
  ...(process.env.TRY && { 'node:dns/promises': join(ROOT, 'tests/workers/dns.ts') }),
  'node:child_process': standIn('child_process.ts'),
  'node:fs/promises': standIn('fs-promises.ts'),
};

export const FILES: FileSwap[] = [
  { filter: /\/barcode-engine\.ts$/, path: standIn('barcode-engine.ts') },
  { filter: /s3-settings\.ts$/, path: join(WORKER, 'storage/r2-files.ts') },
  { filter: /^\.\/deliver\.ts$/, path: standIn('deliver.ts') },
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
