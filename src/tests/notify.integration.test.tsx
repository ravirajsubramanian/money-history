// Integration tests for the completed-operation notification toast: every
// add/record/save shows a toast with a 10-second undo window; undoing an
// add rolls the store back and reopens the form with the draft still filled
// in; the toast auto-dismisses after the window.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, Link } from 'react-router-dom'
import { useStore } from '../core/useStore'
import { RoutePathContext } from '../core/routePath'
import { AccountsPage } from '../sections/accounts/AccountsPage'
import { ReportsPage } from '../sections/reports/ReportsPage'
import { UndoToast } from '../ui/UndoToast'
import type { StoreApi } from '../core/useStore'

// The toast must see the same store instance the page uses; UndoToast is
// rendered app-wide from App, so this host renders both together.
const ToastHost = ({ onReady }: { onReady: (s: StoreApi) => void }) => {
  const store = useStore()
  onReady(store)
  return (
    <>
      <AccountsPage store={store} />
      <UndoToast store={store} />
    </>
  )
}

// A two-route host: the accounts route is tagged with its path (as App
// does) so an undo can reactivate it after a route change.
const RouteHost = ({ onReady }: { onReady: (s: StoreApi) => void }) => {
  const store = useStore()
  onReady(store)
  return (
    <>
      <nav>
        <Link to="/accounts">Accounts</Link>
        <Link to="/reports">Reports</Link>
      </nav>
      <Routes>
        <Route
          path="/accounts"
          element={
            <RoutePathContext.Provider value="/accounts">
              <AccountsPage store={store} />
            </RoutePathContext.Provider>
          }
        />
        <Route
          path="/reports"
          element={
            <RoutePathContext.Provider value="/reports">
              <ReportsPage store={store} />
            </RoutePathContext.Provider>
          }
        />
      </Routes>
      <UndoToast store={store} />
    </>
  )
}

const mountRoutes = (): { store: StoreApi } => {
  let store!: StoreApi
  render(
    <MemoryRouter initialEntries={['/accounts']}>
      <RouteHost
        onReady={(s) => {
          store = s
        }}
      />
    </MemoryRouter>,
  )
  return { store }
}

const mountPage = (): { store: StoreApi } => {
  let store!: StoreApi
  render(
    <MemoryRouter>
      <ToastHost
        onReady={(s) => {
          store = s
        }}
      />
    </MemoryRouter>,
  )
  return { store }
}

