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
  addSecurity,
  appendSecurityTransaction,
  createEmptyStore,
  currentUnitPrice,
  investmentValue,
  netWorth,
  netWorthAsOf,
  recordSecurityTransaction,
  removeSecurityTransaction,
  restoreSecurityTransaction,
  securityUnits,
  validateAddSecurity,
  ValidationError,
} from './storeLogic'
import type {
  Account,
  AddSecurityPayload,
  AddSecurityTransactionPayload,
  SecurityInvestment,
  Store,
} from './types'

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
): Store => ({ accounts, actions: [], templates: [], investments })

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
    expect(netWorth(base.accounts, [], withTx.investments)).toBe(11_000)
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
    expect(netWorth(store.accounts, [], withRedeem.investments)).toBe(10_200)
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

  it('tolerates floating-point noise when redeeming everything', () => {
    // 0.1 + 0.2 = 0.30000000000000004; redeeming the exact sum must not be
    // rejected by the epsilon-free comparison.
    const base = storeWith([account('bank-1')])
    const inv = addSecurity(base, {
      type: 'mutual_fund',
      name: 'Fractional',
      currency: 'INR',
    }) as SecurityInvestment
    const seed = storeWith(base.accounts, [inv])
    let store = seed
    for (const units of [0.1, 0.2]) {
      const tx = recordSecurityTransaction(store, inv.id, buyPayload({
        units,
        unitPrice: 20,
      }))
      store = {
        ...store,
        investments: appendSecurityTransaction(store, inv.id, tx),
      }
    }
    const held = securityUnits(
      store.investments[0] as SecurityInvestment,
    )
    expect(held).not.toBe(0.3) // float noise is real…
    expect(() =>
      recordSecurityTransaction(store, inv.id, redeemPayload({
        units: held,
        unitPrice: 20,
      })),
    ).not.toThrow()
    expect(() =>
      recordSecurityTransaction(store, inv.id, redeemPayload({
        units: held + 1,
        unitPrice: 20,
      })),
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
      netWorth(store.accounts, [], [later]),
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
    expect(netWorthAsOf(store.accounts, [], '2024-05-01', investments)).toBe(
      10_000,
    )
    expect(netWorthAsOf(store.accounts, [], '2024-06-01', investments)).toBe(
      10_000,
    )
  })
})

describe('securities transaction removal and undo', () => {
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
    )
    expect(securityUnits(restored[0] as SecurityInvestment)).toBe(10)
  })
})