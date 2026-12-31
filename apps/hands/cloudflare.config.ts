import { bindings, defineConfig, exports } from 'cf/config';

export default defineConfig({
  accountId: 'ff31069bdda3bb42e94b997891c07854',
  worker: {
    name: process.env.TRY ? 'komoda-hands-try' : 'komoda-hands',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: 'out/worker.js',
    workersDev: false,
    observability: {
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: true },
      issues: { enabled: true },
    },
    exports: { Hand: exports.durableObject({ storage: 'sqlite' }) },
    env: { IMAGES: bindings.images() },
  },
});
