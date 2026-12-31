import { join } from 'node:path';
import { bundle } from '@komoda/server/worker/build/bundle.ts';
import { writeHeaders } from '@komoda/server/worker/build/headers.ts';

const HERE = import.meta.dirname;
const entry = (name: string) => join(HERE, name);
export const OUT = join(HERE, 'out');

writeHeaders();

await Promise.all([
  bundle({ entry: entry('app.ts'), out: join(OUT, 'app'), isServer: true }),
  bundle({
    entry: entry('image-processor.ts'),
    out: join(OUT, 'image-processor'),
    isServer: false,
  }),
]);
