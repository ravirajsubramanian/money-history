// Unit tests for credit-card accounts and creditBill actions.
//
// Model: a bill is recorded as a NEGATIVE creditBill action on the card, so
// the card's balance goes into debt. Paying it off is a regular transfer into
// the card, which brings the balance back up.
import { describe, it, expect } from 'vitest'
import {
  addAccount,
  accountBalance,
  accountBalanceAsOf,
} from '../sections/accounts/logic'
import {
  createEmptyStore,
} from '../core/storage'
import {
  netWorth,
} from '../core/netWorth'
import {
  validateAddAction,
  addAction,
} from '../sections/cash-flow/logic'
import {
  validateAddTemplate,
  createTemplate,
  generatePendingRepeats,
  markAsPaid,
} from '../sections/templates/logic'
import {
  ValidationError,
} from '../shared/errors'
import type {
  Account,
} from '../sections/accounts/types'
import type {
  AddActionPayload,
} from '../sections/cash-flow/types'
import type {
  AddTemplatePayload,
} from '../sections/templates/types'
import type {
  Store,
} from '../core/types'
import { createEmptyAdvanceTaxCalculator } from '../sections/tools/logic'
import { createEmptyDiaryState } from '../sections/diary/logic'

const bank = (id: string, openingBalance = 0): Account => ({
  id,
  name: id,
  bank: 'Bank',
  accountType: 'savings',
  currency: 'INR',
  openingBalance,
})

const card = (id: string, openingBalance = 0): Account => ({
  id,
  name: id,
  bank: 'Issuer',
  accountType: 'credit_card',
  currency: 'INR',
  openingBalance,
})

