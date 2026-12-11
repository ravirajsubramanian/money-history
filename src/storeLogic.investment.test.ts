// Unit tests for the Investment entity (starting with fixed deposits).
//
// Model: an FD is an asset separate from accounts. Its principal is deducted
// from the funding bank account, and its value is added to net worth, so the
// funding move itself leaves net worth unchanged.
import { describe, it, expect } from 'vitest'
import {
  accountBalance,
  accountBalanceAsOf,
  addInvestment,
  createEmptyStore,
  netWorth,
  netWorthAsOf,
  removeInvestment,
  restoreInvestment,
  validateAddInvestment,
  ValidationError,
} from './storeLogic'
import { parseStoreJson } from './dataTransfer'
import type {
  Account,
  AddInvestmentPayload,
  Investment,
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

const fdPayload = (
  over: Partial<AddInvestmentPayload> = {},
): AddInvestmentPayload => ({
  type: 'fixed_deposit',
  name: 'Emergency Fund FD',
  currency: 'INR',
  principal: 10_000,
  fundingAccountId: 'bank-1',
  brokerAccountId: null,
  startDate: '2024-01-15',
  maturityDate: '2029-01-15',
  interestRatePct: 7.1,
  interestPayout: 'on_maturity',
  maturityHandling: 'reinvest_all',
  ...over,
})

const fd = (over: Partial<Investment> = {}): Investment => ({
  ...addInvestment(createEmptyStore(), fdPayload()),
  ...over,
}) as Investment

const storeWith = (accounts: Account[]): Store => ({
  accounts,
  actions: [],
  templates: [],
  investments: [],
})

describe('addInvestment', () => {
  it('constructs a fixed deposit from the payload', () => {
    const store = storeWith([bank('bank-1')])
    const inv = addInvestment(store, fdPayload({ brokerAccountId: 'bank-2' }))
    expect(inv.type).toBe('fixed_deposit')
    expect(inv.name).toBe('Emergency Fund FD')
    expect(inv.principal).toBe(10_000)
    expect(inv.fundingAccountId).toBe('bank-1')
    expect(inv.brokerAccountId).toBe('bank-2')
    expect(inv.interestRatePct).toBe(7.1)
    expect(inv.interestPayout).toBe('on_maturity')
    expect(inv.maturityHandling).toBe('reinvest_all')
  })
})

describe('validateAddInvestment', () => {
  const store = storeWith([bank('bank-1'), bank('bank-2'), card('card-1')])

  it('accepts a valid FD payload', () => {
    expect(() => validateAddInvestment(store, fdPayload())).not.toThrow()
  })

  it('rejects a non-positive principal', () => {
    expect(() =>
      validateAddInvestment(store, fdPayload({ principal: 0 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddInvestment(store, fdPayload({ principal: -100 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddInvestment(store, fdPayload({ principal: NaN })),
    ).toThrow(ValidationError)
  })

  it('rejects a missing funding account', () => {
    expect(() =>
      validateAddInvestment(store, fdPayload({ fundingAccountId: 'nope' })),
    ).toThrow(ValidationError)
  })

  it('rejects funding from a credit card', () => {
    expect(() =>
      validateAddInvestment(store, fdPayload({ fundingAccountId: 'card-1' })),
    ).toThrow(/bank account/)
  })

  it('rejects a missing broker account but allows null', () => {
    expect(() =>
      validateAddInvestment(store, fdPayload({ brokerAccountId: 'nope' })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddInvestment(
        store,
        fdPayload({ brokerAccountId: 'bank-2' }),
      ),
    ).not.toThrow()
  })

  it('rejects a maturity date before the start date', () => {
    expect(() =>
      validateAddInvestment(
        store,
        fdPayload({ maturityDate: '2024-01-14' }),
      ),
    ).toThrow(ValidationError)
  })

  it('rejects missing dates', () => {
    expect(() =>
      validateAddInvestment(store, fdPayload({ maturityDate: '' })),
    ).toThrow(ValidationError)
  })

  it('rejects a negative interest rate but allows null', () => {
    expect(() =>
      validateAddInvestment(store, fdPayload({ interestRatePct: -1 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddInvestment(store, fdPayload({ interestRatePct: null })),
    ).not.toThrow()
  })
})

describe('investment balances and net worth', () => {
  const accounts = [bank('bank-1', 30_000)]
  const inv = fd({ fundingAccountId: 'bank-1' })
  const investments = [inv]

  it('the FD principal is deducted from the funding bank account', () => {
    expect(accountBalance(accounts[0], [], investments)).toBe(20_000)
  })

  it('funding an FD leaves net worth unchanged', () => {
    // Bank drops by the principal, the investment adds it back.
    expect(netWorth(accounts, [], investments)).toBe(30_000)
  })

  it('an FD funded after the cutoff is ignored by the snapshot', () => {
    expect(accountBalanceAsOf(accounts[0], [], '2024-01-14', investments)).toBe(
      30_000,
    )
    expect(accountBalanceAsOf(accounts[0], [], '2024-01-15', investments)).toBe(
      20_000,
    )
    expect(netWorthAsOf(accounts, [], '2024-01-14', investments)).toBe(30_000)
    expect(netWorthAsOf(accounts, [], '2024-01-15', investments)).toBe(30_000)
  })

  it('multiple FDs from the same account stack up', () => {
    const second = { ...inv, id: 'fd-2' }
    expect(accountBalance(accounts[0], [], [inv, second])).toBe(10_000)
    expect(netWorth(accounts, [], [inv, second])).toBe(30_000)
  })

  it('FDs funded from other accounts do not affect this one', () => {
    const withTwo = [bank('bank-1', 30_000), bank('bank-2', 5_000)]
    const other = { ...inv, fundingAccountId: 'bank-2' }
    expect(accountBalance(withTwo[0], [], [other])).toBe(30_000)
    expect(accountBalance(withTwo[1], [], [other])).toBe(-5_000)
  })
})

describe('investment removal and undo', () => {
  it('removeInvestment drops it and restoreInvestment re-adds it', () => {
    const inv1 = fd()
    const withInv: Store = {
      ...storeWith([bank('bank-1')]),
      investments: [inv1],
    }
    expect(removeInvestment(withInv, inv1.id)).toHaveLength(0)
    // Undo restores into the store the investment was removed from.
    const removedFrom: Store = { ...withInv, investments: [] }
    expect(restoreInvestment(removedFrom, inv1)).toEqual([inv1])
  })
})

describe('import validation for investments', () => {
  const base = {
    accounts: [bank('bank-1'), card('card-1')],
    actions: [],
    templates: [],
  }

  const wrap = (investments: unknown) =>
    JSON.stringify({ ...base, investments })

  const validInv = {
    id: 'inv-1',
    type: 'fixed_deposit',
    name: 'Emergency Fund FD',
    currency: 'INR',
    principal: 10_000,
    fundingAccountId: 'bank-1',
    brokerAccountId: null,
    startDate: '2024-01-15',
    maturityDate: '2029-01-15',
    interestRatePct: 7.1,
    interestPayout: 'on_maturity',
    maturityHandling: 'reinvest_all',
  }

  it('accepts a valid fixed deposit', () => {
    const result = parseStoreJson(wrap([validInv]))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.store.investments).toHaveLength(1)
    }
  })

  it('treats a missing investments array as empty (old backups)', () => {
    const result = parseStoreJson(
      JSON.stringify({ ...base }),
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.store.investments).toEqual([])
    }
  })

  it('rejects an FD funded from a non-bank account', () => {
    const result = parseStoreJson(
      wrap([{ ...validInv, fundingAccountId: 'card-1' }]),
    )
    expect(result.ok).toBe(false)
  })

  it('rejects an FD with a non-positive principal', () => {
    const result = parseStoreJson(wrap([{ ...validInv, principal: 0 }]))
    expect(result.ok).toBe(false)
  })

  it('rejects an FD with an unknown broker account', () => {
    const result = parseStoreJson(
      wrap([{ ...validInv, brokerAccountId: 'nope' }]),
    )
    expect(result.ok).toBe(false)
  })

  it('rejects an FD with an unknown interest payout mode', () => {
    const result = parseStoreJson(
      wrap([{ ...validInv, interestPayout: 'quarterly' }]),
    )
    expect(result.ok).toBe(false)
  })

  it('rejects an unknown investment type', () => {
    const result = parseStoreJson(wrap([{ ...validInv, type: 'stocks' }]))
    expect(result.ok).toBe(false)
  })
})