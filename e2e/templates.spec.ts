// Recurring-template lifecycle: create two templates, see their pending
// repeats, mark one paid (which records an action) and dismiss the other.
import { test, expect } from '@playwright/test'
import { addBankAccount, namedItem } from './helpers'
import { formatCurrency } from '../src/shared/format'

test.describe('recurring templates', () => {
  test('marks a salary repeat paid and dismisses a transfer repeat', async ({
    page,
  }) => {
    // --- Flow 1: set up two bank accounts ---
    await test.step('FLOW: set up bank accounts', async () => {
      await addBankAccount(page, {
        name: 'Salary Bank',
        bank: 'HDFC Bank',
        openingBalance: '100000',
      })
      await addBankAccount(page, {
        name: 'Spend Bank',
        bank: 'ICICI Bank',
        openingBalance: '0',
      })
    })

    // --- Flow 2: create a salary template and a transfer template ---
    await test.step('FLOW: create recurring templates', async () => {
      await test.step('create a salary template (day 1, ₹80,000 into Salary Bank)', async () => {
        await page.goto('/#/cash-flow')
        await page.getByRole('button', { name: '+ Recurring template' }).click()
        const dialog = page.getByRole('dialog', {
          name: 'Create recurring template',
        })
        await expect(dialog).toBeVisible()
        await dialog.getByLabel('Amount *').fill('80000')
        await dialog.getByLabel('From (external source)').fill('Acme Corp')
        await dialog.getByLabel('Deposit into').selectOption('Salary Bank')
        await dialog.getByRole('button', { name: 'Create template' }).click()
        await expect(dialog).toBeHidden()
      })

      await test.step('create a transfer template (day 5, ₹5,000 Salary Bank → Spend Bank)', async () => {
        await page.getByRole('button', { name: '+ Recurring template' }).click()
        const dialog = page.getByRole('dialog', {
          name: 'Create recurring template',
        })
        await expect(dialog).toBeVisible()
        await dialog.getByRole('button', { name: 'Transfer' }).click()
        await dialog.getByLabel('Recurring day of month *').fill('5')
        await dialog.getByLabel('Amount *').fill('5000')
        await dialog.getByLabel('From', { exact: true }).selectOption('Salary Bank')
        await dialog.getByLabel('To', { exact: true }).selectOption('Spend Bank')
        await dialog.getByRole('button', { name: 'Create template' }).click()
        await expect(dialog).toBeHidden()
      })

      await test.step('verify both templates are listed', async () => {
        await expect(page.locator('.template-list')).toContainText('Acme Corp')
      })
    })

    // --- Flow 3: both repeats are pending this month ---
    await test.step('FLOW: verify both repeats are pending', async () => {
      await expect(
        page.locator('.pending-item', { hasText: 'Acme Corp' }),
        'Expected the salary repeat to be pending',
      ).toBeVisible()
      await expect(
        page.locator('.pending-item', { hasText: formatCurrency(5000) }),
        'Expected the transfer repeat to be pending',
      ).toBeVisible()
    })

    // --- Flow 4: mark the salary repeat as paid ---
    await test.step('FLOW: mark the salary repeat as paid', async () => {
      await test.step('click "Mark as paid" on the salary repeat', async () => {
        await page
          .locator('.pending-item', { hasText: 'Acme Corp' })
          .getByRole('button', { name: /^Mark/ })
          .click()
      })
      await test.step('confirm in the Mark as paid modal', async () => {
        const dialog = page.getByRole('dialog', { name: /Mark as paid/ })
        await expect(dialog).toBeVisible()
        await dialog.getByRole('button', { name: 'Mark as paid' }).click()
        await expect(dialog).toBeHidden()
      })
      await test.step('verify the salary action is recorded and the repeat is gone', async () => {
        await expect(
          page.locator('.action-item', { hasText: 'Acme Corp' }),
          'Expected the marked-paid salary to appear in the history',
        ).toBeVisible()
        await expect(
          page.locator('.pending-item', { hasText: 'Acme Corp' }),
          'Expected the salary repeat to no longer be pending',
        ).toHaveCount(0)
      })
      await test.step('verify the salary landed in the bank balance', async () => {
        await page.goto('/#/accounts')
        await expect(
          namedItem(page, 'Salary Bank').locator('.account-item-balance'),
          `Expected Salary Bank to hold ${formatCurrency(180000)} after the salary was marked paid`,
        ).toHaveText(formatCurrency(180000))
      })
    })

    // --- Flow 5: dismiss the transfer repeat ---
    await test.step('FLOW: dismiss the transfer repeat', async () => {
      await page.goto('/#/cash-flow')
      await test.step('click Delete on the transfer repeat', async () => {
        await page
          .locator('.pending-item', { hasText: formatCurrency(5000) })
          .getByRole('button', { name: /^Delete/ })
          .click()
      })
      await test.step('confirm the dismissal', async () => {
        const dialog = page.getByRole('dialog', {
          name: 'Dismiss this pending payment?',
        })
        await expect(dialog).toBeVisible()
        await dialog.getByRole('button', { name: 'Dismiss', exact: true }).click()
        await expect(dialog).toBeHidden()
      })
      await test.step('verify no repeats are pending and the spend account is untouched', async () => {
        await expect(
          page.locator('.pending-item'),
          'Expected no pending repeats after dismissing the transfer',
        ).toHaveCount(0)
        await expect(
          page.locator('.empty', { hasText: 'No pending actions for this month' }),
        ).toBeVisible()
        await page.goto('/#/accounts')
        await expect(
          namedItem(page, 'Spend Bank').locator('.account-item-balance'),
          'Expected the dismissed transfer not to move any money',
        ).toHaveText(formatCurrency(0))
      })
    })
  })
})