const bill = (over: Partial<AddActionPayload> = {}): AddActionPayload => ({
  type: 'creditBill',
  date: '2024-01-05',
  amount: -2500,
  currency: 'INR',
  accountIdFrom: null,
  accountIdTo: 'card-1',
  sourceLabel: '',
  notes: '',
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

describe('addAccount with credit_card type', () => {
  it('defaults to savings when no accountType is given', () => {
    const account = addAccount(createEmptyStore(), {
      name: 'HDFC Savings',
      bank: 'HDFC',
      currency: 'INR',
      openingBalance: 100,
    })
    expect(account.accountType).toBe('savings')
  })

  it('creates a credit-card account when requested', () => {
    const account = addAccount(createEmptyStore(), {
      name: 'Amazon Pay ICICI',
      bank: 'ICICI',
      currency: 'INR',
      openingBalance: 0,
      accountType: 'credit_card',
    })
    expect(account.accountType).toBe('credit_card')
  })
})

describe('validateAddAction for creditBill', () => {
  const store = storeWith([bank('bank-1', 10_000), card('card-1')])

  it('accepts a negative bill on a credit card', () => {
    expect(() => validateAddAction(store, bill())).not.toThrow()
  })

  it('rejects a positive amount', () => {
    expect(() => validateAddAction(store, bill({ amount: 2500 }))).toThrow(
      ValidationError,
    )
  })

  it('rejects a zero amount', () => {
    expect(() => validateAddAction(store, bill({ amount: 0 }))).toThrow(
      ValidationError,
    )
  })

  it('rejects a bill targeting a non-card account', () => {
    expect(() =>
      validateAddAction(store, bill({ accountIdTo: 'bank-1' })),
    ).toThrow(ValidationError)
  })

  it('rejects a bill with a missing destination account', () => {
    expect(() =>
      validateAddAction(store, bill({ accountIdTo: 'nope' })),
    ).toThrow(ValidationError)
  })

  it('leaves salary and transfer validation unchanged', () => {
    expect(() =>
      validateAddAction(store, {
        type: 'salary',
        date: '2024-01-01',
        amount: 100,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: 'bank-1',
        sourceLabel: 'Acme',
        notes: '',
      }),
    ).not.toThrow()
    expect(() =>
      validateAddAction(store, {
        type: 'transfer',
        date: '2024-01-01',
        amount: 100,
        currency: 'INR',
        accountIdFrom: 'bank-1',
        accountIdTo: 'card-1',
        sourceLabel: '',
        notes: '',
      }),
    ).not.toThrow()
  })
})

describe('credit-card balances', () => {
  const accounts = [bank('bank-2', 5000), card('card-1')]

  it('a negative bill drives the card balance into debt', () => {
    const action = addAction(createEmptyStore(), bill())
    expect(accountBalance(accounts[1], [action], [])).toBe(-2500)
  })

  it('a payoff transfer back into the card clears the debt', () => {
    const billAction = addAction(createEmptyStore(), bill())
    const payoff = addAction(createEmptyStore(), {
      type: 'transfer',
      date: '2024-01-10',
      amount: 2500,
      currency: 'INR',
      accountIdFrom: 'bank-2',
      accountIdTo: 'card-1',
      sourceLabel: '',
      notes: '',
    })
    const actions = [billAction, payoff]
    expect(accountBalance(accounts[1], actions, [])).toBe(0)
    expect(accountBalance(accounts[0], actions, [])).toBe(5000 - 2500)
  })

  it('accountBalanceAsOf respects the bill cutoff date', () => {
    const action = addAction(createEmptyStore(), bill())
    expect(accountBalanceAsOf(accounts[1], [action], '2024-01-04', [])).toBe(0)
    expect(accountBalanceAsOf(accounts[1], [action], '2024-01-05', [])).toBe(-2500)
  })

  it('netWorth includes card debt', () => {
    const action = addAction(createEmptyStore(), bill())
    // 5000 bank + (-2500 card debt)
    expect(netWorth({ accounts, actions: [action], investments: [], debts: [] })).toBe(2500)
  })

  it('supports multiple credit cards independently', () => {
    const withTwo = [bank('bank-2', 5000), card('card-1'), card('card-2')]
    const bill1 = addAction(createEmptyStore(), bill())
    const bill2 = addAction(createEmptyStore(), bill({ amount: -800, accountIdTo: 'card-2' }))
    expect(accountBalance(withTwo[1], [bill1], [])).toBe(-2500)
    expect(accountBalance(withTwo[1], [bill2], [])).toBe(0)
    expect(accountBalance(withTwo[2], [bill1], [])).toBe(0)
    expect(accountBalance(withTwo[2], [bill2], [])).toBe(-800)
    expect(netWorth({ accounts: withTwo, actions: [bill1, bill2], investments: [], debts: [] })).toBe(5000 - 2500 - 800)
  })
})

describe('creditBill templates and pending repeats', () => {
  const store = storeWith([bank('bank-2', 5000), card('card-1')])

  const templatePayload = (
    over: Partial<AddTemplatePayload> = {},
  ): AddTemplatePayload => ({
    type: 'creditBill',
    dayOfMonth: 5,
    amount: -1200,
    currency: 'INR',
    accountIdFrom: null,
    accountIdTo: 'card-1',
    sourceLabel: '',
    notes: 'Monthly bill',
    ...over,
  })

  it('validateAddTemplate accepts a negative bill template', () => {
    expect(() =>
      validateAddTemplate(store, templatePayload()),
    ).not.toThrow()
  })

  it('validateAddTemplate rejects a positive bill template', () => {
    expect(() =>
      validateAddTemplate(store, templatePayload({ amount: 1200 })),
    ).toThrow(ValidationError)
  })

  it('validateAddTemplate rejects a bill template on a non-card account', () => {
    expect(() =>
      validateAddTemplate(store, templatePayload({ accountIdTo: 'bank-2' })),
    ).toThrow(ValidationError)
  })

  it('creates a template and generates a pending repeat', () => {
    const template = createTemplate(store, templatePayload())
    const withTemplate: Store = { ...store, templates: [template] }
    const repeats = generatePendingRepeats(withTemplate, '2024-02')
    expect(repeats).toHaveLength(1)
    expect(repeats[0].type).toBe('creditBill')
    expect(repeats[0].amount).toBe(-1200)
    expect(repeats[0].date).toBe('2024-02-05')
  })

  it('markAsPaid records the negative bill action and clears the repeat', () => {
    const template = createTemplate(store, templatePayload())
    const withTemplate: Store = { ...store, templates: [template] }
    const [repeat] = generatePendingRepeats(withTemplate, '2024-02')
    const { action, templates } = markAsPaid(withTemplate, repeat)
    expect(action.type).toBe('creditBill')
    expect(action.amount).toBe(-1200)
    expect(action.status).toBe('repeated')
    expect(templates[0].lastRepeatDate).toBe('2024-02-05')
    // The month is no longer pending.
    const after: Store = {
      ...withTemplate,
      actions: [...withTemplate.actions, action],
      templates,
    }
    expect(generatePendingRepeats(after, '2024-02')).toHaveLength(0)
  })
})
