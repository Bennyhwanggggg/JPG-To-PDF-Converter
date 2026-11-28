import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173/JPG-To-PDF-Converter/',
    trace: 'on-first-retry',
    acceptDownloads: true,
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command:
      'export VITE_BASE_PATH=/JPG-To-PDF-Converter/; npm run build && npx vite preview --host 127.0.0.1 --port 4173 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4173/JPG-To-PDF-Converter/',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});
