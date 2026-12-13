// Issues #22 + #3: automated SIP and donation deductions, and the NAV/units
// to-do that completes a SIP once the NAV is known.
import { describe, it, expect } from 'vitest'
import { createEmptyStore } from '../core/storage'
import { netWorth } from '../core/netWorth'
import { accountBalance } from '../sections/accounts/logic'
import {
  addAccount,
} from '../sections/accounts/logic'
import {
  addAction,
  validateAddAction,
  EXTERNAL_TARGET,
} from '../sections/cash-flow/logic'
import {
  autoRecordDueActions,
  createTemplate,
  generatePendingRepeats,
  syncTemplateRepeatMarker,
} from '../sections/templates/logic'
import {
  updateAction,
} from '../sections/cash-flow/logic'
import {
  addSecurity,
  appendSecurityTransaction,
  createSipPurchase,
  pendingSipActions,
} from '../sections/investments/securities/logic'
import { buildFiscalYearReport } from '../sections/reports/logic'
import { ValidationError } from '../shared/errors'
import type { Store } from '../core/types'
import type { AddActionPayload } from '../sections/cash-flow/types'
import type { AddTemplatePayload } from '../sections/templates/types'

// A store with a bank account and a mutual-fund holding, the two inputs a
// SIP needs.
const makeStore = (): { store: Store; accountId: string; fundId: string } => {
  const store = createEmptyStore()
  const account = addAccount(store, {
    name: 'HDFC Savings',
    bank: 'HDFC',
    currency: 'INR',
    openingBalance: 1000,
  })
  const fund = addSecurity(store, {
    type: 'mutual_fund',
    name: 'Nifty 50 Index Fund',
    currency: 'INR',
  })
  return {
    store: { ...store, accounts: [account], investments: [fund] },
    accountId: account.id,
    fundId: fund.id,
  }
}

const sipPayload = (
  accountId: string,
  fundId: string,
  overrides: Partial<AddActionPayload> = {},
): AddActionPayload => ({
  type: 'sip',
  date: '2025-03-10',
  amount: 5000,
  currency: 'INR',
  accountIdFrom: accountId,
  accountIdTo: EXTERNAL_TARGET,
  sourceLabel: '',
  notes: '',
  investmentId: fundId,
  ...overrides,
})

