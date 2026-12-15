// Adds three bank accounts through the shared addBankAccount helper and
// verifies they appear on the homepage with balances and a correct total.
import { test, expect } from '@playwright/test'
import { addBankAccount } from './helpers'
import { formatCurrency } from '../src/shared/format'

interface NewAccount {
  name: string
  bank: string
  openingBalance: string
}

test.describe('adding bank accounts', () => {
  const accounts: NewAccount[] = [
    { name: 'HDFC Savings', bank: 'HDFC Bank', openingBalance: '150000' },
    { name: 'ICICI Salary', bank: 'ICICI Bank', openingBalance: '75000.50' },
    { name: 'Axis Current', bank: 'Axis Bank', openingBalance: '2300' },
  ]

  test('adds three bank accounts and shows them with balances on the homepage', async ({
    page,
  }) => {
    // --- Flow 1: record three bank accounts on the Accounts page ---
    await test.step('FLOW: record bank accounts', async () => {
      for (const acct of accounts) {
        await addBankAccount(page, acct)
      }
    })

    // --- Flow 2: verify the same accounts appear on the homepage ---
    await test.step('FLOW: verify accounts on the homepage', async () => {
      await test.step('navigate to the homepage', async () => {
        await page.goto('/#/')
        await expect(
          page.getByRole('heading', { level: 1, name: 'Dashboard' }),
        ).toBeVisible()
      })

      await test.step('verify each account is listed with its opening balance', async () => {
        const list = page
          .locator('section.widget')
          .filter({ has: page.getByRole('heading', { name: 'Accounts', exact: true }) })
        for (const acct of accounts) {
          const item = list.locator('.account-item', { hasText: acct.name })
          await expect(
            item,
            `Expected account "${acct.name}" to appear in the homepage account list`,
          ).toBeVisible()
          await expect(
            item.locator('.account-item-balance'),
            `Expected "${acct.name}" to show its opening balance ${formatCurrency(parseFloat(acct.openingBalance))}`,
          ).toHaveText(formatCurrency(parseFloat(acct.openingBalance)))
          await expect(
            item,
            `Expected "${acct.name}" to show its bank "${acct.bank}"`,
          ).toContainText(acct.bank)
        }
      })

      await test.step('verify the account total equals the sum of the three balances', async () => {
        const expectedTotal = accounts.reduce(
          (sum, a) => sum + parseFloat(a.openingBalance),
          0,
        )
        await expect(
          page.locator('.account-total-value'),
          `Expected homepage total to equal ${formatCurrency(expectedTotal)}`,
        ).toHaveText(formatCurrency(expectedTotal))
      })
    })
  })
})