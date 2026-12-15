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

export interface SummaryTotals {
  // Bank-account balances (no credit cards).
  liquidCash: number
  totalInvestments: number
  // Debts plus unpaid credit-card balances (clamped at zero, like debtBalance).
  totalDebts: number
  // Liquid cash, any positive credit-card surplus, plus every holding.
  // The identity totalAssets − totalDebts = netWorth() holds by construction
  // (a card's unpaid bill sits in totalDebts, not as negative assets).
  totalAssets: number
}

// Summary tiles for the Dashboard and Investments pages, kept next to
// netWorth so the two can never drift apart.
export const summaryTotals = ({
  accounts,
  actions,
  investments,
  debts,
}: WorthSnapshot): SummaryTotals => {
  const liquidCash = bankAccounts(accounts).reduce(
    (sum, a) => sum + accountBalance(a, actions, investments),
    0,
  )
  const cardDebts = creditCardAccounts(accounts).reduce(
    (sum, a) => sum + Math.max(0, -accountBalance(a, actions, investments)),
    0,
  )
  const cardSurplus = creditCardAccounts(accounts).reduce(
    (sum, a) => sum + Math.max(0, accountBalance(a, actions, investments)),
    0,
  )
  const totalInvestments = investments.reduce(
    (sum, inv) => sum + investmentValue(inv),
    0,
  )
  const totalDebts =
    debts.reduce((sum, d) => sum + debtBalance(d), 0) + cardDebts
  const totalAssets = liquidCash + cardSurplus + totalInvestments
  return { liquidCash, totalInvestments, totalDebts, totalAssets }
}