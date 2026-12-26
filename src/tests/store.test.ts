import { describe, it, expect } from 'vitest'
import {
  createEmptyStore,
  loadStore,
  saveStore,
} from '../core/storage'
import { createEmptyAdvanceTaxCalculator } from '../sections/tools/logic'
import { createEmptyDiaryState } from '../sections/diary/logic'
import {
  accountBalance,
  balances,
} from '../sections/accounts/logic'
import {
  netWorth,
} from '../core/netWorth'
import {
  validateAddAction,
  addAction,
} from '../sections/cash-flow/logic'
import type {
  AddActionPayload,
} from '../sections/cash-flow/types'
import {
  ValidationError,
} from '../shared/errors'

describe('createEmptyStore', () => {
  it('returns empty accounts and actions', () => {
    const store = createEmptyStore()
    expect(store).toEqual({ accounts: [], actions: [], templates: [], investments: [], debts: [], tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] }, tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] }, diary: createEmptyDiaryState() })
  })
})

describe('loadStore / saveStore', () => {
  it('drops a legacy snapshots key and rewrites the store without it', () => {
    localStorage.setItem(
      'money-history.v1',
      JSON.stringify({
        accounts: [],
        actions: [],
        templates: [],
        investments: [],
        debts: [],
        snapshots: [{ id: 's1', date: '2024-01-01', netWorth: 1, debts: 0, investments: {} }],
      }),
    )

    const loaded = loadStore()
    expect(Object.keys(loaded).sort()).toEqual(
      ['accounts', 'actions', 'debts', 'diary', 'investments', 'tax', 'templates', 'tools'].sort(),
    )

    saveStore(loaded)
    const raw = localStorage.getItem('money-history.v1') ?? ''
    expect(raw).not.toContain('snapshots')
  })

  it('normalises balance corrections and keeps legacy accounts valid', () => {
    localStorage.setItem(
      'money-history.v1',
      JSON.stringify({
        accounts: [
          // A legacy record without the corrections field: untouched.
          { id: 'a1', name: 'Legacy', bank: 'B', accountType: 'savings', currency: 'INR', openingBalance: 100 },
          // A well-formed correction survives; malformed entries are dropped.
          {
            id: 'a2',
            name: 'Corrected',
            bank: 'B',
            accountType: 'savings',
            currency: 'INR',
            openingBalance: 200,
            corrections: [
              { id: 'c1', date: '2024-03-01', oldBalance: 200, newBalance: 250, delta: 50, reason: 'fee' },
              { id: 'c2', date: '2024-03-02', oldBalance: 250, newBalance: 300, delta: 999 },
              { id: 'c3', date: '2024-03-03' },
            ],
          },
          // A non-array corrections value normalises to an empty array.
          { id: 'a3', name: 'Broken', bank: 'B', accountType: 'savings', currency: 'INR', openingBalance: 0, corrections: 'nope' },
        ],
        actions: [],
        templates: [],
        investments: [],
        debts: [],
      }),
    )

    const loaded = loadStore()
    expect(loaded.accounts[0].corrections).toBeUndefined()
    expect(loaded.accounts[1].corrections).toEqual([
      { id: 'c1', date: '2024-03-01', oldBalance: 200, newBalance: 250, delta: 50, reason: 'fee' },
    ])
    expect(loaded.accounts[2].corrections).toEqual([])

    // The surviving correction feeds the derived balance.
    expect(accountBalance(loaded.accounts[1], [], [])).toBe(250)
  })
})

describe('accountBalance', () => {
  const a = {
    id: 'acc-1',
    name: 'HDFC Savings',
    bank: 'HDFC',
    accountType: 'savings' as const,
    currency: 'INR',
    openingBalance: 1000,
  }
  const b = { ...a, id: 'acc-2', name: 'ICICI Savings' }

  it('starts at opening balance with no actions', () => {
    expect(accountBalance(a, [], [])).toBe(1000)
  })

  it('adds salary that flows into the account', () => {
    const salary = {
      id: 'act-1',
      type: 'salary' as const,
      date: '2024-01-01',
      amount: 5000,
      currency: 'INR',
      accountIdFrom: null,
      accountIdTo: 'acc-1',
      sourceLabel: 'Acme',
      notes: '',
      status: 'manual' as const,
    }
    expect(accountBalance(a, [salary], [])).toBe(6000)
  })

  it('subtracts transfers out and adds transfers in', () => {
    const toB = {
      id: 'act-1',
      type: 'transfer' as const,
      date: '2024-01-02',
      amount: 2000,
      currency: 'INR',
      accountIdFrom: 'acc-1',
      accountIdTo: 'acc-2',
      sourceLabel: 'From acc-1 to acc-2',
      notes: '',
      status: 'manual' as const,
    }
    expect(accountBalance(a, [toB], [])).toBe(1000 - 2000)
    expect(accountBalance(b, [toB], [])).toBe(1000 + 2000)
  })

  it('ignores transfers that do not touch this account', () => {
    const other = {
      id: 'act-2',
      type: 'transfer' as const,
      date: '2024-01-02',
      amount: 500,
      currency: 'INR',
      accountIdFrom: 'acc-2',
      accountIdTo: 'acc-2',
      sourceLabel: 'x',
      notes: '',
      status: 'manual' as const,
    }
    expect(accountBalance(a, [other], [])).toBe(1000)
  })
})