describe('validateAddAction — sip and donation', () => {
  it('accepts a valid SIP: bank source, mutual-fund target, no destination account', () => {
    const { store, accountId, fundId } = makeStore()
    expect(() => validateAddAction(store, sipPayload(accountId, fundId))).not.toThrow()
  })

  it('rejects a SIP with a non-positive amount', () => {
    const { store, accountId, fundId } = makeStore()
    expect(() =>
      validateAddAction(store, sipPayload(accountId, fundId, { amount: 0 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddAction(store, sipPayload(accountId, fundId, { amount: -100 })),
    ).toThrow(ValidationError)
  })

  it('rejects a SIP with no source account or a missing source', () => {
    const { store, accountId, fundId } = makeStore()
    expect(() =>
      validateAddAction(store, sipPayload(accountId, fundId, { accountIdFrom: null })),
    ).toThrow('Choose the account the SIP is paid from.')
    expect(() =>
      validateAddAction(store, sipPayload('nope', fundId)),
    ).toThrow('Source account does not exist.')
  })

  it('rejects a SIP paid from a non-bank account', () => {
    const { store, fundId } = makeStore()
    const card = addAccount(store, {
      name: 'Card',
      bank: 'HDFC',
      currency: 'INR',
      openingBalance: 0,
      accountType: 'credit_card',
    })
    const withCard: Store = { ...store, accounts: [...store.accounts, card] }
    expect(() => validateAddAction(withCard, sipPayload(card.id, fundId))).toThrow(
      'A mutual-fund SIP must be paid from a bank account.',
    )
  })

  it('rejects a SIP with no fund, a missing fund, or a non-mutual-fund target', () => {
    const { store, accountId, fundId } = makeStore()
    expect(() =>
      validateAddAction(store, sipPayload(accountId, fundId, { investmentId: null })),
    ).toThrow('Choose the mutual fund the SIP invests in.')
    expect(() => validateAddAction(store, sipPayload(accountId, 'nope'))).toThrow(
      'The mutual fund does not exist.',
    )
    // A stock holding is not a valid SIP target.
    const stock = addSecurity(createEmptyStore(), {
      type: 'stock',
      name: 'Reliance',
      currency: 'INR',
    })
    const withStock: Store = { ...store, investments: [stock] }
    expect(() => validateAddAction(withStock, sipPayload(accountId, stock.id))).toThrow(
      'A SIP must invest in a mutual fund holding.',
    )
    void fundId
  })

  it('rejects a SIP that names a destination account', () => {
    const { store, accountId, fundId } = makeStore()
    expect(() =>
      validateAddAction(store, sipPayload(accountId, fundId, { accountIdTo: accountId })),
    ).toThrow('A SIP has no destination account')
  })

  it('rejects a SIP whose currency does not match the fund currency', () => {
    const { store, accountId, fundId } = makeStore()
    expect(() =>
      validateAddAction(store, sipPayload(accountId, fundId, { currency: 'USD' })),
    ).toThrow('The SIP currency must match the mutual fund currency.')
  })

  it('accepts a valid donation and enforces payee, source and no destination', () => {
    const { store, accountId } = makeStore()
    const base: AddActionPayload = {
      type: 'donation',
      date: '2025-03-10',
      amount: 500,
      currency: 'INR',
      accountIdFrom: accountId,
      accountIdTo: EXTERNAL_TARGET,
      sourceLabel: '',
      payee: 'Robin Hood Army',
      notes: '',
    }
    expect(() => validateAddAction(store, base)).not.toThrow()
    expect(() =>
      validateAddAction(store, { ...base, payee: '  ' }),
    ).toThrow('Payee name is required.')
    expect(() =>
      validateAddAction(store, { ...base, accountIdFrom: null }),
    ).toThrow('Choose the account to pay from.')
    expect(() =>
      validateAddAction(store, { ...base, accountIdTo: accountId }),
    ).toThrow('A payment to an external payee has no destination account.')
  })
})

describe('balances — sip and donation are outflows', () => {
  it('a SIP deduction and a donation both reduce the account balance', () => {
    const { store, accountId } = makeStore()
    const sip = addAction(store, sipPayload(accountId, store.investments[0].id))
    const donation = addAction(store, {
      type: 'donation',
      date: '2025-03-12',
      amount: 300,
      currency: 'INR',
      accountIdFrom: accountId,
      accountIdTo: EXTERNAL_TARGET,
      sourceLabel: '',
      payee: 'Charity',
      notes: '',
    })
    const account = store.accounts[0]
    const withActions: Store = { ...store, actions: [sip, donation] }
    expect(accountBalance(account, withActions.actions, [])).toBe(1000 - 5300)
  })

  it('net worth drops by the SIP amount until the purchase is recorded, then recovers', () => {
    const { store, accountId, fundId } = makeStore()
    const sip = addAction(store, sipPayload(accountId, fundId, { amount: 200 }))
    const withSip: Store = { ...store, actions: [sip] }
    // The money left the bank; the holding does not count the units yet.
    expect(netWorth(withSip)).toBe(800)

    const { transaction } = createSipPurchase(withSip, sip.id, 25)
    const invested: Store = {
      ...withSip,
      investments: appendSecurityTransaction(withSip, fundId, transaction),
    }
    // units = 200 / 25 = 8, at NAV 25 → the fund is worth the deducted amount.
    expect(transaction.units).toBe(8)
    expect(transaction.unitPrice).toBe(25)
    expect(transaction.accountIdFrom).toBeNull()
    expect(netWorth(invested)).toBe(1000)
  })

  it('net worth drops by a donation', () => {
    const { store, accountId } = makeStore()
    const donation = addAction(store, {
      type: 'donation',
      date: '2025-03-12',
      amount: 300,
      currency: 'INR',
      accountIdFrom: accountId,
      accountIdTo: EXTERNAL_TARGET,
      sourceLabel: '',
      payee: 'Charity',
      notes: '',
    })
    expect(netWorth({ ...store, actions: [donation] })).toBe(700)
  })
})

describe('autoRecordDueActions', () => {
  const sipTemplate = (overrides: Partial<AddTemplatePayload> = {}) => {
    const { store, accountId, fundId } = makeStore()
    const template = createTemplate(store, {
      type: 'sip',
      dayOfMonth: 10,
      amount: 5000,
      currency: 'INR',
      accountIdFrom: accountId,
      accountIdTo: EXTERNAL_TARGET,
      sourceLabel: '',
      investmentId: fundId,
      notes: '',
      ...overrides,
    })
    return { store: { ...store, templates: [template] }, accountId, fundId, template }
  }

  it('records the deduction once the scheduled day of the current month has arrived', () => {
    const { store } = sipTemplate()
    const { actions, templates } = autoRecordDueActions(store, '2025-03-10')
    expect(actions).toHaveLength(1)
    expect(actions[0].type).toBe('sip')
    expect(actions[0].date).toBe('2025-03-10')
    expect(actions[0].amount).toBe(5000)
    expect(actions[0].status).toBe('auto')
    expect(actions[0].investmentId).toBe(store.investments[0].id)
    expect(templates[0].lastRepeatDate).toBe('2025-03-10')
  })

  it('does not fire before the scheduled day', () => {
    const { store } = sipTemplate()
    const { actions } = autoRecordDueActions(store, '2025-03-09')
    expect(actions).toHaveLength(0)
  })

  it('is idempotent within a month', () => {
    const { store, template } = sipTemplate()
    const first = autoRecordDueActions(store, '2025-03-20')
    expect(first.actions).toHaveLength(1)
    const recorded: Store = { ...store, actions: first.actions, templates: first.templates }
    const second = autoRecordDueActions(recorded, '2025-03-25')
    expect(second.actions).toHaveLength(0)
    void template
  })

  it('clamps the day to the month (a day-31 SIP fires on the 28th)', () => {
    const { store } = sipTemplate({ dayOfMonth: 31 })
    const { actions } = autoRecordDueActions(store, '2025-02-28')
    expect(actions).toHaveLength(1)
    expect(actions[0].date).toBe('2025-02-28')
    // The 27th is still before the clamped due date.
    expect(autoRecordDueActions(store, '2025-02-27').actions).toHaveLength(0)
  })

  it('skips inactive templates and non-automatic types', () => {
    const { store } = sipTemplate()
    const inactive: Store = {
      ...store,
      templates: store.templates.map((t) => ({ ...t, status: 'inactive' as const })),
    }
    expect(autoRecordDueActions(inactive, '2025-03-15').actions).toHaveLength(0)

    // A salary template of the same shape never auto-fires.
    const { store: salaryStore } = (() => {
      const s = createEmptyStore()
      const account = addAccount(s, {
        name: 'HDFC Savings',
        bank: 'HDFC',
        currency: 'INR',
        openingBalance: 0,
      })
      const template = createTemplate(s, {
        type: 'salary',
        dayOfMonth: 1,
        amount: 1000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: account.id,
        sourceLabel: 'Acme',
        notes: '',
      })
      return { store: { ...s, templates: [template] } }
    })()
    expect(autoRecordDueActions(salaryStore, '2025-03-15').actions).toHaveLength(0)
  })

  it('does not fire when the SIP template’s fund no longer exists', () => {
    const { store } = sipTemplate()
    const orphaned: Store = { ...store, investments: [] }
    expect(autoRecordDueActions(orphaned, '2025-03-15').actions).toHaveLength(0)
    // With the fund back, it fires again.
    expect(autoRecordDueActions(store, '2025-03-15').actions).toHaveLength(1)
  })

  it('a cross-month date edit of an auto action does not re-fire the vacated month', () => {
    const { store } = sipTemplate()
    const { actions, templates } = autoRecordDueActions(store, '2025-03-20')
    expect(actions).toHaveLength(1)
    const recorded: Store = {
      ...store,
      actions,
      templates,
    }
    // Move the deduction into April (a backdating-style edit).
    const moved = updateAction(recorded, actions[0].id, {
      type: 'sip',
      date: '2025-04-05',
      amount: 5000,
      currency: 'INR',
      accountIdFrom: recorded.accounts[0].id,
      accountIdTo: EXTERNAL_TARGET,
      sourceLabel: '',
      investmentId: recorded.investments[0].id,
      notes: '',
    })
    const updated: Store = {
      ...recorded,
      actions: moved,
      templates: syncTemplateRepeatMarker(recorded, moved[0]),
    }
    // Re-sweeping March must not record a second deduction: the vacated
    // month is dismissed for automatic templates.
    expect(autoRecordDueActions(updated, '2025-03-25').actions).toHaveLength(0)
    // …and the April action still stands.
    expect(updated.actions).toHaveLength(1)
    expect(updated.actions[0].date).toBe('2025-04-05')
  })

  it('fires a donation template with its payee', () => {
    const { store, accountId } = makeStore()
    const template = createTemplate(store, {
      type: 'donation',
      dayOfMonth: 5,
      amount: 250,
      currency: 'INR',
      accountIdFrom: accountId,
      accountIdTo: EXTERNAL_TARGET,
      sourceLabel: '',
      payee: 'Robin Hood Army',
      notes: '',
    })
    const withTemplate: Store = { ...store, templates: [template] }
    const { actions } = autoRecordDueActions(withTemplate, '2025-03-06')
    expect(actions).toHaveLength(1)
    expect(actions[0].type).toBe('donation')
    expect(actions[0].payee).toBe('Robin Hood Army')
  })

  it('automatic templates never appear in the pending repeats', () => {
    const { store } = sipTemplate()
    expect(generatePendingRepeats(store, '2025-03')).toHaveLength(0)
  })
})

describe('pendingSipActions and createSipPurchase', () => {
  it('a SIP action is pending until a purchase transaction carries its id', () => {
    const { store, accountId, fundId } = makeStore()
    const sip = addAction(store, sipPayload(accountId, fundId))
    const withSip: Store = { ...store, actions: [sip] }
    expect(pendingSipActions(withSip).map((a) => a.id)).toEqual([sip.id])

    const { transaction } = createSipPurchase(withSip, sip.id, 50)
    const invested: Store = {
      ...withSip,
      investments: appendSecurityTransaction(withSip, fundId, transaction),
    }
    expect(pendingSipActions(invested)).toHaveLength(0)
    expect(transaction.sipId).toBe(sip.id)
    expect(transaction.kind).toBe('buy')
    expect(transaction.units).toBe(100) // 5000 / 50
  })

  it('rejects invalid SIP purchases', () => {
    const { store, accountId, fundId } = makeStore()
    const sip = addAction(store, sipPayload(accountId, fundId))
    const withSip: Store = { ...store, actions: [sip] }

    expect(() => createSipPurchase(withSip, 'nope', 50)).toThrow(
      'This action is not a mutual-fund SIP.',
    )
    expect(() => createSipPurchase(withSip, sip.id, 0)).toThrow(
      'NAV must be greater than zero.',
    )
    expect(() => createSipPurchase(withSip, sip.id, -5)).toThrow(
      'NAV must be greater than zero.',
    )
    // A pathological NAV overflows the division to Infinity: the derived
    // units are not a valid positive number, so the purchase is rejected.
    expect(() => createSipPurchase(withSip, sip.id, 1e-320)).toThrow(
      'not a valid positive number',
    )
    // A fund that no longer exists.
    const orphan: Store = { ...withSip, investments: [] }
    expect(() => createSipPurchase(orphan, sip.id, 50)).toThrow(
      'The mutual fund this SIP invests in no longer exists.',
    )
    // Recording the same SIP twice.
    const { transaction } = createSipPurchase(withSip, sip.id, 50)
    const invested: Store = {
      ...withSip,
      investments: appendSecurityTransaction(withSip, fundId, transaction),
    }
    expect(() => createSipPurchase(invested, sip.id, 50)).toThrow(
      'This SIP purchase has already been recorded.',
    )
  })

  it('a non-SIP action cannot be completed as a purchase', () => {
    const { store, accountId } = makeStore()
    const transfer = addAction(store, {
      type: 'transfer',
      date: '2025-03-10',
      amount: 100,
      currency: 'INR',
      accountIdFrom: accountId,
      accountIdTo: accountId,
      sourceLabel: '',
      notes: '',
    })
    expect(() =>
      createSipPurchase({ ...store, actions: [transfer] }, transfer.id, 50),
    ).toThrow('This action is not a mutual-fund SIP.')
  })
})

describe('reports — SIP actions count as investment outflows', () => {
  it('the SIP deduction lands in the investments bucket and is not double-counted by its purchase', () => {
    const { store, accountId, fundId } = makeStore()
    const sip = addAction(store, sipPayload(accountId, fundId, { date: '2025-04-10' }))
    const withSip: Store = { ...store, actions: [sip] }
    const { transaction } = createSipPurchase(withSip, sip.id, 50)
    const invested: Store = {
      ...withSip,
      investments: appendSecurityTransaction(withSip, fundId, transaction),
    }

    const report = buildFiscalYearReport(invested, '2025-2026')
    const april = report.months.find((m) => m.month === '2025-04')!
    // The action counts once (under investments); the NAV purchase carries no
    // funding account, so it adds nothing.
    expect(april.outflowByCategory.investments).toBe(5000)
    expect(april.outflowByCategory.payments).toBe(0)
    expect(report.totals.investments).toBe(5000)
  })
})