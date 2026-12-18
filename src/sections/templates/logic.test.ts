import { describe, it, expect } from 'vitest'
import {
  createEmptyStore,
} from '../../core/storage'
import {
  addAccount,
} from '../../sections/accounts/logic'
import {
  generatePendingRepeats,
  markAsPaid,
  updateTemplate,
  validateAddTemplate,
} from '../../sections/templates/logic'
import {
  ValidationError,
} from '../../shared/errors'
import {
  clampDayOfMonth,
} from '../../shared/dates'
import type {
  Store,
} from '../../core/types'
import type {
  CashFlowTemplate,
} from '../../sections/templates/types'
import type {
  ActionType,
} from '../../sections/cash-flow/types'
import { createEmptyAdvanceTaxCalculator } from '../tools/logic'
import { createEmptyDiaryState } from '../diary/logic'

const makeAccount = () =>
  addAccount(createEmptyStore(), {
    name: 'HDFC Savings',
    bank: 'HDFC',
    currency: 'INR',
    openingBalance: 0,
  })

const withTemplate = (
  templates: CashFlowTemplate[],
  actions: any[] = [],
): Store => ({
  accounts: [makeAccount()],
  actions,
  templates,
  investments: [],
  debts: [],
  tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] },
  tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] },
  diary: createEmptyDiaryState(),
})

const tpl = (overrides: Partial<CashFlowTemplate> = {}): CashFlowTemplate => ({
  id: 'tpl-1',
  type: 'salary',
  amount: 1000,
  currency: 'INR',
  accountIdFrom: null,
  accountIdTo: 'acc-hdfc',
  sourceLabel: 'Acme Corp',
  notes: '',
  dayOfMonth: 5,
  status: 'active',
  lastRepeatDate: null,
  dismissedMonths: [],
  ...overrides,
})

// Build a template + matching store where accountIdTo is real.
const templateWithStore = (
  overrides: Partial<CashFlowTemplate> = {},
): { template: CashFlowTemplate; store: Store; acc: any } => {
  const acc = makeAccount()
  const template: CashFlowTemplate = {
    id: 'tpl-1',
    type: 'salary' as ActionType,
    amount: 1000,
    currency: 'INR',
    accountIdFrom: null,
    accountIdTo: acc.id,
    sourceLabel: 'Acme Corp',
    notes: '',
    dayOfMonth: 5,
    status: 'active',
    lastRepeatDate: null,
    dismissedMonths: [],
    ...overrides,
  }
  return { template, store: { accounts: [acc], actions: [], templates: [template], investments: [], debts: [], tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] }, tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] }, diary: createEmptyDiaryState() }, acc }
}

describe('clampDayOfMonth', () => {
  it('clamps 31 to February last day', () => {
    expect(clampDayOfMonth(2024, 2, 31)).toBe(29)
    expect(clampDayOfMonth(2023, 2, 31)).toBe(28)
    expect(clampDayOfMonth(2023, 2, 28)).toBe(28)
  })
  it('leaves valid days unchanged', () => {
    expect(clampDayOfMonth(2023, 1, 15)).toBe(15)
  })
})

describe('generatePendingRepeats', () => {
  it('generates a pending repeat per active template for the viewed month', () => {
    const store = withTemplate([tpl()])
    const pending = generatePendingRepeats(store, '2024-01')
    expect(pending).toHaveLength(1)
    expect(pending[0].date).toBe('2024-01-05')
    expect(pending[0].type).toBe('salary')
    expect(pending[0].amount).toBe(1000)
    expect(pending[0].status).toBe('auto')
    expect(pending[0].templateId).toBe('tpl-1')
  })

  it('clamps day 31 to the last day of February', () => {
    expect(
      generatePendingRepeats(withTemplate([tpl({ dayOfMonth: 31 })]), '2024-02')[0].date,
    ).toBe('2024-02-29')
    expect(
      generatePendingRepeats(withTemplate([tpl({ dayOfMonth: 31 })]), '2023-02')[0].date,
    ).toBe('2023-02-28')
  })

  it('includes active templates and excludes inactive ones', () => {
    const store = withTemplate([
      tpl({ id: 'active', status: 'active' }),
      tpl({ id: 'inactive', status: 'inactive' }),
    ])
    const pending = generatePendingRepeats(store, '2024-01')
    expect(pending).toHaveLength(1)
    expect(pending[0].templateId).toBe('active')
  })

  it('excludes a template already repeated that month; repeats in a later month', () => {
    const store = withTemplate([tpl({ id: 't' })], [
      {
        id: 'a1',
        type: 'salary',
        date: '2024-01-05',
        amount: 1000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: 'acc-hdfc',
        sourceLabel: 'Acme Corp',
        notes: '',
        status: 'repeated',
        templateId: 't',
      },
    ])
    expect(generatePendingRepeats(store, '2024-01')).toHaveLength(0)
    expect(generatePendingRepeats(store, '2024-02')).toHaveLength(1)
  })

  it('returns multiple pending repeats sorted by date', () => {
    const store = withTemplate([
      tpl({ id: 't1', dayOfMonth: 10, sourceLabel: 'Salary' }),
      tpl({ id: 't2', dayOfMonth: 3, sourceLabel: 'Transfer' }),
    ])
    const pending = generatePendingRepeats(store, '2024-01')
    expect(pending).toHaveLength(2)
    expect(pending[0].date).toBe('2024-01-03')
    expect(pending[1].date).toBe('2024-01-10')
  })
})

