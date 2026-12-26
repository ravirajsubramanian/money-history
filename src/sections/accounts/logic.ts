// Accounts section: pure logic for accounts and their balances.
// Account balances net out money that moved into investments (funding,
// deposits, purchases) — see investmentFlow in the investments section.
import type {
  Account,
  AddAccountPayload,
  BalanceCorrection,
  CorrectBalancePayload,
} from './types'
import type { Action } from '../cash-flow/types'
import type { Investment } from '../investments/types'
import type { Store } from '../../core/types'
import { newId } from '../../shared/ids'
import { todayISO } from '../../shared/format'
import { ValidationError } from '../../shared/errors'
import { investmentFlow } from '../investments/valuation'

// Bank (savings) accounts — everything that is not a credit card. Credit
// cards are debts and are listed in the Debts section, so every page that
// shows "accounts" defers to this helper instead of re-filtering.
export const bankAccounts = (accounts: Account[]): Account[] =>
  accounts.filter((a) => a.accountType !== 'credit_card')

// Credit-card accounts, for the Debts section.
export const creditCardAccounts = (accounts: Account[]): Account[] =>
  accounts.filter((a) => a.accountType === 'credit_card')

// True when an action takes money OUT of an account: moving it to another
// account (transfer), paying an external payee (payment), donating (donation),
// funding a mutual-fund SIP (sip) or repaying a debt (loanRepayment).
const isOutflow = (a: Action): boolean =>
  a.type === 'transfer' ||
  a.type === 'payment' ||
  a.type === 'donation' ||
  a.type === 'sip' ||
  a.type === 'loanRepayment'

// Compute the current balance of an account from its opening balance, actions
// and the principal of any investments funded from it. `investments` is a
// REQUIRED input (like WorthSnapshot): omitting it silently overstates any
// account that funds an investment.
export const accountBalance = (
  account: Account,
  actions: Action[],
  investments: Investment[],
): number => {
  let balance = account.openingBalance
  for (const a of actions) {
    if (a.accountIdTo === account.id) balance += a.amount
    if (a.accountIdFrom === account.id && isOutflow(a)) balance -= a.amount
  }
  // Investments funded from the account are removed first; the recorded
  // corrections apply their delta on top of what remains.
  balance -= investmentFlow(investments, account.id)
  for (const c of account.corrections ?? []) {
    balance += c.delta
  }
  return balance
}

// Compute the balance of an account considering only actions dated on or
// before the given ISO cutoff date (inclusive), and investments funded on or
// before it. Used for historical snapshots (e.g. "net worth at the end of
// last month").
export const accountBalanceAsOf = (
  account: Account,
  actions: Action[],
  cutoffIso: string,
  investments: Investment[],
): number => {
  let balance = account.openingBalance
  for (const a of actions) {
    if (a.date > cutoffIso) continue
    if (a.accountIdTo === account.id) balance += a.amount
    if (a.accountIdFrom === account.id && isOutflow(a)) balance -= a.amount
  }
  // Investments funded on or before the cutoff are removed first; the
  // corrections dated on or before it (the same inclusive convention as
  // actions) apply their delta on top of what remains. A correction is
  // dated the day it is made, so earlier views are unchanged by it.
  balance -= investmentFlow(investments, account.id, cutoffIso)
  for (const c of account.corrections ?? []) {
    if (c.date <= cutoffIso) balance += c.delta
  }
  return balance
}

export const balances = (
  accounts: Account[],
  actions: Action[],
  investments: Investment[],
) =>
  accounts.reduce<Record<string, number>>(
    (acc, a) => {
      acc[a.id] = accountBalance(a, actions, investments)
      return acc
    },
    {} as Record<string, number>,
  )

export const addAccount = (_store: Store, payload: AddAccountPayload): Account => ({
  id: newId(),
  name: payload.name.trim(),
  bank: payload.bank.trim(),
  accountType: payload.accountType ?? 'savings',
  currency: payload.currency,
  openingBalance: payload.openingBalance,
})

