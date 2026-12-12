// Bonds section: pure logic for bond holdings and their transactions.
import type {
  AddBondPayload,
  AddBondTransactionPayload,
  BondInvestment,
  BondTransaction,
  CouponFrequency,
} from './types'
import type { Investment } from '../types'
import type { Store } from '../../../core/types'
import { newId } from '../../../shared/ids'
import { ValidationError } from '../../../shared/errors'

// Face-value units currently held: Σ buy units − Σ redeem units. Coupon
// transactions never change units — they are pure income moved between the
// bond and a bank account.
export const bondUnits = (inv: BondInvestment): number =>
  inv.transactions.reduce((sum, t) => {
    if (t.kind === 'buy') return sum + t.units
    if (t.kind === 'redeem') return sum - t.units
    return sum
  }, 0)

// Face-value units held on or before the cutoff (inclusive).
export const bondUnitsAsOf = (inv: BondInvestment, cutoffIso: string): number =>
  inv.transactions.reduce((sum, t) => {
    if (t.date > cutoffIso) return sum
    if (t.kind === 'buy') return sum + t.units
    if (t.kind === 'redeem') return sum - t.units
    return sum
  }, 0)

// Creates a bond holding and records its initial buy in one call (same UX
// pattern as funding an FD). The initial buy is dated on the issue date; its
// amount is units × unit price, drawn from the funding account when one is
// given.
export const addBond = (_store: Store, payload: AddBondPayload): BondInvestment => ({
  id: newId(),
  type: 'bond',
  name: payload.name.trim(),
  currency: payload.currency,
  faceValuePerUnit: payload.faceValuePerUnit,
  couponRatePct: payload.couponRatePct,
  couponFrequency: payload.couponFrequency,
  issueDate: payload.issueDate,
  maturityDate: payload.maturityDate,
  issuer: payload.issuer.trim(),
  transactions: [
    {
      id: newId(),
      date: payload.issueDate,
      kind: 'buy',
      units: payload.initialUnits,
      unitPrice: payload.initialUnitPrice,
      accountIdTo: payload.fundingAccountId,
      amount: payload.initialUnits * payload.initialUnitPrice,
    },
  ],
})

export const validateAddBond = (
  store: Store,
  payload: AddBondPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Bond name is required.')
  }
  if (
    !Number.isFinite(payload.faceValuePerUnit) ||
    payload.faceValuePerUnit <= 0
  ) {
    throw new ValidationError(
      'Face value per unit must be greater than zero.',
    )
  }
  if (
    !Number.isFinite(payload.couponRatePct) ||
    payload.couponRatePct < 0
  ) {
    throw new ValidationError('Coupon rate must be zero or greater.')
  }
  if (!payload.issueDate || !payload.maturityDate) {
    throw new ValidationError('Issue date and maturity date are required.')
  }
  if (payload.maturityDate < payload.issueDate) {
    throw new ValidationError(
      'Maturity date must not be before the issue date.',
    )
  }
  // Like FDs, bonds are always funded from a tracked bank account, so a buy
  // never happens off-books (which would inflate net worth with no account
  // showing the money leave).
  if (!payload.fundingAccountId) {
    throw new ValidationError(
      'Choose the bank account the bond is funded from.',
    )
  }
  const from = store.accounts.find(
    (a) => a.id === payload.fundingAccountId,
  )
  if (!from) {
    throw new ValidationError('Funding account does not exist.')
  }
  if (from.accountType !== 'savings') {
    throw new ValidationError('Bonds must be funded from a bank account.')
  }
  if (!Number.isFinite(payload.initialUnits) || payload.initialUnits <= 0) {
    throw new ValidationError('Initial units must be greater than zero.')
  }
  if (
    !Number.isFinite(payload.initialUnitPrice) ||
    payload.initialUnitPrice < 0
  ) {
    throw new ValidationError('Buy price must be zero or greater.')
  }
}

// Validate a bond transaction against the holding and return the bond.
// Redeem units are checked against the units held at the current end of the
// transaction list — same caveat as any insertion-ordered ledger: a
// back-dated redemption may not match the balance the user saw on that day.
const bondFor = (store: Store, investmentId: string): BondInvestment => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || inv.type !== 'bond') {
    throw new ValidationError('Bond does not exist.')
  }
  return inv
}

