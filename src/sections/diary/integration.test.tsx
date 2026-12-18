// Integration tests for the Diary section (issue #59): the page's empty
// state, the add flow with its category picker and template fields,
// custom fields, the reminder, editing (including moving between
// categories), the delete confirmation with its undo, the add's undo
// reopening the form with the draft, the dashboard heads-up for a due
// reminder, the browser-notification sweep, and persistence across a
// reload (including migration of a corrupted persisted value).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
  within,
} from '@testing-library/react'
import { StrictMode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../../core/useStore'
import { createEmptyStore, loadStore, STORAGE_KEY } from '../../core/storage'
import { DiaryPage } from './DiaryPage'
import { UpcomingAlerts } from '../dashboard/UpcomingAlerts'
import { useDiaryReminders } from './reminders'
import { localTodayISO } from './logic'
import { UndoToast } from '../../ui/UndoToast'
import type { StoreApi } from '../../core/useStore'
import type { ReactNode } from 'react'

const mount = (
  Page: (s: StoreApi) => ReactNode,
  route = '/diary',
): StoreApi => {
  let store!: StoreApi
  const inner = (
    <Provider onReady={(s) => { store = s }} Page={Page} />
  )
  render(
    <MemoryRouter initialEntries={[route]}>
      {inner}
    </MemoryRouter>,
  )
  return store
}

const Provider = ({
  onReady,
  Page,
}: {
  onReady: (s: StoreApi) => void
  Page: (s: StoreApi) => ReactNode
}) => {
  const store = useStore()
  onReady(store)
  // The toast host renders the undo toast app-wide (as App does), so the
  // tests see the operation toasts and their undo button.
  return (
    <div>
      {Page(store)}
      <UndoToast store={store} />
    </div>
  )
}

// The reminder helper: an ISO date `days` from today.
const daysFromToday = (days: number): string => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

describe('diary page', () => {
  beforeEach(() => localStorage.clear())
  afterEach(cleanup)

  it('starts empty and offers the add button', () => {
    mount((s) => <DiaryPage store={s} />)
    expect(
      screen.getByRole('heading', { level: 1, name: 'Diary' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Nothing in the diary yet/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '+ Add diary item' }),
    ).toBeInTheDocument()
  })

  it('adds an item from the Bank account details template', () => {
    mount((s) => <DiaryPage store={s} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add diary item' }))
    // The picker step comes first, one button per template category.
    const picker = screen.getByRole('dialog', { name: 'Add diary item' })
    fireEvent.click(
      within(picker).getByRole('button', { name: 'Bank account details' }),
    )
    // The form shows the template's suggested fields.
    expect(screen.getByLabelText('Bank name')).toBeInTheDocument()
    expect(screen.getByLabelText('IFSC code')).toBeInTheDocument()
    expect(screen.getByLabelText('Nominee name')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Title *'), {
      target: { value: 'HDFC savings' },
    })
    fireEvent.change(screen.getByLabelText('Bank name'), {
      target: { value: 'HDFC Bank' },
    })
    fireEvent.change(screen.getByLabelText('Account number'), {
      target: { value: '123456789' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))

    expect(screen.getByText('Diary item added')).toBeInTheDocument()
    // The item is grouped under its category.
    const group = screen.getByRole('region', { name: 'Diary' })
    expect(within(group).getByText('HDFC savings')).toBeInTheDocument()
    expect(within(group).getByText('Bank account details')).toBeInTheDocument()
    expect(within(group).getByText('123456789')).toBeInTheDocument()
    // Blank fields are not stored.
    const item = loadStore().diary.items[0]
    expect(item.category).toBe('bankAccount')
    expect(Object.keys(item.fields)).toEqual(['Bank name', 'Account number'])
  })

  it('refuses an item without a title behind an error', () => {
    mount((s) => <DiaryPage store={s} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add diary item' }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Others',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/title/i)
    expect(loadStore().diary.items).toHaveLength(0)
  })

  it('adds an Others item with custom fields and a reminder', () => {
    mount((s) => <DiaryPage store={s} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add diary item' }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Others',
      }),
    )
    fireEvent.change(screen.getByLabelText('Title *'), {
      target: { value: 'Gym membership' },
    })
    // A custom field row.
    fireEvent.click(screen.getByRole('button', { name: '+ Add field' }))
    fireEvent.change(screen.getByLabelText('Field name'), {
      target: { value: 'Membership no.' },
    })
    fireEvent.change(screen.getByLabelText('Value'), {
      target: { value: 'GYM-42' },
    })
    // The reminder, with a blank label falling back to 'Reminder'.
    fireEvent.change(screen.getByLabelText('Reminder due date'), {
      target: { value: daysFromToday(10) },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))

    const item = loadStore().diary.items[0]
    expect(item.category).toBe('others')
    expect(item.fields).toEqual({ 'Membership no.': 'GYM-42' })
    expect(item.reminder).toEqual({
      date: daysFromToday(10),
      time: '',
      label: 'Reminder',
    })
    // The card shows the gathered field and the reminder.
    expect(screen.getByText('GYM-42')).toBeInTheDocument()
    expect(screen.getByText(/Reminder · /)).toBeInTheDocument()
  })

  it('lets a custom row fill a suggested label the form left blank', () => {
    mount((s) => <DiaryPage store={s} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add diary item' }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Bank account details',
      }),
    )
    fireEvent.change(screen.getByLabelText('Title *'), {
      target: { value: 'SBI account' },
    })
    // A custom row whose label repeats a suggested one the user left
    // blank — its value must be kept, not dropped.
    fireEvent.click(screen.getByRole('button', { name: '+ Add field' }))
    fireEvent.change(screen.getByLabelText('Field name'), {
      target: { value: 'IFSC code' },
    })
    fireEvent.change(screen.getByLabelText('Value'), {
      target: { value: 'SBIN0001234' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))

    expect(loadStore().diary.items[0].fields).toEqual({
      'IFSC code': 'SBIN0001234',
    })
  })

  it('refuses conflicting values for one field label behind an error', () => {
    mount((s) => <DiaryPage store={s} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add diary item' }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Others',
      }),
    )
    fireEvent.change(screen.getByLabelText('Title *'), {
      target: { value: 'Gym membership' },
    })
    // Two custom rows under the same label with different values.
    fireEvent.click(screen.getByRole('button', { name: '+ Add field' }))
    fireEvent.change(screen.getByLabelText('Field name'), {
      target: { value: 'Plan' },
    })
    fireEvent.change(screen.getByLabelText('Value'), {
      target: { value: 'Gold' },
    })
    fireEvent.click(screen.getByRole('button', { name: '+ Add field' }))
    fireEvent.change(screen.getAllByLabelText('Field name')[1], {
      target: { value: ' Plan ' },
    })
    fireEvent.change(screen.getAllByLabelText('Value')[1], {
      target: { value: 'Platinum' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))

    expect(screen.getByRole('alert')).toHaveTextContent(/Plan/)
    expect(loadStore().diary.items).toHaveLength(0)

    // Making the values match clears the way.
    fireEvent.change(screen.getAllByLabelText('Value')[1], {
      target: { value: 'Gold' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
    expect(loadStore().diary.items[0].fields).toEqual({ Plan: 'Gold' })
  })

  it('refuses a custom row conflicting with a filled suggested field', () => {
    mount((s) => <DiaryPage store={s} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add diary item' }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Bank account details',
      }),
    )
    fireEvent.change(screen.getByLabelText('Title *'), {
      target: { value: 'SBI account' },
    })
    fireEvent.change(screen.getByLabelText('IFSC code'), {
      target: { value: 'SBIN0001234' },
    })
    fireEvent.click(screen.getByRole('button', { name: '+ Add field' }))
    fireEvent.change(screen.getByLabelText('Field name'), {
      target: { value: 'IFSC code' },
    })
    fireEvent.change(screen.getByLabelText('Value'), {
      target: { value: 'HDFC0001234' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))

    expect(screen.getByRole('alert')).toHaveTextContent(/IFSC code/)
    expect(loadStore().diary.items).toHaveLength(0)
  })

  it('saves a field labelled with an inherited property name', () => {
    mount((s) => <DiaryPage store={s} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add diary item' }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Others',
      }),
    )
    fireEvent.change(screen.getByLabelText('Title *'), {
      target: { value: 'Odd label' },
    })
    fireEvent.click(screen.getByRole('button', { name: '+ Add field' }))
    fireEvent.change(screen.getByLabelText('Field name'), {
      target: { value: 'constructor' },
    })
    fireEvent.change(screen.getByLabelText('Value'), {
      target: { value: 'a value' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))

    // The save path must not trip on the prototype-chain lookup.
    expect(loadStore().diary.items[0].fields).toEqual({
      constructor: 'a value',
    })
  })

  it('an undone add restores the add identity over an open edit form', () => {
    const store = mount((s) => <DiaryPage store={s} />)
    // A pre-existing item, seeded without a toast, plus an add whose
    // undo window is still open while the edit form opens.
    act(() => {
      store.addDiaryItem({
        category: 'others',
        title: 'Existing',
        fields: { Note: 'keep me' },
        notes: '',
        reminder: null,
      })
    })
    fireEvent.click(screen.getByRole('button', { name: '+ Add diary item' }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Online subscriptions',
      }),
    )
    fireEvent.change(screen.getByLabelText('Title *'), {
      target: { value: 'Netflix' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
    expect(loadStore().diary.items).toHaveLength(2)

    // The user opens the edit form for the pre-existing item, then
    // undoes the add: the mounted form refills with the add draft and
    // must drop its editing identity — saving adds a new item and must
    // not touch the item it was editing.
    fireEvent.click(screen.getByRole('button', { name: 'Edit Existing' }))
    const undo = document.querySelector<HTMLElement>(
      '.undo-toast .text-link.primary',
    )
    expect(undo).toBeInTheDocument()
    fireEvent.click(undo!)

    expect(
      screen.getByRole('dialog', { name: 'Add diary item' }),
      'the restored add draft must clear the editing identity',
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Title *')).toHaveValue('Netflix')
    // The category select is gone — this is an add form again.
    expect(screen.queryByLabelText('Category')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))

    const items = loadStore().diary.items
    expect(items.map((i) => i.title)).toEqual(['Existing', 'Netflix'])
    expect(items[0].fields).toEqual({ Note: 'keep me' })
    expect(items[1].category).toBe('subscriptions')
  })

  it('undoes a "Diary item added" notice by reopening the form with the draft', () => {
    mount((s) => <DiaryPage store={s} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add diary item' }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Online subscriptions',
      }),
    )
    fireEvent.change(screen.getByLabelText('Title *'), {
      target: { value: 'Netflix' },
    })
    fireEvent.change(screen.getByLabelText('Service name'), {
      target: { value: 'Netflix Standard' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
    expect(screen.getByText('Diary item added')).toBeInTheDocument()
    expect(loadStore().diary.items).toHaveLength(1)

    // Undo the add through the notice toast: the store rolls back and the
    // form reopens with the submitted draft restored.
    const undo = document.querySelector<HTMLElement>(
      '.undo-toast .text-link.primary',
    )
    expect(undo).toBeInTheDocument()
    fireEvent.click(undo!)

    expect(loadStore().diary.items).toHaveLength(0)
    expect(
      screen.getByRole('dialog', { name: 'Add diary item' }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Title *')).toHaveValue('Netflix')
    expect(screen.getByLabelText('Service name')).toHaveValue(
      'Netflix Standard',
    )
  })

  it('refills an already-open add form when the add undo arrives', () => {
    mount((s) => <DiaryPage store={s} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Add diary item' }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Online subscriptions',
      }),
    )
    fireEvent.change(screen.getByLabelText('Title *'), {
      target: { value: 'Netflix' },
    })
    fireEvent.change(screen.getByLabelText('Service name'), {
      target: { value: 'Netflix Standard' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }))
    expect(loadStore().diary.items).toHaveLength(1)

    // The user re-opens the add form (back on the picker step) while the
    // undo window is still open, then undoes the add: the mounted form
    // refills in place with the submitted draft instead of dropping it.
    fireEvent.click(screen.getByRole('button', { name: '+ Add diary item' }))
    const undo = document.querySelector<HTMLElement>(
      '.undo-toast .text-link.primary',
    )
    expect(undo).toBeInTheDocument()
    fireEvent.click(undo!)

    expect(loadStore().diary.items).toHaveLength(0)
    expect(
      screen.getByRole('dialog', { name: 'Add diary item' }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Title *')).toHaveValue('Netflix')
    expect(screen.getByLabelText('Service name')).toHaveValue(
      'Netflix Standard',
    )
  })

  it('edits an item and moves it between categories, keeping its id', () => {
    const store = mount((s) => <DiaryPage store={s} />)
    act(() => {
      store.addDiaryItem({
        category: 'lifeInsurance',
        title: 'LIC policy',
        fields: { Insurer: 'LIC', 'Policy number': 'LIC-1' },
        notes: '',
        reminder: { date: '2026-06-01', time: '09:00', label: 'Renewal' },
      })
    })
    const id = loadStore().diary.items[0].id

    fireEvent.click(screen.getByRole('button', { name: 'Edit LIC policy' }))
    fireEvent.change(screen.getByLabelText('Title *'), {
      target: { value: 'LIC Jeevan Lifeline' },
    })
    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: 'others' },
    })
    // The moved values are editable custom rows immediately — the user
    // can correct them without a save and reopen. (Blank suggested
    // labels seed no rows.)
    expect(
      screen
        .getAllByLabelText('Field name')
        .map((input) => (input as HTMLInputElement).value),
    ).toEqual(['Insurer', 'Policy number'])
    expect(
      screen
        .getAllByLabelText('Value')
        .map((input) => (input as HTMLInputElement).value),
    ).toEqual(['LIC', 'LIC-1'])
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }))

    expect(screen.getByText('Diary item updated')).toBeInTheDocument()
    const items = loadStore().diary.items
    expect(items).toHaveLength(1)
    expect(items[0].id).toBe(id)
    expect(items[0].title).toBe('LIC Jeevan Lifeline')
    // Moved category; the entered values carry over as custom fields.
    expect(items[0].category).toBe('others')
    expect(items[0].fields).toEqual({
      Insurer: 'LIC',
      'Policy number': 'LIC-1',
    })
    expect(items[0].reminder?.label).toBe('Renewal')
  })

  it('deletes an item behind a confirmation and undoes it', () => {
    const store = mount((s) => <DiaryPage store={s} />)
    act(() => {
      store.addDiaryItem({
        category: 'subscriptions',
        title: 'Spotify',
        fields: { 'Service name': 'Spotify' },
        notes: '',
        reminder: null,
      })
      store.addDiaryItem({
        category: 'subscriptions',
        title: 'Netflix',
        fields: { 'Service name': 'Netflix' },
        notes: '',
        reminder: null,
      })
    })

    fireEvent.click(screen.getByRole('button', { name: 'Delete Spotify' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete "Spotify"?' })
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Delete item' }),
    )

    // The delete toast ("Diary item deleted.") is the confirmation.
    expect(screen.getByText(/Diary item deleted/)).toBeInTheDocument()
    expect(screen.queryByText('Spotify')).toBeNull()
    expect(loadStore().diary.items.map((i) => i.title)).toEqual(['Netflix'])

    // Undo the delete through the toast's dedicated undo button.
    const undo = document.querySelector<HTMLElement>(
      '.undo-toast .text-link.primary',
    )
    expect(undo).toBeInTheDocument()
    fireEvent.click(undo!)
    expect(
      screen.getByRole('button', { name: 'Edit Spotify' }),
    ).toBeInTheDocument()
    // Restored at its original slot.
    expect(loadStore().diary.items.map((i) => i.title)).toEqual([
      'Spotify',
      'Netflix',
    ])
  })

  it('persists the diary across a reload and drops corrupted items', () => {
    const store = mount((s) => <DiaryPage store={s} />)
    act(() => {
      store.addDiaryItem({
        category: 'dematAccount',
        title: 'Zerodha',
        fields: { 'Client ID': 'AB1234' },
        notes: '',
        reminder: { date: '2026-07-01', time: '', label: 'Statement' },
      })
    })
    cleanup()

    // Corrupt the persisted list: a hand-edited item must be dropped.
    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY)!)
    persisted.diary.items.push({ id: 'bad', title: 'Broken' })
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted))

    mount((s) => <DiaryPage store={s} />)
    expect(
      screen.getByRole('button', { name: 'Edit Zerodha' }),
      'Expected the saved item to persist across a reload',
    ).toBeInTheDocument()
    expect(screen.queryByText('Broken')).toBeNull()
  })
})

