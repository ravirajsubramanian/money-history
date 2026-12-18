// Unit tests for the Debt entity (liabilities).
//
// Model: a debt is a liability separate from accounts. Its outstanding
// balance (original amount minus payments) is deducted from net worth; part
// and full payments are recorded with dates so historical snapshots can
// reconstruct what was owed at any point in time.
import { describe, it, expect } from 'vitest'
import {
  addDebt,
  addDebtPayment,
  debtBalance,
  debtBalanceAsOf,
  removeDebt,
  restoreDebt,
  updateDebt,
  validateAddDebt,
  validateAddDebtPayment,
  validateUpdateDebt,
} from '../../sections/debts/logic'
import {
  createEmptyStore,
} from '../../core/storage'
import {
  netWorth,
  netWorthAsOf,
} from '../../core/netWorth'
import {
  ValidationError,
} from '../../shared/errors'
import type {
  Account,
} from '../../sections/accounts/types'
import type {
  AddDebtPayload,
  AddDebtPaymentPayload,
  Debt,
} from '../../sections/debts/types'
import type {
  Store,
} from '../../core/types'
import { createEmptyAdvanceTaxCalculator } from '../tools/logic'
import { createEmptyDiaryState } from '../diary/logic'

const bank = (id: string, openingBalance = 0): Account => ({
  id,
  name: id,
  bank: 'Bank',
  accountType: 'savings',
  currency: 'INR',
  openingBalance,
})

const debtPayload = (
  over: Partial<AddDebtPayload> = {},
): AddDebtPayload => ({
  name: 'Home mortgage',
  category: 'mortgage',
  currency: 'INR',
  originalAmount: 100_000,
  startDate: '2024-01-01',
  emiAmount: 25_000,
  notes: 'SBI home branch',
  ...over,
})

const payPayload = (
  over: Partial<AddDebtPaymentPayload> = {},
): AddDebtPaymentPayload => ({
  date: '2024-02-01',
  amount: 10_000,
  notes: '',
  ...over,
})

const storeWith = (debts: Debt[] = [], accounts: Account[] = []): Store => ({
  accounts,
  actions: [],
  templates: [],
  investments: [],
  debts,
  tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] },
  tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] },
  diary: createEmptyDiaryState(),
})

const withPayment = (
  debt: Debt,
  amount: number,
  date = '2024-02-01',
): Debt => ({
  ...debt,
  payments: [
    ...debt.payments,
    { id: `pay-${debt.payments.length}`, date, amount, kind: 'part', notes: '' },
  ],
})

describe('addDebt', () => {
  it('constructs a debt from the payload', () => {
    const debt = addDebt(createEmptyStore(), debtPayload())
    expect(debt.name).toBe('Home mortgage')
    expect(debt.category).toBe('mortgage')
    expect(debt.originalAmount).toBe(100_000)
    expect(debt.emiAmount).toBe(25_000)
    expect(debt.notes).toBe('SBI home branch')
    expect(debt.payments).toEqual([])
    expect(debt.id).toBeTruthy()
  })

  it('trims the name and allows a null EMI', () => {
    const debt = addDebt(
      createEmptyStore(),
      debtPayload({ name: '  Personal loan  ', emiAmount: null }),
    )
    expect(debt.name).toBe('Personal loan')
    expect(debt.emiAmount).toBeNull()
  })
})

