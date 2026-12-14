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
  provider: payload.provider?.trim() || undefined,
  accountNumber: payload.accountNumber?.trim() || undefined,
  tenure: payload.tenure?.trim() || undefined,
  completionDate: payload.completionDate || undefined,
  notes: payload.notes,
  payments: [],
})

export const removeDebt = (store: Store, id: string): Debt[] =>
  store.debts.filter((d) => d.id !== id)

// Validates an edit of an existing debt: the same rules as adding, plus the
// recorded payment history must stay valid under the new values — a start
// date cannot move past a recorded payment, and the original amount cannot
// drop below what has already been repaid.
export const validateUpdateDebt = (
  store: Store,
  id: string,
  payload: AddDebtPayload,
): void => {
  const existing = store.debts.find((d) => d.id === id)
  if (!existing) {
    throw new ValidationError('Debt does not exist.')
  }
  validateAddDebt(store, payload)
  if (existing.payments.some((p) => p.date < payload.startDate)) {
    throw new ValidationError(
      'Payments were recorded before this date — the start date cannot move past them.',
    )
  }
  if (payload.originalAmount < debtPaid(existing)) {
    throw new ValidationError(
      'Original amount cannot be less than what has already been repaid.',
    )
  }
}

// Edits a debt in place. The id, currency and payment history never change;
// callers must validate with validateUpdateDebt first.
export const updateDebt = (
  store: Store,
  id: string,
  payload: AddDebtPayload,
): Debt[] =>
  store.debts.map((d) =>
    d.id !== id
      ? d
      : {
          ...d,
          name: payload.name.trim(),
          category: payload.category,
          originalAmount: payload.originalAmount,
          startDate: payload.startDate,
          emiAmount: payload.emiAmount,
          provider: payload.provider?.trim() || undefined,
          accountNumber: payload.accountNumber?.trim() || undefined,
          tenure: payload.tenure?.trim() || undefined,
          completionDate: payload.completionDate || undefined,
          notes: payload.notes,
        },
  )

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
  if (
    payload.completionDate &&
    payload.completionDate < payload.startDate
  ) {
    throw new ValidationError(
      'Loan completion date cannot be before the start date.',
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

// Find the debt payment recorded by a loan-repayment action, if any.
export const findPaymentForAction = (
  store: Store,
  actionId: string,
): { debtId: string; payment: DebtPayment; index: number } | null => {
  for (const d of store.debts) {
    const index = d.payments.findIndex((p) => p.actionId === actionId)
    if (index >= 0) {
      return { debtId: d.id, payment: d.payments[index], index }
    }
  }
  return null
}

// Sync the debt payment generated by a loan-repayment action after the
// action's amount or date was edited. The payment is validated against the
// balance EXCLUDING itself, so a correction never fights the old value.
// Pure; the caller (the store) commits the result. Throws ValidationError.
export const updateLoanRepaymentPayment = (
  store: Store,
  actionId: string,
  amount: number,
  date: string,
): Debt[] => {
  const linked = findPaymentForAction(store, actionId)
  if (!linked) return store.debts
  const debt = store.debts.find((d) => d.id === linked.debtId)!
  if (!date) {
    throw new ValidationError('Payment date is required.')
  }
  if (date < debt.startDate) {
    throw new ValidationError(
      'Payment date cannot be before the debt started.',
    )
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ValidationError('Payment amount must be greater than zero.')
  }
  const paidExcluding = debt.payments
    .filter((p) => p.id !== linked.payment.id && p.date <= date)
    .reduce((sum, p) => sum + p.amount, 0)
  const balanceAt = debt.originalAmount - paidExcluding
  if (amount > balanceAt) {
    throw new ValidationError(
      'Payment cannot be more than the outstanding balance.',
    )
  }
  const kind: DebtPayment['kind'] = amount >= balanceAt ? 'full' : 'part'
  return store.debts.map((d) =>
    d.id !== debt.id
      ? d
      : {
          ...d,
          payments: d.payments.map((p) =>
            p.id === linked.payment.id ? { ...p, amount, date, kind } : p,
          ),
        },
  )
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