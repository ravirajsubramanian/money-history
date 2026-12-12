// Templates section: pure logic for recurring templates, their pending
// repeats and marking repeats paid.
import type {
  AddTemplatePayload,
  CashFlowTemplate,
  CashFlowTemplateStatus,
  PendingRepeat,
} from './types'
import type { Action } from '../cash-flow/types'
import type { Store } from '../../core/types'
import { newId } from '../../shared/ids'
import { ValidationError } from '../../shared/errors'
import {
  clampDayOfMonth,
  parseYearMonth,
  yearMonthOf,
} from '../../shared/dates'
import { validateAddAction } from '../cash-flow/logic'

export const validateAddTemplate = (
  store: Store,
  payload: AddTemplatePayload,
): void => {
  validateAddAction(
    store,
    {
      type: payload.type,
      date: '1970-01-01', // date irrelevant for template validation
      amount: payload.amount,
      currency: payload.currency,
      accountIdFrom: payload.accountIdFrom,
      accountIdTo: payload.accountIdTo,
      sourceLabel: payload.sourceLabel,
      payee: payload.payee,
      notes: payload.notes,
      status: 'auto',
    },
  )
  if (
    !Number.isInteger(payload.dayOfMonth) ||
    payload.dayOfMonth < 1 ||
    payload.dayOfMonth > 31
  ) {
    throw new ValidationError('Recurring day must be between 1 and 31.')
  }
}

export const createTemplate = (
  _store: Store,
  payload: AddTemplatePayload,
): CashFlowTemplate => ({
  id: newId(),
  type: payload.type,
  amount: payload.amount,
  currency: payload.currency,
  accountIdFrom: payload.accountIdFrom,
  accountIdTo: payload.accountIdTo,
  sourceLabel: payload.sourceLabel,
  payee: (payload.payee ?? '').trim(),
  notes: payload.notes,
  dayOfMonth: payload.dayOfMonth,
  status: 'active',
  lastRepeatDate: null,
  dismissedMonths: [],
})

// Update an existing template in place. Identity (id), recurrence status and
// the paid-month bookkeeping (lastRepeatDate) are preserved; every other
// field (amount, day, source/destination, notes) is replaced by the payload,
// so all future pending repeats reflect the new values.
export const updateTemplate = (
  store: Store,
  id: string,
  payload: AddTemplatePayload,
): CashFlowTemplate[] => {
  validateAddTemplate(store, payload)
  return store.templates.map((t) =>
    t.id === id
      ? {
          ...t,
          type: payload.type,
          amount: payload.amount,
          currency: payload.currency,
          accountIdFrom: payload.accountIdFrom,
          accountIdTo: payload.accountIdTo,
          sourceLabel: payload.sourceLabel,
          payee: (payload.payee ?? '').trim(),
          notes: payload.notes,
          dayOfMonth: payload.dayOfMonth,
        }
      : t,
  )
}

export const setTemplateStatus = (
  store: Store,
  id: string,
  status: CashFlowTemplateStatus,
): CashFlowTemplate[] =>
  store.templates.map((t) => (t.id === id ? { ...t, status } : t))

export const removeTemplate = (store: Store, id: string): CashFlowTemplate[] =>
  store.templates.filter((t) => t.id !== id)

// Undo support: re-insert a previously deleted template.
export const restoreTemplate = (
  store: Store,
  template: CashFlowTemplate,
): CashFlowTemplate[] => [...store.templates, template]

// Undo a dismissed pending repeat: drop its month from dismissedMonths so it
// is regenerated on the next render.
export const restorePendingRepeat = (
  store: Store,
  repeat: PendingRepeat,
): CashFlowTemplate[] =>
  store.templates.map((t) => {
    if (t.id !== repeat.templateId) return t
    const yearMonth = yearMonthOf(repeat.date)
    return {
      ...t,
      dismissedMonths: (t.dismissedMonths ?? []).filter((m) => m !== yearMonth),
    }
  })