export const validateBondTransaction = (
  store: Store,
  investmentId: string,
  payload: AddBondTransactionPayload,
): BondInvestment => {
  const inv = bondFor(store, investmentId)
  if (!payload.date) {
    throw new ValidationError('Date is required.')
  }
  // No kind of transaction can predate the bond itself; a buy can never
  // postdate maturity either (redeems legitimately may).
  if (payload.date < inv.issueDate) {
    throw new ValidationError(
      'Transaction date cannot be before the issue date.',
    )
  }
  const requireBankAccount = (id: string): void => {
    const acct = store.accounts.find((a) => a.id === id)
    if (!acct) {
      throw new ValidationError('Account does not exist.')
    }
    if (acct.accountType !== 'savings') {
      throw new ValidationError(
        'Bond transactions must use a bank account.',
      )
    }
  }
  if (payload.kind === 'buy') {
    if (payload.date > inv.maturityDate) {
      throw new ValidationError(
        'A buy cannot be dated after the maturity date.',
      )
    }
    if (!Number.isFinite(payload.units) || payload.units <= 0) {
      throw new ValidationError('Units must be greater than zero.')
    }
    if (
      !Number.isFinite(payload.unitPrice) ||
      payload.unitPrice < 0
    ) {
      throw new ValidationError('Buy price must be zero or greater.')
    }
    if (!payload.accountIdTo) {
      throw new ValidationError(
        'Choose the bank account the bond is bought from.',
      )
    }
    requireBankAccount(payload.accountIdTo)
    return inv
  }
  if (payload.kind === 'redeem') {
    if (!Number.isFinite(payload.units) || payload.units <= 0) {
      throw new ValidationError('Units must be greater than zero.')
    }
    if (payload.units > bondUnits(inv)) {
      throw new ValidationError(
        'Cannot redeem more units than are held.',
      )
    }
    if (!payload.accountIdTo) {
      throw new ValidationError(
        'Choose the bank account the money is paid to.',
      )
    }
    requireBankAccount(payload.accountIdTo)
    return inv
  }
  // coupon
  if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
    throw new ValidationError('Coupon amount must be greater than zero.')
  }
  if (!payload.accountIdTo) {
    throw new ValidationError(
      'Choose the bank account the coupon is paid to.',
    )
  }
  requireBankAccount(payload.accountIdTo)
  if (
    payload.date < inv.issueDate ||
    payload.date > inv.maturityDate
  ) {
    throw new ValidationError(
      'Coupon date must be between the issue and maturity dates.',
    )
  }
  return inv
}

// Record a buy, redeem or coupon on a bond. The cash amount is derived for
// buys (units × unit price) and redeems (units × face value); coupons carry
// the user-entered amount. Pure; the UI owns mutation timing.
export const recordBondTransaction = (
  store: Store,
  investmentId: string,
  payload: AddBondTransactionPayload,
): BondTransaction => {
  const inv = validateBondTransaction(store, investmentId, payload)
  const amount =
    payload.kind === 'buy'
      ? payload.units * payload.unitPrice
      : payload.kind === 'redeem'
        ? payload.units * inv.faceValuePerUnit
        : payload.amount
  return {
    id: newId(),
    date: payload.date,
    kind: payload.kind,
    units: payload.kind === 'coupon' ? 0 : payload.units,
    unitPrice: payload.kind === 'buy' ? payload.unitPrice : 0,
    accountIdTo: payload.accountIdTo,
    amount,
  }
}

// Drop one transaction from a bond. Undo re-inserts it with
// restoreBondTransaction.
export const removeBondTransaction = (
  store: Store,
  investmentId: string,
  transactionId: string,
): Investment[] =>
  store.investments.map((inv) =>
    inv.id === investmentId && inv.type === 'bond'
      ? {
          ...inv,
          transactions: inv.transactions.filter((t) => t.id !== transactionId),
        }
      : inv,
  )

// Undo support: re-insert a deleted bond transaction at its original slot
// (the over-redemption check reads the transaction list in order, so an undo
// that appended a back-dated entry last would change what is considered
// held). If the slot is now out of range, fall back to the end.
export const restoreBondTransaction = (
  store: Store,
  investmentId: string,
  transaction: BondTransaction,
  index?: number,
): Investment[] =>
  store.investments.map((inv) => {
    if (inv.id !== investmentId || inv.type !== 'bond') return inv
    const next = [...inv.transactions]
    const at =
      index !== undefined && index >= 0 && index <= next.length
        ? index
        : next.length
    next.splice(at, 0, transaction)
    return { ...inv, transactions: next }
  })

// Payments per year implied by the coupon frequency, for the suggested
// coupon amount.
const COUPON_PERIODS_PER_YEAR: Record<CouponFrequency, number> = {
  yearly: 1,
  half_yearly: 2,
  quarterly: 4,
}

// Suggested coupon for one payment: units held × face value × annual rate ÷
// payments per year. A data-entry hint only — the user still enters (and the
// app stores) the amount actually received.
export const suggestedCouponAmount = (inv: BondInvestment): number =>
  (bondUnits(inv) * inv.faceValuePerUnit * (inv.couponRatePct / 100)) /
  COUPON_PERIODS_PER_YEAR[inv.couponFrequency]