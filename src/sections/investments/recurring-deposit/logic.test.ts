// Unit tests for the recurring-deposit investment type.
//
// Model: like an FD — funded from a savings bank account, with the same
// interest/maturity properties — but the principal is paid in monthly
// instalments. Each deposit is recorded explicitly (like a bond
// transaction), so the account balance drops and net worth grows only as
// deposits are actually recorded, never on schedule assumptions. The
// maturity date is derived from the start date plus the term in months.
import { describe, it, expect } from 'vitest'
import {
  accountBalance,
  accountBalanceAsOf,
} from '../../../sections/accounts/logic'
import {
  addRecurringDeposit,
  recordRDDeposit,
  removeRDDeposit,
  restoreRDDeposit,
  updateRecurringDeposit,
  validateAddRecurringDeposit,
  validateRDDeposit,
} from '../../../sections/investments/recurring-deposit/logic'
import {
  createEmptyStore,
} from '../../../core/storage'
import {
  hasLinkedRecords,
} from '../../../core/links'
import {
  investmentStartDate,
  investmentValue,
  investmentValueAsOf,
} from '../../../sections/investments/valuation'
import {
  netWorth,
  netWorthAsOf,
} from '../../../core/netWorth'
import {
  removeInvestment,
  restoreInvestment,
} from '../../../sections/investments/logic'
import {
  ValidationError,
} from '../../../shared/errors'
import type {
  Account,
} from '../../../sections/accounts/types'
import type {
  AddRDDepositPayload,
  AddRecurringDepositPayload,
} from '../../../sections/investments/recurring-deposit/types'
import type {
  Store,
} from '../../../core/types'
import { createEmptyAdvanceTaxCalculator } from '../../tools/logic'
import { createEmptyDiaryState } from '../../diary/logic'

const bank = (id: string, openingBalance = 0): Account => ({
  id,
  name: id,
  bank: 'Bank',
  accountType: 'savings',
  currency: 'INR',
  openingBalance,
})

const broker = (id: string): Account => ({
  ...bank(id),
  accountType: 'broker',
})

const card = (id: string): Account => ({
  ...bank(id),
  accountType: 'credit_card',
})

const rdPayload = (
  over: Partial<AddRecurringDepositPayload> = {},
): AddRecurringDepositPayload => ({
  name: 'My RD',
  currency: 'INR',
  monthlyAmount: 5_000,
  termMonths: 12,
  fundingAccountId: 'bank-1',
  brokerAccountId: null,
  startDate: '2024-01-15',
  interestRatePct: 6.8,
  interestPayout: 'on_maturity',
  maturityHandling: 'reinvest_all',
  ...over,
})

const storeWith = (accounts: Account[]): Store => ({
  accounts,
  actions: [],
  templates: [],
  investments: [],
  debts: [],
  tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] },
  tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] },
  diary: createEmptyDiaryState(),
})

const snapshot = (store: Store) => ({
  accounts: store.accounts,
  actions: store.actions,
  investments: store.investments,
  debts: store.debts,
})

describe('addRecurringDeposit', () => {
  it('creates an RD with a derived maturity date', () => {
    const store = storeWith([bank('bank-1')])
    const rd = addRecurringDeposit(store, rdPayload())
    expect(rd.type).toBe('recurring_deposit')
    expect(rd.name).toBe('My RD')
    expect(rd.monthlyAmount).toBe(5_000)
    expect(rd.termMonths).toBe(12)
    expect(rd.fundingAccountId).toBe('bank-1')
    expect(rd.deposits).toEqual([])
    // 12 months after 2024-01-15.
    expect(rd.maturityDate).toBe('2025-01-15')
  })

  it('clamps the derived maturity to the last valid day of the target month', () => {
    const store = storeWith([bank('bank-1')])
    // Jan 31 + 1 month into a leap year: Feb 29.
    const leap = addRecurringDeposit(
      store,
      rdPayload({ startDate: '2024-01-31', termMonths: 1 }),
    )
    expect(leap.maturityDate).toBe('2024-02-29')
    // Jan 31 + 1 month in a non-leap year: Feb 28.
    const common = addRecurringDeposit(
      store,
      rdPayload({ startDate: '2023-01-31', termMonths: 1 }),
    )
    expect(common.maturityDate).toBe('2023-02-28')
    // The term wraps the year.
    const wrap = addRecurringDeposit(
      store,
      rdPayload({ startDate: '2024-11-15', termMonths: 3 }),
    )
    expect(wrap.maturityDate).toBe('2025-02-15')
  })

  it('accepts an optional broker account', () => {
    const store = storeWith([bank('bank-1'), broker('broker-1')])
    const rd = addRecurringDeposit(
      store,
      rdPayload({ brokerAccountId: 'broker-1' }),
    )
    expect(rd.brokerAccountId).toBe('broker-1')
  })
})

