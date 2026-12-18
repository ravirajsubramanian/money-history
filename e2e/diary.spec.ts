// Diary (issue #59): the nav entry, adding an item from a template and
// under Others with custom fields, the reminder surfacing on the
// dashboard, the browser notification firing (and firing only once) for
// a due reminder, the time gate holding a timed reminder, deleting behind
// the confirmation with its undo, and the diary persisting across a
// reload.
import { test, expect, type Page } from '@playwright/test'

// Replaces the browser Notification API with a recorder before any app
// script runs, so the sweep's notifications are observable. The app only
// fires when permission is 'granted', which the stub reports.
const stubNotifications = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __diaryNotifications?: { title: string; body?: string }[]
    }
    w.__diaryNotifications = []
    const fired = w.__diaryNotifications
    // @ts-expect-error — the stub replaces the real constructor on purpose.
    window.Notification = class {
      static permission = 'granted'
      static requestPermission = async () => 'granted'
      constructor(title: string, options?: NotificationOptions) {
        fired.push({ title, body: options?.body })
      }
    }
  })
}

const firedNotifications = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          __diaryNotifications?: { title: string; body?: string }[]
        }
      ).__diaryNotifications ?? [],
  )

// The local-calendar ISO date — the same clock the diary sweep's date and
// time gates read from, so the seeded dates never straddle a day boundary
// the app does not see.
const localISO = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const todayISO = (): string => localISO(new Date())

const daysFromToday = (days: number): string => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return localISO(d)
}

