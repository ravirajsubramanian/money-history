// Unit tests for stocks & mutual funds (securities).
//
// Model: a security is a unit-based holding with buy/redeem transactions.
// Each transaction has a fixed price/NAV per unit; extra charges are ignored.
// Buys may carry no account at all (an existing holding entered without any
// money transaction); redeems must pay into a bank or broker account.
import { describe, it, expect } from 'vitest'
import {
  accountBalance,
  accountBalanceAsOf,
} from '../../../sections/accounts/logic'
import {
  addSecurity,
  appendSecurityTransaction,
  currentUnitPrice,
  fundCategoryOf,
  recordSecurityTransaction,
  removeSecurityTransaction,
  removeSecurityTransactionError,
  restoreSecurityTransaction,
  securityUnits,
  validateAddSecurity,
} from '../../../sections/investments/securities/logic'
import {
  createEmptyStore,
} from '../../../core/storage'
import {
  hasLinkedRecords,
} from '../../../core/links'
import {
  investmentValue,
} from '../../../sections/investments/valuation'
import {
  netWorth,
  netWorthAsOf,
} from '../../../core/netWorth'
import {
  ValidationError,
} from '../../../shared/errors'
import type {
  Account,
} from '../../../sections/accounts/types'
import type {
  AddSecurityPayload,
  AddSecurityTransactionPayload,
  SecurityInvestment,
} from '../../../sections/investments/securities/types'
import type {
  Store,
} from '../../../core/types'
import { createEmptyAdvanceTaxCalculator } from '../../tools/logic'
import { createEmptyDiaryState } from '../../diary/logic'

const account = (
  id: string,
  accountType: Account['accountType'] = 'savings',
  openingBalance = 0,
): Account => ({
  id,
  name: id,
  bank: 'Bank',
  accountType,
  currency: 'INR',
  openingBalance,
})

const buyPayload = (
  over: Partial<AddSecurityTransactionPayload> = {},
): AddSecurityTransactionPayload => ({
  date: '2024-03-01',
  kind: 'buy',
  units: 10,
  unitPrice: 100,
  accountIdFrom: 'bank-1',
  accountIdTo: '',
  ...over,
})

const redeemPayload = (
  over: Partial<AddSecurityTransactionPayload> = {},
): AddSecurityTransactionPayload => ({
  date: '2024-04-01',
  kind: 'redeem',
  units: 5,
  unitPrice: 120,
  accountIdFrom: null,
  accountIdTo: 'bank-1',
  ...over,
})

const storeWith = (
  accounts: Account[],
  investments: Store['investments'] = [],
): Store => ({ accounts, actions: [], templates: [], investments, debts: [], tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] }, tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] }, diary: createEmptyDiaryState() })

// A stock holding with one buy already applied.
const stockWith = (buy: Partial<AddSecurityTransactionPayload> = {}) => {
  const base = storeWith([account('bank-1', 'savings', 10_000)])
  const inv = addSecurity(base, {
    type: 'stock',
    name: 'Reliance',
    currency: 'INR',
  }) as SecurityInvestment
  const seed = storeWith(base.accounts, [inv])
  const tx = recordSecurityTransaction(seed, inv.id, buyPayload(buy))
  const withTx: SecurityInvestment = { ...inv, transactions: [tx] }
  return { store: storeWith(base.accounts, [withTx]), inv: withTx }
}

describe('addSecurity', () => {
  it('constructs an empty stocks holding', () => {
    const payload: AddSecurityPayload = {
      type: 'stock',
      name: 'Reliance',
      currency: 'INR',
    }
    const inv = addSecurity(createEmptyStore(), payload)
    expect(inv.type).toBe('stock')
    expect(inv.name).toBe('Reliance')
    expect((inv as SecurityInvestment).transactions).toEqual([])
    // Stocks never carry a fund category.
    expect('fundCategory' in inv).toBe(false)
  })

  it('records the fund category on a mutual fund, defaulting to equity', () => {
    const debt = addSecurity(createEmptyStore(), {
      type: 'mutual_fund',
      name: 'Debt Fund',
      currency: 'INR',
      fundCategory: 'debt',
    })
    expect(debt.fundCategory).toBe('debt')
    const defaulted = addSecurity(createEmptyStore(), {
      type: 'mutual_fund',
      name: 'Index Fund',
      currency: 'INR',
    })
    expect(defaulted.fundCategory).toBe('equity')
  })

  it('reports the fund category of mutual funds only', () => {
    const mf = addSecurity(createEmptyStore(), {
      type: 'mutual_fund',
      name: 'Gold Fund',
      currency: 'INR',
      fundCategory: 'gold',
    })
    expect(fundCategoryOf(mf)).toBe('gold')
    expect(
      fundCategoryOf(
        addSecurity(createEmptyStore(), {
          type: 'stock',
          name: 'Reliance',
          currency: 'INR',
        }),
      ),
    ).toBe(null)
  })

  it('rejects an empty name', () => {
    expect(() =>
      validateAddSecurity(createEmptyStore(), {
        type: 'mutual_fund',
        name: '  ',
        currency: 'INR',
      }),
    ).toThrow(ValidationError)
  })
})

