import { join } from 'node:path';
import { buildWorker } from '@komoda/build-worker/build-worker.ts';
import { writeHeaders } from './write-headers.ts';

const HERE = import.meta.dirname;

writeHeaders();
await buildWorker(join(HERE, 'src/worker/worker.ts'), join(HERE, 'out'));
