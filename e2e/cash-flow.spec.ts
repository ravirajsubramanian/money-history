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

    // --- Flow 5: the month history shows the three subtotals ---
    await test.step('FLOW: verify the month subtotals', async () => {
      await page.goto('/#/cash-flow')
      const subtotals = page.locator('.month-group-subtotals')
      await expect(
        subtotals,
        'Expected an Income subtotal of the recorded salary',
      ).toContainText(formatCurrency(100000))
      await expect(
        subtotals,
        'Expected a Moved subtotal of the recorded transfer',
      ).toContainText(formatCurrency(20000))
      await expect(
        subtotals,
        'Expected a Paid subtotal of the recorded payment',
      ).toContainText(formatCurrency(3500))
    })

    // --- Flow 6: delete the payment and verify the balance is restored ---
    await test.step('FLOW: delete the external payment', async () => {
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
    })
  })
})