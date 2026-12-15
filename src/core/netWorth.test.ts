// Unit tests for the core summary totals used by the Dashboard/Investments
// tiles. Totals are grouped by currency so mixed-currency data is never
// combined.
import { describe, it, expect } from 'vitest'
import { summaryTotals } from './netWorth'
import type { Account } from '../sections/accounts/types'

const bank = (id: string, openingBalance: number, currency = 'INR'): Account => ({
  id,
  name: id,
  bank: 'Test Bank',
  accountType: 'savings',
  currency,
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
    expect(totals.liquidCash).toEqual([['INR', 10_000]])
    expect(totals.totalInvestments).toEqual([])
    // An unpaid card bill counts as a debt, not as negative assets.
    expect(totals.totalDebts).toEqual([['INR', 4_000]])
    // Identity: totalAssets − totalDebts = net worth, per currency.
    const assets = totals.totalAssets.reduce((s, [, amt]) => s + amt, 0)
    const debts = totals.totalDebts.reduce((s, [, amt]) => s + amt, 0)
    expect(assets - debts).toBe(6_000)
  })

  it('never lets a positive card balance inflate total debts', () => {
    const accounts = [bank('a1', 5_000), card('c1', 2_000)]
    const totals = summaryTotals({
      accounts,
      actions: [],
      investments: [],
      debts: [],
    })
    expect(totals.totalDebts).toEqual([])
    expect(totals.totalAssets).toEqual([['INR', 7_000]])
  })

  it('groups totals by currency instead of combining them', () => {
    const accounts = [bank('a1', 10_000), bank('us', 500, 'USD')]
    const totals = summaryTotals({
      accounts,
      actions: [],
      investments: [],
      debts: [],
    })
    expect(totals.liquidCash).toEqual([
      ['INR', 10_000],
      ['USD', 500],
    ])
    expect(totals.totalAssets).toEqual(totals.liquidCash)
  })
})