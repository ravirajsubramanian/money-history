// Integration tests for the redesigned homepage (issue #25): the heads-up
// alerts panel and the asset-allocation breakdown, rendered through the real
// store and the real HomePage.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, act } from '@testing-library/react'
import { useStore } from '../../core/useStore'
import { HomePage } from './HomePage'
import { isoAfterDays } from './logic'
import { todayISO } from '../../shared/format'
import type { StoreApi } from '../../core/useStore'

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

const seedBank = (store: StoreApi, openingBalance = 100000) => {
  let id = ''
  act(() => {
    id = store
      .addAccount({
        name: 'HDFC Savings',
        bank: 'HDFC',
        currency: 'INR',
        openingBalance,
      })
      .id
  })
  return id
}

const addSoonMaturingFd = (store: StoreApi, accountId: string) => {
  act(() => {
    store.addInvestment({
      type: 'fixed_deposit',
      name: 'Emergency FD',
      currency: 'INR',
      principal: 300000,
      fundingAccountId: accountId,
      brokerAccountId: null,
      startDate: isoAfterDays(todayISO(), -30),
      maturityDate: isoAfterDays(todayISO(), 10),
      interestRatePct: null,
      interestPayout: 'on_maturity',
      maturityHandling: 'credit_to_savings',
    })
  })
}

describe('homepage heads-up alerts', () => {
  beforeEach(() => localStorage.clear())

  it('alerts on an FD maturing within the window', () => {
    const store = mount()
    const accountId = seedBank(store)
    addSoonMaturingFd(store, accountId)

    expect(document.body).toHaveTextContent('Heads up')
    expect(document.body).toHaveTextContent('Emergency FD')
    expect(document.body).toHaveTextContent(/Matures/)
    expect(document.body).toHaveTextContent('₹3,00,000.00')
  })

  it('stays quiet when nothing matures soon', () => {
    const store = mount()
    const accountId = seedBank(store)
    act(() => {
      store.addInvestment({
        type: 'fixed_deposit',
        name: 'Far-off FD',
        currency: 'INR',
        principal: 300000,
        fundingAccountId: accountId,
        brokerAccountId: null,
        startDate: todayISO(),
        maturityDate: isoAfterDays(todayISO(), 730),
        interestRatePct: null,
        interestPayout: 'on_maturity',
        maturityHandling: 'credit_to_savings',
      })
    })
    expect(document.body).not.toHaveTextContent('Heads up')
  })
})

describe('homepage asset allocation', () => {
  beforeEach(() => localStorage.clear())

  it('breaks holdings into categories with amounts and percentages', () => {
    const store = mount()
    // Opening ₹4,00,000 − the ₹3,00,000 FD funding leaves ₹1,00,000 cash,
    // so the split is cash 25% / FD 75%.
    const accountId = seedBank(store, 400000)
    addSoonMaturingFd(store, accountId)

    expect(document.body).toHaveTextContent('Asset allocation')
    expect(document.body).toHaveTextContent('Fixed deposits')
    expect(document.body).toHaveTextContent('Cash')
    expect(document.body).toHaveTextContent('₹3,00,000.00')
    expect(document.body).toHaveTextContent('75%')
    expect(document.body).toHaveTextContent('25%')
  })

  it('renders nothing when there are no holdings yet', () => {
    mount()
    expect(document.body).not.toHaveTextContent('Asset allocation')
  })
})