import { defineWranglerConfig } from 'wrangler/experimental-config';

export default defineWranglerConfig({
  build: { command: 'npm run build --prefix ../.. && node ../build/build.ts app' },
  assetsDirectory: '../../dist',
  uploadSourceMaps: true,
});
