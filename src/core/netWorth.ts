// Core net-worth computation: sums every section's contribution.
import type { WorthSnapshot } from './types'
import {
  accountBalance,
  accountBalanceAsOf,
  bankAccounts,
  creditCardAccounts,
} from '../sections/accounts/logic'
import { investmentStartDate, investmentValue, investmentValueAsOf } from '../sections/investments/valuation'
import { debtBalance, debtBalanceAsOf } from '../sections/debts/logic'

export const netWorth = ({ accounts, actions, investments, debts }: WorthSnapshot): number =>
  accounts.reduce((sum, a) => sum + accountBalance(a, actions, investments), 0) +
  investments.reduce((sum, inv) => sum + investmentValue(inv), 0) -
  debts.reduce((sum, d) => sum + debtBalance(d), 0)

// Net worth considering only actions dated on or before the cutoff (inclusive).
// Investments and debts count only if they existed by the cutoff, at their
// value/balance then.
export const netWorthAsOf = (
  { accounts, actions, investments, debts }: WorthSnapshot,
  cutoffIso: string,
): number =>
  accounts.reduce(
    (sum, a) => sum + accountBalanceAsOf(a, actions, cutoffIso, investments),
    0,
  ) +
  investments
    .filter(
      (inv) =>
        // Gold inclusion is decided per-item (the per-item cutoff filter in
        // investmentValueAsOf), so an undated item grouped with dated ones
        // is not dropped by the holding-level start date at earlier cutoffs.
        inv.type === 'gold' || investmentStartDate(inv) <= cutoffIso,
    )
    .reduce((sum, inv) => sum + investmentValueAsOf(inv, cutoffIso), 0) -
  debts
    .filter((d) => d.startDate <= cutoffIso)
    .reduce((sum, d) => sum + debtBalanceAsOf(d, cutoffIso), 0)

// A per-currency total: one [currency, amount] pair per currency present.
// Amounts are grouped by record currency, never combined across currencies.
export type CurrencyGroups = [currency: string, amount: number][]

const byCurrency = <T>(
  items: T[],
  currencyOf: (item: T) => string,
  valueOf: (item: T) => number,
): [string, number][] => {
  const sums = new Map<string, number>()
  for (const item of items) {
    const cur = currencyOf(item)
    sums.set(cur, (sums.get(cur) ?? 0) + valueOf(item))
  }
  // Zero-amount currencies are dropped so a clamped-to-zero debt (e.g. a
  // credit card paid off) does not render a "₹0.00" segment.
  return [...sums.entries()]
    .filter(([, amt]) => amt !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
}

const mergeGroups = (
  ...groups: [string, number][][]
): [string, number][] => {
  const sums = new Map<string, number>()
  for (const group of groups) {
    for (const [cur, amt] of group) {
      sums.set(cur, (sums.get(cur) ?? 0) + amt)
    }
  }
  return [...sums.entries()]
    .filter(([, amt]) => amt !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
}

export interface SummaryTotals {
  // Bank-account balances (no credit cards), per currency.
  liquidCash: CurrencyGroups
  totalInvestments: CurrencyGroups
  // Debts plus unpaid credit-card balances (clamped at zero, like
  // debtBalance), per currency.
  totalDebts: CurrencyGroups
  // Liquid cash, any positive credit-card surplus, plus every holding, per
  // currency. The identity totalAssets − totalDebts = netWorth() holds per
  // currency by construction (a card's unpaid bill sits in totalDebts, not
  // as negative assets).
  totalAssets: CurrencyGroups
}

// Summary tiles for the Dashboard and Investments pages, kept next to
// netWorth so the two can never drift apart. Totals are grouped by currency
// so mixed-currency data renders as separate values, never combined.
export const summaryTotals = ({
  accounts,
  actions,
  investments,
  debts,
}: WorthSnapshot): SummaryTotals => {
  const banks = bankAccounts(accounts)
  const cards = creditCardAccounts(accounts)
  const liquidCash = byCurrency(
    banks,
    (a) => a.currency,
    (a) => accountBalance(a, actions, investments),
  )
  const cardDebts = byCurrency(
    cards,
    (a) => a.currency,
    (a) => Math.max(0, -accountBalance(a, actions, investments)),
  )
  const cardSurplus = byCurrency(
    cards,
    (a) => a.currency,
    (a) => Math.max(0, accountBalance(a, actions, investments)),
  )
  const totalInvestments = byCurrency(
    investments,
    (inv) => inv.currency,
    (inv) => investmentValue(inv),
  )
  const totalDebts = mergeGroups(
    byCurrency(debts, (d) => d.currency, (d) => debtBalance(d)),
    cardDebts,
  )
  const totalAssets = mergeGroups(liquidCash, cardSurplus, totalInvestments)
  return { liquidCash, totalInvestments, totalDebts, totalAssets }
}