// Templates section: pure logic for recurring templates, their pending
// repeats and marking repeats paid.
import type {
  AddTemplatePayload,
  CashFlowTemplate,
  CashFlowTemplateStatus,
  PendingRepeat,
} from './types'
import type { Action } from '../cash-flow/types'
import { isAutomaticType } from '../cash-flow/logic'
import type { Store } from '../../core/types'
import { newId } from '../../shared/ids'
import { ValidationError } from '../../shared/errors'
import {
  clampDayOfMonth,
  parseYearMonth,
  yearMonthOf,
} from '../../shared/dates'
import { validateAddAction, TEMPLATE_VALIDATION_DATE } from '../cash-flow/logic'

export const validateAddTemplate = (
  store: Store,
  payload: AddTemplatePayload,
): void => {
  validateAddAction(
    store,
    {
      type: payload.type,
      date: TEMPLATE_VALIDATION_DATE, // date irrelevant for template validation
      amount: payload.amount,
      currency: payload.currency,
      accountIdFrom: payload.accountIdFrom,
      accountIdTo: payload.accountIdTo,
      sourceLabel: payload.sourceLabel,
      payee: payload.payee,
      investmentId: payload.investmentId,
      debtId: payload.debtId,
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
  investmentId:
    payload.type === 'sip' ? payload.investmentId ?? null : null,
  debtId:
    payload.type === 'loanRepayment' ? payload.debtId ?? null : null,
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
          investmentId:
            payload.type === 'sip' ? payload.investmentId ?? null : null,
          debtId:
            payload.type === 'loanRepayment'
              ? payload.debtId ?? null
              : null,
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
// For AUTOMATIC templates (SIP, donation) the vacated month is also added to
// dismissedMonths: without it, moving an auto-recorded action into another
// month would let the sweep re-fire for the vacated one and double-charge.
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
  const template = store.templates.find((t) => t.id === templateId)
  if (template && isAutomaticType(template.type)) {
    const vacated = yearMonthOf(original.date)
    return store.templates.map((t) => {
      if (t.id !== templateId) return t
      const dismissed = t.dismissedMonths ?? []
      return {
        ...t,
        lastRepeatDate: updated.date,
        dismissedMonths: dismissed.includes(vacated)
          ? dismissed
          : [...dismissed, vacated],
      }
    })
  }
  return store.templates.map((t) =>
    t.id === templateId ? { ...t, lastRepeatDate: updated.date } : t,
  )
}

// Records whether a given template already produced (or dismissed) an action
// in this year-month. Paid matches use the persisted templateId, so paying one
// template never suppresses another template's occurrence — even when their
// sourceLabel values are identical or both empty. Exported so the Dashboard's
// heads-up alerts apply the same handled-month rule the sweep uses.
export const templateHasActionInMonth = (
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
// Automatic templates (SIPs and donations) never appear here: they record
// themselves via autoRecordDueActions instead of waiting to be marked paid.
export const generatePendingRepeats = (
  store: Store,
  yearMonth: string,
): PendingRepeat[] => {
  const { year, month } = parseYearMonth(yearMonth)
  return store.templates
    .filter((t) => t.status === 'active')
    .filter((t) => !isAutomaticType(t.type))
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
        debtId: t.debtId ?? null,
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
    debtId:
      repeat.type === 'loanRepayment' ? repeat.debtId ?? null : null,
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

// The automatic sweep: record the actions that every active automatic
// template (SIP, donation) owes for the current month when its scheduled day
// has arrived. Pure function — the caller (the store) commits the result.
// Idempotent: a template that already produced (or dismissed) an action this
// month is skipped, so re-running never double-charges. Days clamp to the
// month's last day (a day-31 SIP fires on Feb 28/29). Only the month
// containing `todayIso` is swept; earlier months are not chased.
export const autoRecordDueActions = (
  store: Store,
  todayIso: string,
): { actions: Action[]; templates: CashFlowTemplate[] } => {
  const yearMonth = yearMonthOf(todayIso)
  const { year, month } = parseYearMonth(yearMonth)
  const actions: Action[] = []
  let templates = store.templates
  for (const t of store.templates) {
    if (t.status !== 'active') continue
    if (!isAutomaticType(t.type)) continue
    // A SIP template whose fund no longer exists must not fire: the money
    // would leave the bank with nothing to invest into and no way to ever
    // record the purchase.
    if (
      t.type === 'sip' &&
      !store.investments.some(
        (i) => i.id === t.investmentId && i.type === 'mutual_fund',
      )
    ) {
      continue
    }
    const day = clampDayOfMonth(year, month, t.dayOfMonth)
    const dueDate = `${yearMonth}-${String(day).padStart(2, '0')}`
    if (todayIso < dueDate) continue // the scheduled day has not arrived yet
    if (templateHasActionInMonth(store, t, yearMonth)) continue
    actions.push({
      id: newId(),
      type: t.type,
      date: dueDate,
      amount: t.amount,
      currency: t.currency,
      accountIdFrom: t.accountIdFrom,
      accountIdTo: t.accountIdTo,
      sourceLabel: t.sourceLabel,
      payee: t.payee ?? '',
      investmentId:
        t.type === 'sip' ? t.investmentId ?? null : null,
      notes: t.notes,
      status: 'auto',
      templateId: t.id,
    })
    templates = templates.map((x) =>
      x.id === t.id ? { ...x, lastRepeatDate: dueDate } : x,
    )
  }
  return { actions, templates }
}