describe('balances + netWorth', () => {
  it('sums per-account balances into net worth', () => {
    const a = {
      id: 'acc-1',
      name: 'A',
      bank: '',
      accountType: 'savings' as const,
      currency: 'INR',
      openingBalance: 100,
    }
    const b = { ...a, id: 'acc-2', openingBalance: 0 }
    const salary = {
      id: 'act-1',
      type: 'salary' as const,
      date: '2024-01-01',
      amount: 900,
      currency: 'INR',
      accountIdFrom: null,
      accountIdTo: 'acc-1',
      sourceLabel: 'Acme',
      notes: '',
      status: 'manual' as const,
    }
    const [accA, accB] = [a, b]
    const bal = balances([accA, accB], [salary], [])
    expect(bal['acc-1']).toBe(1000)
    expect(bal['acc-2']).toBe(0)
    expect(netWorth({ accounts: [accA, accB], actions: [salary], investments: [], debts: [] })).toBe(1000)
  })
})

describe('validateAddAction', () => {
  const store = {
    accounts: [
      {
        id: 'acc-1',
        name: 'A',
        bank: '',
        accountType: 'savings' as const,
        currency: 'INR',
        openingBalance: 0,
      },
      {
        id: 'acc-2',
        name: 'B',
        bank: '',
        accountType: 'savings' as const,
        currency: 'INR',
        openingBalance: 0,
      },
    ],
    actions: [],
    templates: [],
    investments: [],
  debts: [],
  snapshots: [],
  tax: { regime: 'new' as const, slabRatePct: 0, advanceTaxes: [], manualGains: [] },
  tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] },
  diary: createEmptyDiaryState(),
  }

  const base = (over: Partial<AddActionPayload> = {}): AddActionPayload => ({
    type: 'salary',
    date: '2024-01-01',
    amount: 100,
    currency: 'INR',
    accountIdFrom: null,
    accountIdTo: 'acc-1',
    sourceLabel: 'Acme',
    notes: '',
    ...over,
  })

  it('accepts a valid salary action', () => {
    expect(() => validateAddAction(store, base())).not.toThrow()
  })

  it('rejects zero amount', () => {
    expect(() => validateAddAction(store, base({ amount: 0 }))).toThrow(
      ValidationError,
    )
  })

  it('rejects a non-existent destination account', () => {
    expect(() =>
      validateAddAction(store, base({ accountIdTo: 'nope' })),
    ).toThrow(ValidationError)
  })

  it('rejects a self-transfer', () => {
    expect(() =>
      validateAddAction(
        store,
        base({
          type: 'transfer',
          accountIdFrom: 'acc-1',
          accountIdTo: 'acc-1',
        }),
      ),
    ).toThrow(ValidationError)
  })

  it('accepts a transfer between two different accounts', () => {
    expect(() =>
      validateAddAction(
        store,
        base({
          type: 'transfer',
          accountIdFrom: 'acc-1',
          accountIdTo: 'acc-2',
        }),
      ),
    ).not.toThrow()
  })
})

describe('addAction', () => {
  it('creates an action with a generated id', () => {
    const action = addAction(createEmptyStore(), {
      type: 'salary',
      date: '2024-01-01',
      amount: 100,
      currency: 'INR',
      accountIdFrom: null,
      accountIdTo: 'acc-1',
      sourceLabel: 'Acme',
      notes: '',
    })
    expect(action.type).toBe('salary')
    expect(typeof action.id).toBe('string')
    expect(action.id.length).toBeGreaterThan(0)
  })
})
