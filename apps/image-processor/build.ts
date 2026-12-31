import { join } from 'node:path';
import { bundle } from '@komoda/server/worker/build/bundle.ts';

const HERE = import.meta.dirname;

await bundle({ entry: join(HERE, 'worker.ts'), out: join(HERE, 'out'), isServer: false });
