// Core net-worth computation: sums every section's contribution.
import type { WorthSnapshot } from './types'
import { accountBalance, accountBalanceAsOf } from '../sections/accounts/logic'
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