// A store holding a fresh, empty security named X.
const emptySecurity = (
  accounts: Account[],
  type: 'stock' | 'mutual_fund' = 'stock',
) => {
  const base = storeWith(accounts)
  const inv = addSecurity(base, { type, name: 'X', currency: 'INR' })
  return { base: storeWith(accounts, [inv]), inv }
}

describe('recordSecurityTransaction', () => {
  it('buys units from a bank account', () => {
    const { store, inv } = stockWith()
    expect(securityUnits(inv)).toBe(10)
    expect(investmentValue(inv)).toBe(1000)
    const bank = store.accounts[0]
    expect(accountBalance(bank, [], store.investments)).toBe(9000)
  })

  it('records a buy with no money transaction', () => {
    const base = storeWith([account('bank-1', 'savings', 10_000)])
    const inv = addSecurity(base, {
      type: 'mutual_fund',
      name: 'PPFAS Flexi Cap',
      currency: 'INR',
    }) as SecurityInvestment
    const seed = storeWith(base.accounts, [inv])
    const tx = recordSecurityTransaction(seed, inv.id, buyPayload({
      accountIdFrom: null,
    }))
    expect(tx.accountIdFrom).toBeNull()
    const withTx: Store = {
      ...base,
      investments: [{ ...inv, transactions: [tx] }],
    }
    // No account was touched; the value still shows up in net worth.
    expect(accountBalance(base.accounts[0], [], withTx.investments)).toBe(
      10_000,
    )
    expect(netWorth({ ...base, investments: withTx.investments })).toBe(11_000)
  })

  it('redeems units into a bank account', () => {
    const { store, inv } = stockWith()
    const withRedeem: Store = {
      ...store,
      investments: [
        {
          ...inv,
          transactions: [
            ...inv.transactions,
            recordSecurityTransaction(store, inv.id, redeemPayload()),
          ],
        },
      ],
    }
    const held = securityUnits(withRedeem.investments[0] as SecurityInvestment)
    expect(held).toBe(5)
    // 10 bought at 100 (-1000) then 5 redeemed at 120 (+600) => 9600.
    expect(accountBalance(store.accounts[0], [], withRedeem.investments)).toBe(
      9600,
    )
    // Latest price wins: 5 units at the 120 NAV. The redeemed units sold
    // above the buy price, so net worth grew by the 20/unit difference.
    expect(investmentValue(withRedeem.investments[0])).toBe(600)
    expect(netWorth({ ...store, investments: withRedeem.investments })).toBe(10_200)
  })

  it('rejects a buy from a credit card', () => {
    const { base, inv } = emptySecurity([account('card-1', 'credit_card')])
    expect(() =>
      recordSecurityTransaction(base, inv.id, buyPayload({ accountIdFrom: 'card-1' })),
    ).toThrow(/bank or broker account/)
  })

  it('allows a broker account as the buy source', () => {
    const { base, inv } = emptySecurity([account('broker-1', 'broker', 5_000)])
    const tx = recordSecurityTransaction(
      base,
      inv.id,
      buyPayload({ accountIdFrom: 'broker-1' }),
    )
    expect(
      accountBalance(
        base.accounts[0],
        [],
        [{ ...(inv as SecurityInvestment), transactions: [tx] }],
      ),
    ).toBe(4000)
  })

  it('rejects a redeem with no destination account', () => {
    const { base, inv } = emptySecurity([account('bank-1')])
    expect(() =>
      recordSecurityTransaction(
        base,
        inv.id,
        redeemPayload({ accountIdTo: '' }),
      ),
    ).toThrow(/bank or broker account/)
  })

  it('rejects redeeming more units than held', () => {
    const { store, inv } = stockWith()
    expect(() =>
      recordSecurityTransaction(store, inv.id, redeemPayload({ units: 11 })),
    ).toThrow(/more than the 10 units held/)
  })

  it('tolerates floating-point noise when redeeming a partial holding', () => {
    // Buy 0.3, redeem 0.1: the remaining holding is 0.19999999999999998.
    // Redeeming 0.2 must succeed — without the epsilon, 0.2 > held and the
    // redeem would be wrongly rejected.
    const base = storeWith([account('bank-1')])
    const inv = addSecurity(base, {
      type: 'mutual_fund',
      name: 'Fractional',
      currency: 'INR',
    }) as SecurityInvestment
    const seed = storeWith(base.accounts, [inv])
    const afterBuy = appendSecurityTransaction(
      seed,
      inv.id,
      recordSecurityTransaction(seed, inv.id, buyPayload({
        units: 0.3,
        unitPrice: 20,
      })),
    )
    const storeAfterBuy = { ...seed, investments: afterBuy }
    const afterRedeem = appendSecurityTransaction(
      storeAfterBuy,
      inv.id,
      recordSecurityTransaction(storeAfterBuy, inv.id, redeemPayload({
        units: 0.1,
        unitPrice: 20,
      })),
    )
    const storeAfterRedeem = { ...seed, investments: afterRedeem }
    const held = securityUnits(afterRedeem[0] as SecurityInvestment)
    expect(held).toBe(0.19999999999999998) // float noise is real…
    expect(() =>
      recordSecurityTransaction(
        storeAfterRedeem,
        inv.id,
        redeemPayload({ units: 0.2, unitPrice: 20 }),
      ),
    ).not.toThrow()
    expect(() =>
      recordSecurityTransaction(
        storeAfterRedeem,
        inv.id,
        redeemPayload({ units: 1, unitPrice: 20 }),
      ),
    ).toThrow(ValidationError)
  })

  it('rejects non-positive units or price', () => {
    const { store, inv } = stockWith()
    expect(() =>
      recordSecurityTransaction(store, inv.id, buyPayload({ units: 0 })),
    ).toThrow(ValidationError)
    expect(() =>
      recordSecurityTransaction(store, inv.id, buyPayload({ unitPrice: -5 })),
    ).toThrow(ValidationError)
  })

  it('rejects a transaction on a fixed deposit', () => {
    const base = storeWith([account('bank-1')])
    // A fixed deposit exists in the store but has no transactions.
    const fd: Store['investments'] = [
      {
        id: 'fd-1',
        type: 'fixed_deposit',
        name: 'FD',
        currency: 'INR',
        principal: 1000,
        fundingAccountId: 'bank-1',
        brokerAccountId: null,
        startDate: '2024-01-01',
        maturityDate: '2029-01-01',
        interestRatePct: null,
        interestPayout: 'on_maturity',
        maturityHandling: 'reinvest_all',
      },
    ]
    expect(() =>
      recordSecurityTransaction(
        { ...base, investments: fd },
        'fd-1',
        buyPayload(),
      ),
    ).toThrow(/does not exist/)
  })
})

