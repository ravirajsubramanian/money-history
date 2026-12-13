// Cash-flow section: pure logic for money-movement actions.
import type {
  Action,
  ActionType,
  AddActionPayload,
} from './types'
import type { Store } from '../../core/types'
import { newId } from '../../shared/ids'
import { ValidationError } from '../../shared/errors'

// The action types whose templates fire automatically on the scheduled day
// (donations and mutual-fund SIPs) instead of waiting for "mark as paid".
// The Templates section's auto-record sweep and the pending-repeat
// generation both defer to this list.
export const AUTOMATIC_ACTION_TYPES: readonly ActionType[] = ['sip', 'donation']

export const isAutomaticType = (type: ActionType): boolean =>
  AUTOMATIC_ACTION_TYPES.includes(type)

// The accountIdTo value used when an action has no destination account: money
// paid to an external payee, who is named on the transaction rather than
// tracked as an account. Every "has no destination" site refers to this
// constant instead of a bare empty string.
export const EXTERNAL_TARGET = ''

export const addAction = (_store: Store, payload: AddActionPayload): Action => ({
  id: newId(),
  type: payload.type,
  date: payload.date,
  amount: payload.amount,
  currency: payload.currency,
  accountIdFrom: payload.accountIdFrom,
  accountIdTo: payload.accountIdTo,
  sourceLabel: payload.sourceLabel,
  payee: (payload.payee ?? '').trim(),
  investmentId:
    payload.type === 'sip' ? payload.investmentId ?? null : null,
  notes: payload.notes,
  status: payload.status ?? 'manual',
})

export const removeAction = (store: Store, id: string): Action[] =>
  store.actions.filter((a) => a.id !== id)

// Replace an existing action's editable fields (validated by the caller).
export const updateAction = (
  store: Store,
  id: string,
  payload: AddActionPayload,
): Action[] =>
  store.actions.map((a) =>
    a.id === id
      ? {
          ...a,
          type: payload.type,
          date: payload.date,
          amount: payload.amount,
          currency: payload.currency,
          accountIdFrom: payload.accountIdFrom,
          accountIdTo: payload.accountIdTo,
          sourceLabel: payload.sourceLabel,
          payee: (payload.payee ?? '').trim(),
          investmentId:
            payload.type === 'sip' ? payload.investmentId ?? null : null,
          notes: payload.notes,
        }
      : a,
  )

// Undo support: re-insert the previously deleted action.
export const restoreAction = (store: Store, action: Action): Action[] =>
  [...store.actions, action]

// Single source of truth for the amount-sign rule: a credit-card bill is a
// NEGATIVE amount (the bill drives the card's balance into debt); every other
// action type carries a POSITIVE amount. The amount must also be finite — an
// unparseable (NaN) or non-finite value (e.g. Infinity from a hand-edited
// backup) is never valid. The record/edit/mark-paid forms and template
// validation all defer to this predicate so the rule lives in exactly one
// place.
export const isValidAmountFor = (
  type: ActionType,
  amount: number,
): boolean =>
  Number.isFinite(amount) && (type === 'creditBill' ? amount < 0 : amount > 0)

// External payee names already recorded on payments, for form autocomplete.
// Matching is case-insensitive and trimmed, so "landlord ", "Landlord" and
// "LANDLORD" collapse to one suggestion — the most recently used spelling
// wins (actions are read oldest-first). Sorted alphabetically for display.
export const knownPayees = (actions: Action[]): string[] => {
  const latest = new Map<string, string>()
  const ordered = actions
    .filter((a) => a.type === 'payment' && (a.payee ?? '').trim())
    .sort((a, b) => a.date.localeCompare(b.date))
  for (const a of ordered) {
    const payee = (a.payee ?? '').trim()
    latest.set(payee.toLowerCase(), payee)
  }
  return [...latest.values()].sort((a, b) => a.localeCompare(b))
}

export const validateAddAction = (
  store: Store,
  payload: AddActionPayload,
): void => {
  if (payload.type === 'creditBill') {
    // A credit-card bill is recorded as a NEGATIVE amount on the card: the
    // bill makes the card's balance go down (into debt). Paying it off is a
    // regular transfer into the card, which pushes the balance back up.
    if (!isValidAmountFor(payload.type, payload.amount)) {
      throw new ValidationError(
        'A credit card bill must be a negative amount (e.g. -2500).',
      )
    }
    const to = store.accounts.find((a) => a.id === payload.accountIdTo)
    if (!to) {
      throw new ValidationError('Destination account does not exist.')
    }
    if (to.accountType !== 'credit_card') {
      throw new ValidationError(
        'Credit card bills must target a credit card account.',
      )
    }
    return
  }
  if (payload.type === 'payment' || payload.type === 'donation') {
    // Money leaves a real account (bank account or credit card) and goes to an
    // external payee that is not modelled as an account — only its name is
    // captured, on the transaction itself. A donation names its cause in the
    // same payee field.
    if (!isValidAmountFor(payload.type, payload.amount)) {
      throw new ValidationError('Amount must be greater than zero.')
    }
    if (!(payload.payee ?? '').trim()) {
      throw new ValidationError('Payee name is required.')
    }
    if (!payload.accountIdFrom) {
      throw new ValidationError('Choose the account to pay from.')
    }
    if (!store.accounts.some((a) => a.id === payload.accountIdFrom)) {
      throw new ValidationError('Source account does not exist.')
    }
    if (payload.accountIdTo !== EXTERNAL_TARGET) {
      throw new ValidationError(
        'A payment to an external payee has no destination account.',
      )
    }
    return
  }
  if (payload.type === 'sip') {
    // A mutual-fund SIP deduction: money leaves a bank account into the named
    // mutual-fund holding. There is no destination ACCOUNT — the holding is an
    // investment, named by investmentId.
    if (!isValidAmountFor(payload.type, payload.amount)) {
      throw new ValidationError('Amount must be greater than zero.')
    }
    if (!payload.accountIdFrom) {
      throw new ValidationError('Choose the account the SIP is paid from.')
    }
    const from = store.accounts.find((a) => a.id === payload.accountIdFrom)
    if (!from) {
      throw new ValidationError('Source account does not exist.')
    }
    if (from.accountType !== 'savings') {
      throw new ValidationError(
        'A mutual-fund SIP must be paid from a bank account.',
      )
    }
    if (!payload.investmentId) {
      throw new ValidationError('Choose the mutual fund the SIP invests in.')
    }
    const fund = store.investments.find((i) => i.id === payload.investmentId)
    if (!fund) {
      throw new ValidationError('The mutual fund does not exist.')
    }
    if (fund.type !== 'mutual_fund') {
      throw new ValidationError(
        'A SIP must invest in a mutual fund holding.',
      )
    }
    // The units are derived from amount ÷ NAV, so the deduction and the fund
    // must speak the same currency.
    if (fund.currency !== payload.currency) {
      throw new ValidationError(
        'The SIP currency must match the mutual fund currency.',
      )
    }
    if (payload.accountIdTo !== EXTERNAL_TARGET) {
      throw new ValidationError(
        'A SIP has no destination account — it names a mutual-fund holding.',
      )
    }
    return
  }
  if (!isValidAmountFor(payload.type, payload.amount)) {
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
      throw new ValidationError('Transfer requires two different accounts.')
    }
    if (!store.accounts.some((a) => a.id === payload.accountIdFrom)) {
      throw new ValidationError('Source account does not exist.')
    }
  }
}