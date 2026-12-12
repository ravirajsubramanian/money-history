// Debts section: pure logic for liabilities (they reduce net worth).
import type {
  AddDebtPayload,
  AddDebtPaymentPayload,
  Debt,
  DebtPayment,
} from './types'
import type { Store } from '../../core/types'
import { newId } from '../../shared/ids'
import { ValidationError } from '../../shared/errors'

// Total repaid on a debt so far.
export const debtPaid = (debt: Debt): number =>
  debt.payments.reduce((sum, p) => sum + p.amount, 0)

// What is still owed on a debt right now. Never goes below zero.
export const debtBalance = (debt: Debt): number =>
  Math.max(0, debt.originalAmount - debtPaid(debt))

// Total repaid on a debt on or before the cutoff (inclusive).
export const debtPaidAsOf = (debt: Debt, cutoffIso: string): number =>
  debt.payments
    .filter((p) => p.date <= cutoffIso)
    .reduce((sum, p) => sum + p.amount, 0)

// What was owed on the debt at the end of the cutoff date. Used for
// historical snapshots (e.g. "net worth at the end of last month").
export const debtBalanceAsOf = (debt: Debt, cutoffIso: string): number =>
  Math.max(0, debt.originalAmount - debtPaidAsOf(debt, cutoffIso))

export const addDebt = (_store: Store, payload: AddDebtPayload): Debt => ({
  id: newId(),
  name: payload.name.trim(),
  category: payload.category,
  currency: payload.currency,
  originalAmount: payload.originalAmount,
  startDate: payload.startDate,
  emiAmount: payload.emiAmount,
  notes: payload.notes,
  payments: [],
})

export const removeDebt = (store: Store, id: string): Debt[] =>
  store.debts.filter((d) => d.id !== id)

// Undo support: re-insert a previously deleted debt at its original slot.
export const restoreDebt = (
  store: Store,
  debt: Debt,
  index?: number,
): Debt[] => {
  const next = [...store.debts]
  const at =
    index !== undefined && index >= 0 && index <= next.length
      ? index
      : next.length
  next.splice(at, 0, debt)
  return next
}

export const validateAddDebt = (
  _store: Store,
  payload: AddDebtPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Debt name is required.')
  }
  if (
    !Number.isFinite(payload.originalAmount) ||
    payload.originalAmount <= 0
  ) {
    throw new ValidationError(
      'Original amount must be greater than zero.',
    )
  }
  if (!payload.startDate) {
    throw new ValidationError('Start date is required.')
  }
  if (
    payload.emiAmount !== null &&
    (!Number.isFinite(payload.emiAmount) || payload.emiAmount <= 0)
  ) {
    throw new ValidationError(
      'EMI amount must be greater than zero, or leave it empty for no EMI.',
    )
  }
}

export const validateAddDebtPayment = (
  store: Store,
  debtId: string,
  payload: AddDebtPaymentPayload,
): void => {
  const debt = store.debts.find((d) => d.id === debtId)
  if (!debt) {
    throw new ValidationError('Debt does not exist.')
  }
  if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
    throw new ValidationError('Payment amount must be greater than zero.')
  }
  if (!payload.date) {
    throw new ValidationError('Payment date is required.')
  }
  // Payments are dated, and the balance at the payment date (not today) is
  // what an overpayment / already-cleared check should use: manual entry
  // often lags, so a payment may be recorded after a later-dated one.
  if (payload.date < debt.startDate) {
    throw new ValidationError(
      'Payment date cannot be before the debt started.',
    )
  }
  const balanceAt =
    debt.originalAmount - debtPaidAsOf(debt, payload.date)
  if (balanceAt <= 0) {
    throw new ValidationError(
      'This debt was already fully paid off by that date.',
    )
  }
  if (payload.amount > balanceAt) {
    throw new ValidationError(
      'Payment cannot be more than the outstanding balance.',
    )
  }
}

// Record a part or full payment against a debt. The kind is derived against
// the outstanding balance AT THE PAYMENT DATE: a payment that clears the
// balance then is 'full'. Pure; the UI owns mutation timing.
export const addDebtPayment = (
  store: Store,
  debtId: string,
  payload: AddDebtPaymentPayload,
): DebtPayment => {
  validateAddDebtPayment(store, debtId, payload)
  const debt = store.debts.find((d) => d.id === debtId)!
  const balanceAt =
    debt.originalAmount - debtPaidAsOf(debt, payload.date)
  const kind: DebtPayment['kind'] = payload.amount >= balanceAt ? 'full' : 'part'
  return {
    id: newId(),
    date: payload.date,
    amount: payload.amount,
    kind,
    notes: payload.notes,
  }
}