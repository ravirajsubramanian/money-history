// Unit tests for the Bond investment kind.
//
// Model: a bond is a unit-based asset separate from accounts, held at face
// value (units × face value per unit). A buy takes units × price out of a
// bank account; a redeem or coupon pays into one. Coupons are pure income:
// they move cash between the bond and a bank account but never change units
// or value.
import { describe, it, expect } from 'vitest'
import {
  accountBalance,
  accountBalanceAsOf,
  addBond,
  addInvestment,
  bondUnits,
  createEmptyStore,
  investmentValue,
  investmentValueAsOf,
  netWorth,
  netWorthAsOf,
  recordBondTransaction,
  removeBondTransaction,
  removeBondTransactionError,
  restoreBondTransaction,
  suggestedCouponAmount,
  validateAddBond,
  validateBondHistory,
  validateBondTransaction,
  ValidationError,
} from './storeLogic'
import type {
  Account,
  AddBondPayload,
  BondInvestment,
  BondTransaction,
  Store,
} from './types'

const bank = (id: string, openingBalance = 0): Account => ({
  id,
  name: id,
  bank: 'Bank',
  accountType: 'savings',
  currency: 'INR',
  openingBalance,
})

const card = (id: string): Account => ({
  ...bank(id),
  accountType: 'credit_card',
})

const storeWith = (accounts: Account[]): Store => ({
  accounts,
  actions: [],
  templates: [],
  investments: [],
  debts: [],
})

const bondPayload = (
  over: Partial<AddBondPayload> = {},
): AddBondPayload => ({
  name: 'Govt Bond 2029',
  currency: 'INR',
  issuer: 'Govt of India',
  faceValuePerUnit: 1000,
  couponRatePct: 7.5,
  couponFrequency: 'yearly',
  issueDate: '2024-01-15',
  maturityDate: '2029-01-15',
  fundingAccountId: 'bank-1',
  initialUnits: 10,
  initialUnitPrice: 1000,
  ...over,
})

const withBond = (bond: BondInvestment): Store => ({
  ...storeWith([bank('bank-1', 30_000)]),
  investments: [bond],
})

const mkBond = (over: Partial<AddBondPayload> = {}): BondInvestment =>
  addBond(storeWith([bank('bank-1', 30_000)]), bondPayload(over))

const txn = (over: Partial<BondTransaction> = {}): BondTransaction => ({
  id: 'txn-1',
  date: '2024-07-15',
  kind: 'coupon',
  units: 0,
  unitPrice: 0,
  accountIdTo: 'bank-1',
  amount: 750,
  ...over,
})

describe('addBond', () => {
  it('constructs a bond holding with its initial buy', () => {
    const bond = mkBond()
    expect(bond.type).toBe('bond')
    expect(bond.name).toBe('Govt Bond 2029')
    expect(bond.issuer).toBe('Govt of India')
    expect(bond.faceValuePerUnit).toBe(1000)
    expect(bond.couponRatePct).toBe(7.5)
    expect(bond.transactions).toHaveLength(1)
    const [buy] = bond.transactions
    expect(buy.kind).toBe('buy')
    expect(buy.date).toBe('2024-01-15') // dated on the issue date
    expect(buy.units).toBe(10)
    expect(buy.unitPrice).toBe(1000)
    expect(buy.amount).toBe(10_000)
    expect(buy.accountIdTo).toBe('bank-1')
  })

  it('rejects an initial buy with no funding account', () => {
    // Bonds are always funded from a tracked bank account, so a buy can
    // never happen off-books.
    expect(() =>
      validateAddBond(storeWith([bank('bank-1')]), bondPayload({ fundingAccountId: '' })),
    ).toThrow(ValidationError)
  })
})

