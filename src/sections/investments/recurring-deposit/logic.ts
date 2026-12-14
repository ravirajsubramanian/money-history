// Recurring-deposit section: pure logic for recurring deposits and their
// monthly deposits.
import type {
  AddRDDepositPayload,
  AddRecurringDepositPayload,
  RDDeposit,
  RecurringDepositInvestment,
} from './types'
import type { Investment } from '../types'
import type { Store } from '../../../core/types'
import { newId } from '../../../shared/ids'
import { ValidationError } from '../../../shared/errors'
import { addMonths, isValidISODate } from '../../../shared/dates'

// True when an investment is a recurring deposit (narrows the union).
const isRecurringDeposit = (inv: Investment): inv is RecurringDepositInvestment =>
  inv.type === 'recurring_deposit'

// Total of the deposits recorded so far.
export const rdDeposited = (inv: RecurringDepositInvestment): number =>
  inv.deposits.reduce((sum, dep) => sum + dep.amount, 0)

// Creates a recurring-deposit investment. The maturity date is derived from
// the start date plus the term in months; deposits are recorded one at a
// time afterwards with recordRDDeposit.
export const addRecurringDeposit = (
  _store: Store,
  payload: AddRecurringDepositPayload,
): RecurringDepositInvestment => ({
  id: newId(),
  type: 'recurring_deposit',
  name: payload.name.trim(),
  currency: payload.currency,
  monthlyAmount: payload.monthlyAmount,
  termMonths: payload.termMonths,
  fundingAccountId: payload.fundingAccountId,
  brokerAccountId: payload.brokerAccountId,
  startDate: payload.startDate,
  maturityDate: addMonths(payload.startDate, payload.termMonths),
  interestRatePct: payload.interestRatePct,
  interestPayout: payload.interestPayout,
  maturityHandling: payload.maturityHandling,
  deposits: [],
})

export const validateAddRecurringDeposit = (
  store: Store,
  payload: AddRecurringDepositPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Name is required.')
  }
  if (
    !Number.isFinite(payload.monthlyAmount) ||
    payload.monthlyAmount <= 0
  ) {
    throw new ValidationError('Monthly amount must be greater than zero.')
  }
  if (!Number.isInteger(payload.termMonths) || payload.termMonths <= 0) {
    throw new ValidationError('Term must be a whole number of months.')
  }
  const from = store.accounts.find((a) => a.id === payload.fundingAccountId)
  if (!from) {
    throw new ValidationError('Funding account does not exist.')
  }
  if (from.accountType !== 'savings') {
    throw new ValidationError(
      'Investments must be funded from a bank account.',
    )
  }
  if (payload.brokerAccountId) {
    const broker = store.accounts.find((a) => a.id === payload.brokerAccountId)
    if (!broker) {
      throw new ValidationError('Broker account does not exist.')
    }
  }
  if (!payload.startDate || !isValidISODate(payload.startDate)) {
    throw new ValidationError(
      'Start date must be a valid date (YYYY-MM-DD).',
    )
  }
  if (
    payload.interestRatePct === null ||
    !Number.isFinite(payload.interestRatePct) ||
    payload.interestRatePct < 0
  ) {
    throw new ValidationError(
      'Interest rate is required and must be zero or greater.',
    )
  }
}

