// Goal calculator (issue #57): the Tools homepage entry, adding a goal
// from a pre-filled popular template, the plan it computes, editing a
// goal, deleting it behind the confirmation dialog, and the goals
// persisting across a reload.
import { test, expect } from '@playwright/test'
import { formatCurrency } from '../src/shared/format'
import { computeGoalPlan, dateYearsFromNow } from '../src/sections/tools/logic'
import type { Goal } from '../src/sections/tools/types'

// The Wedding template's pre-filled values — the e2e edit test starts a
// goal from that template, so the fixture must match what is saved.
const goalFixture = (over: Partial<Goal> = {}): Goal => ({
  id: 'e2e-goal',
  name: 'Wedding',
  themeColor: '#7c3aed',
  riskLevel: 'medium',
  targetAmount: 1_500_000,
  targetDate: dateYearsFromNow(5),
  currentSavings: 300_000,
  expectedReturnPct: 9,
  inflationPct: 6,
  ...over,
})

test.describe('goal calculator', () => {
  test('homepage links to the goal calculator', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'Tools' }).click()
    await expect(page).toHaveURL(/#\/tools$/)
    await page
      .getByRole('link', { name: 'Open the goal calculator' })
      .click()
    await expect(page).toHaveURL(/#\/tools\/goals$/)
    await expect(
      page.getByRole('heading', { level: 1, name: 'Goal Calculator' }),
    ).toBeVisible()
  })

  test('adds a goal from the Retirement template, checks the plan and reloads', async ({
    page,
  }) => {
    await test.step('open the goal calculator and start the Retirement template', async () => {
      await page.goto('/#/tools/goals')
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: 'Goal Calculator',
        }),
      ).toBeVisible()
      await page.getByRole('button', { name: 'Retirement' }).click()
    })

    await test.step('the template pre-fills the form', async () => {
      await expect(page.getByLabel('Goal name')).toHaveValue('Retirement')
      await expect(
        page.getByLabel('Current phase risk level (optional)'),
      ).toHaveValue('high')
      await expect(page.getByLabel('Target amount (₹)')).toHaveValue(
        '50000000',
      )
      await expect(page.getByLabel('Already saved (₹)')).toHaveValue(
        '1000000',
      )
      await expect(page.getByLabel('Reach the goal by')).toHaveValue(
        dateYearsFromNow(20),
      )
    })

    await test.step('edit the target amount and add the goal', async () => {
      await page.getByLabel('Target amount (₹)').fill('20000000')
      await page.getByRole('button', { name: 'Add goal' }).click()
      await expect(page.getByText('Goal added')).toBeVisible()
    })

    await test.step('the goal shows in the list with its computed plan', async () => {
      const card = page.locator('.goal-card', { hasText: 'Retirement' })
      await expect(card).toContainText(formatCurrency(20_000_000))
      // The monthly investment matches the plan computed from the saved
      // goal (the same pure logic the page uses).
      const saved = await page.evaluate(() => {
        const raw = localStorage.getItem('money-history.v1')
        return raw ? JSON.parse(raw).tools.goals[0] : null
      })
      expect(saved).not.toBeNull()
      const plan = computeGoalPlan(saved as Goal)
      await expect(
        page.locator('.goal-summary', { hasText: 'Monthly investment' }),
      ).toContainText(formatCurrency(plan.monthlyInvestment))
      // The chosen goal's detail opens with the plan breakdown.
      await expect(
        page.getByText('Value of savings at the target date'),
      ).toBeVisible()
      await expect(
        page.locator('.goal-summary', { hasText: 'Risk phase' }),
      ).toContainText('high')
    })

    await test.step('reload and verify the goal persisted', async () => {
      await page.reload()
      const card = page.locator('.goal-card', { hasText: 'Retirement' })
      await expect(
        card,
        'Expected the saved goal to persist across a reload',
      ).toBeVisible()
      await expect(card).toContainText(formatCurrency(20_000_000))
    })
  })

  test('refuses an incomplete goal with an error', async ({ page }) => {
    await page.goto('/#/tools/goals')
    await page.getByRole('button', { name: 'Plain goal' }).click()
    await page.getByLabel('Target amount (₹)').fill('100000')
    await page.getByRole('button', { name: 'Add goal' }).click()
    await expect(page.getByRole('alert')).toContainText(/name/i)
    await expect(page.getByText(/No goals yet/)).toBeVisible()
  })

  test('edits a goal and recalculates the plan', async ({ page }) => {
    await test.step('add a goal first', async () => {
      await page.goto('/#/tools/goals')
      await page.getByRole('button', { name: 'Wedding' }).click()
      await page.getByLabel('Target amount (₹)').fill('2000000')
      await page.getByRole('button', { name: 'Add goal' }).click()
      await expect(page.getByText('Goal added')).toBeVisible()
    })

    await test.step('edit the target amount and save', async () => {
      const summary = page.locator('.goal-summary', {
        hasText: 'Monthly investment',
      })
      const planBefore = computeGoalPlan(goalFixture({ targetAmount: 2_000_000 }))
      await expect(summary).toContainText(
        formatCurrency(planBefore.monthlyInvestment),
      )

      await page.getByRole('button', { name: 'Edit Wedding' }).click()
      await page.getByLabel('Target amount (₹)').fill('4000000')
      await page.getByRole('button', { name: 'Save goal' }).click()
      await expect(page.getByText('Goal updated')).toBeVisible()

      const planAfter = computeGoalPlan(
        goalFixture({ targetAmount: 4_000_000 }),
      )
      await expect(summary).toContainText(
        formatCurrency(planAfter.monthlyInvestment),
      )
    })
  })

  test('deletes a goal behind the confirmation dialog', async ({ page }) => {
    await test.step('add a goal first', async () => {
      await page.goto('/#/tools/goals')
      await page.getByRole('button', { name: 'House purchase' }).click()
      await page.getByLabel('Target amount (₹)').fill('5000000')
      await page.getByRole('button', { name: 'Add goal' }).click()
      await expect(page.getByText('Goal added')).toBeVisible()
    })

    await test.step('delete via the confirmation dialog', async () => {
      await page.getByRole('button', { name: 'Delete House purchase' }).click()
      await page
        .getByRole('dialog', { name: 'Delete "House purchase"?' })
        .getByRole('button', { name: 'Delete goal' })
        .click()
      await expect(page.getByText('Goal deleted')).toBeVisible()
      await expect(page.getByText(/No goals yet/)).toBeVisible()
    })

    await test.step('undo the delete through the toast', async () => {
      // The newest toast is the delete; its Undo is the first one.
      await page.locator('.undo-toast .text-link.primary').first().click()
      await expect(
        page.locator('.goal-card', { hasText: 'House purchase' }),
      ).toBeVisible()
    })
  })

  test('switches between the table and graph views', async ({ page }) => {
    await page.goto('/#/tools/goals')
    await page.getByRole('button', { name: 'Vacation' }).click()
    await page.getByLabel('Target amount (₹)').fill('300000')
    await page.getByRole('button', { name: 'Add goal' }).click()
    await expect(page.getByText('Goal added')).toBeVisible()

    await expect(page.getByRole('table')).toBeVisible()
    await page.getByRole('button', { name: 'Graph view' }).click()
    await expect(page.getByRole('table')).toBeHidden()
    await expect(
      page.getByRole('img', { name: 'Projected growth for Vacation' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Table view' }).click()
    await expect(page.getByRole('table')).toBeVisible()
  })
})