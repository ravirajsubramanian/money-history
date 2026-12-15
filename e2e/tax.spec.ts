// Tax: save the tax settings (persisted across a reload), record an advance
// tax payment, then delete it again.
import { test, expect } from '@playwright/test'
import { confirmDelete } from './helpers'
import { formatCurrency } from '../src/shared/format'

test.describe('tax', () => {
  test('saves settings, records and deletes advance tax', async ({ page }) => {
    // --- Flow 1: save the tax settings and verify they persist ---
    await test.step('FLOW: save the tax settings', async () => {
      await test.step('open the Tax page', async () => {
        await page.goto('/#/tax')
        await expect(
          page.getByRole('heading', { level: 1, name: 'Tax', exact: true }),
        ).toBeVisible()
      })
      await test.step('set the slab rate to 30% and save', async () => {
        await page.getByLabel('Current slab rate (%)').fill('30')
        await page.getByRole('button', { name: 'Save settings' }).click()
      })
      await test.step('reload and verify the slab rate persisted', async () => {
        await page.reload()
        await expect(
          page.getByLabel('Current slab rate (%)'),
          'Expected the slab rate to persist across a reload',
        ).toHaveValue('30')
      })
    })

    // --- Flow 2: record an advance tax payment ---
    await test.step('FLOW: record an advance tax payment', async () => {
      await test.step('fill in ₹25,000 and record it', async () => {
        await page.getByLabel('Amount paid (₹) *').fill('25000')
        await page.getByRole('button', { name: 'Record advance tax' }).click()
      })
      await test.step('verify the payment appears in the advance-tax table', async () => {
        await expect(
          page.locator(
            'section[aria-label="Advance tax"] .history-table',
            { hasText: formatCurrency(25000) },
          ),
          `Expected a table row for ${formatCurrency(25000)}`,
        ).toBeVisible()
      })
    })

    // --- Flow 3: delete the advance tax payment ---
    await test.step('FLOW: delete the advance tax payment', async () => {
      await test.step('click Delete on the payment', async () => {
        await page
          .getByRole('button', { name: /^Delete advance tax/ })
          .click()
      })
      await confirmDelete(
        page,
        'Delete advance tax payment?',
        'Delete payment',
      )
      await expect(
        page.locator(
          'section[aria-label="Advance tax"] .history-table',
          { hasText: formatCurrency(25000) },
        ),
        'Expected the deleted advance-tax payment to disappear',
      ).toHaveCount(0)
    })
  })
})