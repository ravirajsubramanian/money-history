import { describe, it, expect } from 'vitest'
import { createEmptyAdvanceTaxCalculator } from '../sections/tools/logic'
import { createEmptyDiaryState } from '../sections/diary/logic'
import {
  accountBalanceAsOf,
  moveAccount,
  restoreAccount,
} from '../sections/accounts/logic'
import {
  netWorthAsOf,
} from '../core/netWorth'
import {
  updateAction,
  restoreAction,
} from '../sections/cash-flow/logic'
import {
  restoreTemplate,
  restorePendingRepeat,
} from '../sections/templates/logic'
import type {
  Account,
} from '../sections/accounts/types'
import type {
  Action,
} from '../sections/cash-flow/types'
import type {
  CashFlowTemplate,
  PendingRepeat,
} from '../sections/templates/types'
import type {
  Store,
} from '../core/types'

const account = (id: string, openingBalance = 0): Account => ({
  id,
  name: id,
  bank: 'Bank',
  accountType: 'savings',
  currency: 'INR',
  openingBalance,
})

const salary = (id: string, date: string, amount: number, to: string): Action => ({
  id,
  type: 'salary',
  date,
  amount,
  currency: 'INR',
  accountIdFrom: null,
  accountIdTo: to,
  sourceLabel: 'Acme',
  notes: '',
  status: 'manual',
})

const transfer = (id: string, date: string, amount: number, from: string, to: string): Action => ({
  id,
  type: 'transfer',
  date,
  amount,
  currency: 'INR',
  accountIdFrom: from,
  accountIdTo: to,
  sourceLabel: '',
  notes: '',
  status: 'manual',
})

describe('accountBalanceAsOf / netWorthAsOf', () => {
  it('ignores actions dated after the cutoff', () => {
    const accounts = [account('a', 100)]
    const actions = [
      salary('s1', '2024-01-15', 50, 'a'),
      salary('s2', '2024-02-01', 999, 'a'),
      transfer('t1', '2024-01-20', 30, 'a', 'a'),
    ]
    expect(accountBalanceAsOf(accounts[0], actions, '2024-01-31', [])).toBe(150)
    expect(netWorthAsOf({ accounts, actions, investments: [], debts: [] }, '2024-01-31')).toBe(150)
    // Cutoff is inclusive.
    expect(accountBalanceAsOf(accounts[0], actions, '2024-01-15', [])).toBe(150)
  })
})

describe('updateAction', () => {
  it('replaces the editable fields, keeping id/type-status bookkeeping', () => {
    const action = salary('s1', '2024-01-15', 50, 'a')
    const store: Store = { accounts: [account('a')], actions: [action], templates: [], investments: [], debts: [], tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] }, tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] }, diary: createEmptyDiaryState() }
    const updated = updateAction(store, 's1', {
      type: 'salary',
      date: '2024-01-16',
      amount: 75,
      currency: 'INR',
      accountIdFrom: null,
      accountIdTo: 'a',
      sourceLabel: 'Acme Corp',
      notes: 'fixed',
    })
    expect(updated).toHaveLength(1)
    expect(updated[0].id).toBe('s1')
    expect(updated[0].date).toBe('2024-01-16')
    expect(updated[0].amount).toBe(75)
    expect(updated[0].sourceLabel).toBe('Acme Corp')
    expect(updated[0].notes).toBe('fixed')
  })
})

describe('moveAccount', () => {
  const store: Store = {
    accounts: [account('a'), account('b'), account('c')],
    actions: [],
    templates: [],
    investments: [],
  debts: [],
  tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] },
  tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] },
  diary: createEmptyDiaryState(),
  }

  it('swaps with the neighbour up and down', () => {
    expect(moveAccount(store, 'c', 'up').map((a) => a.id)).toEqual(['a', 'c', 'b'])
    expect(moveAccount(store, 'a', 'down').map((a) => a.id)).toEqual(['b', 'a', 'c'])
  })

  it('is a no-op at the boundaries', () => {
    expect(moveAccount(store, 'a', 'up').map((a) => a.id)).toEqual(['a', 'b', 'c'])
    expect(moveAccount(store, 'c', 'down').map((a) => a.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('undo restore helpers', () => {
  it('restoreAction re-adds the deleted action', () => {
    const action = salary('s1', '2024-01-15', 50, 'a')
    const store: Store = { accounts: [account('a')], actions: [], templates: [], investments: [], debts: [], tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] }, tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] }, diary: createEmptyDiaryState() }
    expect(restoreAction(store, action)).toEqual([action])
  })

  it('restoreAccount re-adds the deleted account', () => {
    const acct = account('a', 10)
    const store: Store = { accounts: [], actions: [], templates: [], investments: [], debts: [], tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] }, tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] }, diary: createEmptyDiaryState() }
    expect(restoreAccount(store, acct)).toEqual([acct])
  })

  it('restoreTemplate re-adds the deleted template', () => {
    const template: CashFlowTemplate = {
      id: 't1',
      type: 'salary',
      amount: 100,
      currency: 'INR',
      accountIdFrom: null,
      accountIdTo: 'a',
      sourceLabel: 'Acme',
      notes: '',
      dayOfMonth: 1,
      status: 'active',
      lastRepeatDate: null,
      dismissedMonths: [],
    }
    const store: Store = { accounts: [], actions: [], templates: [], investments: [], debts: [], tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] }, tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] }, diary: createEmptyDiaryState() }
    expect(restoreTemplate(store, template)).toEqual([template])
  })

  it('restorePendingRepeat un-dismisses the month', () => {
    const repeat: PendingRepeat = {
      id: 'p1',
      date: '2024-03-15',
      type: 'salary',
      amount: 100,
      currency: 'INR',
      accountIdFrom: null,
      accountIdTo: 'a',
      sourceLabel: 'Acme',
      notes: '',
      templateId: 't1',
      status: 'auto',
    }
    const store: Store = {
      accounts: [],
      actions: [],
      templates: [
        {
          id: 't1',
          type: 'salary',
          amount: 100,
          currency: 'INR',
          accountIdFrom: null,
          accountIdTo: 'a',
          sourceLabel: 'Acme',
          notes: '',
          dayOfMonth: 15,
          status: 'active',
          lastRepeatDate: null,
          dismissedMonths: ['2024-02', '2024-03'],
        },
      ],
      investments: [],
  debts: [],
  tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] },
  tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] },
  diary: createEmptyDiaryState(),
    }
    const templates = restorePendingRepeat(store, repeat)
    expect(templates[0].dismissedMonths).toEqual(['2024-02'])
  })
})
