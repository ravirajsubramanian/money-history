// Unit tests for the Accounts section's pure logic: balance corrections
// (an editable balance recorded as history, never a silent overwrite), the
// derived balance's handling of them, and the debts-section link helper.
import { describe, it, expect } from 'vitest'
import {
  accountBalance,
  accountBalanceAsOf,
  balances,
  correctBalance,
  correctBalanceReasons,
  createBalanceCorrection,
  hasDebtAccounts,
  validateCorrectBalance,
} from './logic'
import { createEmptyStore } from '../../core/storage'
import { netWorth, netWorthAsOf } from '../../core/netWorth'
import { todayISO } from '../../shared/format'
import type { Account } from './types'
import type { Action } from '../cash-flow/types'
import type { Store } from '../../core/types'

const bank = (id: string, openingBalance = 0, over: Partial<Account> = {}): Account => ({
  id,
  name: id,
  bank: 'Bank',
  accountType: 'savings',
  currency: 'INR',
  openingBalance,
  ...over,
})

const transfer = (over: Partial<Action> = {}): Action => ({
  id: 'a1',
  type: 'transfer',
  date: '2024-02-01',
  amount: 100,
  currency: 'INR',
  accountIdFrom: 'other',
  accountIdTo: 'acct',
  sourceLabel: 'Transfer from other to acct',
  notes: '',
  status: 'manual',
  ...over,
})

describe('validateCorrectBalance', () => {
  const account = bank('acct', 1000)

  it('refuses a non-finite corrected balance', () => {
    expect(() =>
      validateCorrectBalance(account, [], [], { newBalance: NaN }),
    ).toThrow('Enter a valid corrected balance.')
  })

  it('refuses a zero adjustment (a correction that changes nothing)', () => {
    expect(() =>
      validateCorrectBalance(account, [], [], { newBalance: 1000 }),
    ).toThrow('The balance already matches')
  })

  it('refuses a sub-paise adjustment (it would display as ±₹0.00)', () => {
    expect(() =>
      validateCorrectBalance(account, [], [], { newBalance: 1000.001 }),
    ).toThrow('The balance already matches')
  })

  it('refuses an adjustment whose difference overflows to Infinity', () => {
    // Two finite balances of opposite ~1e308 magnitudes: the difference is
    // not finite, and the load-time normalizer would silently drop such an
    // entry on the next reload — refuse it up front instead.
    const huge = bank('huge', Number.MAX_VALUE)
    expect(() =>
      validateCorrectBalance(huge, [], [], {
        newBalance: -Number.MAX_VALUE,
      }),
    ).toThrow('Enter a valid corrected balance.')
  })

  it('accepts a positive and a negative adjustment, and a negative target', () => {
    expect(() =>
      validateCorrectBalance(account, [], [], { newBalance: 1500 }),
    ).not.toThrow()
    expect(() =>
      validateCorrectBalance(account, [], [], { newBalance: 250 }),
    ).not.toThrow()
    expect(() =>
      validateCorrectBalance(account, [], [], { newBalance: -100 }),
    ).not.toThrow()
  })

  it('validates against the derived balance, not the opening balance', () => {
    // An inflow moved the derived balance to 1100; correcting to 1000 (the
    // opening figure) is a real −100 adjustment, not a no-op.
    const withInflow = [transfer({ accountIdTo: 'acct' })]
    expect(() =>
      validateCorrectBalance(account, withInflow, [], { newBalance: 1000 }),
    ).not.toThrow()
  })
})

describe('correctBalanceReasons', () => {
  it('is the single source the modal gate and the validator share', () => {
    expect(correctBalanceReasons(1000, NaN)).toEqual([
      'Enter a valid corrected balance.',
    ])
    expect(correctBalanceReasons(1000, 1000)).toEqual([
      'The balance already matches — enter a different amount to record a correction.',
    ])
    expect(correctBalanceReasons(1000, 1200)).toEqual([])
    expect(correctBalanceReasons(1000, 800)).toEqual([])
  })

  it('refuses an adjustment whose difference overflows to Infinity', () => {
    expect(
      correctBalanceReasons(Number.MAX_VALUE, -Number.MAX_VALUE),
    ).toEqual(['Enter a valid corrected balance.'])
  })
})