describe('validateAddDebt', () => {
  const store = storeWith()

  it('accepts a valid debt payload for every category', () => {
    for (const category of ['mortgage', 'loan'] as const) {
      expect(() =>
        validateAddDebt(store, debtPayload({ category })),
      ).not.toThrow()
    }
  })

  it('rejects a missing name', () => {
    expect(() => validateAddDebt(store, debtPayload({ name: '  ' }))).toThrow(
      ValidationError,
    )
  })

  it('rejects a non-positive original amount', () => {
    expect(() =>
      validateAddDebt(store, debtPayload({ originalAmount: 0 })),
    ).toThrow(/greater than zero/)
    expect(() =>
      validateAddDebt(store, debtPayload({ originalAmount: -100 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddDebt(store, debtPayload({ originalAmount: NaN })),
    ).toThrow(ValidationError)
  })

  it('rejects a missing start date', () => {
    expect(() => validateAddDebt(store, debtPayload({ startDate: '' }))).toThrow(
      ValidationError,
    )
  })

  it('rejects a non-positive EMI but allows null', () => {
    expect(() => validateAddDebt(store, debtPayload({ emiAmount: 0 }))).toThrow(
      ValidationError,
    )
    expect(() =>
      validateAddDebt(store, debtPayload({ emiAmount: -1 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddDebt(store, debtPayload({ emiAmount: null })),
    ).not.toThrow()
  })
})

describe('debt balances', () => {
  const debt = addDebt(createEmptyStore(), debtPayload())

  it('the outstanding balance starts at the original amount', () => {
    expect(debtBalance(debt)).toBe(100_000)
  })

  it('payments reduce the balance', () => {
    expect(debtBalance(withPayment(debt, 10_000))).toBe(90_000)
    expect(debtBalance(withPayment(withPayment(debt, 10_000), 5_000))).toBe(
      85_000,
    )
  })

  it('the balance never goes below zero', () => {
    expect(debtBalance(withPayment(withPayment(debt, 90_000), 20_000))).toBe(0)
  })

  it('a historical snapshot ignores payments after the cutoff', () => {
    const paid = withPayment(debt, 10_000, '2024-02-01')
    expect(debtBalanceAsOf(paid, '2024-01-31')).toBe(100_000)
    expect(debtBalanceAsOf(paid, '2024-02-01')).toBe(90_000)
  })
})

describe('validateAddDebtPayment / addDebtPayment', () => {
  const debt = addDebt(createEmptyStore(), debtPayload())
  const store = storeWith([debt])

  it('accepts a part payment within the balance', () => {
    expect(() =>
      validateAddDebtPayment(store, debt.id, payPayload()),
    ).not.toThrow()
  })

  it('rejects an unknown debt', () => {
    expect(() =>
      validateAddDebtPayment(store, 'nope', payPayload()),
    ).toThrow(ValidationError)
  })

  it('rejects a non-positive or unparseable amount', () => {
    expect(() =>
      validateAddDebtPayment(store, debt.id, payPayload({ amount: 0 })),
    ).toThrow(/greater than zero/)
    expect(() =>
      validateAddDebtPayment(store, debt.id, payPayload({ amount: NaN })),
    ).toThrow(ValidationError)
  })

  it('rejects a payment larger than the outstanding balance', () => {
    expect(() =>
      validateAddDebtPayment(store, debt.id, payPayload({ amount: 100_001 })),
    ).toThrow(/outstanding balance/)
  })

  it('rejects a missing payment date', () => {
    expect(() =>
      validateAddDebtPayment(store, debt.id, payPayload({ date: '' })),
    ).toThrow(ValidationError)
  })

  it('rejects a payment once the debt is fully paid', () => {
    const cleared: Store = {
      ...store,
      debts: [withPayment(debt, 100_000)],
    }
    expect(() =>
      validateAddDebtPayment(cleared, debt.id, payPayload()),
    ).toThrow(/fully paid/)
  })

  it('rejects a payment dated before the debt started', () => {
    expect(() =>
      validateAddDebtPayment(
        store,
        debt.id,
        payPayload({ date: '2023-12-31' }),
      ),
    ).toThrow(/before the debt started/)
  })

  it('classifies against the balance at the payment date, not today', () => {
    // A July payment is recorded first, then an earlier June one is backdated.
    const julyFull: Debt = {
      ...debt,
      payments: [
        {
          id: 'p1',
          date: '2024-07-01',
          amount: 100_000,
          kind: 'full',
          notes: '',
        },
      ],
    }
    const storeWithLater: Store = { ...store, debts: [julyFull] }
    // By the June date the debt is still fully owed, so a June payment up to
    // 100,000 is valid and a full one is still classified 'full'.
    const backdated = addDebtPayment(storeWithLater, debt.id, {
      date: '2024-06-01',
      amount: 40_000,
      notes: '',
    })
    expect(backdated.kind).toBe('part')
    // Anything beyond what was owed at that date is rejected.
    expect(() =>
      validateAddDebtPayment(storeWithLater, debt.id, {
        date: '2024-06-01',
        amount: 100_001,
        notes: '',
      }),
    ).toThrow(/outstanding balance/)
  })

  it('a payment that clears the balance is a full payment', () => {
    const payment = addDebtPayment(store, debt.id, payPayload({ amount: 100_000 }))
    expect(payment.kind).toBe('full')
    expect(payment.amount).toBe(100_000)
  })

  it('a payment below the balance is a part payment', () => {
    const payment = addDebtPayment(store, debt.id, payPayload())
    expect(payment.kind).toBe('part')
  })
})

describe('debts and net worth', () => {
  const accounts = [bank('bank-1', 30_000)]
  const debt = addDebt(createEmptyStore(), debtPayload())
  const worth = (debts: Debt[]) => ({ accounts, actions: [], investments: [], debts })

  it('an outstanding debt reduces net worth', () => {
    expect(netWorth(worth([debt]))).toBe(30_000 - 100_000)
  })

  it('part payments reduce the debt and raise net worth', () => {
    const paid = withPayment(debt, 10_000)
    expect(netWorth(worth([paid]))).toBe(30_000 - 90_000)
  })

  it('a cleared debt no longer reduces net worth', () => {
    const cleared = withPayment(debt, 100_000)
    expect(netWorth(worth([cleared]))).toBe(30_000)
  })

  it('a snapshot ignores debts that started after the cutoff', () => {
    expect(netWorthAsOf(worth([debt]), '2023-12-31')).toBe(30_000)
    expect(netWorthAsOf(worth([debt]), '2024-01-01')).toBe(
      30_000 - 100_000,
    )
  })

  it('a snapshot reconstructs the balance at the cutoff from payments', () => {
    const paid = withPayment(debt, 10_000, '2024-06-01')
    expect(netWorthAsOf(worth([paid]), '2024-05-31')).toBe(
      30_000 - 100_000,
    )
    expect(netWorthAsOf(worth([paid]), '2024-06-01')).toBe(
      30_000 - 90_000,
    )
  })

  it('the snapshot input is required, so a debt can never be silently omitted', () => {
    // netWorth takes one named snapshot object; TypeScript enforces all four
    // lists, so this call would not compile without `debts`.
    expect(netWorth({ accounts, actions: [], investments: [], debts: [] })).toBe(
      30_000,
    )
  })
})

describe('debt removal and undo', () => {
  it('removeDebt drops it and restoreDebt re-inserts it at its slot', () => {
    const d1 = addDebt(createEmptyStore(), debtPayload({ name: 'One' }))
    const d2 = addDebt(createEmptyStore(), debtPayload({ name: 'Two' }))
    const withDebts: Store = { ...storeWith([d1, d2]) }
    expect(removeDebt(withDebts, d1.id)).toEqual([d2])
    const removedFrom: Store = { ...withDebts, debts: [d2] }
    expect(restoreDebt(removedFrom, d1, 0)).toEqual([d1, d2])
    // An out-of-range index falls back to the end.
    expect(restoreDebt(removedFrom, d1, 99)).toEqual([d2, d1])
  })
})

describe('updateDebt / validateUpdateDebt', () => {
  const debt = addDebt(createEmptyStore(), debtPayload())
  const store = storeWith([debt])

  it('edits a debt in place, keeping id, currency and payments', () => {
    const paid = withPayment(debt, 10_000)
    const edited: Store = { ...store, debts: [paid] }
    const next = updateDebt(edited, paid.id, {
      ...debtPayload({ name: '  Home loan  ', emiAmount: null }),
    })
    expect(next).toHaveLength(1)
    expect(next[0].id).toBe(paid.id)
    expect(next[0].currency).toBe(paid.currency)
    expect(next[0].payments).toEqual(paid.payments)
    expect(next[0].name).toBe('Home loan')
    expect(next[0].emiAmount).toBeNull()
    // Other debts are untouched.
    const other = addDebt(createEmptyStore(), debtPayload({ name: 'Other' }))
    const both = updateDebt({ ...edited, debts: [paid, other] }, paid.id, {
      ...debtPayload(),
    })
    expect(both[1]).toBe(other)
  })

  it('rejects an unknown debt', () => {
    expect(() =>
      validateUpdateDebt(store, 'nope', debtPayload()),
    ).toThrow(ValidationError)
  })

  it('applies the add-time validation rules', () => {
    expect(() =>
      validateUpdateDebt(store, debt.id, debtPayload({ name: '  ' })),
    ).toThrow(ValidationError)
    expect(() =>
      validateUpdateDebt(store, debt.id, debtPayload({ originalAmount: 0 })),
    ).toThrow(/greater than zero/)
  })

  it('rejects a start date that moves past a recorded payment', () => {
    const paid = withPayment(debt, 10_000, '2024-02-01')
    const edited: Store = { ...store, debts: [paid] }
    expect(() =>
      validateUpdateDebt(
        edited,
        paid.id,
        debtPayload({ startDate: '2024-03-01' }),
      ),
    ).toThrow(/start date cannot move past them/)
  })

  it('accepts a start date at or before every payment', () => {
    const paid = withPayment(debt, 10_000, '2024-02-01')
    const edited: Store = { ...store, debts: [paid] }
    expect(() =>
      validateUpdateDebt(
        edited,
        paid.id,
        debtPayload({ startDate: '2024-02-01' }),
      ),
    ).not.toThrow()
  })

  it('rejects an original amount below what has been repaid', () => {
    const paid = withPayment(withPayment(debt, 10_000), 5_000)
    const edited: Store = { ...store, debts: [paid] }
    expect(() =>
      validateUpdateDebt(
        edited,
        paid.id,
        debtPayload({ originalAmount: 14_999 }),
      ),
    ).toThrow(/less than what has already been repaid/)
    // The exact repaid total is still allowed (balance drops to zero).
    expect(() =>
      validateUpdateDebt(
        edited,
        paid.id,
        debtPayload({ originalAmount: 15_000 }),
      ),
    ).not.toThrow()
  })
})