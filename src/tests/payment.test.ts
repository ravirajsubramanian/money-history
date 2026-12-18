// Unit tests for external-payee payments.
//
// Model: a `payment` action takes money OUT of a real account (bank account or
// credit card) and gives it to an external payee. Payees are not accounts —
// only the name recorded on the transaction — so the account balance and net
// worth both drop by the payment amount.
import { describe, it, expect } from 'vitest'
import {
  EXTERNAL_TARGET,
  isValidAmountFor,
  knownPayees,
  validateAddAction,
} from '../sections/cash-flow/logic'
import {
  accountBalance,
  accountBalanceAsOf,
} from '../sections/accounts/logic'
import {
  createEmptyStore,
} from '../core/storage'
import {
  createTemplate,
  generatePendingRepeats,
  markAsPaid,
  validateAddTemplate,
} from '../sections/templates/logic'
import {
  netWorth,
  netWorthAsOf,
} from '../core/netWorth'
import {
  ValidationError,
} from '../shared/errors'
import type {
  Account,
} from '../sections/accounts/types'
import type {
  Action,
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

const rent = (over: Partial<AddActionPayload> = {}): AddActionPayload => ({
  type: 'payment',
  date: '2024-01-05',
  amount: 15_000,
  currency: 'INR',
  accountIdFrom: 'bank-1',
  accountIdTo: EXTERNAL_TARGET,
  sourceLabel: '',
  payee: 'Landlord',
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

describe('payment action balance effect', () => {
  it('deducts a payment from the paying bank account', () => {
    const account = bank('bank-1', 50_000)
    const store = storeWith([account])
    const action = {
      id: 'a1',
      type: 'payment' as const,
      date: '2024-01-05',
      amount: 15_000,
      currency: 'INR',
      accountIdFrom: 'bank-1',
      accountIdTo: EXTERNAL_TARGET,
      sourceLabel: '',
      payee: 'Landlord',
      notes: '',
      status: 'manual' as const,
    }
    store.actions = [action]

    expect(accountBalance(account, store.actions, [])).toBe(35_000)
    expect(netWorth(store)).toBe(35_000)
    expect(netWorthAsOf(store, '2024-01-31')).toBe(35_000)
    expect(accountBalanceAsOf(account, store.actions, '2024-01-31', [])).toBe(35_000)
  })

  it('deducts a payment made from a credit card too', () => {
    const creditCard = card('card-1', 0)
    const store = storeWith([creditCard])
    const action = {
      id: 'a1',
      type: 'payment' as const,
      date: '2024-02-01',
      amount: 2_000,
      currency: 'INR',
      accountIdFrom: 'card-1',
      accountIdTo: EXTERNAL_TARGET,
      sourceLabel: '',
      payee: 'Society association',
      notes: '',
      status: 'manual' as const,
    }
    store.actions = [action]

    expect(accountBalance(creditCard, store.actions, [])).toBe(-2_000)
    expect(netWorth(store)).toBe(-2_000)
  })

  it('ignores a payment dated after the cutoff for historical snapshots', () => {
    const account = bank('bank-1', 50_000)
    const store = storeWith([account])
    const action = {
      id: 'a1',
      type: 'payment' as const,
      date: '2024-02-05',
      amount: 15_000,
      currency: 'INR',
      accountIdFrom: 'bank-1',
      accountIdTo: EXTERNAL_TARGET,
      sourceLabel: '',
      payee: 'Landlord',
      notes: '',
      status: 'manual' as const,
    }
    store.actions = [action]

    expect(accountBalanceAsOf(account, store.actions, '2024-01-31', [])).toBe(50_000)
    expect(netWorthAsOf(store, '2024-01-31')).toBe(50_000)
    expect(accountBalance(account, store.actions, [])).toBe(35_000)
  })
})

describe('knownPayees', () => {
  const payment = (over: Partial<Action>): Action => ({
    id: 'p1',
    type: 'payment',
    date: '2024-01-05',
    amount: 1000,
    currency: 'INR',
    accountIdFrom: 'bank-1',
    accountIdTo: EXTERNAL_TARGET,
    sourceLabel: '',
    notes: '',
    status: 'manual',
    ...over,
  })

  it('collapses spellings that differ only by case or padding', () => {
    const actions = [
      payment({ id: 'a1', date: '2024-01-05', payee: 'landlord' }),
      payment({ id: 'a2', date: '2024-02-05', payee: 'Landlord ' }),
      payment({ id: 'a3', date: '2024-03-05', payee: 'Society association' }),
    ]
    // One entry per payee, sorted, keeping the most recently used spelling.
    expect(knownPayees(actions)).toEqual(['Landlord', 'Society association'])
  })

  it('keeps the newest spelling when only the case differs', () => {
    const actions = [
      payment({ id: 'a1', date: '2024-01-05', payee: 'landlord ramesh' }),
      payment({ id: 'a2', date: '2024-06-05', payee: 'Landlord Ramesh' }),
    ]
    expect(knownPayees(actions)).toEqual(['Landlord Ramesh'])
  })

  it('ignores non-payment actions and blank payees', () => {
    const actions = [
      { ...payment({ id: 'a1' }), type: 'transfer' as const },
      payment({ id: 'a2', payee: '   ' }),
      payment({ id: 'a3', payee: undefined }),
      payment({ id: 'a4', payee: 'Wife' }),
    ]
    expect(knownPayees(actions)).toEqual(['Wife'])
    expect(knownPayees([])).toEqual([])
  })
})

describe('validateAddAction for payments', () => {
  it('accepts a payment from a bank account', () => {
    const store = storeWith([bank('bank-1')])
    expect(() => validateAddAction(store, rent())).not.toThrow()
  })

  it('accepts a payment from a credit card', () => {
    const store = storeWith([card('card-1')])
    expect(() => validateAddAction(store, rent({ accountIdFrom: 'card-1' }))).not.toThrow()
  })

  it('rejects a payment with no payee name', () => {
    const store = storeWith([bank('bank-1')])
    expect(() => validateAddAction(store, rent({ payee: '   ' }))).toThrow(
      ValidationError,
    )
    expect(() =>
      validateAddAction(store, rent({ payee: undefined })),
    ).toThrow(/Payee name is required/)
  })

  it('rejects a payment with a non-positive amount', () => {
    const store = storeWith([bank('bank-1')])
    expect(() => validateAddAction(store, rent({ amount: 0 }))).toThrow(
      /Amount must be greater than zero/,
    )
    expect(() => validateAddAction(store, rent({ amount: -500 }))).toThrow(
      /Amount must be greater than zero/,
    )
    expect(() => validateAddAction(store, rent({ amount: Number.NaN }))).toThrow(
      ValidationError,
    )
  })

  it('rejects a payment with a missing or unknown source account', () => {
    const store = storeWith([bank('bank-1')])
    expect(() =>
      validateAddAction(store, rent({ accountIdFrom: null })),
    ).toThrow(/Choose the account to pay from/)
    expect(() =>
      validateAddAction(store, rent({ accountIdFrom: 'ghost' })),
    ).toThrow(/Source account does not exist/)
  })

  it('rejects a payment that names a destination account', () => {
    const store = storeWith([bank('bank-1'), bank('bank-2')])
    expect(() => validateAddAction(store, rent({ accountIdTo: 'bank-2' }))).toThrow(
      /no destination account/,
    )
  })

  it('treats the shared EXTERNAL_TARGET sentinel as "no destination"', () => {
    // The sentinel is what "no destination account" means everywhere, so a
    // caller can pass it explicitly instead of a bare empty string.
    expect(EXTERNAL_TARGET).toBe('')
    const store = storeWith([bank('bank-1')])
    expect(() =>
      validateAddAction(store, rent({ accountIdTo: EXTERNAL_TARGET })),
    ).not.toThrow()
    expect(isValidAmountFor('payment', 15_000)).toBe(true)
  })

  it('rejects a transfer with an empty destination as before', () => {
    const store = storeWith([bank('bank-1')])
    expect(() =>
      validateAddAction(
        store,
        rent({ type: 'transfer', accountIdTo: '', payee: '' }),
      ),
    ).toThrow(ValidationError)
  })
})

describe('recurring payment templates', () => {
  const rentTemplate = (over: Partial<AddTemplatePayload> = {}): AddTemplatePayload => ({
    type: 'payment',
    dayOfMonth: 5,
    amount: 15_000,
    currency: 'INR',
    accountIdFrom: 'bank-1',
    accountIdTo: EXTERNAL_TARGET,
    sourceLabel: '',
    payee: 'Landlord',
    notes: '',
    ...over,
  })

  it('validates and creates a payment template', () => {
    const store = storeWith([bank('bank-1', 50_000)])
    const payload = rentTemplate()
    expect(() => validateAddTemplate(store, payload)).not.toThrow()
    const template = createTemplate(store, payload)
    expect(template.payee).toBe('Landlord')
    expect(template.accountIdFrom).toBe('bank-1')
    expect(template.accountIdTo).toBe('')
  })

  it('rejects a payment template with no payee', () => {
    const store = storeWith([bank('bank-1')])
    expect(() => validateAddTemplate(store, rentTemplate({ payee: '' }))).toThrow(
      /Payee name is required/,
    )
  })

  it('generates a pending repeat that carries the payee, then records it as paid', () => {
    const store = storeWith([bank('bank-1', 50_000)])
    const template = createTemplate(store, rentTemplate())
    store.templates = [template]

    const [repeat] = generatePendingRepeats(store, '2024-03')
    expect(repeat.payee).toBe('Landlord')
    expect(repeat.amount).toBe(15_000)
    expect(repeat.accountIdFrom).toBe('bank-1')
    expect(repeat.accountIdTo).toBe('')

    const { action, templates } = markAsPaid(store, repeat)
    expect(action.type).toBe('payment')
    expect(action.payee).toBe('Landlord')
    expect(action.status).toBe('repeated')
    expect(templates[0].lastRepeatDate).toBe('2024-03-05')

    const next = { ...store, actions: [action], templates }
    expect(accountBalance(store.accounts[0], next.actions, [])).toBe(35_000)
    expect(netWorth(next)).toBe(35_000)

    // The month is now paid, so no repeat is regenerated for it.
    expect(generatePendingRepeats(next, '2024-03')).toHaveLength(0)
    // …but the next month still is.
    expect(generatePendingRepeats(next, '2024-04')).toHaveLength(1)
  })

  it('leaves an empty store untouched', () => {
    const store = createEmptyStore()
    expect(store.actions).toEqual([])
    expect(generatePendingRepeats(store, '2024-03')).toEqual([])
  })
})

describe('payments alongside other money movements', () => {
  it('still subtracts investment principal funded from the same account', () => {
    const store = storeWith([bank('bank-1', 100_000)])
    store.actions = [
      {
        id: 'a1',
        type: 'payment',
        date: '2024-01-05',
        amount: 10_000,
        currency: 'INR',
        accountIdFrom: 'bank-1',
        accountIdTo: EXTERNAL_TARGET,
        sourceLabel: '',
        payee: 'Parents',
        notes: '',
        status: 'manual',
      },
    ]
    store.investments = [
      {
        id: 'inv-1',
        type: 'fixed_deposit',
        name: 'Emergency FD',
        currency: 'INR',
        principal: 20_000,
        fundingAccountId: 'bank-1',
        brokerAccountId: null,
        startDate: '2024-01-01',
        maturityDate: '2029-01-01',
        interestRatePct: null,
        interestPayout: 'on_maturity',
        maturityHandling: 'reinvest_all',
      },
    ]

    // 100k opening − 10k payment − 20k FD principal, and the FD principal
    // counts as an asset so net worth only drops by the payment.
    const account = store.accounts[0]
    expect(accountBalance(account, store.actions, store.investments)).toBe(70_000)
    expect(netWorth(store)).toBe(90_000)
  })
})