describe('completed-operation notification', () => {
  beforeEach(() => localStorage.clear())

  it('shows a toast with undo after adding an account', async () => {
    const { store } = mountPage()

    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Draft Account' },
    })
    fireEvent.change(screen.getByLabelText('Bank'), {
      target: { value: 'HDFC Bank' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))

    await waitFor(() => expect(store.accounts).toHaveLength(1))
    expect(screen.getByText('Account added')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Undo' }),
    ).toBeInTheDocument()
  })

  it('undo rolls the add back and reopens the form with the draft', async () => {
    const { store } = mountPage()

    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Draft Account' },
    })
    fireEvent.change(screen.getByLabelText('Bank'), {
      target: { value: 'HDFC Bank' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

    await waitFor(() => expect(store.accounts).toHaveLength(0))
    // Back on the same screen with the form reopened and the draft filled.
    const nameInput = screen.getByLabelText(
      'Account name *',
    ) as HTMLInputElement
    expect(nameInput.value).toBe('Draft Account')
    const bankInput = screen.getByLabelText('Bank') as HTMLInputElement
    expect(bankInput.value).toBe('HDFC Bank')
  })

  it('the toast auto-dismisses after the 10-second window', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { store } = mountPage()

      fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
      fireEvent.change(screen.getByLabelText('Account name *'), {
        target: { value: 'Draft Account' },
      })
      act(() => {
        screen.getByRole('button', { name: 'Add account' }).click()
      })
      expect(store.accounts).toHaveLength(1)
      expect(screen.getByText('Account added')).toBeInTheDocument()

      act(() => {
        vi.advanceTimersByTime(10_000)
      })
      await waitFor(() =>
        expect(screen.queryByText('Account added')).not.toBeInTheDocument(),
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('a delete undo and a notice coexist as separate toasts', async () => {
    const { store } = mountPage()

    // Add an account, then delete it: the delete toast appears alongside…
    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Temp Account' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))

    // …and a fresh add notice does not cancel the delete undo record.
    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Another Account' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(2))

    fireEvent.click(
      screen.getByRole('button', { name: 'Delete Temp Account' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(1))

    // Both toasts are on screen: the delete undo and the add notice.
    expect(screen.getByText('Account deleted.')).toBeInTheDocument()
    expect(screen.getByText('Account added')).toBeInTheDocument()
  })
  it('notice undo drops a delete-undo record the restore already reversed', async () => {
    const { store } = mountPage()

    // Seed an account, then add a second one through the UI (notice).
    act(() => {
      store.addAccount({
        name: 'Seed Account',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 0,
      })
    })
    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Draft Account' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(2))

    // Delete the seeded account through the UI (delete undo record set).
    fireEvent.click(screen.getByRole('button', { name: 'Delete Seed Account' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(1))
    expect(screen.getByText('Account deleted.')).toBeInTheDocument()

    // Undo the add notice: the store rolls back to before the add, which
    // re-inserts the deleted account. The stale delete-undo record must be
    // dropped so the account can never be restored a second time.
    const addedToast = screen
      .getByText('Account added')
      .closest('.undo-toast') as HTMLElement
    fireEvent.click(
      within(addedToast).getByRole('button', { name: 'Undo' }),
    )
    await waitFor(() =>
      expect(screen.queryByText('Account deleted.')).not.toBeInTheDocument(),
    )

    // The seeded account is back exactly once; the draft add is gone.
    const seeds = store.accounts.filter((a) => a.name === 'Seed Account')
    expect(seeds).toHaveLength(1)
    expect(store.accounts.map((a) => a.name)).toEqual(['Seed Account'])
  })

  it('notice undo reverts everything committed inside its window', async () => {
    const { store } = mountPage()

    // Add an account through the UI (notice), then commit another change
    // directly through the store before clicking undo.
    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Draft Account' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(1))
    act(() => {
      store.addAccount({
        name: 'Later Account',
        bank: 'Axis Bank',
        currency: 'INR',
        openingBalance: 0,
      })
    })
    await waitFor(() => expect(store.accounts).toHaveLength(2))

    // The snapshot restore rolls the store back to before the noticed add —
    // the accepted window semantics: anything committed inside the window
    // is reverted too.
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(store.accounts).toHaveLength(0))
  })

  it('keeps every notice\u2019s undo for its window: a newer notice does not replace an earlier one', async () => {
    const { store } = mountPage()

    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'First Account' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Second Account' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(2))

    // Both notices are on screen, each with its own Undo.
    const toasts = screen.getAllByText('Account added')
    expect(toasts).toHaveLength(2)

    // Undo the newer notice first: the store rolls back to before the
    // second add, and the earlier notice keeps its own undo.
    const newerToast = toasts[0].closest('.undo-toast') as HTMLElement
    fireEvent.click(
      within(newerToast).getByRole('button', { name: 'Undo' }),
    )
    await waitFor(() => expect(store.accounts).toHaveLength(1))
    expect(store.accounts[0].name).toBe('First Account')

    // The earlier notice is still there and still undoable.
    expect(screen.getByText('Account added')).toBeInTheDocument()
    const olderToast = screen
      .getByText('Account added')
      .closest('.undo-toast') as HTMLElement
    fireEvent.click(
      within(olderToast).getByRole('button', { name: 'Undo' }),
    )
    await waitFor(() => expect(store.accounts).toHaveLength(0))
  })

  it('undo reactivates the originating route and reopens the form with the draft', async () => {
    const { store } = mountRoutes()

    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Draft Account' },
    })
    fireEvent.change(screen.getByLabelText('Bank'), {
      target: { value: 'HDFC Bank' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(1))

    // Leave the originating route inside the undo window.
    fireEvent.click(screen.getByRole('link', { name: 'Reports' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: '+ Add Account' }),
      ).not.toBeInTheDocument(),
    )

    // Undo from the other route: the store rolls back, the originating
    // route is reactivated and its form reopens with the draft.
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(store.accounts).toHaveLength(0))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '+ Add Account' })).toBeInTheDocument(),
    )
    const nameInput = screen.getByLabelText(
      'Account name *',
    ) as HTMLInputElement
    expect(nameInput.value).toBe('Draft Account')
    const bankInput = screen.getByLabelText('Bank') as HTMLInputElement
    expect(bankInput.value).toBe('HDFC Bank')
  })

  it('notice undo drops a delete of the added item made inside the window', async () => {
    const { store } = mountPage()

    // Add an account, then delete that very account inside the window.
    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Draft Account' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Draft Account' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(0))
    expect(screen.getByText('Account deleted.')).toBeInTheDocument()

    // Undoing the add notice rolls the delete back too, so its delete-undo
    // record is dropped: the toast goes away and the account can never be
    // restored a second time.
    const addedToast = screen
      .getByText('Account added')
      .closest('.undo-toast') as HTMLElement
    fireEvent.click(
      within(addedToast).getByRole('button', { name: 'Undo' }),
    )
    await waitFor(() =>
      expect(screen.queryByText('Account deleted.')).not.toBeInTheDocument(),
    )
    expect(store.accounts).toHaveLength(0)
  })

  it('notice undo keeps a delete-undo record for a deletion made before the notice', async () => {
    const { store } = mountPage()

    // Seed an account and delete it first; the add notice comes after.
    act(() => {
      store.addAccount({
        name: 'Seed Account',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 0,
      })
    })
    fireEvent.click(screen.getByRole('button', { name: 'Delete Seed Account' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(0))

    fireEvent.click(screen.getByRole('button', { name: '+ Add Account' }))
    fireEvent.change(screen.getByLabelText('Account name *'), {
      target: { value: 'Draft Account' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }))
    await waitFor(() => expect(store.accounts).toHaveLength(1))

    // Undoing the add notice must not touch the independent delete: its
    // record stays and the seeded account can still be restored.
    const addedToast = screen
      .getByText('Account added')
      .closest('.undo-toast') as HTMLElement
    fireEvent.click(
      within(addedToast).getByRole('button',{ name: 'Undo' }),
    )
    await waitFor(() => expect(store.accounts).toHaveLength(0))
    expect(screen.getByText('Account deleted.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(store.accounts).toHaveLength(1))
    expect(store.accounts[0].name).toBe('Seed Account')
  })
})
