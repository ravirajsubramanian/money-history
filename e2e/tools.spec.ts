// Tools (issue #55): the Tools homepage with the advance-tax due dates and
// portal links, then the advance-tax calculator — fill the inputs, check
// the live estimate, save, and verify the inputs persist across a reload.
import { test, expect } from '@playwright/test'
import { formatCurrency } from '../src/shared/format'

test.describe('tools', () => {
  test('homepage shows the due dates, portal links and calculator entry', async ({
    page,
  }) => {
    await test.step('open the Tools page from the nav', async () => {
      await page.goto('/')
      await page.getByRole('link', { name: 'Tools' }).click()
      await expect(page).toHaveURL(/#\/tools$/)
      await expect(
        page.getByRole('heading', { level: 1, name: 'Tools' }),
      ).toBeVisible()
    })

    await test.step('verify the advance-tax due dates', async () => {
      const dueDates = page.locator(
        'section[aria-label="Advance tax due dates"] .history-table',
      )
      await expect(dueDates).toContainText('15 June')
      await expect(dueDates).toContainText('15%')
      await expect(dueDates).toContainText('15 March')
      await expect(dueDates).toContainText('100%')
    })

    await test.step('verify the tax portal links', async () => {
      const portal = page.locator('section[aria-label="Tax portal links"]')
      const efiling = portal.getByRole('link', {
        name: 'Income Tax e-Filing portal',
      })
      await expect(efiling).toHaveAttribute(
        'href',
        'https://www.incometax.gov.in/iec/foportal/',
      )
      await expect(efiling).toHaveAttribute('target', '_blank')
    })

    await test.step('open the calculator from the entry link', async () => {
      await page
        .getByRole('link', { name: 'Open the calculator' })
        .click()
      await expect(page).toHaveURL(/#\/tools\/advance-tax$/)
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: 'Advance Tax Calculator',
        }),
      ).toBeVisible()
    })
  })

  test('estimates the tax, saves the inputs and reopens them after a reload', async ({
    page,
  }) => {
    await test.step('open the calculator page', async () => {
      await page.goto('/#/tools/advance-tax')
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: 'Advance Tax Calculator',
        }),
      ).toBeVisible()
    })

    await test.step('choose the 30% slab rate', async () => {
      await page
        .getByLabel('Income tax slab rate')
        .selectOption({ label: '30%' })
    })

    await test.step('add ₹1,00,000 of bank interest from HDFC', async () => {
      await page
        .getByRole('button', { name: '+ Add Bank & deposit interest' })
        .click()
      await page
        .getByLabel('Bank & deposit interest 1: Bank / source (optional)')
        .fill('HDFC')
      await page
        .getByLabel('Bank & deposit interest 1: Interest (₹)')
        .fill('100000')
    })

    await test.step('add a ₹50,000 equity short-term gain', async () => {
      await page
        .getByRole('button', {
          name: '+ Add Equity — short-term capital gains',
        })
        .click()
      await page
        .getByLabel(
          'Equity — short-term capital gains 1: Short-term gain (₹)',
        )
        .fill('50000')
    })

    await test.step('add ₹2,00,000 of equity long-term gain', async () => {
      await page
        .getByRole('button', {
          name: '+ Add Equity — long-term capital gains',
        })
        .click()
      await page
        .getByLabel(
          'Equity — long-term capital gains 1: Long-term gain (₹)',
        )
        .fill('200000')
    })

    await test.step('add ₹10,000 of advance tax already paid', async () => {
      await page
        .getByRole('button', { name: '+ Add Advance tax already paid' })
        .click()
      await page
        .getByLabel('Advance tax already paid 1: Amount paid (₹)')
        .fill('10000')
    })

    await test.step('verify the live estimate', async () => {
      const results = page.locator(
        'section[aria-label="Calculator results"] .history-table',
      )
      // Slab-rate income ₹1,00,000 × 30% = ₹30,000; equity short-term
      // ₹50,000 × 20% = ₹10,000; long-term ₹2,00,000 − ₹1,25,000
      // exemption = ₹75,000 × 12.5% = ₹9,375. Total tax ₹49,375, less
      // ₹10,000 paid → ₹39,375 to pay.
      await expect(results).toContainText(formatCurrency(100_000))
      await expect(results).toContainText(formatCurrency(30_000))
      await expect(results).toContainText(formatCurrency(10_000))
      await expect(results).toContainText(formatCurrency(9_375))
      await expect(results).toContainText(formatCurrency(39_375))
      await expect(results).toContainText('Balance to pay')
    })

    await test.step('remove the bank interest row and add it back', async () => {
      await page
        .getByRole('button', { name: 'Remove Bank & deposit interest 1' })
        .click()
      const results = page.locator(
        'section[aria-label="Calculator results"] .history-table',
      )
      await expect(results).toContainText('Slab-rate income')
      // With the interest gone, the slab income is zero again.
      await expect(results).toContainText(formatCurrency(0))
      await page
        .getByRole('button', { name: '+ Add Bank & deposit interest' })
        .click()
      await page
        .getByLabel('Bank & deposit interest 1: Bank / source (optional)')
        .fill('HDFC')
      await page
        .getByLabel('Bank & deposit interest 1: Interest (₹)')
        .fill('100000')
    })

    await test.step('save the inputs', async () => {
      await page.getByRole('button', { name: 'Save inputs' }).click()
      await expect(page.getByText('Calculator inputs saved')).toBeVisible()
    })

    await test.step('reload and verify the inputs persisted', async () => {
      await page.reload()
      await expect(
        page.getByLabel('Bank & deposit interest 1: Interest (₹)'),
        'Expected the saved interest amount to persist across a reload',
      ).toHaveValue('100000')
      await expect(
        page.getByLabel('Income tax slab rate'),
        'Expected the saved slab rate to persist across a reload',
      ).toHaveValue('30')
      const results = page.locator(
        'section[aria-label="Calculator results"] .history-table',
      )
      await expect(results).toContainText(formatCurrency(39_375))
    })
  })

  test('clears the saved inputs behind a confirmation dialog', async ({
    page,
  }) => {
    await test.step('save an input first', async () => {
      await page.goto('/#/tools/advance-tax')
      await page
        .getByRole('button', { name: '+ Add Dividends' })
        .click()
      await page.getByLabel('Dividends 1: Dividend (₹)').fill('2000')
      await page.getByRole('button', { name: 'Save inputs' }).click()
      await expect(page.getByText('Calculator inputs saved')).toBeVisible()
    })

    await test.step('clear the inputs via the confirmation dialog', async () => {
      await page.getByRole('button', { name: 'Clear inputs' }).click()
      await page
        .getByRole('dialog', { name: 'Clear calculator inputs?' })
        .getByRole('button', { name: 'Clear inputs' })
        .click()
      await expect(page.getByText('Calculator inputs cleared')).toBeVisible()
      await expect(
        page.getByLabel('Dividends 1: Dividend (₹)'),
        'Expected the dividend row to be gone after clearing',
      ).toHaveCount(0)
      const results = page.locator(
        'section[aria-label="Calculator results"] .history-table',
      )
      await expect(results).toContainText(formatCurrency(0))
      await expect(results).toContainText('Nothing further to pay')
    })

    await test.step('reload and verify the cleared set persisted', async () => {
      await page.reload()
      await expect(
        page.getByLabel('Dividends 1: Dividend (₹)'),
        'Expected the cleared state to persist across a reload',
      ).toHaveCount(0)
      const results = page.locator(
        'section[aria-label="Calculator results"] .history-table',
      )
      await expect(results).toContainText(formatCurrency(0))
    })
  })
})