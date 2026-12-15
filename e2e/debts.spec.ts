// Debts lifecycle: add a loan with reference details, see it in the Debts
// section, pay it off in full, then delete it.
import { test, expect } from '@playwright/test'
import { addDebt, confirmDelete, namedItem } from './helpers'
import { formatCurrency } from '../src/shared/format'

test.describe('debts', () => {
  test('adds, pays off and deletes a debt', async ({ page }) => {
    // --- Flow 1: add a loan with EMI and provider details ---
    await test.step('FLOW: add a loan', async () => {
      await addDebt(page, {
        name: 'Car loan',
        amount: '500000',
        category: 'Loan',
        emiAmount: '15000',
        provider: 'SBI',
      })
      await test.step('verify the debt shows its EMI and provider', async () => {
        const item = namedItem(page, 'Car loan')
        await expect(
          item,
          `Expected the debt to show its EMI of ${formatCurrency(15000)}`,
        ).toContainText(formatCurrency(15000))
        await expect(
          item,
          'Expected the debt to show its loan provider',
        ).toContainText('SBI')
        await expect(
          item.locator('.account-item-balance'),
          `Expected the outstanding balance to be ${formatCurrency(500000)}`,
        ).toHaveText(formatCurrency(500000))
      })
    })

    // --- Flow 2: pay the loan off in full ---
    await test.step('FLOW: pay the loan off in full', async () => {
      await test.step('click Pay on the debt', async () => {
        await namedItem(page, 'Car loan')
          .getByRole('button', { name: /^Pay/ })
          .click()
      })
      await test.step('confirm the full payment', async () => {
        const dialog = page.getByRole('dialog', { name: 'Pay – Car loan' })
        await expect(dialog).toBeVisible()
        await expect(
          dialog.getByLabel(/Payment amount/),
          'Expected the payment modal to pre-fill the outstanding balance',
        ).toHaveValue('500000')
        await dialog.getByRole('button', { name: 'Pay in full' }).click()
        await expect(dialog).toBeHidden()
      })
      await test.step('verify the debt reads as cleared', async () => {
        await expect(
          namedItem(page, 'Car loan').locator('.account-item-balance'),
          'Expected the fully-paid debt to read "Cleared"',
        ).toHaveText('Cleared')
      })
    })

    // --- Flow 3: delete the debt ---
    await test.step('FLOW: delete the debt', async () => {
      await test.step('click Delete on the debt', async () => {
        await namedItem(page, 'Car loan')
          .getByRole('button', { name: /^Delete/ })
          .click()
      })
      await confirmDelete(page, 'Delete Car loan?', 'Delete debt')
      await expect(
        namedItem(page, 'Car loan'),
        'Expected the deleted debt to disappear',
      ).toHaveCount(0)
    })
  })
})