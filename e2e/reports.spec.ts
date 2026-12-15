// Reports: after recording a salary and a transfer, the Reports page shows
// the current financial year with the matching income and transfer totals.
import { test, expect, type Page } from '@playwright/test'
import { addBankAccount, recordSalary, recordTransfer } from './helpers'
import { formatCurrency, todayISO } from '../src/shared/format'
import { financialYearOf } from '../src/shared/dates'

// Reads one stat value from the FY summary grid by its label.
const fyStat = (page: Page, label: string) =>
  page
    .locator('.reports-summary-grid > div', {
      has: page
        .locator('.reports-stat-label')
        .filter({ hasText: new RegExp(`^${label}$`) }),
    })
    .locator('.reports-stat-value')

test.describe('reports', () => {
  test('shows the current financial year totals derived from records', async ({
    page,
  }) => {
    const fy = financialYearOf(todayISO())

    // --- Flow 1: record a salary and a transfer this month ---
    await test.step('FLOW: record a salary and a transfer', async () => {
      await addBankAccount(page, {
        name: 'Savings',
        bank: 'HDFC Bank',
        openingBalance: '10000',
      })
      await addBankAccount(page, {
        name: 'Spending',
        bank: 'ICICI Bank',
        openingBalance: '0',
      })
      await recordSalary(page, {
        amount: '100000',
        source: 'Acme Corp',
        depositInto: 'Savings',
      })
      await recordTransfer(page, {
        amount: '20000',
        from: 'Savings',
        to: 'Spending',
      })
    })

    // --- Flow 2: the Reports page reflects the recorded money ---
    await test.step('FLOW: verify the FY report', async () => {
      await test.step('open the Reports page', async () => {
        await page.goto('/#/reports')
        await expect(
          page.getByRole('heading', { level: 1, name: 'Reports' }),
        ).toBeVisible()
      })

      await test.step('verify the current financial year is selected', async () => {
        await expect(
          page.getByLabel('Financial year', { exact: true }),
          `Expected the FY picker to default to the current FY (${fy})`,
        ).toHaveValue(fy)
      })

      await test.step('verify the income total', async () => {
        await expect(
          fyStat(page, 'Income'),
          `Expected FY income to equal ${formatCurrency(100000)}`,
        ).toHaveText(formatCurrency(100000))
      })

      await test.step('verify the transfers total', async () => {
        await expect(
          fyStat(page, 'Transfers'),
          `Expected FY transfers to equal ${formatCurrency(20000)}`,
        ).toHaveText(formatCurrency(20000))
      })

      await test.step('verify the net-worth change and charts render', async () => {
        await expect(
          page.locator('section.widget', {
            has: page.getByRole('heading', { name: 'Monthly outflows' }),
          }),
          'Expected a monthly outflows chart section',
        ).toBeVisible()
        await expect(
          page.getByRole('heading', { name: `Net worth over FY ${fy}` }),
          'Expected a net-worth chart for the selected FY',
        ).toBeVisible()
      })
    })
  })
})