describe('account deletion guard', () => {
  it('blocks deleting an account referenced by a security transaction', () => {
    const { store } = stockWith()
    // The buy draws from bank-1, so bank-1 is referenced.
    expect(hasLinkedRecords(store, 'bank-1')).toBe(true)
    // An unreferenced account is still deletable.
    expect(hasLinkedRecords(store, 'bank-9')).toBe(false)
  })

  it('blocks deleting a broker account used as a buy source', () => {
    const { base, inv } = emptySecurity([account('broker-1', 'broker', 5_000)])
    expect(hasLinkedRecords(base, 'broker-1')).toBe(false)
    const tx = recordSecurityTransaction(
      base,
      inv.id,
      buyPayload({ accountIdFrom: 'broker-1' }),
    )
    const seeded = { ...base, investments: [{ ...(inv as SecurityInvestment), transactions: [tx] }] }
    expect(hasLinkedRecords(seeded, 'broker-1')).toBe(true)
  })

  it('blocks deleting an FD funding account', () => {
    const base = storeWith([account('bank-1')])
    const fd: Store['investments'] = [
      {
        id: 'fd-1',
        type: 'fixed_deposit',
        name: 'FD',
        currency: 'INR',
        principal: 1000,
        fundingAccountId: 'bank-1',
        brokerAccountId: null,
        startDate: '2024-01-01',
        maturityDate: '2029-01-01',
        interestRatePct: null,
        interestPayout: 'on_maturity',
        maturityHandling: 'reinvest_all',
      },
    ]
    expect(hasLinkedRecords({ ...base, investments: fd }, 'bank-1')).toBe(true)
  })
})

