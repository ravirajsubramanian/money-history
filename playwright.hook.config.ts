import { defineConfig } from '@playwright/test'

// Hook-specific Playwright config used by the pre-commit hook: it starts a
// dedicated Vite dev server for this checkout on its own port and never
// reuses an existing (possibly stale or unrelated) process. The main
// playwright.config.ts stays as-is for explicit e2e runs.
const PORT = 5199

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: 'chrome',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})