describe('validateAddBond', () => {
  const store = storeWith([bank('bank-1'), card('card-1')])

  it('accepts a valid bond payload', () => {
    expect(() => validateAddBond(store, bondPayload())).not.toThrow()
  })

  it('rejects a missing name', () => {
    expect(() => validateAddBond(store, bondPayload({ name: '  ' }))).toThrow(
      ValidationError,
    )
  })

  it('rejects a non-positive face value', () => {
    expect(() =>
      validateAddBond(store, bondPayload({ faceValuePerUnit: 0 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddBond(store, bondPayload({ faceValuePerUnit: -100 })),
    ).toThrow(ValidationError)
  })

  it('rejects a negative coupon rate but allows zero', () => {
    expect(() =>
      validateAddBond(store, bondPayload({ couponRatePct: -1 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddBond(store, bondPayload({ couponRatePct: 0 })),
    ).not.toThrow()
  })

  it('rejects a maturity date before the issue date', () => {
    expect(() =>
      validateAddBond(store, bondPayload({ maturityDate: '2024-01-14' })),
    ).toThrow(ValidationError)
  })

  it('rejects a missing funding account', () => {
    expect(() =>
      validateAddBond(store, bondPayload({ fundingAccountId: '' })),
    ).toThrow(/funded from/)
    expect(() =>
      validateAddBond(store, bondPayload({ fundingAccountId: 'nope' })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddBond(store, bondPayload({ fundingAccountId: 'card-1' })),
    ).toThrow(/bank account/)
  })

  it('rejects non-positive initial units or a negative price', () => {
    expect(() =>
      validateAddBond(store, bondPayload({ initialUnits: 0 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddBond(store, bondPayload({ initialUnitPrice: -1 })),
    ).toThrow(ValidationError)
  })
})

describe('bondUnits', () => {
  it('sums buys and subtracts redeems; coupons are ignored', () => {
    const bond: BondInvestment = {
      ...mkBond(),
      transactions: [
        txn({ kind: 'buy', units: 10 }),
        txn({ kind: 'buy', units: 5 }),
        txn({ kind: 'redeem', units: 3 }),
        txn({ kind: 'coupon', units: 0 }),
      ],
    }
    expect(bondUnits(bond)).toBe(12)
  })
})

describe('bond value', () => {
  it('values the bond at units × face value', () => {
    const bond = mkBond()
    expect(investmentValue(bond)).toBe(10_000)
  })

  it('a coupon changes the bank balance but never the bond value', () => {
    const bond = mkBond()
    const withCoupon: Store = {
      ...withBond(bond),
      investments: [
        { ...bond, transactions: [...bond.transactions, txn()] },
      ],
    }
    expect(investmentValue(withCoupon.investments[0] as BondInvestment)).toBe(
      10_000,
    )
    const acct = withCoupon.accounts[0]
    expect(accountBalance(acct, [], withCoupon.investments)).toBe(
      30_000 - 10_000 + 750,
    )
  })

  it('investmentValueAsOf counts only transactions on or before the cutoff', () => {
    const bond = mkBond()
    const added: Store = {
      ...withBond(bond),
      investments: [
        {
          ...bond,
          transactions: [
            ...bond.transactions,
            txn({ kind: 'buy', units: 4, amount: 4_000, date: '2024-06-01' }),
            txn({ date: '2024-08-01' }),
          ],
        },
      ],
    }
    const inv = added.investments[0] as BondInvestment
    expect(investmentValueAsOf(inv, '2024-05-31')).toBe(10_000)
    expect(investmentValueAsOf(inv, '2024-06-01')).toBe(14_000)
    expect(investmentValueAsOf(inv, '2024-08-01')).toBe(14_000)
  })

  it('a fixed deposit still values at its principal', () => {
    const fd = addInvestment(storeWith([]), {
      type: 'fixed_deposit',
      name: 'FD',
      currency: 'INR',
      principal: 5_000,
      fundingAccountId: '',
      brokerAccountId: null,
      startDate: '2024-01-01',
      maturityDate: '2029-01-01',
      interestRatePct: null,
      interestPayout: 'on_maturity',
      maturityHandling: 'reinvest_all',
    })
    expect(investmentValue(fd)).toBe(5_000)
    expect(investmentValueAsOf(fd, '2024-01-01')).toBe(5_000)
  })
})

describe('bond flows through accounts', () => {
  const bond = mkBond()
  const accounts = [bank('bank-1', 30_000)]

  it('the initial buy is deducted from the funding bank account', () => {
    expect(accountBalance(accounts[0], [], [bond])).toBe(20_000)
  })

  it('funding the bond leaves net worth unchanged', () => {
    expect(
      netWorth({ accounts, actions: [], investments: [bond], debts: [] }),
    ).toBe(30_000)
  })

  it('a buy after issue deducts from the bank account', () => {
    const added: BondInvestment = {
      ...bond,
      transactions: [
        ...bond.transactions,
        txn({ kind: 'buy', units: 2, unitPrice: 1000, amount: 2_000, date: '2024-06-01' }),
      ],
    }
    expect(accountBalance(accounts[0], [], [added])).toBe(18_000)
  })

  it('a redeem pays into the bank account', () => {
    const added: BondInvestment = {
      ...bond,
      transactions: [
        ...bond.transactions,
        txn({ kind: 'redeem', units: 4, amount: 4_000, date: '2029-01-15' }),
      ],
    }
    expect(accountBalance(accounts[0], [], [added])).toBe(
      30_000 - 10_000 + 4_000,
    )
  })

  it('a buy with no funding account moves no cash', () => {
    const noSource = mkBond({ fundingAccountId: '' })
    expect(accountBalance(accounts[0], [], [noSource])).toBe(30_000)
  })
})

describe('bond snapshots (netWorthAsOf)', () => {
  const bond = mkBond()
  const accounts = [bank('bank-1', 30_000)]
  const snapshot = { accounts, actions: [], investments: [bond], debts: [] }

  it('the bond is ignored entirely before its issue date', () => {
    expect(accountBalanceAsOf(accounts[0], [], '2024-01-14', [bond])).toBe(
      30_000,
    )
    expect(netWorthAsOf(snapshot, '2024-01-14')).toBe(30_000)
  })

  it('the bond counts from its issue date at its then-value', () => {
    expect(accountBalanceAsOf(accounts[0], [], '2024-01-15', [bond])).toBe(
      20_000,
    )
    expect(netWorthAsOf(snapshot, '2024-01-15')).toBe(30_000)
  })

  it('a coupon after the cutoff does not affect the snapshot', () => {
    const withCoupon: BondInvestment = {
      ...bond,
      transactions: [...bond.transactions, txn({ date: '2024-07-15' })],
    }
    const snap = { ...snapshot, investments: [withCoupon] }
    expect(netWorthAsOf(snap, '2024-06-30')).toBe(30_000)
    expect(netWorthAsOf(snap, '2024-07-31')).toBe(30_750)
  })
})

describe('recordBondTransaction', () => {
  const bond = mkBond()
  const store = withBond(bond)

  it('records a buy with its derived amount', () => {
    const t = recordBondTransaction(store, bond.id, {
      date: '2024-06-01',
      kind: 'buy',
      units: 5,
      unitPrice: 990,
      accountIdTo: 'bank-1',
      amount: 0,
    })
    expect(t.amount).toBe(4_950)
    expect(t.units).toBe(5)
    expect(t.unitPrice).toBe(990)
  })

  it('rejects a buy with no bank account', () => {
    expect(() =>
      recordBondTransaction(store, bond.id, {
        date: '2024-06-01',
        kind: 'buy',
        units: 5,
        unitPrice: 1000,
        accountIdTo: '',
        amount: 0,
      }),
    ).toThrow(ValidationError)
  })

  it('rejects transactions dated before the issue date', () => {
    expect(() =>
      recordBondTransaction(store, bond.id, {
        date: '2024-01-14',
        kind: 'buy',
        units: 5,
        unitPrice: 1000,
        accountIdTo: 'bank-1',
        amount: 0,
      }),
    ).toThrow(/before the issue date/)
    expect(() =>
      recordBondTransaction(store, bond.id, {
        date: '2024-01-14',
        kind: 'redeem',
        units: 5,
        unitPrice: 0,
        accountIdTo: 'bank-1',
        amount: 0,
      }),
    ).toThrow(ValidationError)
  })

  it('rejects a buy dated after maturity but allows a redeem after it', () => {
    expect(() =>
      recordBondTransaction(store, bond.id, {
        date: '2029-01-16',
        kind: 'buy',
        units: 5,
        unitPrice: 1000,
        accountIdTo: 'bank-1',
        amount: 0,
      }),
    ).toThrow(/after the maturity/)
    expect(() =>
      recordBondTransaction(store, bond.id, {
        date: '2029-01-16',
        kind: 'redeem',
        units: 10,
        unitPrice: 0,
        accountIdTo: 'bank-1',
        amount: 0,
      }),
    ).not.toThrow()
  })

  it('records a coupon with its entered amount and no unit change', () => {
    const t = recordBondTransaction(store, bond.id, {
      date: '2025-01-15',
      kind: 'coupon',
      units: 0,
      unitPrice: 0,
      accountIdTo: 'bank-1',
      amount: 750,
    })
    expect(t.amount).toBe(750)
    expect(t.units).toBe(0)
    const updated = { ...bond, transactions: [...bond.transactions, t] }
    expect(bondUnits(updated)).toBe(10)
  })

  it('records a redeem paid at face value', () => {
    const t = recordBondTransaction(store, bond.id, {
      date: '2029-01-15',
      kind: 'redeem',
      units: 10,
      unitPrice: 0,
      accountIdTo: 'bank-1',
      amount: 0,
    })
    expect(t.amount).toBe(10_000) // 10 units × 1000 face value
  })

  it('throws for a missing or non-bond investment', () => {
    expect(() =>
      recordBondTransaction(store, 'nope', {
        date: '2024-06-01',
        kind: 'coupon',
        units: 0,
        unitPrice: 0,
        accountIdTo: 'bank-1',
        amount: 100,
      }),
    ).toThrow(ValidationError)
  })

  it('rejects a buy with non-positive units or a negative price', () => {
    const base = {
      date: '2024-06-01',
      kind: 'buy' as const,
      units: 5,
      unitPrice: 1000,
      accountIdTo: 'bank-1',
      amount: 0,
    }
    expect(() =>
      recordBondTransaction(store, bond.id, { ...base, units: 0 }),
    ).toThrow(ValidationError)
    expect(() =>
      recordBondTransaction(store, bond.id, { ...base, unitPrice: -1 }),
    ).toThrow(ValidationError)
  })
  it('rejects a redeem of more units than held', () => {
    expect(() =>
      recordBondTransaction(store, bond.id, {
        date: '2029-01-15',
        kind: 'redeem',
        units: 11,
        unitPrice: 0,
        accountIdTo: 'bank-1',
        amount: 0,
      }),
    ).toThrow(/more units than are held/)
  })

  it('requires an account for a redeem', () => {
    expect(() =>
      recordBondTransaction(store, bond.id, {
        date: '2029-01-15',
        kind: 'redeem',
        units: 5,
        unitPrice: 0,
        accountIdTo: '',
        amount: 0,
      }),
    ).toThrow(ValidationError)
  })

  it('requires a positive amount and an account for a coupon', () => {
    expect(() =>
      recordBondTransaction(store, bond.id, {
        date: '2025-01-15',
        kind: 'coupon',
        units: 0,
        unitPrice: 0,
        accountIdTo: '',
        amount: 750,
      }),
    ).toThrow(ValidationError)
    expect(() =>
      recordBondTransaction(store, bond.id, {
        date: '2025-01-15',
        kind: 'coupon',
        units: 0,
        unitPrice: 0,
        accountIdTo: 'bank-1',
        amount: 0,
      }),
    ).toThrow(ValidationError)
  })

  it('rejects a coupon dated outside the bond term', () => {
    expect(() =>
      recordBondTransaction(store, bond.id, {
        date: '2023-12-31',
        kind: 'coupon',
        units: 0,
        unitPrice: 0,
        accountIdTo: 'bank-1',
        amount: 750,
      }),
    ).toThrow(/before the issue date/)
    expect(() =>
      recordBondTransaction(store, bond.id, {
        date: '2029-01-16',
        kind: 'coupon',
        units: 0,
        unitPrice: 0,
        accountIdTo: 'bank-1',
        amount: 750,
      }),
    ).toThrow(ValidationError)
  })
})

describe('removeBondTransaction and undo', () => {
  it('drops the transaction and restore re-inserts it at its slot', () => {
    const bond = mkBond()
    const coupon = txn()
    const withCoupon: Store = {
      ...withBond(bond),
      investments: [{ ...bond, transactions: [...bond.transactions, coupon] }],
    }
    const removed = removeBondTransaction(
      withCoupon,
      bond.id,
      'txn-1',
    ) as BondInvestment[]
    expect(removed[0].transactions).toHaveLength(1)
    // Undo splices the transaction back at its original index, so a
    // back-dated entry does not end up last in the list.
    const restored = restoreBondTransaction(
      { ...withCoupon, investments: removed },
      bond.id,
      coupon,
      1,
    ) as BondInvestment[]
    expect(restored[0].transactions).toHaveLength(2)
    expect(restored[0].transactions[1]).toEqual(coupon)
  })

  it('falls back to the end when the saved slot is out of range', () => {
    const bond = mkBond()
    const store: Store = {
      ...withBond(bond),
      investments: [{ ...bond, transactions: [] }],
    }
    const restored = restoreBondTransaction(
      store,
      bond.id,
      txn(),
      99,
    ) as BondInvestment[]
    expect(restored[0].transactions).toHaveLength(1)
  })

  it('leaves other investments untouched', () => {
    const bond = mkBond()
    const store: Store = {
      ...withBond(bond),
      investments: [
        bond,
        { ...bond, id: 'fd-2', type: 'fixed_deposit', principal: 100, fundingAccountId: 'bank-1', brokerAccountId: null, startDate: '2024-01-01', maturityDate: '2029-01-01', interestRatePct: null, interestPayout: 'on_maturity', maturityHandling: 'reinvest_all' },
      ],
    }
    const after = removeBondTransaction(store, bond.id, 'anything')
    expect(after[1]).toEqual(store.investments[1])
  })
})

describe('suggestedCouponAmount', () => {
  it('derives one payment from units, face value, rate and frequency', () => {
    const yearly = mkBond()
    expect(suggestedCouponAmount(yearly)).toBe(750) // 10 × 1000 × 7.5%
    const half = mkBond({ couponFrequency: 'half_yearly' })
    expect(suggestedCouponAmount(half)).toBe(375)
    const quarterly = mkBond({ couponFrequency: 'quarterly' })
    expect(suggestedCouponAmount(quarterly)).toBe(187.5)
  })

  it('is zero when nothing is held or the rate is zero', () => {
    const zeroRate = mkBond({ couponRatePct: 0 })
    expect(suggestedCouponAmount(zeroRate)).toBe(0)
    const redeemed: BondInvestment = {
      ...mkBond(),
      transactions: [
        { id: 'b', date: '2024-01-15', kind: 'buy', units: 10, unitPrice: 1000, accountIdTo: 'bank-1', amount: 10_000 },
        { id: 'r', date: '2029-01-15', kind: 'redeem', units: 10, unitPrice: 0, accountIdTo: 'bank-1', amount: 10_000 },
      ],
    }
    expect(suggestedCouponAmount(redeemed)).toBe(0)
  })
})

describe('persistence tolerance', () => {
  it('a store loaded from an older save with only FDs works with bond helpers', () => {
    // Older saves have no bond entries; the heterogeneous investments array
    // simply lacks them. Everything still computes.
    const legacy: Store = {
      ...createEmptyStore(),
      investments: [
        addInvestment(createEmptyStore(), {
          type: 'fixed_deposit',
          name: 'Old FD',
          currency: 'INR',
          principal: 5_000,
          fundingAccountId: '',
          brokerAccountId: null,
          startDate: '2020-01-01',
          maturityDate: '2025-01-01',
          interestRatePct: 7,
          interestPayout: 'on_maturity',
          maturityHandling: 'reinvest_all',
        }),
      ],
    }
    expect(netWorth({ accounts: [], actions: [], investments: legacy.investments, debts: [] })).toBe(5_000)
  })
})
describe('bond ledger guards (date-order running balance)', () => {
  // mkBond holds 10 units bought on 2024-01-15, maturing 2029-01-15.
  const laterBuy = (over: Partial<BondTransaction> = {}): BondTransaction =>
    txn({ kind: 'buy', units: 5, unitPrice: 1000, amount: 5_000, date: '2025-01-01', ...over })

  it('validateBondHistory rejects a dip below zero and ignores coupons', () => {
    expect(() =>
      validateBondHistory([
        txn({ kind: 'buy', units: 10, date: '2024-01-15' }),
        txn({ kind: 'redeem', units: 12, date: '2026-01-01' }),
      ]),
    ).toThrow(ValidationError)
    expect(() =>
      validateBondHistory([
        txn({ kind: 'buy', units: 10, date: '2024-01-15' }),
        txn({ date: '2025-01-15' }), // coupon: no unit change
        txn({ kind: 'redeem', units: 10, date: '2026-01-01' }),
      ]),
    ).not.toThrow()
  })

  it('rejects a redemption dated before enough units were bought', () => {
    const initial = mkBond().transactions[0]
    const bond: BondInvestment = {
      ...mkBond(),
      transactions: [initial, laterBuy()],
    }
    const store: Store = { ...withBond(bond) }
    // Final total (12) is within the 15 units held, but on 2024-06-01 only
    // the original 10 were bought — the backdated redeem must be refused.
    expect(() =>
      validateBondTransaction(store, bond.id, {
        date: '2024-06-01',
        kind: 'redeem',
        units: 12,
        unitPrice: 0,
        accountIdTo: 'bank-1',
        amount: 0,
      }),
    ).toThrow(/before enough units were bought/)
    // The same redemption dated after the second buy is fine.
    expect(() =>
      validateBondTransaction(store, bond.id, {
        date: '2025-06-01',
        kind: 'redeem',
        units: 12,
        unitPrice: 0,
        accountIdTo: 'bank-1',
        amount: 0,
      }),
    ).not.toThrow()
  })

  it('removeBondTransactionError guards a deletion that leaves redemptions unfunded', () => {
    const initial = mkBond().transactions[0]
    const bond: BondInvestment = {
      ...mkBond(),
      transactions: [
        initial,
        laterBuy({ id: 'txn-2' }),
        txn({ kind: 'redeem', units: 12, date: '2026-01-01', id: 'txn-3' }),
      ],
    }
    const store: Store = { ...withBond(bond) }
    // Deleting the second buy would strand the 12-unit redeem (only the
    // original 10 remain on its date).
    expect(removeBondTransactionError(store, bond.id, 'txn-2')).toMatch(
      /cannot be deleted/,
    )
    // Deleting the redeem is always safe; deleting the initial buy is not
    // (the redeem depends on it).
    expect(removeBondTransactionError(store, bond.id, 'txn-3')).toBeNull()
    expect(removeBondTransactionError(store, bond.id, initial.id)).toMatch(
      /cannot be deleted/,
    )
    expect(removeBondTransactionError(store, 'nope', 'txn-1')).toBe(
      'Bond does not exist.',
    )
  })

  it('restoreBondTransaction throws when the restored history is invalid', () => {
    const bond = mkBond()
    // Undoing a delete re-inserts the transaction at its slot and re-validates:
    // a redeem restored into a holding that never bought those units fails.
    expect(() =>
      restoreBondTransaction(
        { ...withBond(bond), investments: [{ ...bond, transactions: [] }] },
        bond.id,
        txn({ kind: 'redeem', units: 5, date: '2026-01-01' }),
        0,
      ),
    ).toThrow(ValidationError)
  })
})

describe('bond currency coherence', () => {
  const usdBank = (id: string): Account => ({
    ...bank(id),
    currency: 'USD',
  })

  it('rejects funding a bond from an account in another currency', () => {
    const store = storeWith([bank('bank-1'), usdBank('usd-1')])
    expect(() =>
      validateAddBond(store, bondPayload({ fundingAccountId: 'usd-1' })),
    ).toThrow(/currency/)
    expect(() =>
      validateAddBond(store, bondPayload({ fundingAccountId: 'bank-1' })),
    ).not.toThrow()
  })

  it('rejects a bond transaction that uses an account in another currency', () => {
    const store: Store = { ...withBond(mkBond()), accounts: [usdBank('usd-1')] }
    expect(() =>
      validateBondTransaction(store, store.investments[0].id as string, {
        date: '2024-06-01',
        kind: 'coupon',
        units: 0,
        unitPrice: 0,
        accountIdTo: 'usd-1',
        amount: 10,
      }),
    ).toThrow(/currency/)
  })
})
