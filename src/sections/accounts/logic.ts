// Accounts section: pure logic for accounts and their balances.
// Account balances net out money that moved into investments (funding,
// deposits, purchases) — see investmentFlow in the investments section.
import type { Account, AddAccountPayload } from './types'
import type { Action } from '../cash-flow/types'
import type { Investment } from '../investments/types'
import type { Store } from '../../core/types'
import { newId } from '../../shared/ids'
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
  return balance - investmentFlow(investments, account.id)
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
  return balance - investmentFlow(investments, account.id, cutoffIso)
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