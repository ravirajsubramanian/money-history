import { describe, it, expect } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from './useStore'
import { HomePage } from './pages/HomePage'
import { CashFlowPage } from './pages/CashFlowPage'
import { AccountsPage } from './pages/AccountsPage'
import type { StoreApi } from './useStore'
import type { Action } from './types'
import type { ReactNode } from 'react'

// Wraps the store hook in a component so it can run during render, and exposes
// the store instance to the test via onReady.
const mount = (
  Page: (s: StoreApi) => ReactNode,
  { router = false }: { router?: boolean } = {},
) => {
  let store!: StoreApi
  const inner = <Provider onReady={(s) => { store = s }} Page={Page} />
  render(router ? <MemoryRouter>{inner}</MemoryRouter> : inner)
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
  return <div>{Page(store)}</div>
}

describe('useStore + account add / delete', () => {
  beforeEach(() => localStorage.clear())

  it('addAccount mutates state and net worth; removeAction clears it', () => {
    const store = mount(() => null)

    act(() => {
      store.addAccount({
        name: 'HDFC',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 1000,
      })
    })
    expect(store.accounts).toHaveLength(1)
    expect(store.netWorth).toBe(1000)

    let secondId!: string
    let action!: Action
    act(() => {
      const acc = store.addAccount({
        name: 'Paypal',
        bank: 'Paypal',
        currency: 'INR',
        openingBalance: 0,
      })
      secondId = acc.id
      action = store.addAction({
        type: 'salary',
        date: '2024-01-01',
        amount: 500,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: secondId,
        sourceLabel: 'Acme',
        notes: '',
      })
    })
    expect(store.netWorth).toBe(1500)

    act(() => {
      store.removeAction(action.id)
    })
    expect(store.netWorth).toBe(1000)

    act(() => {
      store.removeAccount(secondId)
    })
    expect(store.accounts).toHaveLength(1)
    expect(store.netWorth).toBe(1000)
  })
})

describe('useStore with pages', () => {
  beforeEach(() => localStorage.clear())

  it('removeAction can be undone via undoDelete', () => {
    const store = mount(() => null)

    act(() => {
      const acc = store.addAccount({
        name: 'HDFC',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 0,
      })
      store.addAction({
        type: 'salary',
        date: '2024-01-05',
        amount: 3000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: acc.id,
        sourceLabel: 'Acme',
        notes: '',
      })
    })
    expect(store.netWorth).toBe(3000)

    act(() => {
      store.removeAction(store.actions[0].id)
    })
    expect(store.netWorth).toBe(0)
    expect(store.lastDeleted).not.toBeNull()
    expect(store.lastDeleted?.kind).toBe('action')

    act(() => {
      store.undoDelete()
    })
    expect(store.netWorth).toBe(3000)
    expect(store.lastDeleted).toBeNull()
  })

  it('updateAction changes an existing action in place', () => {
    const store = mount(() => null)

    let actionId!: string
    act(() => {
      const acc = store.addAccount({
        name: 'HDFC',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 0,
      })
      const action = store.addAction({
        type: 'salary',
        date: '2024-01-05',
        amount: 3000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: acc.id,
        sourceLabel: 'Acme',
        notes: '',
      })
      actionId = action.id
    })

    act(() => {
      store.updateAction(actionId, {
        type: 'salary',
        date: '2024-01-06',
        amount: 3500,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: store.accounts[0].id,
        sourceLabel: 'Acme',
        notes: 'corrected',
      })
    })

    expect(store.actions).toHaveLength(1)
    expect(store.actions[0].id).toBe(actionId)
    expect(store.actions[0].amount).toBe(3500)
    expect(store.netWorth).toBe(3500)
  })

  it('HomePage shows empty state, then the added account + balance', () => {
    const store = mount((s) => <HomePage store={s} />)

    expect(
      screen.getByText(
        'No accounts yet. Add your first savings bank account to start tracking net worth.',
      ),
    ).toBeInTheDocument()

    act(() => {
      store.addAccount({
        name: 'HDFC Savings',
        bank: 'HDFC',
        currency: 'INR',
        openingBalance: 2500,
      })
    })

    expect(screen.getByText('HDFC Savings')).toBeInTheDocument()
    expect(document.querySelector('.account-item-balance')?.textContent).toBe(
      '₹2,500.00',
    )
  })

  it('CashFlowPage records a salary action and deletes it', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })

    // No accounts yet: the page shows the "add an account first" state.
    expect(screen.getByText(/No accounts yet/)).toBeInTheDocument()

    act(() => {
      const acc = store.addAccount({
        name: 'HDFC Savings',
        bank: 'HDFC',
        currency: 'INR',
        openingBalance: 0,
      })
      store.addAction({
        type: 'salary',
        date: '2024-01-05',
        amount: 3000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: acc.id,
        sourceLabel: 'Acme Corp',
        notes: 'January',
      })
    })

    await waitFor(() => {
      expect(screen.getByText('Acme Corp')).toBeInTheDocument()
      expect(screen.getByText('+₹3,000.00')).toBeInTheDocument()
    })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Delete Acme Corp/i }))
    })

    await waitFor(() => {
      expect(
        screen.queryByText(
          'No actions recorded yet. Record your first salary income or a transfer.',
        ),
      ).toBeInTheDocument()
    })
  })

  it('AccountsPage blocks delete of an account with a linked action', () => {
    const store = mount((s) => <AccountsPage store={s} />, { router: true })

    const acc = store.addAccount({
      name: 'HDFC Savings',
      bank: 'HDFC',
      currency: 'INR',
      openingBalance: 0,
    })
    act(() => {
      store.addAction({
        type: 'salary',
        date: '2024-01-05',
        amount: 3000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: acc.id,
        sourceLabel: 'Acme',
        notes: '',
      })
    })

    expect(
      screen.getByText('Linked — cannot delete'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: `Delete ${acc.name}` }),
    ).not.toBeInTheDocument()
  })
})

describe('localStorage persistence', () => {
  it('writes to storage on add and a fresh hook reloads it', () => {
    const store = mount((s) => <AccountsPage store={s} />, { router: true })

    act(() => {
      store.addAccount({
        name: 'Reload Test',
        bank: 'Bank',
        currency: 'INR',
        openingBalance: 1234,
      })
    })

    const raw = localStorage.getItem('money-history.v1')
    expect(raw).not.toBeNull()
    expect(raw).toContain('Reload Test')

    // A brand-new component tree (fresh hook call) must reflect persisted state.
    const reloaded = mount((s) => <AccountsPage store={s} />, { router: true })
    expect(reloaded.accounts).toHaveLength(1)
    expect(reloaded.accounts[0].name).toBe('Reload Test')
    expect(reloaded.accounts[0].openingBalance).toBe(1234)
  })

  it('keeps a recoverable copy when the saved JSON is corrupt', () => {
    // Without this, the empty store written back on first render would
    // destroy the user's only record.
    const corrupt = '{"accounts": [{"name": "HDFC"' // truncated mid-record
    localStorage.setItem('money-history.v1', corrupt)
    mount((s) => <AccountsPage store={s} />, { router: true })
    expect(localStorage.getItem('money-history.v1.corrupt')).toBe(corrupt)
  })
})