// Edits an existing recurring deposit in place. Identity (id, type) and the
// currency never change; the maturity date is re-derived from the edited
// start date and term. Deposits already recorded must still fit the new term
// window, or the edit is refused — a deposit the RD "could not have
// received" would distort any dated snapshot.
export const updateRecurringDeposit = (
  store: Store,
  id: string,
  payload: AddRecurringDepositPayload,
): Investment[] => {
  const existing = store.investments.find((i) => i.id === id)
  if (!existing || !isRecurringDeposit(existing)) {
    throw new ValidationError('Recurring deposit does not exist.')
  }
  const maturityDate = addMonths(payload.startDate, payload.termMonths)
  if (existing.deposits.length > payload.termMonths) {
    throw new ValidationError(
      `The term cannot be shortened below the ${existing.deposits.length} deposits already recorded.`,
    )
  }
  const outOfWindow = existing.deposits.find(
    (dep) => dep.date < payload.startDate || dep.date > maturityDate,
  )
  if (outOfWindow) {
    throw new ValidationError(
      'A recorded deposit falls outside the new term window — move the start date or delete that deposit first.',
    )
  }
  return store.investments.map((inv) =>
    isRecurringDeposit(inv) && inv.id === id
      ? {
          ...inv,
          name: payload.name.trim(),
          monthlyAmount: payload.monthlyAmount,
          termMonths: payload.termMonths,
          fundingAccountId: payload.fundingAccountId,
          brokerAccountId: payload.brokerAccountId,
          startDate: payload.startDate,
          maturityDate,
          interestRatePct: payload.interestRatePct,
          interestPayout: payload.interestPayout,
          maturityHandling: payload.maturityHandling,
        }
      : inv,
  )
}

// Records one monthly deposit against a recurring deposit. The money is
// always drawn from the deposit's funding account, so there is nothing to
// choose — just the date and the amount paid. Callers must validate with
// validateRDDeposit first (the store action and the form both do).
export const recordRDDeposit = (
  _store: Store,
  _investmentId: string,
  payload: AddRDDepositPayload,
): RDDeposit => ({
  id: newId(),
  date: payload.date,
  amount: payload.amount,
})

export const validateRDDeposit = (
  store: Store,
  investmentId: string,
  payload: AddRDDepositPayload,
): void => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || !isRecurringDeposit(inv)) {
    throw new ValidationError('Investment does not exist.')
  }
  if (!payload.date || !isValidISODate(payload.date)) {
    throw new ValidationError(
      'Deposit date must be a valid date (YYYY-MM-DD).',
    )
  }
  if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
    throw new ValidationError('Deposit amount must be greater than zero.')
  }
  // The term window is enforced so deposits.length can never exceed
  // termMonths and a dated snapshot is never distorted by a deposit the RD
  // could not have received.
  if (payload.date < inv.startDate) {
    throw new ValidationError(
      'Deposit date cannot be before the start date.',
    )
  }
  if (payload.date > inv.maturityDate) {
    throw new ValidationError(
      'Deposit date cannot be after the maturity date.',
    )
  }
  if (inv.deposits.length >= inv.termMonths) {
    throw new ValidationError(
      `All ${inv.termMonths} deposits are already recorded. Delete one to record a different one.`,
    )
  }
}

export const removeRDDeposit = (
  store: Store,
  investmentId: string,
  depositId: string,
): Investment[] =>
  store.investments.map((inv) =>
    isRecurringDeposit(inv) && inv.id === investmentId
      ? { ...inv, deposits: inv.deposits.filter((d) => d.id !== depositId) }
      : inv,
  )

// Restores a deleted deposit at its original slot. Validates against the
// CURRENT term window first: the start date or term may have been edited
// between the delete and this undo, and re-inserting a deposit the RD
// could not have received would distort any dated snapshot. Throws
// ValidationError so the caller can refuse the undo without consuming its
// record; a valid restoration is unchanged.
export const restoreRDDeposit = (
  store: Store,
  investmentId: string,
  deposit: RDDeposit,
  index: number,
): Investment[] => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || !isRecurringDeposit(inv)) {
    throw new ValidationError('Recurring deposit does not exist.')
  }
  if (deposit.date < inv.startDate || deposit.date > inv.maturityDate) {
    throw new ValidationError(
      'This deposit falls outside the current term window — the term was edited since it was deleted.',
    )
  }
  return store.investments.map((inv2) =>
    isRecurringDeposit(inv2) && inv2.id === investmentId
      ? {
          ...inv2,
          deposits: [
            ...inv2.deposits.slice(0, index),
            deposit,
            ...inv2.deposits.slice(index),
          ],
        }
      : inv2,
  )
}