describe('createBalanceCorrection', () => {
  const account = bank('acct', 1000)

  it('records today, the old and new balances and the delta', () => {
    const c = createBalanceCorrection(account, [], [], {
      newBalance: 1500,
      reason: 'Untracked interest credit',
    })
    expect(c.date).toBe(todayISO())
    expect(c.oldBalance).toBe(1000)
    expect(c.newBalance).toBe(1500)
    expect(c.delta).toBe(500)
    expect(c.reason).toBe('Untracked interest credit')
    expect(c.id).toBeTruthy()
  })

  it('trims the reason and omits it when blank', () => {
    const trimmed = createBalanceCorrection(account, [], [], {
      newBalance: 900,
      reason: '  a fee  ',
    })
    expect(trimmed.reason).toBe('a fee')
    const blank = createBalanceCorrection(account, [], [], {
      newBalance: 900,
      reason: '   ',
    })
    expect(blank.reason).toBeUndefined()
    const missing = createBalanceCorrection(account, [], [], {
      newBalance: 900,
    })
    expect(missing.reason).toBeUndefined()
  })

  it('computes the delta against the current derived balance, not the form', () => {
    const withInflow = [transfer({ accountIdTo: 'acct', amount: 250 })]
    const c = createBalanceCorrection(account, withInflow, [], {
      newBalance: 1150,
    })
    expect(c.oldBalance).toBe(1250)
    expect(c.delta).toBe(-100)
    expect(c.newBalance).toBe(1150)
  })
})

describe('correctBalance (append)', () => {
  it('appends the correction to the account immutably', () => {
    const store: Store = { ...createEmptyStore(), accounts: [bank('a'), bank('b')] }
    const correction = {
      id: 'c1',
      date: todayISO(),
      oldBalance: 0,
      newBalance: 50,
      delta: 50,
    }
    const accounts = correctBalance(store, 'a', correction)
    expect(accounts[0].corrections).toEqual([correction])
    expect(accounts[1].corrections).toBeUndefined()
    // The original store is untouched.
    expect(store.accounts[0].corrections).toBeUndefined()
  })
})

describe('accountBalance with corrections', () => {
  it('applies the delta on top of actions', () => {
    const account = bank('acct', 1000, {
      corrections: [
        { id: 'c1', date: '2024-03-01', oldBalance: 1100, newBalance: 1050, delta: -50 },
      ],
    })
    const actions = [transfer({ accountIdTo: 'acct', amount: 100 })]
    expect(accountBalance(account, actions, [])).toBe(1050)
  })

  it('accumulates multiple corrections', () => {
    const account = bank('acct', 1000, {
      corrections: [
        { id: 'c1', date: '2024-03-01', oldBalance: 1000, newBalance: 1200, delta: 200 },
        { id: 'c2', date: '2024-04-01', oldBalance: 1200, newBalance: 900, delta: -300 },
      ],
    })
    expect(accountBalance(account, [], [])).toBe(900)
  })

  it('leaves a legacy record without corrections unchanged', () => {
    const account: Account = {
      id: 'acct',
      name: 'acct',
      bank: 'Bank',
      accountType: 'savings',
      currency: 'INR',
      openingBalance: 1000,
    }
    expect(accountBalance(account, [], [])).toBe(1000)
    expect(balances([account], [], [])).toEqual({ acct: 1000 })
  })
})

describe('accountBalanceAsOf with corrections', () => {
  const account = bank('acct', 1000, {
    corrections: [
      { id: 'c1', date: '2024-03-01', oldBalance: 1000, newBalance: 1500, delta: 500 },
    ],
  })

  it('includes corrections dated on or before the cutoff (inclusive)', () => {
    expect(accountBalanceAsOf(account, [], '2024-03-01', [])).toBe(1500)
  })

  it('excludes corrections dated after the cutoff', () => {
    expect(accountBalanceAsOf(account, [], '2024-02-29', [])).toBe(1000)
  })
})

describe('net worth with corrections', () => {
  it('flows the corrected balance into net worth and as-of views', () => {
    const account = bank('acct', 1000, {
      corrections: [
        { id: 'c1', date: '2024-03-01', oldBalance: 1000, newBalance: 1500, delta: 500 },
      ],
    })
    const snapshot = {
      accounts: [account],
      actions: [],
      investments: [],
      debts: [],
    }
    expect(netWorth(snapshot)).toBe(1500)
    expect(netWorthAsOf(snapshot, '2024-03-01')).toBe(1500)
    expect(netWorthAsOf(snapshot, '2024-02-01')).toBe(1000)
  })
})

describe('hasDebtAccounts', () => {
  const card = bank('card', 0, { accountType: 'credit_card' })

  it('is false with only bank accounts and no debts', () => {
    expect(hasDebtAccounts([bank('a')], [])).toBe(false)
  })

  it('is true with a credit-card account', () => {
    expect(hasDebtAccounts([bank('a'), card], [])).toBe(true)
  })

  it('is true with a tracked debt', () => {
    expect(hasDebtAccounts([bank('a')], [{ id: 'd1' }])).toBe(true)
  })

  it('is true with both', () => {
    expect(hasDebtAccounts([card], [{ id: 'd1' }])).toBe(true)
  })

  it('is false with nothing at all', () => {
    expect(hasDebtAccounts([], [])).toBe(false)
  })
})