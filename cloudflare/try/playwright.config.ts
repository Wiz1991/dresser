import base from '../../playwright.config.ts';

const executablePath = process.env.CHROMIUM;

export default {
  ...base,
  testDir: '../../tests/e2e',
  outputDir: '../../test-results',
  globalSetup: '../../tests/e2e/setup.ts',
  use: {
    ...base.use,
    browserName: 'chromium' as const,
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: base.projects?.map(project => ({
    ...project,
    use: { ...project.use, defaultBrowserType: 'chromium' as const },
  })),
};
