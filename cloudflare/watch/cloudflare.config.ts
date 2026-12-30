import { bindings, defineConfig, triggers } from 'cf/config';

export default defineConfig({
  accountId: 'ff31069bdda3bb42e94b997891c07854',
  worker: {
    name: 'komoda-watch',
    compatibilityDate: '2026-12-01',
    entrypoint: 'worker.ts',
    workersDev: false,
    triggers: [triggers.scheduled({ schedule: '*/5 * * * *' })],
    observability: { logs: { enabled: true, invocationLogs: false } },
    env: { ADDRESS: bindings.text('https://app.getkomoda.com/healthz') },
  },
});
