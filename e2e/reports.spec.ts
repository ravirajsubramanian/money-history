// Reports: after recording one of every kind of money movement, the Reports
// page shows the current financial year with every outflow bucket matching
// what was recorded.
import { test, expect, type Page } from '@playwright/test'
import {
  addBankAccount,
  addCreditCard,
  addMutualFund,
  recordCreditBill,
  recordPayment,
  recordSalary,
  recordSip,
  recordTransfer,
  type NewAccount,
} from './helpers'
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

    // --- Flow 1: record one of every kind of money movement this month ---
    await test.step('FLOW: record money movements of every kind', async () => {
      const accounts: NewAccount[] = [
        { name: 'Savings', bank: 'HDFC Bank', openingBalance: '10000' },
        { name: 'Spending', bank: 'ICICI Bank', openingBalance: '0' },
      ]
      for (const acct of accounts) {
        await addBankAccount(page, acct)
      }
      await addCreditCard(page, {
        name: 'Millennia Card',
        bank: 'HDFC Bank',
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
      await recordCreditBill(page, { amount: '-3000', card: 'Millennia Card' })
      await recordTransfer(page, {
        amount: '3000',
        from: 'Savings',
        to: 'Millennia Card',
      })
      await recordPayment(page, {
        amount: '1500',
        from: 'Savings',
        payee: 'Grocer',
      })
      await addMutualFund(page, 'Index Fund')
      await recordSip(page, {
        amount: '5000',
        from: 'Savings',
        fund: 'Index Fund',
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

      await test.step(
        'verify the transfers bucket counts internal transfers and the card payoff',
        async () => {
          await expect(
            fyStat(page, 'Transfers'),
            `Expected FY transfers (20000 + 3000 payoff) to equal ${formatCurrency(23000)}`,
          ).toHaveText(formatCurrency(23000))
        },
      )

      await test.step('verify the credit-bills bucket', async () => {
        await expect(
          fyStat(page, 'Credit bills'),
          `Expected FY credit bills to equal ${formatCurrency(3000)}`,
        ).toHaveText(formatCurrency(3000))
      })

      await test.step('verify the payments bucket', async () => {
        await expect(
          fyStat(page, 'Payments'),
          `Expected FY payments to equal ${formatCurrency(1500)}`,
        ).toHaveText(formatCurrency(1500))
      })

      await test.step('verify the invested bucket', async () => {
        await expect(
          fyStat(page, 'Invested'),
          `Expected FY invested (the SIP) to equal ${formatCurrency(5000)}`,
        ).toHaveText(formatCurrency(5000))
      })

      await test.step('verify the FY arrows are disabled on a single-FY dataset', async () => {
        await expect(
          page.getByRole('button', { name: 'Previous financial year' }),
          'Expected no older FY to navigate to',
        ).toBeDisabled()
        await expect(
          page.getByRole('button', { name: 'Next financial year' }),
          'Expected no newer FY to navigate to',
        ).toBeDisabled()
      })

      await test.step('verify the charts render', async () => {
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
        await expect(
          page.getByRole('img', { name: 'Monthly outflows by category' }),
          'Expected the monthly outflows chart image',
        ).toBeVisible()
        await expect(
          page.getByRole('img', { name: 'Net worth over the financial year' }),
          'Expected the net-worth chart image',
        ).toBeVisible()
      })
    })
  })
})