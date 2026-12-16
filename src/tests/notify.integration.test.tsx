// Integration tests for the completed-operation notification toast: every
// add/record/save shows a toast with a 10-second undo window; undoing an
// add rolls the store back and reopens the form with the draft still filled
// in; the toast auto-dismisses after the window.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../core/useStore'
import { AccountsPage } from '../sections/accounts/AccountsPage'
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
})
