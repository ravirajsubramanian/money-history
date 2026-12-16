// Cash-flow lifecycle: record a salary, a transfer and an external payment,
// verify the balances and the month subtotals, then delete an action and
// verify the balance is restored.
import { test, expect } from '@playwright/test'
import {
  addBankAccount,
  recordSalary,
  recordTransfer,
  recordPayment,
  expectAccountBalance,
  confirmDelete,
} from './helpers'
import { formatCurrency } from '../src/shared/format'

test.describe('recording cash-flow actions', () => {
  test('records salary, transfer and payment, then deletes one', async ({
    page,
  }) => {
    // --- Flow 1: set up two bank accounts ---
    await test.step('FLOW: set up bank accounts', async () => {
      await addBankAccount(page, {
        name: 'Savings',
        bank: 'HDFC Bank',
        openingBalance: '200000',
      })
      await addBankAccount(page, {
        name: 'Spending',
        bank: 'ICICI Bank',
        openingBalance: '50000',
      })
    })

    // --- Flow 2: record a salary credit ---
    await test.step('FLOW: record salary income', async () => {
      await recordSalary(page, {
        amount: '100000',
        source: 'Acme Corp',
        depositInto: 'Savings',
      })
      await expectAccountBalance(page, 'Savings', 300000)
      await expectAccountBalance(page, 'Spending', 50000)
    })

    // --- Flow 3: transfer between the two accounts ---
    await test.step('FLOW: record a transfer', async () => {
      await recordTransfer(page, {
        amount: '20000',
        from: 'Savings',
        to: 'Spending',
      })
      await expectAccountBalance(page, 'Savings', 280000)
      await expectAccountBalance(page, 'Spending', 70000)
    })

    // --- Flow 4: pay an external payee ---
    await test.step('FLOW: pay an external payee', async () => {
      await recordPayment(page, {
        amount: '3500',
        from: 'Savings',
        payee: 'Landlord',
      })
      await expectAccountBalance(page, 'Savings', 276500)
    })

    // --- Flow 5: the month history shows the three subtotals, bucket by bucket ---
    await test.step('FLOW: verify the month subtotals', async () => {
      await page.goto('/#/cash-flow')
      const subtotals = page.locator('.month-group-subtotals')
      await expect(
        subtotals,
        'Expected an Income subtotal of the recorded salary',
      ).toContainText(`Income ${formatCurrency(100000)}`)
      await expect(
        subtotals,
        'Expected a Moved subtotal of the recorded transfer',
      ).toContainText(`Moved ${formatCurrency(20000)}`)
      await expect(
        subtotals,
        'Expected a Paid subtotal of the recorded payment',
      ).toContainText(`Paid ${formatCurrency(3500)}`)
    })

    // --- Flow 6: delete the payment, then undo the delete ---
    await test.step('FLOW: delete the external payment and undo it', async () => {
      await test.step('click Delete on the payment action', async () => {
        await page
          .locator('.action-item', { hasText: 'Paid Landlord' })
          .getByRole('button', { name: /^Delete/ })
          .click()
      })
      await confirmDelete(page, 'Delete action?', 'Delete action')
      await expect(
        page.locator('.action-item', { hasText: 'Paid Landlord' }),
        'Expected the deleted payment to disappear from the history',
      ).toHaveCount(0)
      await expectAccountBalance(page, 'Savings', 280000)

      await test.step('click Undo in the toast', async () => {
        // Two toasts can be on screen (the "Action recorded" notice and
        // this delete undo), so pick the delete one by its text.
        const toast = page
          .getByRole('status')
          .filter({ hasText: 'Action deleted.' })
        await expect(
          toast,
          'Expected an undo toast after deleting the action',
        ).toContainText('Action deleted.')
        await toast.getByRole('button', { name: 'Undo' }).click()
      })
      await test.step('verify the payment and the balance are restored', async () => {
        await page.goto('/#/cash-flow')
        await expect(
          page.locator('.action-item', { hasText: 'Paid Landlord' }),
          'Expected the undone payment to reappear in the history',
        ).toBeVisible()
        await expectAccountBalance(page, 'Savings', 276500)
      })
    })
  })
})