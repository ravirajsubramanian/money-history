// Investments section: cross-kind valuation helpers. Per-kind logic and
// types live in the kind's own folder; this file answers the questions the
// rest of the app asks about an investment as a whole — when it started
// counting, what it is worth now and at a cutoff, and how much of an
// account's money it holds.
import type { Investment } from './types'
import type { SecurityInvestment } from './securities/types'
import { GOLD_RATES_PER_GRAM } from '../../config'
import { rdDeposited } from './recurring-deposit/logic'
import { bondUnits, bondUnitsAsOf } from './bonds/logic'
import { goldHoldingValue } from './gold/logic'
import { securityUnits, currentUnitPrice } from './securities/logic'

// Sum of the money that left accounts for investments and the money that
// came back from them: fixed-deposit, lock-in scheme and retirement scheme
// principal (funding), recurring-deposit deposits (drawn one at a time),
// bond transactions (buys draw from a bank account, redeems/coupons pay into
// one), security transactions (buys draw from a bank/broker account,
// redeems pay into one) and real-estate purchases (drawn from a bank account
// when one is named).
//
// NOTE: investment transactions affect account balances and net worth, but
// they are deliberately NOT cash-flow Actions — they do not appear in monthly
// spend/income summaries. Portfolio moves are not income or expenses.
export const investmentFlow = (
  investments: Investment[],
  accountId: string,
  cutoffIso?: string,
): number => {
  let flow = 0
  for (const inv of investments) {
    if (
      inv.type === 'fixed_deposit' ||
      inv.type === 'ppf' ||
      inv.type === 'ssy' ||
      inv.type === 'epf' ||
      inv.type === 'nps'
    ) {
      if (inv.fundingAccountId !== accountId) continue
      if (cutoffIso && inv.startDate > cutoffIso) continue
      flow += inv.principal
      continue
    }
    if (inv.type === 'rsu' || inv.type === 'foreign_investment') {
      // Foreign holdings have no funding account: their value is entered
      // manually and never moves money through an account.
      continue
    }
    if (inv.type === 'recurring_deposit') {
      if (inv.fundingAccountId !== accountId) continue
      // Each recorded deposit draws from the funding account on its own date.
      for (const dep of inv.deposits) {
        if (cutoffIso && dep.date > cutoffIso) continue
        flow += dep.amount
      }
      continue
    }
    if (inv.type === 'real_estate') {
      if (inv.fundingAccountId !== accountId) continue
      if (cutoffIso && inv.purchaseDate > cutoffIso) continue
      flow += inv.purchasePrice
      continue
    }
    if (inv.type === 'bond') {
      for (const t of inv.transactions) {
        if (t.accountIdTo !== accountId) continue
        if (cutoffIso && t.date > cutoffIso) continue
        flow += t.kind === 'buy' ? t.amount : -t.amount
      }
      continue
    }
    if (inv.type === 'gold') {
      // Selling a gold item pays cash into a bank account.
      for (const it of inv.items) {
        if (!it.sold || it.sold.accountId !== accountId) continue
        if (cutoffIso && it.sold.date > cutoffIso) continue
        flow -= it.sold.amount
      }
      continue
    }
    for (const tx of inv.transactions) {
      if (cutoffIso && tx.date > cutoffIso) continue
      const amount = tx.units * tx.unitPrice
      if (tx.kind === 'buy' && tx.accountIdFrom === accountId) flow += amount
      if (tx.kind === 'redeem' && tx.accountIdTo === accountId) flow -= amount
    }
  }
  return flow
}

