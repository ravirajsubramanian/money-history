// End-to-end coverage for the bank-account improvements: correcting an
// account's balance through the "Correct balance" modal (with persistence
// across a reload) and the conditional link to the Debts section.
import { test, expect } from '@playwright/test'
import { addBankAccount, addCreditCard } from './helpers'
import { formatCurrency } from '../src/shared/format'

test.describe('correcting an account balance', () => {
  test('records a correction with a reason, shows it and persists it', async ({
    page,
  }) => {
    await test.step('FLOW: add a bank account', async () => {
      await addBankAccount(page, {
        name: 'HDFC Savings',
        bank: 'HDFC Bank',
        openingBalance: '5000',
      })
    })

    await test.step('FLOW: correct the balance through the modal', async () => {
      await page
        .getByRole('button', { name: 'Correct balance of HDFC Savings' })
        .click()
      const dialog = page.getByRole('dialog', {
        name: 'Correct balance — HDFC Savings',
      })
      await expect(dialog).toBeVisible()

      // Prefilled with the current derived balance; a zero adjustment is
      // refused with an explanation before any click.
      await expect(dialog.getByLabel('Correct balance *')).toHaveValue('5000')
      await expect(
        dialog.getByText(
          'The balance already matches — enter a different amount to record a correction.',
        ),
      ).toBeVisible()

      await dialog.getByLabel('Correct balance *').fill('5250')
      await dialog
        .getByLabel('Reason (optional)')
        .fill('Untracked interest credit')
      await dialog.getByRole('button', { name: 'Correct balance' }).click()
      await expect(dialog).toBeHidden()
    })

    await test.step('verify the corrected balance, the toast and the history line', async () => {
      await expect(
        page.getByText('Balance corrected'),
      ).toBeVisible()
      await expect(
        page
          .locator('.account-item')
          .filter({ hasText: 'HDFC Savings' })
          .locator('.account-item-balance'),
      ).toHaveText(formatCurrency(5250))
      await expect(page.getByText(/1 balance correction/)).toBeVisible()
    })

    await test.step('verify the correction survives a reload', async () => {
      await page.reload()
      await expect(
        page
          .locator('.account-item')
          .filter({ hasText: 'HDFC Savings' })
          .locator('.account-item-balance'),
        'Expected the corrected balance to persist across a reload',
      ).toHaveText(formatCurrency(5250))
      // The correction is an entry in the account's history, not a silent
      // overwrite: reopening the modal shows old → new and the reason.
      await page
        .getByRole('button', { name: 'Correct balance of HDFC Savings' })
        .click()
      await expect(
        page.getByRole('dialog').getByText(
          /₹5,000\.00 → ₹5,250\.00 · Untracked interest credit/,
        ),
      ).toBeVisible()
    })
  })
})

test.describe('link to the debts section', () => {
  test('is absent with no debts, and appears with a credit card', async ({
    page,
  }) => {
    await test.step('FLOW: add a bank account only', async () => {
      await addBankAccount(page, {
        name: 'ICICI Salary',
        bank: 'ICICI Bank',
        openingBalance: '1000',
      })
    })

    await test.step('verify the link is absent', async () => {
      await page.goto('/#/accounts')
      await expect(
        page.getByRole('link', { name: 'View the Debts section' }),
      ).toHaveCount(0)
      await expect(
        page.getByText(/Credit cards added from this page are not listed above/),
      ).toBeVisible()
    })

    await test.step('FLOW: add a credit card', async () => {
      await addCreditCard(page, {
        name: 'Millennia Card',
        bank: 'HDFC Bank',
        openingBalance: '0',
      })
    })

    await test.step('verify the link appears and leads to the Debts section', async () => {
      await page.goto('/#/accounts')
      const link = page.getByRole('link', { name: 'View the Debts section' })
      await expect(link).toBeVisible()
      await link.click()
      await expect(
        page.getByRole('heading', { level: 1, name: 'Investments & Debts' }),
      ).toBeVisible()
      await expect(
        page
          .locator('section.widget')
          .filter({ has: page.getByRole('heading', { name: 'Debts', exact: true }) })
          .getByText('Millennia Card'),
      ).toBeVisible()
    })
  })
})