describe('dashboard diary reminder heads-up', () => {
  beforeEach(() => localStorage.clear())
  afterEach(cleanup)

  it('shows a reminder nearing its date and marks overdue ones', () => {
    const store = mount(
      (s) => <UpcomingAlerts store={s} />,
      '/',
    )
    act(() => {
      store.addDiaryItem({
        category: 'healthInsurance',
        title: 'Star Health',
        fields: {},
        notes: '',
        reminder: {
          date: daysFromToday(10),
          time: '09:30',
          label: 'Renewal premium',
        },
      })
      store.addDiaryItem({
        category: 'lifeInsurance',
        title: 'LIC policy',
        fields: {},
        notes: '',
        reminder: { date: daysFromToday(-3), time: '', label: 'Premium' },
      })
    })

    const alerts = screen.getByRole('region', { name: 'Heads up' })
    const starItem = within(alerts)
      .getByText('Star Health — Renewal premium')
      .closest('li')!
    expect(starItem.textContent).toContain('at 09:30')
    expect(starItem.textContent).toContain('in the diary')
    const licItem = within(alerts)
      .getByText('LIC policy — Premium')
      .closest('li')!
    expect(licItem.textContent).toContain('overdue —')
  })

  it('renders nothing when no reminder is near', () => {
    const store = mount(
      (s) => <UpcomingAlerts store={s} />,
      '/',
    )
    act(() => {
      store.addDiaryItem({
        category: 'others',
        title: 'Far away',
        fields: {},
        notes: '',
        reminder: { date: '2030-01-01', time: '', label: 'x' },
      })
    })
    expect(screen.queryByRole('region', { name: 'Heads up' })).toBeNull()
  })
})

