// Unit tests for the core summary totals used by the Dashboard/Investments
// tiles.
import { describe, it, expect } from 'vitest'
import { summaryTotals } from './netWorth'
import type { Account } from '../sections/accounts/types'

const bank = (id: string, openingBalance: number): Account => ({
  id,
  name: id,
  bank: 'Test Bank',
  accountType: 'savings',
  currency: 'INR',
  openingBalance,
})

const card = (id: string, openingBalance: number): Account => ({
  ...bank(id, openingBalance),
  accountType: 'credit_card',
})

describe('summaryTotals', () => {
  it('splits liquid cash, investments and debts across account kinds', () => {
    const accounts = [bank('a1', 10_000), card('c1', -4_000)]
    const totals = summaryTotals({
      accounts,
      actions: [],
      investments: [],
      debts: [],
    })
    expect(totals.liquidCash).toBe(10_000)
    expect(totals.totalInvestments).toBe(0)
    // An unpaid card bill counts as a debt, not as negative assets.
    expect(totals.totalDebts).toBe(4_000)
    // Identity: totalAssets − totalDebts = net worth.
    expect(totals.totalAssets - totals.totalDebts).toBe(6_000)
  })

  it('never lets a positive card balance inflate total debts', () => {
    const accounts = [bank('a1', 5_000), card('c1', 2_000)]
    const totals = summaryTotals({
      accounts,
      actions: [],
      investments: [],
      debts: [],
    })
    expect(totals.totalDebts).toBe(0)
    expect(totals.totalAssets).toBe(7_000)
  })
})