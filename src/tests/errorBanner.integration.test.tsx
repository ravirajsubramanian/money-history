// Issue #62: a refused store operation (e.g. deleting a mutual fund a SIP
// still invests in) must be visible, not silent. The app-level error banner
// in Layout renders store.error on every page, dismisses on its own button
// and clears on the next successful commit.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, Route, Routes, Link } from 'react-router-dom'
import { useStore } from '../core/useStore'
import { Layout } from '../ui/Layout'
import { InvestmentsPage } from '../sections/investments/InvestmentsPage'
import { EXTERNAL_TARGET } from '../sections/cash-flow/logic'
import type { StoreApi } from '../core/useStore'

const mount = (onReady: (s: StoreApi) => void) => {
  const App = () => {
    const store = useStore()
    onReady(store)
    return (
      <Routes>
        <Route element={<Layout store={store} />}>
          <Route
            path="/"
            element={
              <>
                <Link to="/plain">Plain page</Link>
                <InvestmentsPage store={store} />
              </>
            }
          />
          <Route
            path="/plain"
            element={
              <>
                <Link to="/">Back to investments</Link>
                <p>Plain page</p>
              </>
            }
          />
        </Route>
      </Routes>
    )
  }
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )
}

// Seed a store with a bank account and a mutual fund a SIP template
// invests in — deleting the fund is therefore refused.
const seedRefusedDelete = (store: StoreApi) => {
  act(() => {
    store.addAccount({
      name: 'HDFC Savings',
      bank: 'HDFC',
      currency: 'INR',
      openingBalance: 20000,
    })
    store.addSecurity({
      type: 'mutual_fund',
      name: 'Nifty 50 Index Fund',
      currency: 'INR',
    })
  })
  const account = store.accounts.find((a) => a.accountType === 'savings')!
  const fund = store.investments.find((i) => i.type === 'mutual_fund')!
  act(() => {
    store.createTemplate({
      type: 'sip',
      dayOfMonth: 1,
      amount: 5000,
      currency: 'INR',
      accountIdFrom: account.id,
      accountIdTo: EXTERNAL_TARGET,
      sourceLabel: '',
      investmentId: fund.id,
      notes: '',
    })
  })
}

describe('app-level error banner', () => {
  beforeEach(() => localStorage.clear())

  it('shows the refusal when deleting a fund a SIP invests in', () => {
    let store!: StoreApi
    mount((s) => {
      store = s
    })
    seedRefusedDelete(store)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: 'Delete Nifty 50 Index Fund' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))

    // The refusal is visible instead of silent.
    expect(screen.getByRole('alert')).toHaveTextContent(
      /A SIP still invests in this holding/,
    )
    // The fund stays.
    expect(store.investments).toHaveLength(1)
  })

  it('dismisses on its button, clears on the next commit and outlives navigation', () => {
    let store!: StoreApi
    mount((s) => {
      store = s
    })
    seedRefusedDelete(store)

    fireEvent.click(
      screen.getByRole('button', { name: 'Delete Nifty 50 Index Fund' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss error' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    // The banner is app-level: a refused operation stays explained even
    // after navigating to another route.
    fireEvent.click(
      screen.getByRole('button', { name: 'Delete Nifty 50 Index Fund' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    fireEvent.click(screen.getByRole('link', { name: 'Plain page' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      /A SIP still invests in this holding/,
    )
    fireEvent.click(screen.getByRole('link', { name: 'Back to investments' }))

    // Refuse again, then any successful operation clears the banner.
    fireEvent.click(
      screen.getByRole('button', { name: 'Delete Nifty 50 Index Fund' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete investment' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    act(() => {
      store.addAccount({
        name: 'ICICI Savings',
        bank: 'ICICI',
        currency: 'INR',
        openingBalance: 1000,
      })
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})