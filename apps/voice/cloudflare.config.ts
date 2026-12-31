import { defineConfig, defineContainer, exports } from 'cf/config';

const voice = defineContainer({
  name: 'komoda-voice',
  schedulingPolicy: 'durable-object',
  images: { voice: { dockerfile: './Dockerfile', buildContext: '.' } },
});

export default defineConfig({
  accountId: 'ff31069bdda3bb42e94b997891c07854',
  worker: {
    name: 'komoda-voice',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: 'src/worker.ts',
    workersDev: false,
    observability: {
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: true },
      issues: { enabled: true },
    },
    exports: { Voice: exports.durableObject({ storage: 'sqlite', container: voice }) },
  },
  containers: [voice],
});