// True when the Debts section (on the Investments & Debts page) has anything
// to list: credit-card accounts or tracked debts. The Accounts page uses it
// to show a link to that section. `debts` is typed structurally so this
// module does not import the debts section's types.
export const hasDebtAccounts = (
  accounts: Account[],
  debts: { id: string }[],
): boolean => creditCardAccounts(accounts).length > 0 || debts.length > 0

// The save-gate reasons for a correction, shared by the modal (which renders
// them as its "Still needed" list) and the validator (which throws the
// first), so the two can never drift. A sub-paise adjustment counts as zero:
// it would display as "Adjustment: ±₹0.00" and add a confusing history row.
// The adjustment must also stay finite: two finite balances of opposite
// ~1e308 magnitudes would overflow the difference to Infinity, and the
// load-time normalizer would silently drop such an entry on the next reload.
export const correctBalanceReasons = (
  current: number,
  newBalance: number,
): string[] => {
  if (!Number.isFinite(newBalance) || !Number.isFinite(newBalance - current)) {
    return ['Enter a valid corrected balance.']
  }
  if (Math.abs(newBalance - current) < 0.005) {
    return [
      'The balance already matches — enter a different amount to record a correction.',
    ]
  }
  return []
}

// Refusals for a balance correction, mirroring what the derivation and the
// audit trail need — the same reasons the modal's save gate renders.
export const validateCorrectBalance = (
  account: Account,
  actions: Action[],
  investments: Investment[],
  payload: CorrectBalancePayload,
): void => {
  const current = accountBalance(account, actions, investments)
  const reasons = correctBalanceReasons(current, payload.newBalance)
  if (reasons.length > 0) {
    throw new ValidationError(reasons[0])
  }
}

// Build the correction entry. The old/new/delta come from the CURRENT derived
// balance — recomputed here, never trusted from the form — so the recorded
// delta is always against the balance as of the save.
export const createBalanceCorrection = (
  account: Account,
  actions: Action[],
  investments: Investment[],
  payload: CorrectBalancePayload,
): BalanceCorrection => {
  const oldBalance = accountBalance(account, actions, investments)
  const reason = payload.reason?.trim()
  return {
    id: newId(),
    date: todayISO(),
    oldBalance,
    newBalance: payload.newBalance,
    delta: payload.newBalance - oldBalance,
    ...(reason ? { reason } : {}),
  }
}

// Append a correction to the account (immutably). Callers must run
// validateCorrectBalance and build the entry with createBalanceCorrection
// first.
export const correctBalance = (
  store: Store,
  id: string,
  correction: BalanceCorrection,
): Account[] =>
  store.accounts.map((a) =>
    a.id === id
      ? { ...a, corrections: [...(a.corrections ?? []), correction] }
      : a,
  )

// Remove an account from the list. Callers must check hasLinkedRecords first.
export const removeAccount = (store: Store, id: string): Account[] => store.accounts.filter((a) => a.id !== id)

// Undo support: re-insert a deleted account at its original position.
// `index` is the slot it occupied before deletion; if that slot is now out
// of range (because other accounts were reordered or removed), fall back to
// the end. Preserves unrelated account orderings made after the deletion.
export const restoreAccount = (
  store: Store,
  account: Account,
  index?: number,
): Account[] => {
  const next = [...store.accounts]
  const at =
    index !== undefined && index >= 0 && index <= next.length
      ? index
      : next.length
  next.splice(at, 0, account)
  return next
}

// Reorder accounts for display priority (swap with the neighbour).
export const moveAccount = (
  store: Store,
  id: string,
  direction: 'up' | 'down',
): Account[] => {
  const idx = store.accounts.findIndex((a) => a.id === id)
  if (idx < 0) return store.accounts
  const target = direction === 'up' ? idx - 1 : idx + 1
  if (target < 0 || target >= store.accounts.length) return store.accounts
  const next = [...store.accounts]
  ;[next[idx], next[target]] = [next[target], next[idx]]
  return next
}