describe('browser-notification sweep', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  // A minimal stand-in for the browser Notification API.
  const stubNotifications = (permission: NotificationPermission) => {
    const fired: { title: string; body?: string }[] = []
    const ctor = class {
      static permission = permission
      static requestPermission = vi.fn(async () => permission)
      constructor(title: string, options?: NotificationOptions) {
        fired.push({ title, body: options?.body })
      }
    }
    vi.stubGlobal('Notification', ctor)
    return { fired, ctor }
  }

  // Seeds the store with one item whose reminder is due today, the way a
  // previous session would have left it. The sweep gates on the local
  // calendar date, so the seed uses the same clock.
  const seedDueReminder = (id = 'due-1', title = 'Star Health') => {
    const store = { ...createEmptyStore() }
    store.diary = {
      items: [
        {
          id,
          category: 'healthInsurance',
          title,
          fields: {},
          notes: '',
          reminder: {
            date: localTodayISO(),
            time: '',
            label: 'Renewal premium',
          },
        },
      ],
      notifiedReminders: [],
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  }

  it('fires the notification and marks the date on mount', () => {
    const { fired } = stubNotifications('granted')
    seedDueReminder()
    mount(
      (s) => <SweepHost store={s} />,
      '/',
    )

    // The mount-time sweep fired the notification and marked the date.
    expect(fired).toHaveLength(1)
    expect(fired[0].title).toBe('Diary reminder — Star Health')
    expect(fired[0].body).toBe('Renewal premium')
    const marked = loadStore().diary.notifiedReminders
    expect(marked).toHaveLength(1)
    expect(marked[0]).toBe(`due-1:${localTodayISO()}`)
  })

  it('never fires the same occurrence twice', () => {
    const { fired } = stubNotifications('granted')
    // The date is already marked from a previous session.
    const store = { ...createEmptyStore() }
    store.diary = {
      items: [
        {
          id: 'due-2',
          category: 'healthInsurance',
          title: 'Star Health',
          fields: {},
          notes: '',
          reminder: {
            date: localTodayISO(),
            time: '',
            label: 'Renewal premium',
          },
        },
      ],
      notifiedReminders: [`due-2:${localTodayISO()}`],
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
    mount(
      (s) => <SweepHost store={s} />,
      '/',
    )
    expect(fired).toHaveLength(0)
  })

  it('asks for permission once when it is still default', async () => {
    const { fired, ctor } = stubNotifications('default')
    seedDueReminder('due-3')
    mount(
      (s) => <SweepHost store={s} />,
      '/',
    )
    // The sweep asked once and marked the occurrence, so a denied ask
    // never re-prompts; nothing fires until the user allows.
    expect(ctor.requestPermission).toHaveBeenCalled()
    expect(fired).toHaveLength(0)
    // Let the permission promise settle.
    await act(async () => {
      await Promise.resolve()
    })
    expect(fired).toHaveLength(0)
  })

  // A Notification stand-in whose permission ask resolves on demand, so
  // the test can change the store while the ask is pending.
  const deferredNotifications = () => {
    const fired: { title: string; body?: string }[] = []
    let resolvePermission!: (p: NotificationPermission) => void
    const ask = new Promise<NotificationPermission>((resolve) => {
      resolvePermission = resolve
    })
    const ctor = class {
      static permission = 'default'
      static requestPermission = vi.fn(() => ask)
      constructor(title: string, options?: NotificationOptions) {
        fired.push({ title, body: options?.body })
      }
    }
    vi.stubGlobal('Notification', ctor)
    return {
      fired,
      allow: () => resolvePermission('granted'),
    }
  }

  it('skips the delivery when the item was deleted while the ask was pending', async () => {
    const { fired, allow } = deferredNotifications()
    seedDueReminder('due-6')
    const store = mount(
      (s) => <SweepHost store={s} />,
      '/',
    )
    // The item is deleted (and another due reminder rescheduled away)
    // before the user allows the notification.
    act(() => {
      store.removeDiaryItem('due-6')
    })
    await act(async () => {
      allow()
      await Promise.resolve()
    })
    expect(fired).toHaveLength(0)
  })

  it('fires after the ask once the permission resolves for an unchanged reminder', async () => {
    const { fired, allow } = deferredNotifications()
    seedDueReminder('due-7')
    mount(
      (s) => <SweepHost store={s} />,
      '/',
    )
    await act(async () => {
      allow()
      await Promise.resolve()
    })
    expect(fired).toHaveLength(1)
    expect(fired[0].title).toBe('Diary reminder — Star Health')
  })

  it('marks the occurrence even when the Notification API is unavailable', () => {
    vi.stubGlobal('Notification', undefined)
    seedDueReminder('due-4')
    mount(
      (s) => <SweepHost store={s} />,
      '/',
    )
    // No API (tests, some privacy modes): the sweep still marks the
    // occurrence so it never loops on a reminder it cannot deliver.
    expect(loadStore().diary.notifiedReminders).toEqual([
      `due-4:${localTodayISO()}`,
    ])
  })

  it('never double-fires when React double-mounts the app (StrictMode)', () => {
    // The dev StrictMode mounts, unmounts and remounts the app: the
    // second mount's sweep would see an unmarked reminder (the first
    // sweep's mark has not re-rendered yet) and fire it twice without
    // the session-level guard in reminders.ts.
    const { fired } = stubNotifications('granted')
    seedDueReminder('due-5')
    render(
      <MemoryRouter initialEntries={['/']}>
        <StrictMode>
          <Provider
            onReady={() => {}}
            Page={(s) => <SweepHost store={s} />}
          />
        </StrictMode>
      </MemoryRouter>,
    )
    expect(fired).toHaveLength(1)
  })
})

// A host component that runs the reminder sweep, like App does.
const SweepHost = ({ store }: { store: StoreApi }) => {
  useDiaryReminders(store)
  return null
}