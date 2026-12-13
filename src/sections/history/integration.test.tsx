// Integration tests for the History feature (#26): recording snapshots from
// the Dashboard, the debt/investment history tables at the top of their
// sections, deletion with undo, and persistence.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../../core/useStore'
import { loadStore } from '../../core/storage'
import { HomePage } from '../dashboard/HomePage'
import { InvestmentsPage } from '../investments/InvestmentsPage'
import type { StoreApi } from '../../core/useStore'
import type { ReactNode } from 'react'

const mount = (Page: (s: StoreApi) => ReactNode) => {
  let store!: StoreApi
  const inner = (
    <Provider onReady={(s) => { store = s }} Page={Page} />
  )
  render(<MemoryRouter>{inner}</MemoryRouter>)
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

// A bank account with a salary, a mortgage and a fixed deposit, so the
// captured snapshot has a nonzero net worth, debts and one investment kind.
const seedEverything = (store: StoreApi) => {
  let accountId = ''
  let debtId = ''
  act(() => {
    accountId = store
      .addAccount({
        name: 'Bank Account 2',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 10_000,
      })
      .id
    store.addAction({
      type: 'salary',
      date: '2024-01-01',
      amount: 5_000,
      currency: 'INR',
      accountIdFrom: null,
      accountIdTo: accountId,
      sourceLabel: 'Acme',
      notes: '',
    })
    debtId = store
      .addDebt({
        name: 'Home loan',
        category: 'loan',
        currency: 'INR',
        originalAmount: 2_000,
        startDate: '2024-01-01',
        emiAmount: null,
        notes: '',
      })
      .id
    store.addDebtPayment(debtId, { date: '2024-01-15', amount: 500, notes: '' })
    store.addInvestment({
      type: 'fixed_deposit',
      name: 'FD 1',
      currency: 'INR',
      principal: 3_000,
      fundingAccountId: accountId,
      brokerAccountId: null,
      startDate: '2024-01-10',
      maturityDate: '2029-01-10',
      interestRatePct: null,
      interestPayout: 'on_maturity',
      maturityHandling: 'reinvest_all',
    })
  })
  // Accounts: 10,000 + 5,000 − 3,000 = 12,000; FD: 3,000; debt: 1,500.
  // Net worth = 13,500.
}

describe('history snapshots', () => {
  beforeEach(() => localStorage.clear())

  it('shows an empty state on the dashboard with no snapshots', () => {
    mount((s) => <HomePage store={s} />)
    expect(screen.getByText(/No snapshots yet/)).toBeInTheDocument()
  })

  it('disables the record button until there is something to record', () => {
    const store = mount((s) => <HomePage store={s} />)
    expect(screen.getByRole('button', { name: 'Record snapshot' })).toBeDisabled()
    act(() => {
      store.addAccount({
        name: 'Bank',
        bank: 'HDFC',
        currency: 'INR',
        openingBalance: 1_000,
      })
    })
    expect(
      screen.getByRole('button', { name: 'Record snapshot' }),
    ).toBeEnabled()
  })

  it('records a snapshot capturing net worth, debts and per-kind values', () => {
    const store = mount((s) => <HomePage store={s} />)
    seedEverything(store)

    act(() => {
      store.addSnapshot()
    })

    expect(store.snapshots).toHaveLength(1)
    expect(store.snapshots[0].netWorth).toBe(13_500)
    expect(store.snapshots[0].debts).toBe(1_500)
    expect(store.snapshots[0].investments).toEqual({ fixed_deposit: 3_000 })

    // The dashboard shows the recorded snapshot.
    const history = screen.getByLabelText('History')
    expect(history).toHaveTextContent('₹13,500.00')
    expect(history).toHaveTextContent('₹1,500.00')
  })

  it('shows the change since the previous snapshot', () => {
    const store = mount((s) => <HomePage store={s} />)
    seedEverything(store)
    act(() => {
      store.addSnapshot()
    })
    act(() => {
      store.addAction({
        type: 'salary',
        date: '2024-02-01',
        amount: 1_000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: store.accounts[0].id,
        sourceLabel: 'Acme',
        notes: '',
      })
      store.addSnapshot()
    })

    expect(store.snapshots).toHaveLength(2)
    // Newest row first; the older snapshot has no change, the newer shows it.
    const history = screen.getByLabelText('History')
    expect(history).toHaveTextContent('▲ ₹1,000.00')
    expect(history).toHaveTextContent('—')
  })

  it('deletes a snapshot and undoes the deletion', async () => {
    const store = mount((s) => <HomePage store={s} />)
    seedEverything(store)
    act(() => {
      store.addSnapshot()
    })
    expect(store.snapshots).toHaveLength(1)

    const deleteButton = screen.getByRole('button', {
      name: /Delete snapshot/,
    })
    act(() => {
      deleteButton.click()
    })
    expect(store.snapshots).toHaveLength(0)
    expect(store.lastDeleted?.kind).toBe('snapshot')

    act(() => {
      store.undoDelete()
    })
    expect(store.snapshots).toHaveLength(1)
  })

  it('shows the debt history at the top of the Debts section of the Investments page', () => {
    const store = mount((s) => <InvestmentsPage store={s} />)
    seedEverything(store)
    act(() => {
      store.addSnapshot()
    })

    expect(screen.getByLabelText('Debt history')).toBeInTheDocument()
    expect(screen.getByLabelText('Debt history')).toHaveTextContent(
      '₹1,500.00',
    )
  })

  it('shows the per-kind investment history at the top of the Investments page', () => {
    const store = mount((s) => <InvestmentsPage store={s} />)
    seedEverything(store)
    act(() => {
      store.addSnapshot()
    })

    const history = screen.getByLabelText('Investment history')
    expect(history).toBeInTheDocument()
    expect(history).toHaveTextContent('Fixed deposit')
    expect(history).toHaveTextContent('₹3,000.00')
  })

  it('hides the section history tables when no snapshot exists', () => {
    mount((s) => <InvestmentsPage store={s} />)
    expect(screen.queryByLabelText('Debt history')).not.toBeInTheDocument()
    expect(
      screen.queryByLabelText('Investment history'),
    ).not.toBeInTheDocument()
  })

  it('persists snapshots across reloads', () => {
    const store = mount((s) => <HomePage store={s} />)
    seedEverything(store)
    act(() => {
      store.addSnapshot()
    })

    const raw = localStorage.getItem('money-history.v1')
    expect(raw).toContain('snapshots')
    expect(raw).toContain('fixed_deposit')

    const reloaded = mount((s) => <HomePage store={s} />)
    expect(reloaded.snapshots).toHaveLength(1)
    expect(reloaded.snapshots[0].netWorth).toBe(13_500)
  })

  it('drops malformed persisted snapshots instead of crashing', () => {
    const store = mount((s) => <HomePage store={s} />)
    seedEverything(store)
    act(() => {
      store.addSnapshot()
    })

    // Hand-edit the persisted store: one well-formed snapshot plus one
    // truncated record missing its investments object.
    const raw = JSON.parse(localStorage.getItem('money-history.v1') ?? '{}')
    raw.snapshots.push({ id: 'broken', date: '2024-01-01', netWorth: 1 })
    localStorage.setItem(
      'money-history.v1',
      JSON.stringify(raw),
    )

    const reloaded = loadStore()
    expect(reloaded.snapshots).toHaveLength(1)
    expect(reloaded.snapshots[0].id).toBe(store.snapshots[0].id)
  })
})