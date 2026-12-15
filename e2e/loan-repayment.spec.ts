// Loan-repayment template flow — the app's most intricate rule: marking the
// pending repeat paid records the debt payment AND the funding transfer in
// one step, and a debt referenced by the template cannot be deleted.
import { test, expect } from '@playwright/test'
import { addBankAccount, addDebt, namedItem } from './helpers'
import { formatCurrency } from '../src/shared/format'

test.describe('loan-repayment templates', () => {
  test('marks a loan repayment paid and blocks deleting the linked debt', async ({
    page,
  }) => {
    // --- Flow 1: set up a bank account and a debt ---
    await test.step('FLOW: set up a bank account and a debt', async () => {
      await addBankAccount(page, {
        name: 'Savings',
        bank: 'HDFC Bank',
        openingBalance: '100000',
      })
      await addDebt(page, {
        name: 'Home loan',
        amount: '200000',
        category: 'Mortgage loan',
        // Start the debt well before this month: the repeat is dated the
        // template's recurring day (the 1st), which must not precede it.
        startDate: '2024-01-01',
      })
    })

    // --- Flow 2: create a loan-repayment template ---
    await test.step('FLOW: create a loan-repayment template', async () => {
      await test.step('open the template form', async () => {
        await page.goto('/#/cash-flow')
        await page.getByRole('button', { name: '+ Recurring template' }).click()
        const dialog = page.getByRole('dialog', {
          name: 'Create recurring template',
        })
        await expect(dialog).toBeVisible()
      })
      await test.step('fill in the loan-repayment template (₹10,000 from Savings against Home loan)', async () => {
        const dialog = page.getByRole('dialog', {
          name: 'Create recurring template',
        })
        await dialog.getByRole('button', { name: 'Loan repayment' }).click()
        await dialog.getByLabel('Amount *').fill('10000')
        await dialog.getByLabel('Debt *').selectOption('Home loan')
        await dialog.getByLabel('Paid from').selectOption('Savings')
        await dialog.getByRole('button', { name: 'Create template' }).click()
        await expect(dialog).toBeHidden()
      })
      await test.step('verify the repayment is pending this month', async () => {
        await expect(
          page.locator('.pending-item', { hasText: 'Loan repayment' }),
          'Expected the loan repayment to be pending',
        ).toBeVisible()
      })
    })

    // --- Flow 3: mark the repeat paid — one step records both sides ---
    await test.step('FLOW: mark the loan repayment as paid', async () => {
      await test.step('click "Mark as paid" and confirm', async () => {
        await page
          .locator('.pending-item', { hasText: 'Loan repayment' })
          .getByRole('button', { name: /^Mark/ })
          .click()
        const dialog = page.getByRole('dialog', {
          name: 'Mark as paid – Loan repayment',
        })
        await expect(dialog).toBeVisible()
        await dialog.getByRole('button', { name: 'Mark as paid' }).click()
        await expect(dialog).toBeHidden()
      })
      await test.step('verify the debt balance dropped by the repayment', async () => {
        await page.goto('/#/investments')
        await expect(
          namedItem(page, 'Home loan').locator('.account-item-balance'),
          `Expected the debt to show ${formatCurrency(190000)} after the repayment`,
        ).toHaveText(formatCurrency(190000))
      })
      await test.step('verify the funding transfer dropped the bank balance in the same step', async () => {
        await page.goto('/#/accounts')
        await expect(
          namedItem(page, 'Savings').locator('.account-item-balance'),
          `Expected the bank to show ${formatCurrency(90000)} after the repayment`,
        ).toHaveText(formatCurrency(90000))
      })
      await test.step('verify the repayment action is in the history', async () => {
        await page.goto('/#/cash-flow')
        await expect(
          page.locator('.action-item', { hasText: 'Loan repayment' }),
          'Expected the recorded loan repayment in the history',
        ).toBeVisible()
      })
    })

    // --- Flow 4: the linked debt cannot be deleted ---
    await test.step('FLOW: verify the linked debt cannot be deleted', async () => {
      await page.goto('/#/investments')
      await test.step('click Delete on the debt and confirm', async () => {
        await namedItem(page, 'Home loan')
          .getByRole('button', { name: /^Delete/ })
          .click()
        const dialog = page.getByRole('dialog', { name: 'Delete Home loan?' })
        await expect(dialog).toBeVisible()
        await dialog.getByRole('button', { name: 'Delete debt' }).click()
        await expect(dialog).toBeHidden()
      })
      await test.step('verify the debt is still there', async () => {
        await expect(
          namedItem(page, 'Home loan'),
          'Expected a debt referenced by a loan-repayment template to survive deletion',
        ).toBeVisible()
      })
    })
  })
})