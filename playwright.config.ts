import { defineConfig } from '@playwright/test'

// E2E tests run the real app (Vite dev server) in a live browser.
// The bundled Playwright Chromium download can fail in restricted networks,
// so we drive the system-installed Chrome instead.
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    channel: 'chrome',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