describe('validateAddRecurringDeposit', () => {
  it('accepts a valid payload', () => {
    const store = storeWith([bank('bank-1')])
    expect(() => validateAddRecurringDeposit(store, rdPayload())).not.toThrow()
  })

  it('requires a name', () => {
    const store = storeWith([bank('bank-1')])
    expect(() =>
      validateAddRecurringDeposit(store, rdPayload({ name: '  ' })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddRecurringDeposit(store, rdPayload({ name: '  ' })),
    ).toThrow(/Name is required/)
  })

  it('requires a positive monthly amount', () => {
    const store = storeWith([bank('bank-1')])
    for (const monthlyAmount of [0, -100, NaN]) {
      expect(() =>
        validateAddRecurringDeposit(store, rdPayload({ monthlyAmount })),
      ).toThrow(/greater than zero/)
    }
  })

  it('requires a whole number of months for the term', () => {
    const store = storeWith([bank('bank-1')])
    for (const termMonths of [0, -6, 6.5, NaN]) {
      expect(() =>
        validateAddRecurringDeposit(store, rdPayload({ termMonths })),
      ).toThrow(/whole number of months/)
    }
  })

  it('requires an existing savings funding account', () => {
    const store = storeWith([bank('bank-1'), card('card-1')])
    expect(() =>
      validateAddRecurringDeposit(store, rdPayload({ fundingAccountId: 'nope' })),
    ).toThrow(/Funding account does not exist/)
    expect(() =>
      validateAddRecurringDeposit(store, rdPayload({ fundingAccountId: 'card-1' })),
    ).toThrow(/bank account/)
  })

  it('requires an existing broker account when one is named', () => {
    const store = storeWith([bank('bank-1')])
    expect(() =>
      validateAddRecurringDeposit(store, rdPayload({ brokerAccountId: 'nope' })),
    ).toThrow(/Broker account does not exist/)
  })

  it('requires a valid start date', () => {
    const store = storeWith([bank('bank-1')])
    for (const startDate of ['', 'not-a-date', '2024-02-30']) {
      expect(() =>
        validateAddRecurringDeposit(store, rdPayload({ startDate })),
      ).toThrow(/valid date/)
    }
  })

  it('rejects a negative interest rate', () => {
    const store = storeWith([bank('bank-1')])
    expect(() =>
      validateAddRecurringDeposit(store, rdPayload({ interestRatePct: -1 })),
    ).toThrow(/zero or greater/)
  })
})

describe('RD value and balances', () => {
  it('is worth zero before any deposit is recorded', () => {
    const store = storeWith([bank('bank-1', 10_000)])
    const rd = addRecurringDeposit(store, rdPayload())
    const withRd: Store = { ...store, investments: [rd] }
    expect(investmentValue(rd)).toBe(0)
    // Nothing has moved yet: the bank still holds everything.
    const account = withRd.accounts[0]
    expect(accountBalance(account, withRd.actions, withRd.investments)).toBe(
      10_000,
    )
    expect(netWorth(snapshot(withRd))).toBe(10_000)
    expect(investmentStartDate(rd)).toBe('2024-01-15')
  })

  it('grows in value only as deposits are recorded', () => {
    const store = storeWith([bank('bank-1', 10_000)])
    const rd = addRecurringDeposit(store, rdPayload())
    let investments: Store['investments'] = [rd]
    const record = (payload: AddRDDepositPayload) => {
      const deposit = recordRDDeposit(
        { ...store, investments },
        rd.id,
        payload,
      )
      investments = investments.map((inv) =>
        inv.id === rd.id && inv.type === 'recurring_deposit'
          ? { ...inv, deposits: [...inv.deposits, deposit] }
          : inv,
      )
    }
    record({ date: '2024-01-15', amount: 5_000 })
    record({ date: '2024-02-15', amount: 5_000 })

    const withRd: Store = { ...store, investments }
    const account = withRd.accounts[0]
    // Two deposits have drawn 10,000 out of the bank.
    expect(accountBalance(account, withRd.actions, withRd.investments)).toBe(0)
    // Net worth is unchanged: the money moved, it did not disappear.
    expect(netWorth(snapshot(withRd))).toBe(10_000)
    expect(investmentValue(withRd.investments[0])).toBe(10_000)
  })

  it('values historical snapshots by the deposits recorded by then', () => {
    const store = storeWith([bank('bank-1', 10_000)])
    const rd = addRecurringDeposit(store, rdPayload())
    let investments: Store['investments'] = [rd]
    const record = (payload: AddRDDepositPayload) => {
      const deposit = recordRDDeposit(
        { ...store, investments },
        rd.id,
        payload,
      )
      investments = investments.map((inv) =>
        inv.id === rd.id && inv.type === 'recurring_deposit'
          ? { ...inv, deposits: [...inv.deposits, deposit] }
          : inv,
      )
    }
    record({ date: '2024-01-15', amount: 5_000 })
    record({ date: '2024-02-15', amount: 5_000 })

    const withRd: Store = { ...store, investments }
    expect(investmentValueAsOf(withRd.investments[0], '2024-01-31')).toBe(5_000)
    expect(investmentValueAsOf(withRd.investments[0], '2024-02-15')).toBe(10_000)
    expect(
      accountBalanceAsOf(withRd.accounts[0], withRd.actions, '2024-01-31', withRd.investments),
    ).toBe(5_000)
    expect(netWorthAsOf(snapshot(withRd), '2024-01-31')).toBe(10_000)
  })
})

describe('validateRDDeposit', () => {
  const deposit = (over: Partial<AddRDDepositPayload> = {}): AddRDDepositPayload => ({
    date: '2024-01-15',
    amount: 5_000,
    ...over,
  })

  it('records a deposit against an RD', () => {
    const store = storeWith([bank('bank-1')])
    const rd = addRecurringDeposit(store, rdPayload())
    const withRd: Store = { ...store, investments: [rd] }
    expect(() => validateRDDeposit(withRd, rd.id, deposit())).not.toThrow()
  })

  it('rejects a deposit against a missing or non-RD investment', () => {
    const store = storeWith([bank('bank-1')])
    expect(() => validateRDDeposit(store, 'nope', deposit())).toThrow(
      /Investment does not exist/,
    )
  })

  it('rejects a deposit with a non-positive amount', () => {
    const store = storeWith([bank('bank-1')])
    const rd = addRecurringDeposit(store, rdPayload())
    const withRd: Store = { ...store, investments: [rd] }
    for (const amount of [0, -100, NaN]) {
      expect(() =>
        validateRDDeposit(withRd, rd.id, deposit({ amount })),
      ).toThrow(/greater than zero/)
    }
  })

  it('rejects a deposit dated before the start date', () => {
    const store = storeWith([bank('bank-1')])
    const rd = addRecurringDeposit(store, rdPayload())
    const withRd: Store = { ...store, investments: [rd] }
    expect(() =>
      validateRDDeposit(withRd, rd.id, deposit({ date: '2024-01-14' })),
    ).toThrow(/before the start date/)
  })

  it('rejects a deposit dated after the maturity date', () => {
    const store = storeWith([bank('bank-1')])
    const rd = addRecurringDeposit(store, rdPayload())
    const withRd: Store = { ...store, investments: [rd] }
    // 12 months from 2024-01-15; a day later is past the term.
    expect(() =>
      validateRDDeposit(withRd, rd.id, deposit({ date: '2025-01-16' })),
    ).toThrow(/after the maturity date/)
    // The maturity date itself is inside the window.
    expect(() =>
      validateRDDeposit(withRd, rd.id, deposit({ date: '2025-01-15' })),
    ).not.toThrow()
  })

  it('refuses a further deposit once the term is fully recorded', () => {
    const store = storeWith([bank('bank-1', 100_000)])
    const rd = addRecurringDeposit(
      store,
      rdPayload({ termMonths: 2, startDate: '2024-01-01' }),
    )
    const first = recordRDDeposit(store, rd.id, {
      date: '2024-01-01',
      amount: 5_000,
    })
    const second = recordRDDeposit(store, rd.id, {
      date: '2024-02-01',
      amount: 5_000,
    })
    const withRd: Store = {
      ...store,
      investments: [{ ...rd, deposits: [first, second] }],
    }
    expect(() =>
      validateRDDeposit(withRd, rd.id, deposit({ date: '2024-03-01' })),
    ).toThrow(/already recorded/)
    // After deleting one, another deposit is allowed again.
    const withOne = removeRDDeposit(withRd, rd.id, first.id)
    expect(() =>
      validateRDDeposit({ ...withRd, investments: withOne }, rd.id, deposit({ date: '2024-03-01' })),
    ).not.toThrow()
  })

  it('rejects a deposit with an invalid date', () => {
    const store = storeWith([bank('bank-1')])
    const rd = addRecurringDeposit(store, rdPayload())
    const withRd: Store = { ...store, investments: [rd] }
    for (const date of ['', 'not-a-date', '2024-02-30']) {
      expect(() => validateRDDeposit(withRd, rd.id, deposit({ date }))).toThrow(
        /valid date/,
      )
    }
  })
})

describe('remove and restore RD deposits', () => {
  it('removes a deposit and restores it at its original index', () => {
    const store = createEmptyStore()
    store.accounts = [bank('bank-1', 10_000)]
    const rd = addRecurringDeposit(store, rdPayload({ startDate: '2024-01-01' }))
    store.investments = [rd]
    const first = recordRDDeposit(store, rd.id, {
      date: '2024-01-01',
      amount: 5_000,
    })
    const second = recordRDDeposit(store, rd.id, {
      date: '2024-02-01',
      amount: 5_000,
    })
    store.investments = [
      { ...rd, deposits: [first, second] } as Store['investments'][number],
    ]

    const removed = removeRDDeposit(store, rd.id, first.id)
    expect((removed[0] as typeof rd).deposits).toEqual([second])

    const restored = restoreRDDeposit(
      { ...store, investments: removed },
      rd.id,
      first,
      0,
    )
    expect((restored[0] as typeof rd).deposits).toEqual([first, second])
    expect(investmentValue(restored[0])).toBe(10_000)
  })

  it('refuses a restoration outside the current term window', () => {
    const store = createEmptyStore()
    store.accounts = [bank('bank-1', 10_000)]
    const rd = addRecurringDeposit(store, rdPayload({ startDate: '2024-01-01' }))
    store.investments = [rd]
    const first = recordRDDeposit(store, rd.id, {
      date: '2024-01-15',
      amount: 5_000,
    })
    store.investments = [{ ...rd, deposits: [first] }]
    const removed = removeRDDeposit(store, rd.id, first.id)

    // The term was edited between the delete and the undo, so the current
    // window no longer contains the deposit: the restoration is refused.
    const moved: Store = {
      ...store,
      investments: [
        {
          ...rd,
          startDate: '2024-02-01',
          maturityDate: '2025-02-01',
        } as Store['investments'][number],
      ],
    }
    expect(() => restoreRDDeposit(moved, rd.id, first, 0)).toThrow(
      ValidationError,
    )
    expect(() => restoreRDDeposit(moved, rd.id, first, 0)).toThrow(
      /term window/,
    )
    // An unknown RD is refused too, and a deposit inside the window still
    // restores unchanged.
    expect(() => restoreRDDeposit(store, 'nope', first, 0)).toThrow(
      ValidationError,
    )
    const restored = restoreRDDeposit(
      { ...store, investments: removed },
      rd.id,
      first,
      0,
    )
    expect((restored[0] as typeof rd).deposits).toEqual([first])
  })
})

describe('account deletion guards and investment removal', () => {
  it('blocks deleting the funding or broker account of an RD', () => {
    const store = storeWith([
      bank('bank-1'),
      broker('broker-1'),
    ])
    const rd = addRecurringDeposit(
      store,
      rdPayload({ brokerAccountId: 'broker-1' }),
    )
    const withRd: Store = { ...store, investments: [rd] }
    expect(hasLinkedRecords(withRd, 'bank-1')).toBe(true)
    expect(hasLinkedRecords(withRd, 'broker-1')).toBe(true)
    expect(hasLinkedRecords(withRd, 'unrelated')).toBe(false)
  })

  it('removes and restores an RD wholesale', () => {
    const store = storeWith([bank('bank-1', 10_000)])
    const rd = addRecurringDeposit(store, rdPayload())
    const withRd: Store = { ...store, investments: [rd] }
    const removed = removeInvestment(withRd, rd.id)
    expect(removed).toEqual([])
    expect(restoreInvestment({ ...withRd, investments: removed }, rd)).toEqual([
      rd,
    ])
  })
})
describe('updateRecurringDeposit', () => {
  it('replaces the editable fields and re-derives the maturity date', () => {
    const store = storeWith([bank('bank-1')])
    const rd = addRecurringDeposit(store, rdPayload())
    const withRd: Store = { ...store, investments: [rd] }
    const updated = updateRecurringDeposit(withRd, rd.id, {
      ...rdPayload({
        name: '  Renamed  ',
        monthlyAmount: 6_000,
        termMonths: 24,
        startDate: '2024-02-01',
        interestRatePct: 7,
      }),
    })
    const after = updated.find((i) => i.id === rd.id)
    expect(after).toMatchObject({
      id: rd.id,
      type: 'recurring_deposit',
      currency: 'INR',
      name: 'Renamed',
      monthlyAmount: 6_000,
      termMonths: 24,
      startDate: '2024-02-01',
      interestRatePct: 7,
      maturityDate: '2026-02-01',
    })
  })

  it('refuses an edit that would push a recorded deposit out of the window', () => {
    const store = storeWith([bank('bank-1')])
    const rd = addRecurringDeposit(store, rdPayload())
    const dep = recordRDDeposit(
      { ...store, investments: [rd] },
      rd.id,
      { date: '2024-03-01', amount: 5_000 },
    )
    const withDep: Store = {
      ...store,
      investments: [{ ...rd, deposits: [dep] }],
    }
    // Moving the start date after the deposit must be refused.
    expect(() =>
      updateRecurringDeposit(withDep, rd.id, rdPayload({ startDate: '2024-04-01' })),
    ).toThrow(ValidationError)
    // Shortening the term below the maturity must be refused too.
    expect(() =>
      updateRecurringDeposit(withDep, rd.id, rdPayload({ termMonths: 1 })),
    ).toThrow(ValidationError)
  })

  it('refuses shortening the term below the recorded deposit count', () => {
    const store = storeWith([bank('bank-1')])
    const rd = addRecurringDeposit(store, rdPayload({ termMonths: 12 }))
    const withDeps: Store = {
      ...store,
      investments: [
        {
          ...rd,
          deposits: [
            { id: 'd1', date: '2024-02-01', amount: 5_000 },
            { id: 'd2', date: '2024-03-01', amount: 5_000 },
          ],
        },
      ],
    }
    expect(() =>
      updateRecurringDeposit(withDeps, rd.id, rdPayload({ termMonths: 1 })),
    ).toThrow(ValidationError)
  })

  it('refuses when the investment does not exist', () => {
    const store = storeWith([bank('bank-1')])
    expect(() =>
      updateRecurringDeposit(store, 'nope', rdPayload()),
    ).toThrow(ValidationError)
  })
})
