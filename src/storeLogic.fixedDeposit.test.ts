// Unit tests for fixed-deposit (FD) accounts and fixedDeposit actions.
//
// Model: creating an FD moves money from a bank (savings) account into a
// fixed-deposit account. The source balance goes down and the FD balance goes
// up, so net worth is unchanged by the move itself.
import { describe, it, expect } from 'vitest'
import {
  addAccount,
  accountBalance,
  accountBalanceAsOf,
  addAction,
  createEmptyStore,
  createTemplate,
  generatePendingRepeats,
  markAsPaid,
  netWorth,
  validateAddAction,
  validateAddTemplate,
  ValidationError,
} from './storeLogic'
import { parseStoreJson } from './dataTransfer'
import type {
  Account,
  AddActionPayload,
  AddTemplatePayload,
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

const fd = (id: string, openingBalance = 0): Account => ({
  id,
  name: id,
  bank: 'Bank',
  accountType: 'fixed_deposit',
  currency: 'INR',
  openingBalance,
})

const openFd = (over: Partial<AddActionPayload> = {}): AddActionPayload => ({
  type: 'fixedDeposit',
  date: '2024-01-15',
  amount: 10_000,
  currency: 'INR',
  accountIdFrom: 'bank-1',
  accountIdTo: 'fd-1',
  sourceLabel: '',
  notes: '',
  ...over,
})

const storeWith = (accounts: Account[]): Store => ({
  accounts,
  actions: [],
  templates: [],
})

describe('addAccount with fixed_deposit type', () => {
  it('creates a fixed-deposit account when requested', () => {
    const account = addAccount(createEmptyStore(), {
      name: 'HDFC FD',
      bank: 'HDFC',
      currency: 'INR',
      openingBalance: 0,
      accountType: 'fixed_deposit',
    })
    expect(account.accountType).toBe('fixed_deposit')
  })
})

describe('validateAddAction for fixedDeposit', () => {
  const store = storeWith([
    bank('bank-1', 20_000),
    bank('bank-2', 1000),
    fd('fd-1'),
  ])

  it('accepts a positive FD creation from bank into FD', () => {
    expect(() => validateAddAction(store, openFd())).not.toThrow()
  })

  it('rejects a non-positive amount', () => {
    expect(() => validateAddAction(store, openFd({ amount: 0 }))).toThrow(
      ValidationError,
    )
    expect(() => validateAddAction(store, openFd({ amount: -500 }))).toThrow(
      ValidationError,
    )
  })

  it('rejects an FD created from a non-bank source', () => {
    const withCard = storeWith([bank('bank-1'), fd('fd-1'), { ...fd('card-ish'), accountType: 'credit_card' }])
    expect(() =>
      validateAddAction(withCard, openFd({ accountIdFrom: 'card-ish' })),
    ).toThrow(/bank account/)
  })

  it('rejects an FD with a missing source account', () => {
    expect(() =>
      validateAddAction(store, openFd({ accountIdFrom: 'nope' })),
    ).toThrow(ValidationError)
  })

  it('rejects an FD with no source account', () => {
    expect(() =>
      validateAddAction(store, openFd({ accountIdFrom: null })),
    ).toThrow(ValidationError)
  })

  it('rejects an FD targeting a non-FD account', () => {
    expect(() =>
      validateAddAction(store, openFd({ accountIdTo: 'bank-2' })),
    ).toThrow(/fixed deposit account/)
  })

  it('rejects an FD with a missing destination account', () => {
    expect(() =>
      validateAddAction(store, openFd({ accountIdTo: 'nope' })),
    ).toThrow(ValidationError)
  })

  it('rejects an FD from and to the same account', () => {
    expect(() =>
      validateAddAction(store, openFd({ accountIdTo: 'bank-1' })),
    ).toThrow()
  })
})

describe('fixed-deposit balances and net worth', () => {
  const accounts = [bank('bank-1', 20_000), fd('fd-1')]

  it('FD creation reduces the bank balance and grows the FD balance', () => {
    const action = addAction(createEmptyStore(), openFd())
    expect(accountBalance(accounts[0], [action])).toBe(10_000)
    expect(accountBalance(accounts[1], [action])).toBe(10_000)
  })

  it('the move itself does not change net worth', () => {
    const action = addAction(createEmptyStore(), openFd())
    expect(netWorth(accounts, [action])).toBe(20_000)
  })

  it('accountBalanceAsOf respects the FD cutoff date', () => {
    const action = addAction(createEmptyStore(), openFd())
    expect(accountBalanceAsOf(accounts[1], [action], '2024-01-14')).toBe(0)
    expect(accountBalanceAsOf(accounts[1], [action], '2024-01-15')).toBe(10_000)
  })

  it('supports multiple fixed deposits independently', () => {
    const withTwo = [bank('bank-1', 20_000), fd('fd-1'), fd('fd-2')]
    const fd1 = addAction(createEmptyStore(), openFd())
    const fd2 = addAction(
      createEmptyStore(),
      openFd({ amount: 5000, accountIdTo: 'fd-2' }),
    )
    expect(accountBalance(withTwo[1], [fd1, fd2])).toBe(10_000)
    expect(accountBalance(withTwo[2], [fd1, fd2])).toBe(5000)
    expect(netWorth(withTwo, [fd1, fd2])).toBe(20_000)
  })
})

describe('fixedDeposit templates and pending repeats', () => {
  const store = storeWith([bank('bank-1', 20_000), fd('fd-1')])

  const templatePayload = (
    over: Partial<AddTemplatePayload> = {},
  ): AddTemplatePayload => ({
    type: 'fixedDeposit',
    dayOfMonth: 3,
    amount: 3000,
    currency: 'INR',
    accountIdFrom: 'bank-1',
    accountIdTo: 'fd-1',
    sourceLabel: '',
    notes: 'Monthly FD',
    ...over,
  })

  it('validateAddTemplate accepts a valid FD template', () => {
    expect(() =>
      validateAddTemplate(store, templatePayload()),
    ).not.toThrow()
  })

  it('validateAddTemplate rejects a non-positive FD template', () => {
    expect(() =>
      validateAddTemplate(store, templatePayload({ amount: 0 })),
    ).toThrow(ValidationError)
  })

  it('validateAddTemplate rejects an FD template on a non-FD account', () => {
    expect(() =>
      validateAddTemplate(store, templatePayload({ accountIdTo: 'bank-1' })),
    ).toThrow(ValidationError)
  })

  it('creates a template and generates a pending repeat', () => {
    const template = createTemplate(store, templatePayload())
    const withTemplate: Store = { ...store, templates: [template] }
    const repeats = generatePendingRepeats(withTemplate, '2024-02')
    expect(repeats).toHaveLength(1)
    expect(repeats[0].type).toBe('fixedDeposit')
    expect(repeats[0].amount).toBe(3000)
    expect(repeats[0].date).toBe('2024-02-03')
    expect(repeats[0].accountIdFrom).toBe('bank-1')
  })

  it('markAsPaid records the FD action and clears the repeat', () => {
    const template = createTemplate(store, templatePayload())
    const withTemplate: Store = { ...store, templates: [template] }
    const [repeat] = generatePendingRepeats(withTemplate, '2024-02')
    const { action, templates } = markAsPaid(withTemplate, repeat)
    expect(action.type).toBe('fixedDeposit')
    expect(action.amount).toBe(3000)
    expect(action.status).toBe('repeated')
    expect(templates[0].lastRepeatDate).toBe('2024-02-03')
    const after: Store = {
      ...withTemplate,
      actions: [...withTemplate.actions, action],
      templates,
    }
    expect(generatePendingRepeats(after, '2024-02')).toHaveLength(0)
    // The bank went down and the FD grew; net worth is unchanged.
    expect(netWorth(after.accounts, after.actions)).toBe(20_000)
  })
})

describe('import validation for fixedDeposit', () => {
  const base = {
    accounts: [bank('bank-1'), fd('fd-1')],
    templates: [],
  }

  const wrap = (actions: unknown[]) =>
    JSON.stringify({ ...base, actions })

  it('accepts a valid fixedDeposit action', () => {
    const result = parseStoreJson(
      wrap([
        {
          id: 'a1',
          type: 'fixedDeposit',
          amount: 1000,
          accountIdFrom: 'bank-1',
          accountIdTo: 'fd-1',
        },
      ]),
    )
    expect(result.ok).toBe(true)
  })

  it('rejects a fixedDeposit targeting a non-FD account', () => {
    const result = parseStoreJson(
      wrap([
        {
          id: 'a1',
          type: 'fixedDeposit',
          amount: 1000,
          accountIdFrom: 'bank-1',
          accountIdTo: 'bank-1',
        },
      ]),
    )
    expect(result.ok).toBe(false)
  })

  it('rejects a fixedDeposit sourced from a non-bank account', () => {
    const result = parseStoreJson(
      wrap([
        {
          id: 'a1',
          type: 'fixedDeposit',
          amount: 1000,
          accountIdFrom: 'fd-1',
          accountIdTo: 'fd-1',
        },
      ]),
    )
    expect(result.ok).toBe(false)
  })
})