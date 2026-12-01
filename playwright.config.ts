import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.POCKO_PREVIEW_URL ?? 'http://localhost:4173'
const executablePath = process.env.POCKO_BROWSER

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  workers: 2,
  use: {
    baseURL,
    launchOptions: executablePath ? { executablePath } : undefined,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  ...(process.env.POCKO_PREVIEW_URL ? {} : {
    webServer: { command: 'npm run preview', url: baseURL, reuseExistingServer: !process.env.CI },
  }),
  projects: [
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1440, height: 960 } } },
    { name: 'iphone-width', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
  ],
})
