// Human-readable labels for actions, pending repeats and templates.
import type { Action, Account, PendingRepeat, CashFlowTemplate } from '../types'

// Human-readable name for an account kind.
export const accountTypeLabel = (accountType: string): string =>
  accountType === 'credit_card'
    ? 'Credit card'
    : accountType === 'fixed_deposit'
      ? 'Fixed deposit'
      : 'Savings'

export const actionLabel = (action: Action, accounts: Account[]): string => {
  if (action.type === 'salary') {
    return action.sourceLabel || 'Income'
  }
  if (action.type === 'creditBill') {
    const to = accounts.find((a) => a.id === action.accountIdTo)
    return `Card bill${to ? ` – ${to.name}` : ''}`
  }
  if (action.type === 'fixedDeposit') {
    const to = accounts.find((a) => a.id === action.accountIdTo)
    return `Fixed deposit${to ? ` – ${to.name}` : ''}`
  }
  const from = accounts.find((a) => a.id === action.accountIdFrom)
  const to = accounts.find((a) => a.id === action.accountIdTo)
  return `Transfer${from ? ` from ${from.name}` : ''}${to ? ` to ${to.name}` : ''}`
}

export const pendingLabel = (
  p: PendingRepeat | CashFlowTemplate,
  accounts: Account[],
): string => {
  if (p.type === 'salary') return p.sourceLabel || 'Income'
  if (p.type === 'creditBill') {
    const to = accounts.find((a) => a.id === p.accountIdTo)
    return `Card bill${to ? ` – ${to.name}` : ''}`
  }
  if (p.type === 'fixedDeposit') {
    const to = accounts.find((a) => a.id === p.accountIdTo)
    return `Fixed deposit${to ? ` – ${to.name}` : ''}`
  }
  const from = accounts.find((a) => a.id === p.accountIdFrom)
  const to = accounts.find((a) => a.id === p.accountIdTo)
  return `Transfer${from ? ` from ${from.name}` : ''}${to ? ` to ${to.name}` : ''}`
}

// Human-readable description used by the pending list subline (transfer
// direction, or salary source).
export const pendingDetail = (
  p: PendingRepeat | CashFlowTemplate,
  accounts: Account[],
): string => {
  if (p.type === 'salary') {
    return p.sourceLabel ? `${p.sourceLabel} salary` : 'Salary'
  }
  if (p.type === 'creditBill') {
    const to = accounts.find((a) => a.id === p.accountIdTo)
    return `Bill for ${to ? to.name : 'credit card'}`
  }
  if (p.type === 'fixedDeposit') {
    const from = accounts.find((a) => a.id === p.accountIdFrom)
    const to = accounts.find((a) => a.id === p.accountIdTo)
    return `FD from ${from ? from.name : 'bank account'} to ${to ? to.name : 'fixed deposit'}`
  }
  const from = accounts.find((a) => a.id === p.accountIdFrom)
  const to = accounts.find((a) => a.id === p.accountIdTo)
  return `${from ? from.name : 'Account'} → ${to ? to.name : 'Account'}`
}