// The date an investment started counting towards net worth.
export const investmentStartDate = (inv: Investment): string => {
  if (inv.type === 'fixed_deposit') return inv.startDate
  if (inv.type === 'recurring_deposit') return inv.startDate
  if (
    inv.type === 'ppf' ||
    inv.type === 'ssy' ||
    inv.type === 'epf' ||
    inv.type === 'nps'
  ) {
    return inv.startDate
  }
  if (inv.type === 'bond') return inv.issueDate
  if (inv.type === 'real_estate') return inv.purchaseDate
  if (inv.type === 'rsu' || inv.type === 'foreign_investment') {
    // Foreign holdings are undated: their manually entered value always
    // counts, like a security with no transactions yet.
    return ''
  }
  if (inv.type === 'gold') {
    // The holding starts with its earliest known purchase; items with an
    // unknown date do not hold it back, and an all-unknown holding has no
    // start date (it is then always counted, at zero value until items exist).
    const dated = inv.items
      .map((it) => it.purchaseDate)
      .filter((d) => d !== '')
    return dated.length
      ? dated.reduce((first, d) => (d < first ? d : first), dated[0])
      : ''
  }
  // A security has no fixed start date; it begins with its first transaction.
  return inv.transactions.length
    ? inv.transactions.reduce(
        (first, tx) => (tx.date < first ? tx.date : first),
        inv.transactions[0].date,
      )
    : ''
}

// Current value of an investment. For a fixed deposit this is simply the
// principal; interest accrual is not modelled yet. A recurring deposit is
// worth the deposits recorded so far. A bond is held at face value (units ×
// face value per unit); coupons are income, not value. For a
// security it is the units held times the most recently recorded price/NAV.
// A real-estate holding is worth the user-edited current value (which starts
// at the purchase price and never grows on assumptions). A gold holding is
// the sum of its unsold items, each at weight × the rate for its karat. An
// RSU or foreign holding is worth its manually entered value.
export const investmentValue = (investment: Investment): number => {
  if (investment.type === 'fixed_deposit') return investment.principal
  if (investment.type === 'recurring_deposit')
    return rdDeposited(investment)
  if (
    investment.type === 'ppf' ||
    investment.type === 'ssy' ||
    investment.type === 'epf' ||
    investment.type === 'nps'
  ) {
    return investment.principal
  }
  if (investment.type === 'bond')
    return bondUnits(investment) * investment.faceValuePerUnit
  if (investment.type === 'real_estate') return investment.currentValue
  if (investment.type === 'gold') return goldHoldingValue(investment)
  if (investment.type === 'rsu' || investment.type === 'foreign_investment')
    return investment.currentValue
  const units = securityUnits(investment)
  if (units === 0) return 0
  return units * currentUnitPrice(investment)
}

// Value of an investment on or before the cutoff, using only transactions
// dated on or before it. Undated kinds (real estate's value edit, RSUs and
// foreign holdings) read their current value, like an FD's principal.
export const investmentValueAsOf = (
  investment: Investment,
  cutoffIso: string,
): number => {
  if (investment.type === 'fixed_deposit') return investment.principal
  if (investment.type === 'recurring_deposit') {
    return investment.deposits
      .filter((dep) => dep.date <= cutoffIso)
      .reduce((sum, dep) => sum + dep.amount, 0)
  }
  if (
    investment.type === 'ppf' ||
    investment.type === 'ssy' ||
    investment.type === 'epf' ||
    investment.type === 'nps'
  ) {
    return investment.principal
  }
  if (investment.type === 'bond')
    return bondUnitsAsOf(investment, cutoffIso) * investment.faceValuePerUnit
  // A real-estate value edit is undated, so a historical snapshot reads the
  // current value like an FD's principal; callers already gate inclusion on
  // the purchase date.
  if (investment.type === 'real_estate') return investment.currentValue
  if (investment.type === 'rsu' || investment.type === 'foreign_investment')
    return investment.currentValue
  if (investment.type === 'gold') {
    // Items sold after the cutoff still counted then, at their weight × rate;
    // goldItemValue cannot be reused because it reads the (later) sale record.
    return investment.items
      .filter(
        (it) =>
          it.purchaseDate <= cutoffIso &&
          !(it.sold && it.sold.date <= cutoffIso),
      )
      .reduce(
        (sum, it) => sum + it.weightGrams * GOLD_RATES_PER_GRAM[it.karat],
        0,
      )
  }
  const asOf: SecurityInvestment = {
    ...(investment as SecurityInvestment),
    transactions: investment.transactions.filter((tx) => tx.date <= cutoffIso),
  }
  const units = securityUnits(asOf)
  if (units === 0) return 0
  return units * currentUnitPrice(asOf)
}