test.describe('diary', () => {
  test('nav links to the diary page', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'Diary' }).click()
    await expect(page).toHaveURL(/#\/diary$/)
    await expect(
      page.getByRole('heading', { level: 1, name: 'Diary' }),
    ).toBeVisible()
  })

  test('adds an item from the Bank account details template and persists it', async ({
    page,
  }) => {
    await test.step('open the diary and pick the category', async () => {
      await page.goto('/#/diary')
      await expect(
        page.getByRole('heading', { level: 1, name: 'Diary' }),
      ).toBeVisible()
      await page.getByRole('button', { name: '+ Add diary item' }).click()
      await expect(
        page.getByRole('dialog', { name: 'Add diary item' }),
      ).toBeVisible()
      await page
        .getByRole('dialog', { name: 'Add diary item' })
        .getByRole('button', { name: 'Bank account details' })
        .click()
    })

    await test.step('fill in the template fields and save', async () => {
      const dialog = page.getByRole('dialog', { name: 'Add diary item' })
      await dialog.getByLabel('Title *').fill('HDFC savings')
      await dialog.getByLabel('Bank name').fill('HDFC Bank')
      await dialog.getByLabel('Account number').fill('1234567890')
      await dialog.getByLabel('IFSC code').fill('HDFC0001234')
      await dialog.getByRole('button', { name: 'Add item' }).click()
      await expect(dialog).toBeHidden()
    })

    await test.step('verify the item is grouped under its category', async () => {
      await expect(
        page
          .locator('.diary-group')
          .filter({ has: page.getByText('Bank account details') })
          .getByText('HDFC savings'),
      ).toBeVisible()
      await expect(page.getByText('HDFC0001234')).toBeVisible()
    })

    await test.step('verify the diary persists across a reload', async () => {
      await page.reload()
      await expect(
        page.getByRole('button', { name: 'Edit HDFC savings' }),
      ).toBeVisible()
      const raw = await page.evaluate(() =>
        localStorage.getItem('money-history.v1'),
      )
      expect(raw).toContain('HDFC savings')
    })
  })

  test('adds an Others item with a custom field and a reminder on the dashboard', async ({
    page,
  }) => {
    await page.goto('/#/diary')
    await page.getByRole('button', { name: '+ Add diary item' }).click()
    await page
      .getByRole('dialog', { name: 'Add diary item' })
      .getByRole('button', { name: 'Others' })
      .click()
    await page.getByLabel('Title *').fill('Gym membership')
    await page.getByRole('button', { name: '+ Add field' }).click()
    await page.getByLabel('Field name').fill('Membership no.')
    await page.getByLabel('Value').fill('GYM-42')
    await page.getByLabel('Reminder due date').fill(daysFromToday(3))
    await page.getByLabel('Reminder for').fill('Renewal')
    await page.getByRole('button', { name: 'Add item' }).click()
    await expect(
      page.getByText('Diary item added'),
    ).toBeVisible()

    await test.step('the custom field shows on the card', async () => {
      await expect(page.getByText('GYM-42')).toBeVisible()
      await expect(page.getByText(/Renewal · /)).toBeVisible()
    })

    await test.step('the reminder heads up the dashboard', async () => {
      await page.goto('/')
      const alerts = page.getByRole('region', { name: 'Heads up' })
      await expect(alerts).toBeVisible()
      await expect(alerts.getByText('Gym membership — Renewal')).toBeVisible()
    })
  })

  test('deletes an item behind the confirmation and undoes it', async ({
    page,
  }) => {
    await page.goto('/#/diary')
    await page.getByRole('button', { name: '+ Add diary item' }).click()
    await page
      .getByRole('dialog', { name: 'Add diary item' })
      .getByRole('button', { name: 'Online subscriptions' })
      .click()
    await page.getByLabel('Title *').fill('Spotify')
    await page.getByRole('button', { name: 'Add item' }).click()
    await expect(page.getByRole('button', { name: 'Edit Spotify' })).toBeVisible()

    await page.getByRole('button', { name: 'Delete Spotify' }).click()
    const dialog = page.getByRole('dialog', { name: 'Delete "Spotify"?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Delete item' }).click()
    await expect(page.getByText(/Diary item deleted/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Edit Spotify' })).toBeHidden()

    // The newest toast is the delete; its Undo is the first one.
    await page.locator('.undo-toast .text-link.primary').first().click()
    await expect(
      page.getByRole('button', { name: 'Edit Spotify' }),
    ).toBeVisible()
  })

  test('fires the browser notification for a due reminder, once per date', async ({
    page,
  }) => {
    await stubNotifications(page)

    await test.step('add an item whose reminder is due today', async () => {
      await page.goto('/#/diary')
      await page.getByRole('button', { name: '+ Add diary item' }).click()
      await page
        .getByRole('dialog', { name: 'Add diary item' })
        .getByRole('button', { name: 'Health insurance' })
        .click()
      await page.getByLabel('Title *').fill('Star Health')
      await page.getByLabel('Reminder due date').fill(todayISO())
      await page.getByLabel('Reminder for').fill('Renewal premium')
      await page.getByRole('button', { name: 'Add item' }).click()
    })

    await test.step('reloading the app fires the notification and marks the date', async () => {
      await page.reload()
      await expect
        .poll(async () => (await firedNotifications(page)).length)
        .toBe(1)
      const fired = await firedNotifications(page)
      expect(fired[0].title).toBe('Diary reminder — Star Health')
      expect(fired[0].body).toBe('Renewal premium')
      // The occurrence is marked in the persisted store.
      const raw = await page.evaluate(() =>
        localStorage.getItem('money-history.v1'),
      )
      expect(raw).toContain('notifiedReminders')
    })

    await test.step('a second reload never fires the same occurrence twice', async () => {
      await page.reload()
      // Give the mount-time sweep a moment, then assert nothing new.
      await expect
        .poll(async () => (await firedNotifications(page)).length)
        .toBe(0)
    })
  })

  test('holds a timed reminder until its time of day', async ({ page }) => {
    // Freeze the clock so the date and the minutes of the moment are
    // deterministic regardless of when the suite runs.
    await page.clock.install()
    const fixed = new Date(2026, 5, 15, 10, 0, 0) // 10:00 local
    await page.clock.setFixedTime(fixed)
    await stubNotifications(page)
    const frozenToday = localISO(fixed)

    await page.goto('/#/diary')
    await page.getByRole('button', { name: '+ Add diary item' }).click()
    await page
      .getByRole('dialog', { name: 'Add diary item' })
      .getByRole('button', { name: 'Life insurance' })
      .click()
    await page.getByLabel('Title *').fill('LIC policy')
    await page.getByLabel('Reminder due date').fill(frozenToday)
    await page.getByLabel('Reminder time').fill('10:30')
    await page.getByLabel('Reminder for').fill('Premium')
    await page.getByRole('button', { name: 'Add item' }).click()

    await test.step('before the time, nothing fires', async () => {
      await page.reload()
      await page.waitForTimeout(200)
      expect(await firedNotifications(page)).toHaveLength(0)
    })

    await test.step('once the time arrives, the notification fires', async () => {
      await page.clock.setFixedTime(new Date(2026, 5, 15, 10, 30, 0))
      // Run past the sweep's 60-second interval.
      await page.clock.runFor(61_000)
      await expect
        .poll(async () => (await firedNotifications(page)).length)
        .toBe(1)
      const fired = await firedNotifications(page)
      expect(fired[0].title).toBe('Diary reminder — LIC policy')
      expect(fired[0].body).toBe('Premium at 10:30')
    })
  })
})