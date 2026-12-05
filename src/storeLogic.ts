import { Account, Action, Store } from './types'

export const STORAGE_KEY = 'money-history.v1'

export const createEmptyStore = (): Store => ({
  accounts: [],
  actions: [],
})

export const newId = (): string =>
  (globalThis.crypto as Crypto | undefined)?.randomUUID?.() ??
  Math.random().toString(36).slice(2) + Date.now().toString(36)

// Compute the current balance of an account from its opening balance and actions.
export const accountBalance = (
  account: Account,
  actions: Action[],
): number => {
  let balance = account.openingBalance
  for (const a of actions) {
    if (a.accountIdTo === account.id) balance += a.amount
    if (a.accountIdFrom === account.id && a.type === 'transfer') balance -= a.amount
  }
  return balance
}

export const balances = (accounts: Account[], actions: Action[]) =>
  accounts.reduce<Record<string, number>>(
    (acc, a) => {
      acc[a.id] = accountBalance(a, actions)
      return acc
    },
    {} as Record<string, number>,
  )

export const netWorth = (accounts: Account[], actions: Action[]): number =>
  accounts.reduce((sum, a) => sum + accountBalance(a, actions), 0)

// Returns the net worth for a single account.
export const netWorthFor = (
  accounts: Account[],
  accountId: string,
): number => {
  const account = accounts.find((a) => a.id === accountId)
  if (!account) return 0
  return accountBalance(account, [])
}

// Validation helpers (pure, used by both UI and tests).

export interface AddAccountPayload {
  name: string
  bank: string
  currency: string
  openingBalance: number
}

export interface AddActionPayload {
  type: Action['type']
  date: string
  amount: number
  currency: string
  accountIdFrom: string | null
  accountIdTo: string
  sourceLabel: string
  notes: string
}

export const addAccount = (_store: Store, payload: AddAccountPayload): Account => ({
  id: newId(),
  name: payload.name.trim(),
  bank: payload.bank.trim(),
  accountType: 'savings',
  currency: payload.currency,
  openingBalance: payload.openingBalance,
})

export const addAction = (_store: Store, payload: AddActionPayload): Action => ({
  id: newId(),
  type: payload.type,
  date: payload.date,
  amount: payload.amount,
  currency: payload.currency,
  accountIdFrom: payload.accountIdFrom,
  accountIdTo: payload.accountIdTo,
  sourceLabel: payload.sourceLabel,
  notes: payload.notes,
})

export const removeAction = (store: Store, id: string): Action[] =>
  store.actions.filter((a) => a.id !== id)

export const removeAccount = (store: Store, id: string): Account[] =>
  store.accounts.filter((a) => a.id !== id)

// Error types for validation failures.
export class ValidationError extends Error {}

export const validateAddAction = (
  store: Store,
  payload: AddActionPayload,
): void => {
  if (!(payload.amount > 0)) {
    throw new ValidationError('Amount must be greater than zero.')
  }
  if (!store.accounts.some((a) => a.id === payload.accountIdTo)) {
    throw new ValidationError('Destination account does not exist.')
  }
  if (payload.type === 'transfer') {
    if (
      !payload.accountIdFrom ||
      payload.accountIdFrom === payload.accountIdTo
    ) {
      throw new ValidationError(
        'Transfer requires two different accounts.',
      )
    }
  }
}
