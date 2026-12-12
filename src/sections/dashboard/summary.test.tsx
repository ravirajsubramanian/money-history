// Tests for the dashboard month strip: summary totals grouped by record
// currency, matching the Cash Flow page's per-currency subtotals.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, act } from '@testing-library/react'
import  { useStore } from '../../core/useStore'
import  { HomePage } from '../../sections/dashboard/HomePage'
import type { StoreApi } from '../../core/useStore'
import  { todayISO } from '../../shared/format'

const mount = () => {
  let store!: StoreApi
  const Inner = () => {
    const s = useStore()
    store = s
    return <HomePage store={s} />
  }
  render(<Inner />)
  return store
}

const seedBank = (store: StoreApi) => {
  let bankId = ''
  act(() => {
    bankId = store.addAccount({
      name: 'Bank Account 2',
      bank: 'HDFC Bank',
      currency: 'INR',
      openingBalance: 10_000,
    }).id
  })
  return bankId
}

const addSalary = (
  store: StoreApi,
  accountId: string,
  amount: number,
  currency: string,
) => {
  act(() => {
    store.addAction({
      type: 'salary',
      date: todayISO(),
      amount,
      currency,
      accountIdFrom: null,
      accountIdTo: accountId,
      sourceLabel: 'Acme',
      notes: '',
    })
  })
}

describe('dashboard month strip', () => {
  beforeEach(() => localStorage.clear())

  it('groups income by currency, each formatted in its own currency', () => {
    const store = mount()
    const bankId = seedBank(store)
    addSalary(store, bankId, 100_000, 'INR')
    addSalary(store, bankId, 500, 'USD')

    // INR-only rendering would have shown a single mixed total; each currency
    // now gets its own segment with its own currency symbol.
    expect(document.body.textContent).toContain('₹1,00,000.00 income')
    expect(document.body.textContent).toContain('$500.00 income')
  })

  it('preserves the single-total rendering for INR-only data', () => {
    const store = mount()
    const bankId = seedBank(store)
    addSalary(store, bankId, 100_000, 'INR')

    const text = document.body.textContent ?? ''
    expect(text).toContain('₹1,00,000.00 income')
    // No stray second currency segment for income.
    expect(text.match(/income/g)).toHaveLength(1)
  })
})