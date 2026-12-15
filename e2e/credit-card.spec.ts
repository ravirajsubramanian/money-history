// Credit-card lifecycle: a credit card is an account, not a debt — it is
// billed (negative action), paid off with a transfer, listed in the Debts
// section, and cannot be deleted while linked.
import { test, expect } from '@playwright/test'
import {
  addBankAccount,
  addCreditCard,
  namedItem,
  recordCreditBill,
  recordTransfer,
} from './helpers'
import { formatCurrency } from '../src/shared/format'

test.describe('credit cards', () => {
  test('bills a card, pays it off and blocks deletion while linked', async ({
    page,
  }) => {
    // --- Flow 1: set up a bank account and a credit card ---
    await test.step('FLOW: set up a bank account and a credit card', async () => {
      await addBankAccount(page, {
        name: 'Savings',
        bank: 'HDFC Bank',
        openingBalance: '50000',
      })
      await addCreditCard(page, {
        name: 'Millennia Card',
        bank: 'HDFC Bank',
        openingBalance: '0',
      })

      await test.step('verify the card is listed in the Debts section, not on the Accounts page', async () => {
        await expect(
          page.locator('ul.account-list .account-item', { hasText: 'Millennia Card' }),
          'Expected the credit card NOT to be listed on the Accounts page (bank accounts only)',
        ).toHaveCount(0)
        await page.goto('/#/investments')
        await expect(
          page
            .locator('section.widget', {
              has: page.getByRole('heading', { name: 'Debts', exact: true }),
            })
            .locator('.account-item', { hasText: 'Millennia Card' }),
          'Expected the credit card to be listed in the Debts section',
        ).toBeVisible()
      })
    })

    // --- Flow 2: record a card bill (negative amount) ---
    await test.step('FLOW: record a credit-card bill of -₹2,500', async () => {
      await recordCreditBill(page, { amount: '-2500', card: 'Millennia Card' })
      await test.step('verify the card balance is negative', async () => {
        await page.goto('/#/investments')
        await expect(
          namedItem(page, 'Millennia Card').locator('.account-item-balance'),
          `Expected the card to show a billed balance of ${formatCurrency(-2500)}`,
        ).toHaveText(formatCurrency(-2500))
      })
    })

    // --- Flow 3: pay the bill off with a transfer ---
    await test.step('FLOW: pay the card off with a transfer', async () => {
      await recordTransfer(page, {
        amount: '2500',
        from: 'Savings',
        to: 'Millennia Card',
      })
      await test.step('verify the card balance is back to zero', async () => {
        await page.goto('/#/investments')
        await expect(
          namedItem(page, 'Millennia Card').locator('.account-item-balance'),
          `Expected the card to be paid off (balance ${formatCurrency(0)})`,
        ).toHaveText(formatCurrency(0))
      })
    })

    // --- Flow 4: the linked card cannot be deleted ---
    await test.step('FLOW: verify the linked card cannot be deleted', async () => {
      await expect(
        namedItem(page, 'Millennia Card').getByText('Linked — cannot delete'),
        'Expected a linked credit card to offer no delete action',
      ).toBeVisible()
    })
  })
})