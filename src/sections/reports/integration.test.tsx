// Integration tests for the Reports page: the FY selector with the right
// options, totals matching seeded fixtures, table row counts equal to the FY
// months, and the empty state.
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { useStore } from '../../core/useStore'
import type { StoreApi } from '../../core/useStore'
import type { ReactNode } from 'react'
import { ReportsPage } from './ReportsPage'

const mount = (Page: (s: StoreApi) => ReactNode) => {
  let store!: StoreApi
  const inner = (
    <Provider onReady={(s) => { store = s }} Page={Page} />
  )
  render(inner)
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

// Seed an account plus a few actions spread across FY 2025-2026.
const seed = (store: StoreApi) => {
  let bankId = ''
  act(() => {
    bankId = store.addAccount({
      name: 'Bank Account 2',
      bank: 'HDFC Bank',
      currency: 'INR',
      openingBalance: 10_000,
    }).id
  })
  act(() => {
    store.addAction({
      type: 'salary',
      date: '2025-04-01',
      amount: 100_000,
      currency: 'INR',
      accountIdFrom: null,
      accountIdTo: bankId,
      sourceLabel: 'Acme',
      notes: '',
    })
    store.addAction({
      type: 'payment',
      date: '2025-05-05',
      amount: 15_000,
      currency: 'INR',
      accountIdFrom: bankId,
      accountIdTo: '',
      sourceLabel: 'Rent',
      payee: 'Landlord',
      notes: '',
    })
  })
  return bankId
}

describe('ReportsPage', () => {
  beforeEach(() => {
    localStorage.clear()
    // Pin "now" so the default FY is deterministic.
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2025-06-15T00:00:00'))
  })
  afterEach(() => vi.useRealTimers())

  it('renders the FY selector with the derived options', () => {
    const store = mount((s) => <ReportsPage store={s} />)
    seed(store)
    const select = screen.getByLabelText('Financial year') as HTMLSelectElement
    expect([...select.options].map((o) => o.value)).toEqual(['2025-2026'])
    expect(select.value).toBe('2025-2026')
  })

  it('shows FY totals matching the seeded fixtures', () => {
    const store = mount((s) => <ReportsPage store={s} />)
    seed(store)
    // 'Income' appears in the summary strip and the table header.
    expect(screen.getAllByText('Income').length).toBeGreaterThanOrEqual(2)
    // 100,000 salary in the FY; formatted with the en-IN locale.
    const values = screen.getAllByText(/1,00,000/)
    expect(values.length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText(/15,000/).length).toBeGreaterThanOrEqual(1)
  })

  it('renders one table row per FY month', () => {
    const store = mount((s) => <ReportsPage store={s} />)
    seed(store)
    const rows = document.querySelectorAll('.reports-table tbody tr')
    expect(rows).toHaveLength(12)
  })

  it('shows the tip when there is no data at all', () => {
    mount((s) => <ReportsPage store={s} />)
    // The empty FY still renders the table, plus the dismissible tip.
    expect(screen.getByText(/No records yet/)).toBeInTheDocument()
  })

  it('navigates between FYs with the picker arrows and disables the edges', () => {
    const store = mount((s) => <ReportsPage store={s} />)
    const bankId = seed(store)
    act(() => {
      // One action in the previous FY so two FYs are selectable.
      store.addAction({
        type: 'salary',
        date: '2024-05-01',
        amount: 80_000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: bankId,
        sourceLabel: 'Acme',
        notes: '',
      })
    })
    const select = screen.getByLabelText('Financial year') as HTMLSelectElement
    expect([...select.options].map((o) => o.value)).toEqual([
      '2025-2026',
      '2024-2025',
    ])
    // Newest FY is selected: next is disabled, previous is not.
    expect(
      screen.getByLabelText('Next financial year')
    ).toBeDisabled()
    expect(
      screen.getByLabelText('Previous financial year')
    ).not.toBeDisabled()

    fireEvent.click(screen.getByLabelText('Previous financial year'))
    expect(select.value).toBe('2024-2025')
    // Now the oldest FY is selected: previous is disabled, next is not.
    expect(
      screen.getByLabelText('Previous financial year')
    ).toBeDisabled()
    fireEvent.click(screen.getByLabelText('Next financial year'))
    expect(select.value).toBe('2025-2026')
  })

  it('reaches FYs across gaps with the picker arrows', () => {
    const store = mount((s) => <ReportsPage store={s} />)
    const bankId = seed(store)
    act(() => {
      // An action two FYs back leaves a gap: the older FY must still be
      // reachable via the arrows.
      store.addAction({
        type: 'salary',
        date: '2022-05-01',
        amount: 60_000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: bankId,
        sourceLabel: 'Acme',
        notes: '',
      })
    })
    const select = screen.getByLabelText('Financial year') as HTMLSelectElement
    expect([...select.options].map((o) => o.value)).toEqual([
      '2025-2026',
      '2022-2023',
    ])
    fireEvent.click(screen.getByLabelText('Previous financial year'))
    expect(select.value).toBe('2022-2023')
    fireEvent.click(screen.getByLabelText('Next financial year'))
    expect(select.value).toBe('2025-2026')
  })

  it('explains the bucket convention under the outflow chart', () => {
    const store = mount((s) => <ReportsPage store={s} />)
    seed(store)
    expect(screen.getByText(/appear in two buckets/)).toBeInTheDocument()
  })
})