describe('markAsPaid', () => {
  it('promotes the pending repeat into an action with status "repeated"', () => {
    const store = withTemplate([tpl()])
    const pending = generatePendingRepeats(store, '2024-01')[0]
    const { action, templates } = markAsPaid(store, pending)
    expect(action.status).toBe('repeated')
    expect(action.date).toBe('2024-01-05')
    expect(action.id).not.toBe(pending.id)
    expect(templates[0].lastRepeatDate).toBe('2024-01-05')
  })

  it('marks only the selected repeat, leaving others untouched', () => {
    const store = withTemplate([
      tpl({ id: 't1', sourceLabel: 'Salary' }),
      tpl({ id: 't2', sourceLabel: 'Transfer' }),
    ])
    const t2 = generatePendingRepeats(store, '2024-01').find((p) => p.templateId === 't2')!
    const { action, templates } = markAsPaid(store, t2)
    expect(action.id).not.toBe(t2.id)
    expect(templates.find((t) => t.id === 't2')?.lastRepeatDate).toBe(t2.date)
    expect(templates.find((t) => t.id === 't1')?.lastRepeatDate).toBe(null)
  })
})

describe('validateAddTemplate', () => {
  const base = {
    type: 'salary' as ActionType,
    dayOfMonth: 5,
    amount: 1000,
    currency: 'INR',
    accountIdFrom: null,
    accountIdTo: 'acc-1',
    sourceLabel: 'Acme Corp',
    notes: '',
  }

  it('rejects day outside 1..31', () => {
    expect(() => validateAddTemplate(withTemplate([]), { ...base, dayOfMonth: 0 })).toThrow(ValidationError)
    expect(() => validateAddTemplate(withTemplate([]), { ...base, dayOfMonth: 32 })).toThrow(ValidationError)
  })

  it('rejects a transfer missing a destination', () => {
    expect(() =>
      validateAddTemplate(withTemplate([]), {
        ...base,
        type: 'transfer',
        accountIdTo: '',
      }),
    ).toThrow(ValidationError)
  })

  it('accepts a valid payload when the destination account exists', () => {
    const { template, store } = templateWithStore()
    expect(() =>
      validateAddTemplate(store, {
        type: template.type,
        dayOfMonth: template.dayOfMonth,
        amount: template.amount,
        currency: template.currency,
        accountIdFrom: template.accountIdFrom,
        accountIdTo: template.accountIdTo,
        sourceLabel: template.sourceLabel,
        notes: template.notes,
      }),
    ).not.toThrow()
  })
})

describe('updateTemplate', () => {
  it('replaces the template fields while preserving id, status and lastRepeatDate', () => {
    const { template, store, acc } = templateWithStore({ lastRepeatDate: '2024-02-05' })
    const templates = updateTemplate(store, template.id, {
      type: 'salary',
      dayOfMonth: 10,
      amount: 2500,
      currency: 'INR',
      accountIdFrom: null,
      accountIdTo: acc.id,
      sourceLabel: 'Acme Corp',
      notes: 'updated',
    })
    expect(templates).toHaveLength(1)
    const updated = templates[0]
    expect(updated.id).toBe(template.id)
    expect(updated.amount).toBe(2500)
    expect(updated.dayOfMonth).toBe(10)
    expect(updated.notes).toBe('updated')
    expect(updated.status).toBe('active')
    expect(updated.lastRepeatDate).toBe('2024-02-05')
  })

  it('future pending repeats reflect the updated amount', () => {
    const { template, store, acc } = templateWithStore()
    const updated = updateTemplate(store, template.id, {
      type: 'salary',
      dayOfMonth: 5,
      amount: 3000,
      currency: 'INR',
      accountIdFrom: null,
      accountIdTo: acc.id,
      sourceLabel: 'Acme Corp',
      notes: '',
    })
    const pending = generatePendingRepeats({ ...store, templates: updated }, '2024-03')
    expect(pending[0].amount).toBe(3000)
  })

  it('rejects an invalid payload without mutating the templates', () => {
    const { template, store, acc } = templateWithStore()
    expect(() =>
      updateTemplate(store, template.id, {
        type: 'salary',
        dayOfMonth: 0,
        amount: 2500,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: acc.id,
        sourceLabel: 'Acme Corp',
        notes: '',
      }),
    ).toThrow(ValidationError)
  })
})
