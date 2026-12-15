import { test, expect, type Page } from '@playwright/test'
import { formatCurrency } from '../src/shared/format'

interface NewAccount {
  name: string
  bank: string
  openingBalance: string
}

// Adds one bank account through the Accounts page's "Add Account" modal.
// Each step is wrapped in a named test.step so a failure clearly reports
// which action broke.
const addBankAccount = async (page: Page, acct: NewAccount) => {
  await test.step(`open the Add Account form on /accounts`, async () => {
    await page.getByRole('button', { name: '+ Add Account' }).click()
    await expect(
      page.getByRole('dialog', { name: 'Add Account' }),
    ).toBeVisible()
  })

  await test.step(`fill in "${acct.name}" (bank: ${acct.bank}, opening balance: ${acct.openingBalance})`, async () => {
    // The default kind is already "Bank account" (savings).
    await page.getByLabel('Account name *').fill(acct.name)
    await page.getByLabel('Bank').fill(acct.bank)
    await page.getByLabel('Opening balance').fill(acct.openingBalance)
  })

  await test.step(`click "Add account" for "${acct.name}"`, async () => {
    await page
      .getByRole('dialog', { name: 'Add Account' })
      .getByRole('button', { name: 'Add account', exact: true })
      .click()
  })

  await test.step(`verify "${acct.name}" appears in the account list`, async () => {
    await expect(
      page
        .locator('ul.account-list')
        .getByRole('listitem')
        .filter({ hasText: acct.name }),
    ).toBeVisible()
  })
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
      await test.step('navigate to /accounts', async () => {
        await page.goto('/#/accounts')
        await expect(
          page.getByRole('heading', { name: 'Accounts' }),
        ).toBeVisible()
      })

      for (const acct of accounts) {
        await addBankAccount(page, acct)
      }
    })

    // --- Flow 2: verify the same accounts appear on the homepage ---
    await test.step('FLOW: verify accounts on the homepage', async () => {
      await test.step('navigate to the homepage', async () => {
        await page.goto('/#/')
        await expect(
          page.getByRole('heading', { name: 'Dashboard' }),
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
