// Investments lifecycle: fund a fixed deposit from a bank account (the
// balance drops), add a mutual-fund holding, record a SIP against it and
// complete the SIP's NAV to-do.
import { test, expect } from '@playwright/test'
import {
  addBankAccount,
  addFixedDeposit,
  addMutualFund,
  recordSip,
  expectAccountBalance,
} from './helpers'
import { formatCurrency, formatUnits } from '../src/shared/format'

test.describe('investments', () => {
  test('funds an FD, then records a SIP and enters its NAV', async ({
    page,
  }) => {
    // --- Flow 1: set up a bank account ---
    await test.step('FLOW: set up a bank account', async () => {
      await addBankAccount(page, {
        name: 'Savings',
        bank: 'HDFC Bank',
        openingBalance: '200000',
      })
    })

    // --- Flow 2: create a fixed deposit funded from the bank account ---
    await test.step('FLOW: create a fixed deposit', async () => {
      await addFixedDeposit(page, {
        name: 'Emergency FD',
        principal: '50000',
        fundingAccount: 'Savings',
        interestRatePct: '7.1',
        maturityDate: '2030-12-31',
      })
      await test.step('verify the FD reduced the funding account balance', async () => {
        await expectAccountBalance(page, 'Savings', 150000)
      })
    })

    // --- Flow 3: add a mutual-fund holding and record a SIP ---
    await test.step('FLOW: record a SIP against a mutual fund', async () => {
      await addMutualFund(page, 'Nifty 50 Index Fund')
      await recordSip(page, {
        amount: '10000',
        from: 'Savings',
        fund: 'Nifty 50 Index Fund',
      })
      await test.step('verify the SIP reduced the funding account balance', async () => {
        await expectAccountBalance(page, 'Savings', 140000)
      })
    })

    // --- Flow 4: the SIP shows as a to-do until its NAV is entered ---
    await test.step('FLOW: complete the SIP to-do by entering the NAV', async () => {
      await page.goto('/#/investments')
      const todo = page.locator('section.widget', {
        has: page.getByRole('heading', { name: 'SIPs awaiting purchase entry' }),
      })
      await test.step('verify the SIP appears as a pending purchase', async () => {
        await expect(
          todo,
          'Expected the SIP to appear as a to-do awaiting its NAV',
        ).toBeVisible()
        await expect(todo).toContainText(formatCurrency(10000))
      })
      await test.step('enter the NAV in the purchase modal', async () => {
        await todo
          .getByRole('button', { name: /^Enter NAV/ })
          .click()
        const dialog = page.getByRole('dialog', { name: 'Record SIP purchase' })
        await expect(dialog).toBeVisible()
        await dialog.getByLabel('NAV per unit *').fill('100')
        await dialog.getByRole('button', { name: 'Record purchase' }).click()
        await expect(dialog).toBeHidden()
      })
      await test.step('verify the purchase shows 100 units at a unit price of 100', async () => {
        const tx = page.locator('.tx-item', {
          hasText: `Bought ${formatUnits(100)} @`,
        })
        await expect(
          tx,
          'Expected the recorded purchase to show 100 units',
        ).toBeVisible()
        await expect(tx).toContainText(formatCurrency(100))
      })
      await test.step('verify the to-do is gone and the balance is untouched', async () => {
        await expect(
          page.getByRole('heading', { name: 'SIPs awaiting purchase entry' }),
          'Expected the SIP to-do to disappear after the NAV was entered',
        ).toHaveCount(0)
        // The SIP already moved the money; recording the purchase must not
        // deduct from the funding account again.
        await expectAccountBalance(page, 'Savings', 140000)
      })
    })
  })
})