// When a repeated action's date changes, keep the originating template's
// lastRepeatDate marker consistent so the paid-month bookkeeping follows the
// action. Only repeated actions (which carry a templateId) are affected; edits
// within the same month or unrelated records leave the marker untouched.
export const syncTemplateRepeatMarker = (
  store: Store,
  updated: Action,
): CashFlowTemplate[] => {
  const templateId = updated.templateId
  if (!templateId) return store.templates
  const original = store.actions.find((a) => a.id === updated.id)
  if (!original || original.templateId !== templateId) return store.templates
  if (yearMonthOf(original.date) === yearMonthOf(updated.date)) {
    return store.templates
  }
  return store.templates.map((t) =>
    t.id === templateId ? { ...t, lastRepeatDate: updated.date } : t,
  )
}

// Records whether a given template already produced (or dismissed) an action
// in this year-month. Paid matches use the persisted templateId, so paying one
// template never suppresses another template's occurrence — even when their
// sourceLabel values are identical or both empty.
const templateHasActionInMonth = (
  store: Store,
  template: CashFlowTemplate,
  yearMonth: string,
): boolean => {
  if (template.lastRepeatDate && yearMonthOf(template.lastRepeatDate) === yearMonth) {
    return true
  }
  if (template.dismissedMonths?.includes(yearMonth)) {
    return true
  }
  return store.actions.some(
    (a) => a.templateId === template.id && yearMonthOf(a.date) === yearMonth,
  )
}

// Generate the pending repeats for a given viewed year-month.
// Pure function. Does NOT mutate the store and does NOT create actions.
export const generatePendingRepeats = (
  store: Store,
  yearMonth: string,
): PendingRepeat[] => {
  const { year, month } = parseYearMonth(yearMonth)
  return store.templates
    .filter((t) => t.status === 'active')
    .filter((t) => !templateHasActionInMonth(store, t, yearMonth))
    .map((t) => {
      const day = clampDayOfMonth(year, month, t.dayOfMonth)
      const isoDate = `${yearMonth}-${String(day).padStart(2, '0')}`
      return {
        id: newId(),
        date: isoDate,
        type: t.type,
        amount: t.amount,
        currency: t.currency,
        accountIdFrom: t.accountIdFrom,
        accountIdTo: t.accountIdTo,
        sourceLabel: t.sourceLabel,
        payee: t.payee ?? '',
        notes: t.notes,
        templateId: t.id,
        status: 'auto' as const,
      }
    })
    .sort((a, b) => a.date.localeCompare(b.date))
}

// Promote a pending repeat into a real action that affects balances.
export const markAsPaid = (
  store: Store,
  repeat: PendingRepeat,
): { action: Action; templates: CashFlowTemplate[] } => {
  const action: Action = {
    id: newId(),
    type: repeat.type,
    date: repeat.date,
    amount: repeat.amount,
    currency: repeat.currency,
    accountIdFrom: repeat.accountIdFrom,
    accountIdTo: repeat.accountIdTo,
    sourceLabel: repeat.sourceLabel,
    payee: repeat.payee ?? '',
    notes: repeat.notes,
    status: 'repeated',
    templateId: repeat.templateId,
  }
  const templates = store.templates.map((t) =>
    t.id === repeat.templateId
      ? { ...t, lastRepeatDate: repeat.date }
      : t,
  )
  return { action, templates }
}

// Delete a pending repeat for one month without creating an action. Records
// the month in the template's dismissedMonths so this occurrence is not
// regenerated, without disturbing other months the template may have
// dismissed or paid.
export const deletePendingRepeat = (
  store: Store,
  repeat: PendingRepeat,
): CashFlowTemplate[] =>
  store.templates.map((t) => {
    if (t.id !== repeat.templateId) return t
    const yearMonth = yearMonthOf(repeat.date)
    const dismissed = t.dismissedMonths ?? []
    return {
      ...t,
      dismissedMonths: dismissed.includes(yearMonth)
        ? dismissed
        : [...dismissed, yearMonth],
    }
  })

