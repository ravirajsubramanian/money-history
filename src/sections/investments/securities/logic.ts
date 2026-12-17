// Securities section: pure logic for stock and mutual-fund holdings and
// their transactions.
import type {
  AddSecurityPayload,
  AddSecurityTransactionPayload,
  FundCategory,
  SecurityInvestment,
  SecurityTransaction,
} from './types'
import type { Investment } from '../types'
import type { Store } from '../../../core/types'
import type { Action } from '../../cash-flow/types'
import { newId } from '../../../shared/ids'
import { ValidationError } from '../../../shared/errors'
import { EXTERNAL_TARGET } from '../../cash-flow/logic'

// A security is created with just a name; its units and cash flows are added
// one transaction at a time.
export const addSecurity = (
  _store: Store,
  payload: AddSecurityPayload,
): SecurityInvestment => ({
  id: newId(),
  type: payload.type,
  name: payload.name.trim(),
  currency: payload.currency,
  transactions: [],
  // Only mutual funds carry a category; stocks never do.
  ...(payload.type === 'mutual_fund'
    ? { fundCategory: payload.fundCategory ?? 'equity' }
    : {}),
})

// The tax category of a mutual-fund holding, defaulting records saved
// before the field existed to 'equity'. Null for stocks and other kinds.
export const fundCategoryOf = (
  inv: Investment,
): FundCategory | null =>
  isSecurity(inv) && inv.type === 'mutual_fund'
    ? (inv.fundCategory ?? 'equity')
    : null

export const validateAddSecurity = (
  _store: Store,
  payload: AddSecurityPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Name is required.')
  }
}

// True for stock and mutual-fund holdings (the securities with per-
// transaction prices/NAV), excluding FDs and bonds.
export const isSecurity = (inv: Investment): inv is SecurityInvestment =>
  inv.type === 'stock' || inv.type === 'mutual_fund'

// Record a buy or redeem against a security. Buys may carry no account at all
// (an existing holding entered without any money transaction); redeems must
// name the account the money lands in.
export const recordSecurityTransaction = (
  store: Store,
  investmentId: string,
  payload: AddSecurityTransactionPayload,
): SecurityTransaction => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || !isSecurity(inv)) {
    throw new ValidationError('Investment does not exist.')
  }
  validateSecurityTransaction(store, inv, payload)
  return {
    id: newId(),
    date: payload.date,
    kind: payload.kind,
    units: payload.units,
    unitPrice: payload.unitPrice,
    accountIdFrom: payload.kind === 'buy' ? payload.accountIdFrom : null,
    accountIdTo: payload.kind === 'redeem' ? payload.accountIdTo : EXTERNAL_TARGET,
  }
}

export const validateSecurityTransaction = (
  store: Store,
  inv: SecurityInvestment,
  payload: AddSecurityTransactionPayload,
): void => {
  if (!payload.date) {
    throw new ValidationError('Date is required.')
  }
  if (
    !Number.isFinite(payload.units) ||
    payload.units <= 0 ||
    !Number.isFinite(payload.unitPrice) ||
    payload.unitPrice <= 0
  ) {
    throw new ValidationError('Units and price must be greater than zero.')
  }
  // Only cash accounts can move money for a security transaction.
  const isCashAccount = (id: string): boolean => {
    const acct = store.accounts.find((a) => a.id === id)
    return !!acct && (acct.accountType === 'savings' || acct.accountType === 'broker')
  }
  if (payload.kind === 'buy') {
    if (
      payload.accountIdFrom !== null &&
      !isCashAccount(payload.accountIdFrom)
    ) {
      throw new ValidationError(
        'A buy must draw from a bank or broker account, or have no transaction.',
      )
    }
    return
  }
  if (!isCashAccount(payload.accountIdTo)) {
    throw new ValidationError(
      'A redeem must pay into a bank or broker account.',
    )
  }
  const held = securityUnits(inv)
  // Compare with a small epsilon so a redeem of units that were bought as a
  // sum of fractional buys (e.g. 0.1 + 0.2 = 0.30000000000000004) is not
  // rejected by floating-point noise.
  if (payload.units > held + 1e-9) {
    throw new ValidationError(
      `Cannot redeem more than the ${held} units held.`,
    )
  }
  // The final total is not enough for backdated entries: a redeem dated
  // before the buy it draws on would pass here yet leave the holding with
  // negative units before that date. Verify the running balance of the
  // resulting dated history stays nonnegative.
  validateSecurityHistory(
    [
      ...inv.transactions,
      {
        id: '',
        date: payload.date,
        kind: payload.kind,
        units: payload.units,
        unitPrice: payload.unitPrice,
        accountIdFrom: null,
        accountIdTo: '',
      },
    ],
    'This redemption is dated before enough units were bought.',
  )
}

// The running unit balance of a dated history must never dip below zero
// (with an epsilon for floating-point noise). Buys add, redeems subtract;
// the history is read in chronological order with recording order kept for
// same-day ties.
export const validateSecurityHistory = (
  transactions: SecurityTransaction[],
  message = 'This redemption exceeds the units held on its date.',
): void => {
  const dated = [...transactions].sort((a, b) => a.date.localeCompare(b.date))
  let running = 0
  for (const tx of dated) {
    running += tx.kind === 'buy' ? tx.units : -tx.units
    if (running < -1e-9) {
      throw new ValidationError(message)
    }
  }
}

