import { defineConfig, devices } from '@playwright/test';

const rawBasePath = process.env.VITE_BASE_PATH || '/';
const normalizedBasePath = rawBasePath.startsWith('/')
  ? rawBasePath.endsWith('/')
    ? rawBasePath
    : `${rawBasePath}/`
  : '/';

const serverOrigin = 'http://127.0.0.1:4173';
const appBaseUrl = `${serverOrigin}${normalizedBasePath}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: appBaseUrl,
    trace: 'on-first-retry',
    acceptDownloads: true,
  },
  projects: [
    {
      name: 'chromium-desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'webkit-mobile-safari',
      use: {
        ...devices['iPhone 14'],
        browserName: 'webkit',
      },
    },
  ],
  webServer: {
    command: `VITE_BASE_PATH=${normalizedBasePath} npm run build && VITE_BASE_PATH=${normalizedBasePath} npm run preview -- --strictPort`,
    url: appBaseUrl,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
