import { join } from 'node:path';
import { buildWorker } from '@komoda/build-worker/build-worker.ts';
import { writeHeaders } from '../../../apps/server/write-headers.ts';

const HERE = import.meta.dirname;
export const OUT = join(HERE, 'out');

writeHeaders();

await Promise.all(
  ['app', 'image-processor'].map(name => buildWorker(join(HERE, `${name}.ts`), join(OUT, name))),
);
