import { defineWranglerConfig } from 'wrangler/experimental-config';

export default defineWranglerConfig({
  build: { command: 'node ../build/build.ts hands' },
  uploadSourceMaps: true,
});
