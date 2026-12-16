// Human-readable labels for actions, pending repeats and templates.
import type { Action, ActionType } from '../sections/cash-flow/types'
import type { Account } from '../sections/accounts/types'
import type {
  BondKind,
  CouponFrequency,
} from '../sections/investments/bonds/types'
import type { DebtCategory } from '../sections/debts/types'
import type { InvestmentType } from '../sections/investments/types'
import type { GoldItemForm, GoldColor } from '../sections/investments/gold/types'
import type {
  CashFlowTemplate,
  PendingRepeat,
} from '../sections/templates/types'

// Human-readable name for an account kind.
export const accountTypeLabel = (accountType: string): string => {
  if (accountType === 'credit_card') return 'Credit card'
  if (accountType === 'broker') return 'Stock broker'
  return 'Savings'
}

// Human-readable names for the unit-based investment kinds (stocks and
// mutual funds). Shared by the investment form and the investments page.
export const SECURITY_KIND_LABEL: Record<'stock' | 'mutual_fund', string> = {
  stock: 'Stocks',
  mutual_fund: 'Mutual funds',
}

// Human-readable names for the government lock-in schemes (PPF and SSY).
export const LOCK_IN_LABEL: Record<'ppf' | 'ssy', string> = {
  ppf: 'PPF',
  ssy: 'SSY',
}

// Human-readable names for the retirement schemes (EPF and NPS).
export const RETIREMENT_LABEL: Record<'epf' | 'nps', string> = {
  epf: 'EPF',
  nps: 'NPS',
}

// Human-readable names for the foreign-currency holdings (RSUs and foreign
// investments). Both are valued by a manually entered amount in the
// holding's own currency.
export const FOREIGN_KIND_LABEL: Record<'rsu' | 'foreign_investment', string> = {
  rsu: 'RSU',
  foreign_investment: 'Foreign investment',
}

// Human-readable names for every investment kind, in declaration order.
// Used by the history tables, whose columns are per investment kind.
export const INVESTMENT_TYPE_ORDER: readonly InvestmentType[] = [
  'fixed_deposit',
  'recurring_deposit',
  'bond',
  'stock',
  'mutual_fund',
  'gold',
  'ppf',
  'ssy',
  'epf',
  'nps',
  'real_estate',
  'rsu',
  'foreign_investment',
]

export const INVESTMENT_TYPE_LABEL: Record<InvestmentType, string> = {
  fixed_deposit: 'Fixed deposit',
  recurring_deposit: 'Recurring deposit',
  bond: 'Bonds',
  stock: 'Stocks',
  mutual_fund: 'Mutual funds',
  gold: 'Gold',
  ppf: 'PPF',
  ssy: 'SSY',
  epf: 'EPF',
  nps: 'NPS',
  real_estate: 'Real estate',
  rsu: 'RSU',
  foreign_investment: 'Foreign investment',
}

// Human-readable name for a debt category. Credit cards are accounts shown
// in the Debts section, so there is no credit-card debt category.
export const debtCategoryLabel = (category: DebtCategory): string => {
  if (category === 'mortgage') return 'Mortgage loan'
  if (category === 'other') return 'Others'
  return 'Loan'
}

// How often a bond's coupon is paid, for forms and holding cards.
export const COUPON_FREQUENCY_LABEL: Record<CouponFrequency, string> = {
  yearly: 'Yearly',
  half_yearly: 'Half-yearly',
  quarterly: 'Quarterly',
}

// What a bond transaction does, for the entry modal and history rows.
export const BOND_KIND_LABEL: Record<BondKind, string> = {
  buy: 'Buy',
  redeem: 'Redeem',
  coupon: 'Coupon',
}

// The kind of physical gold item, for the item form and holding cards.
export const GOLD_FORM_LABEL: Record<GoldItemForm, string> = {
  coin: 'Coin',
  jewellery: 'Jewellery',
}

// The colour of the gold, for the item form and holding cards.
export const GOLD_COLOR_LABEL: Record<GoldColor, string> = {
  yellow: 'Yellow',
  white: 'White',
  rose: 'Rose',
  other: 'Other',
}

// A gold item's purity, e.g. "22K".
export const goldKaratLabel = (karat: number): string => `${karat}K`

export const actionLabel = (action: Action, accounts: Account[]): string => {
  if (action.type === 'salary') {
    return action.sourceLabel || 'Income'
  }
  if (action.type === 'creditBill') {
    const to = accounts.find((a) => a.id === action.accountIdTo)
    return `Card bill${to ? ` – ${to.name}` : ''}`
  }
  if (action.type === 'donation') {
    return `Donation${action.payee ? ` – ${action.payee}` : ''}`
  }
  if (action.type === 'sip') {
    return 'SIP deduction'
  }
  if (action.type === 'loanRepayment') {
    return 'Loan repayment'
  }
  if (action.type === 'payment') {
    return `Paid ${action.payee || 'external payee'}`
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
  if (p.type === 'donation') {
    return `Donation${p.payee ? ` – ${p.payee}` : ''}`
  }
  if (p.type === 'sip') {
    return 'SIP deduction'
  }
  if (p.type === 'loanRepayment') {
    return 'Loan repayment'
  }
  if (p.type === 'payment') {
    return `Paid ${p.payee || 'external payee'}`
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
  if (p.type === 'payment') {
    const from = accounts.find((a) => a.id === p.accountIdFrom)
    return `${from ? from.name : 'Account'} → ${p.payee || 'external payee'}`
  }
  if (p.type === 'donation') {
    const from = accounts.find((a) => a.id === p.accountIdFrom)
    return `${from ? from.name : 'Account'} → ${p.payee || 'donation'}`
  }
  if (p.type === 'sip') {
    return 'Automatic mutual-fund SIP'
  }
  if (p.type === 'loanRepayment') {
    const from = accounts.find((a) => a.id === p.accountIdFrom)
    return `${from ? from.name : 'Account'} → loan repayment`
  }
  const from = accounts.find((a) => a.id === p.accountIdFrom)
  const to = accounts.find((a) => a.id === p.accountIdTo)
  return `${from ? from.name : 'Account'} → ${to ? to.name : 'Account'}`
}

// A template's human-readable name, used in list/edit/delete titles. A salary
// template is named by its employer, a payment by its payee; anything else
// falls back to its generic label.
export const templateName = (
  t: CashFlowTemplate,
  accounts: Account[],
): string => t.sourceLabel || pendingLabel(t, accounts) || 'Template'

// The sign prefix shown next to a recorded/pending amount. Salary adds money,
// a transfer moves it, a payment or donation spends it, a SIP deduction moves
// it into an investment, and a credit-card bill is already negative so it
// needs no prefix.
export const actionSign = (type: ActionType): string => {
  if (type === 'salary') return '+'
  if (type === 'payment' || type === 'donation' || type === 'loanRepayment')
    return '−'
  if (type === 'transfer' || type === 'sip') return '·'
  return ''
}