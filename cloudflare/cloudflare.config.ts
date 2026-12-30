import { bindings, defineConfig, exports } from 'cf/config';

const isTry = !!process.env.TRY;
const name = isTry ? 'komoda-try' : 'komoda';
const hands = isTry ? 'komoda-hands-try' : 'komoda-hands';

const ADDRESS = 'app.getkomoda.com';

const TRY_ONLY = {
  TRY: bindings.text('1'),
  SIGN_IN: bindings.text('password'),
  TRY_KEY: bindings.secret(),
  MOVE_KEY: bindings.secret(),
};

const LIVE_ONLY = {
  EMAIL: bindings.sendEmail({ allowedSenderAddresses: ['hello@getkomoda.com'] }),
  SIGN_IN: bindings.text('google'),
  AI_PROVIDER: bindings.text('anthropic,openrouter'),
  IMAGE_PROVIDER: bindings.text('openrouter'),
  VOICE_PROVIDER: bindings.text('openrouter'),
  ZARA_PICTURES: bindings.text('1'),
  TERMS_URL: bindings.text('https://getkomoda.com/terms'),
  PRIVACY_URL: bindings.text('https://getkomoda.com/privacy'),
  DRESSER_URL: bindings.text(`https://${ADDRESS}`),
  OWNER_EMAIL: bindings.secret(),
  ALLOWED_EMAILS: bindings.secret(),
  GOOGLE_CLIENT_ID: bindings.secret(),
  GOOGLE_CLIENT_SECRET: bindings.secret(),
  ANTHROPIC_API_KEY: bindings.secret(),
  OPENROUTER_API_KEY: bindings.secret(),
  CHANNEL3_API_KEY: bindings.secret(),
  FORWARD_KEY: bindings.secret(),
  VOICE: bindings.durableObject({ worker: 'komoda-voice', exportName: 'Voice' }),
};

export default defineConfig({
  accountId: 'ff31069bdda3bb42e94b997891c07854',
  worker: {
    name,
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: 'out/worker.js',
    ...(!isTry && { domains: [ADDRESS] }),
    assets: {
      htmlHandling: 'none',
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/media/*', '/healthz', '/_*'],
    },
    observability: {
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: true },
      issues: { enabled: true },
    },
    exports: { Komoda: exports.durableObject({ storage: 'sqlite' }) },
    env: {
      KOMODA: bindings.durableObject({ worker: name, exportName: 'Komoda' }),
      HANDS: bindings.durableObject({ worker: hands, exportName: 'Hand' }),
      PICTURES: bindings.r2({ name: isTry ? 'komoda-photos-try' : 'komoda-photos' }),
      IMAGES: bindings.images(),
      DRESSER_SECRET: bindings.secret(),
      ...(isTry ? TRY_ONLY : LIVE_ONLY),
    },
  },
});
