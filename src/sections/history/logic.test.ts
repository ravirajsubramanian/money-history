// Unit tests for the History section: snapshot capture (net worth, summed
// debt balance, per-investment-kind values), ordering, removal and undo
// restore.
import { describe, it, expect } from 'vitest'
import {
  captureSnapshot,
  snapshotsNewestFirst,
  removeSnapshot,
  restoreSnapshot,
  snapshotInvestmentTypes,
  snapshotHasForeignInvestments,
} from './logic'
import { createEmptyStore } from '../../core/storage'
import { addAccount } from '../accounts/logic'
import { addAction } from '../cash-flow/logic'
import { addDebt, addDebtPayment } from '../debts/logic'
import { addInvestment } from '../investments/fixed-deposit/logic'
import { INVESTMENT_TYPE_ORDER } from '../../shared/labels'
import type { HistorySnapshot } from './types'

const snap = (over: Partial<HistorySnapshot> = {}): HistorySnapshot => ({
  id: 's1',
  date: '2024-01-31',
  netWorth: 100,
  debts: 50,
  investments: {},
  ...over,
})

describe('captureSnapshot', () => {
  it('captures net worth, the summed debt balance and per-kind values', () => {
    let store = createEmptyStore()
    const account = addAccount(store, {
      name: 'Bank',
      bank: 'HDFC',
      currency: 'INR',
      openingBalance: 10_000,
    })
    store = { ...store, accounts: [account] }
    store = {
      ...store,
      actions: [
        addAction(store, {
          type: 'salary',
          date: '2024-01-01',
          amount: 5_000,
          currency: 'INR',
          accountIdFrom: null,
          accountIdTo: account.id,
          sourceLabel: 'Acme',
          notes: '',
        }),
      ],
    }
    const debt = addDebt(store, {
      name: 'Home loan',
      category: 'loan',
      currency: 'INR',
      originalAmount: 2_000,
      startDate: '2024-01-01',
      emiAmount: null,
      notes: '',
    })
    store = { ...store, debts: [debt] }
    store = {
      ...store,
      debts: [
        {
          ...debt,
          payments: [
            addDebtPayment(store, debt.id, {
              date: '2024-01-15',
              amount: 500,
              notes: '',
            }),
          ],
        },
      ],
    }
    const fd = addInvestment(store, {
      type: 'fixed_deposit',
      name: 'FD 1',
      currency: 'INR',
      principal: 3_000,
      fundingAccountId: account.id,
      brokerAccountId: null,
      startDate: '2024-01-10',
      maturityDate: '2029-01-10',
      interestRatePct: null,
      interestPayout: 'on_maturity',
      maturityHandling: 'reinvest_all',
    })
    store = { ...store, investments: [fd] }

    const snapshot = captureSnapshot(store, '2024-01-31')

    // Accounts: 10,000 + 5,000 salary − 3,000 FD funding = 12,000;
    // investment: 3,000 FD; debt: 2,000 − 500 = 1,500.
    // Net worth = 12,000 + 3,000 − 1,500 = 13,500.
    expect(snapshot.date).toBe('2024-01-31')
    expect(snapshot.netWorth).toBe(13_500)
    expect(snapshot.debts).toBe(1_500)
    expect(snapshot.investments).toEqual({ fixed_deposit: 3_000 })
    expect(typeof snapshot.id).toBe('string')
    expect(snapshot.id.length).toBeGreaterThan(0)
  })

  it('sums the value of several holdings of the same kind', () => {
    let store = createEmptyStore()
    const account = addAccount(store, {
      name: 'Bank',
      bank: '',
      currency: 'INR',
      openingBalance: 10_000,
    })
    store = { ...store, accounts: [account] }
    const fdPayload = {
      type: 'fixed_deposit' as const,
      currency: 'INR',
      fundingAccountId: account.id,
      brokerAccountId: null,
      startDate: '2024-01-10',
      maturityDate: '2029-01-10',
      interestRatePct: null,
      interestPayout: 'on_maturity' as const,
      maturityHandling: 'reinvest_all' as const,
    }
    const fd1 = addInvestment(store, { ...fdPayload, name: 'FD 1', principal: 2_000 })
    const fd2 = addInvestment(store, { ...fdPayload, name: 'FD 2', principal: 3_000 })
    store = { ...store, investments: [fd1, fd2] }

    const snapshot = captureSnapshot(store)
    expect(snapshot.investments).toEqual({ fixed_deposit: 5_000 })
  })

  it('captures an empty store as zeros with no kinds', () => {
    const snapshot = captureSnapshot(createEmptyStore(), '2024-02-01')
    expect(snapshot).toMatchObject({
      date: '2024-02-01',
      netWorth: 0,
      debts: 0,
      investments: {},
    })
  })
})

describe('snapshotsNewestFirst', () => {
  it('orders by date descending and does not mutate the input', () => {
    const a = snap({ id: 'a', date: '2024-01-31' })
    const b = snap({ id: 'b', date: '2024-03-31' })
    const c = snap({ id: 'c', date: '2024-02-28' })
    const input = [a, b, c]
    expect(snapshotsNewestFirst(input).map((s) => s.id)).toEqual(['b', 'c', 'a'])
    expect(input.map((s) => s.id)).toEqual(['a', 'b', 'c'])
  })

  it('orders same-day snapshots by insertion order, latest recorded first', () => {
    const a = snap({ id: 'a' })
    const b = snap({ id: 'b' })
    expect(snapshotsNewestFirst([a, b]).map((s) => s.id)).toEqual(['b', 'a'])
  })
})

describe('removeSnapshot', () => {
  it('removes only the matching snapshot', () => {
    const a = snap({ id: 'a' })
    const b = snap({ id: 'b' })
    expect(removeSnapshot([a, b], 'a')).toEqual([b])
  })
})

describe('restoreSnapshot', () => {
  it('re-inserts at the original slot', () => {
    const a = snap({ id: 'a' })
    const b = snap({ id: 'b' })
    expect(restoreSnapshot([b], a, 0)).toEqual([a, b])
  })

  it('appends when the index is missing or out of range', () => {
    const a = snap({ id: 'a' })
    const b = snap({ id: 'b' })
    expect(restoreSnapshot([b], a)).toEqual([b, a])
    expect(restoreSnapshot([b], a, 99)).toEqual([b, a])
  })
})

describe('snapshotHasForeignInvestments', () => {
  it('is true only for snapshots recording an RSU or foreign holding', () => {
    expect(snapshotHasForeignInvestments(snap({ investments: { rsu: 1 } }))).toBe(true)
    expect(
      snapshotHasForeignInvestments(
        snap({ investments: { foreign_investment: 1 } }),
      ),
    ).toBe(true)
    expect(
      snapshotHasForeignInvestments(
        snap({ investments: { fixed_deposit: 1 } }),
      ),
    ).toBe(false)
    expect(snapshotHasForeignInvestments(snap())).toBe(false)
  })
})

describe('snapshotInvestmentTypes', () => {
  it('lists only kinds present in at least one snapshot, in declaration order', () => {
    const withGold = snap({ id: 'a', investments: { gold: 100 } })
    const withFd = snap({ id: 'b', investments: { fixed_deposit: 200 } })
    expect(
      snapshotInvestmentTypes([withGold, withFd], INVESTMENT_TYPE_ORDER),
    ).toEqual(['fixed_deposit', 'gold'])
  })

  it('returns an empty list when no snapshot has investments', () => {
    expect(
      snapshotInvestmentTypes([snap()], INVESTMENT_TYPE_ORDER),
    ).toEqual([])
  })
})