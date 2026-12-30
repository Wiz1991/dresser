import base from '../../playwright.config.ts';

const executablePath = process.env.CHROMIUM;

export default {
  ...base,
  testDir: '../../tests/e2e',
  outputDir: '../../test-results',
  globalSetup: '../../tests/e2e/setup.ts',
  use: { ...base.use, launchOptions: executablePath ? { executablePath } : {} },
};