// Deleting a transaction can leave retained redemptions unfunded (e.g. the
// buy those units were drawn from). Returns the error message when the
// deletion would break the holding, or null when it is safe.
export const removeSecurityTransactionError = (
  store: Store,
  investmentId: string,
  transactionId: string,
): string | null => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || !isSecurity(inv)) {
    return 'Investment does not exist.'
  }
  const remaining = inv.transactions.filter((tx) => tx.id !== transactionId)
  try {
    validateSecurityHistory(
      remaining,
      'This transaction cannot be deleted: the remaining redemptions depend on its units.',
    )
    return null
  } catch (e) {
    return e instanceof Error ? e.message : 'Cannot delete the transaction.'
  }
}

// Append a transaction to a security holding (used when recording a new
// transaction and when undoing a deleted one).
export const appendSecurityTransaction = (
  store: Store,
  investmentId: string,
  transaction: SecurityTransaction,
): Investment[] =>
  store.investments.map((inv) =>
    inv.id === investmentId && isSecurity(inv)
      ? { ...inv, transactions: [...inv.transactions, transaction] }
      : inv,
  )

// Drop one transaction from a security; returns the remaining investments.
export const removeSecurityTransaction = (
  store: Store,
  investmentId: string,
  transactionId: string,
): Investment[] =>
  store.investments.map((inv) =>
    inv.id === investmentId && isSecurity(inv)
      ? {
          ...inv,
          transactions: inv.transactions.filter((tx) => tx.id !== transactionId),
        }
      : inv,
  )

// Undo support: re-insert a deleted transaction into its security at its
// original position, so same-day valuation order is preserved. Throws when
// the restored history would be invalid (e.g. a redeem restored after a
// later redeem already cleared the units).
export const restoreSecurityTransaction = (
  store: Store,
  investmentId: string,
  transaction: SecurityTransaction,
  index: number,
): Investment[] => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || !isSecurity(inv)) {
    throw new ValidationError('Investment does not exist.')
  }
  const transactions = [...inv.transactions]
  transactions.splice(
    index >= 0 && index <= transactions.length ? index : transactions.length,
    0,
    transaction,
  )
  validateSecurityHistory(transactions)
  return store.investments.map((i) =>
    i.id === investmentId && isSecurity(i) ? { ...i, transactions } : i,
  )
}

// Total units held by a security (buys minus redeems).
export const securityUnits = (inv: SecurityInvestment): number =>
  inv.transactions.reduce(
    (sum, tx) => sum + (tx.kind === 'buy' ? tx.units : -tx.units),
    0,
  )

// The most recently recorded price/NAV of a security, by transaction date
// (latest insertion wins a same-day tie). 0 when there are no transactions.
export const currentUnitPrice = (inv: SecurityInvestment): number => {
  let price = 0
  let latest = ''
  for (const tx of inv.transactions) {
    if (tx.date >= latest) {
      latest = tx.date
      price = tx.unitPrice
    }
  }
  return price
}

// The mutual-fund SIP deductions whose purchase has not been recorded yet:
// a SIP action still owed its NAV/units is one with no buy transaction
// carrying its id. Money has already left the bank account (the action is an
// outflow), but the holding does not yet count the units — that is the gap
// this to-do closes. Derived on render; nothing is persisted.
export const pendingSipActions = (store: Store): Action[] =>
  store.actions.filter(
    (a) => a.type === 'sip' && !hasSipPurchase(store, a.id),
  )

// The purchase transaction a SIP action bought, once its NAV was entered:
// the buy carrying the SIP's action id, the holding that holds it and the
// transaction's index (so Undo can restore the original same-day order).
// null while the SIP is still awaiting its NAV.
export const findSipPurchase = (
  store: Store,
  actionId: string,
): { investmentId: string; item: SecurityTransaction; index: number } | null => {
  for (const inv of store.investments) {
    if (!isSecurity(inv)) continue
    const index = inv.transactions.findIndex((t) => t.sipId === actionId)
    if (index >= 0) {
      return { investmentId: inv.id, item: inv.transactions[index], index }
    }
  }
  return null
}

export const hasSipPurchase = (store: Store, actionId: string): boolean =>
  findSipPurchase(store, actionId) !== null

// Build the buy transaction a SIP bought, once the user supplies the NAV it
// was deducted at. Units are derived (amount ÷ NAV), so the holding gains
// exactly the deducted value at the recorded NAV. The transaction carries no
// funding account: the SIP action already drew the money from the bank, and
// drawing it again here would double-count.
export const createSipPurchase = (
  store: Store,
  actionId: string,
  nav: number,
): { investmentId: string; transaction: SecurityTransaction } => {
  const action = store.actions.find((a) => a.id === actionId)
  if (!action || action.type !== 'sip') {
    throw new ValidationError('This action is not a mutual-fund SIP.')
  }
  if (!Number.isFinite(nav) || nav <= 0) {
    throw new ValidationError('NAV must be greater than zero.')
  }
  const inv = store.investments.find((i) => i.id === action.investmentId)
  if (!inv || !isSecurity(inv) || inv.type !== 'mutual_fund') {
    throw new ValidationError(
      'The mutual fund this SIP invests in no longer exists.',
    )
  }
  if (inv.transactions.some((tx) => tx.sipId === actionId)) {
    throw new ValidationError(
      'This SIP purchase has already been recorded.',
    )
  }
  // The units are derived from the deduction and the NAV; a pathological NAV
  // (e.g. a denormal tiny number) could overflow the division to Infinity.
  // Only accept a purchase whose derived units are finite and positive.
  const units = action.amount / nav
  if (!Number.isFinite(units) || units <= 0) {
    throw new ValidationError(
      'The units derived from this SIP amount and NAV are not a valid positive number.',
    )
  }
  return {
    investmentId: inv.id,
    transaction: {
      id: newId(),
      date: action.date,
      kind: 'buy',
      units,
      unitPrice: nav,
      accountIdFrom: null,
      accountIdTo: EXTERNAL_TARGET,
      sipId: action.id,
    },
  }
}