describe('securities in balances and net worth', () => {
  it('values a security at units times the latest recorded price', () => {
    const { store, inv } = stockWith()
    const later: SecurityInvestment = {
      ...inv,
      transactions: [
        ...inv.transactions,
        {
          id: 'tx-2',
          date: '2024-06-01',
          kind: 'buy',
          units: 2,
          unitPrice: 150,
          accountIdFrom: null,
          accountIdTo: '',
        },
      ],
    }
    expect(securityUnits(later)).toBe(12)
    expect(currentUnitPrice(later)).toBe(150)
    expect(investmentValue(later)).toBe(1800)
    expect(
      netWorth({ ...store, investments: [later] }),
    ).toBe(10_000 - 1000 + 1800)
  })

  it('ignores transactions after the snapshot cutoff', () => {
    const { store, inv } = stockWith()
    const withLater: SecurityInvestment = {
      ...inv,
      transactions: [
        ...inv.transactions,
        {
          id: 'tx-2',
          date: '2024-06-01',
          kind: 'redeem',
          units: 10,
          unitPrice: 100,
          accountIdFrom: null,
          accountIdTo: 'bank-1',
        },
      ],
    }
    const investments = [withLater]
    expect(
      accountBalanceAsOf(store.accounts[0], [], '2024-05-01', investments),
    ).toBe(9000)
    expect(accountBalanceAsOf(store.accounts[0], [], '2024-06-01', investments)).toBe(
      10_000,
    )
    expect(
      netWorthAsOf(
        { accounts: store.accounts, actions: [], investments, debts: [] },
        '2024-05-01',
      ),
    ).toBe(10_000)
    expect(
      netWorthAsOf(
        { accounts: store.accounts, actions: [], investments, debts: [] },
        '2024-06-01',
      ),
    ).toBe(10_000)
  })
})

describe('securities transaction removal and undo', () => {
  it('rejects a backdated redeem that dips the running balance below zero', () => {
    const { store, inv } = stockWith({ date: '2024-03-01', units: 10 })
    expect(() =>
      recordSecurityTransaction(
        store,
        inv.id,
        redeemPayload({ date: '2024-02-01', units: 5 }),
      ),
    ).toThrow(ValidationError)
    // The same redeem dated after the buy is fine.
    expect(() =>
      recordSecurityTransaction(
        store,
        inv.id,
        redeemPayload({ date: '2024-04-01', units: 5 }),
      ),
    ).not.toThrow()
  })

  it('refuses to delete a buy that funds retained redemptions', () => {
    const { store, inv } = stockWith()
    const buy = inv.transactions[0]
    const redeem = recordSecurityTransaction(store, inv.id, redeemPayload())
    const withBoth: Store = {
      ...store,
      investments: [
        { ...inv, transactions: [...inv.transactions, redeem] },
      ],
    }
    expect(
      removeSecurityTransactionError(withBoth, inv.id, buy.id),
    ).toBeTruthy()
    // Deleting the redeem instead is safe.
    expect(removeSecurityTransactionError(withBoth, inv.id, redeem.id)).toBeNull()
  })

  it('restores a deleted transaction at its original position', () => {
    const { store, inv } = stockWith()
    const second = recordSecurityTransaction(
      store,
      inv.id,
      buyPayload({ unitPrice: 200 }),
    )
    const withBoth: Store = {
      ...store,
      investments: [
        { ...inv, transactions: [...inv.transactions, second] },
      ],
    }
    const next = removeSecurityTransaction(withBoth, inv.id, inv.transactions[0].id)
    const restored = restoreSecurityTransaction(
      { ...withBoth, investments: next },
      inv.id,
      inv.transactions[0],
      0,
    )
    // Same-day buys keep recording order, so the newest price (200) wins.
    expect(currentUnitPrice(restored[0] as SecurityInvestment)).toBe(200)
    expect(securityUnits(restored[0] as SecurityInvestment)).toBe(20)
  })

  it('refuses an undo that would make the holding invalid', () => {
    const { store, inv } = stockWith() // a buy of 10 units
    const buy = inv.transactions[0]
    const staleRedeem = {
      id: 'tx-1',
      date: '2024-04-01',
      kind: 'redeem' as const,
      units: 5,
      unitPrice: 120,
      accountIdFrom: null,
      accountIdTo: 'bank-1',
    }
    // The stale redeem was deleted, and a newer redeem of all 10 units was
    // recorded in its place; restoring the old one would leave -5 units.
    const newer: Store = {
      ...store,
      investments: [
        {
          ...inv,
          transactions: [
            buy,
            { ...staleRedeem, id: 'tx-2', units: 10, date: '2024-04-02' },
          ],
        },
      ],
    }
    expect(() =>
      restoreSecurityTransaction(newer, inv.id, staleRedeem, 1),
    ).toThrow(ValidationError)
    // Restoring it into a holding that still backs it works.
    expect(() =>
      restoreSecurityTransaction(store, inv.id, staleRedeem, 1),
    ).not.toThrow()
  })

  it('removes a transaction and restores it on undo', () => {
    const { store, inv } = stockWith()
    const tx = inv.transactions[0]
    const next = removeSecurityTransaction(store, inv.id, tx.id)
    expect(securityUnits(next[0] as SecurityInvestment)).toBe(0)
    expect(investmentValue(next[0])).toBe(0)
    const restored = restoreSecurityTransaction(
      { ...store, investments: next },
      inv.id,
      tx,
      0,
    )
    expect(securityUnits(restored[0] as SecurityInvestment)).toBe(10)
  })
})