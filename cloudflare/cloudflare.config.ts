import { bindings, defineConfig, exports } from 'cf/config';

export default defineConfig({
  accountId: 'ff31069bdda3bb42e94b997891c07854',
  worker: {
    name: 'komoda-try',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: 'out/worker.js',
    assets: {
      htmlHandling: 'none',
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/media/*', '/healthz', '/_*'],
    },
    observability: { logs: { enabled: true } },
    exports: { Komoda: exports.durableObject({ storage: 'sqlite' }) },
    env: {
      KOMODA: bindings.durableObject({ worker: 'komoda-try', exportName: 'Komoda' }),
      IMAGES: bindings.images(),
      TRY: bindings.text('1'),
      SIGN_IN: bindings.text('password'),
      TRY_KEY: bindings.secret(),
      MOVE_KEY: bindings.secret(),
      DRESSER_SECRET: bindings.secret(),
    },
  },
});
