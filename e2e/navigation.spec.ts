// Smoke test: every page reachable from the navigation renders its heading,
// so a broken route or crash is caught before anything else.
import { test, expect } from '@playwright/test'

const PAGES: { nav: string; heading: string }[] = [
  { nav: 'Dashboard', heading: 'Dashboard' },
  { nav: 'Cash Flow', heading: 'Cash Flow' },
  { nav: 'Accounts', heading: 'Accounts' },
  { nav: 'Investments & Debts', heading: 'Investments & Debts' },
  { nav: 'Reports', heading: 'Reports' },
  { nav: 'Tax', heading: 'Tax' },
]

test.describe('application navigation', () => {
  test('every page in the navigation renders', async ({ page }) => {
    await test.step('open the app', async () => {
      await page.goto('/#/')
      await expect(
        page.getByRole('link', { name: /Money History/ }),
      ).toBeVisible()
    })

    for (const { nav, heading } of PAGES) {
      await test.step(`open "${nav}" from the navigation`, async () => {
        await page.getByRole('navigation').getByRole('link', { name: nav }).click()
        await expect(
          page.getByRole('heading', { level: 1, name: heading }),
          `Expected the "${nav}" page to render its heading "${heading}"`,
        ).toBeVisible()
      })
    }
  })
})