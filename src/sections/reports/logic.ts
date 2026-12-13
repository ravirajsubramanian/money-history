// Reports section: pure derivation of financial-year reports from the
// existing store. No new persisted state — every number is computed on
// render, matching the app's "balances are never stored" philosophy.
import type { Action } from '../cash-flow/types'
import type { Investment } from '../investments/types'
import { investmentStartDate } from '../investments/valuation'
import { netWorthAsOf } from '../../core/netWorth'
import type { WorthSnapshot } from '../../core/types'
import {
  endOfMonthISO,
  financialYearMonths,
  financialYearOf,
  yearMonthOf,
} from '../../shared/dates'
import { todayISO } from '../../shared/format'
import type { FiscalYearReport, MonthSummary, OutflowCategory } from './types'

// The category a cash-flow action belongs to. Salary is income; everything
// else falls into one of the outflow buckets. (Investment outflows are not
// actions — they are derived from the investments themselves, below.)
export const actionCategory = (action: Action): OutflowCategory => {
  if (action.type === 'transfer') return 'transfers'
  if (action.type === 'creditBill') return 'creditBills'
  if (action.type === 'sip') return 'investments'
  // Loan repayments count as payments: money leaves the bank for an
  // obligation outside the tracked accounts (the debt itself is tracked
  // separately and reduces net worth, so it is not an investment).
  if (action.type === 'loanRepayment') return 'payments'
  return 'payments'
}

// Net money leaving accounts into investments, per 'YYYY-MM' month.
// Mirrors investmentFlow's per-kind rules so the report and the balance math
// can never disagree:
// - FD / PPF / SSY / EPF / NPS: the principal on its start-date month
// - RD: each recorded deposit on its own month
// - Real estate: the purchase price (when funded from an account) on the
//   purchase month
// - Bonds: buys draw money out (+), redeems and coupons pay back in (−)
// - Securities: buys funded from an account draw out (+), redeems pay in (−)
// - Gold: sale proceeds pay back in (−)
// - RSU / foreign holdings never move money through an account
const investmentMonthlyFlow = (
  investments: Investment[],
): Map<string, number> => {
  const outflow = new Map<string, number>()
  const add = (map: Map<string, number>, month: string, amount: number) =>
    map.set(month, (map.get(month) ?? 0) + amount)

  for (const inv of investments) {
    if (
      inv.type === 'fixed_deposit' ||
      inv.type === 'ppf' ||
      inv.type === 'ssy' ||
      inv.type === 'epf' ||
      inv.type === 'nps'
    ) {
      add(outflow, yearMonthOf(inv.startDate), inv.principal)
      continue
    }
    if (inv.type === 'rsu' || inv.type === 'foreign_investment') {
      continue
    }
    if (inv.type === 'recurring_deposit') {
      for (const dep of inv.deposits) {
        add(outflow, yearMonthOf(dep.date), dep.amount)
      }
      continue
    }
    if (inv.type === 'real_estate') {
      if (inv.fundingAccountId) {
        add(outflow, yearMonthOf(inv.purchaseDate), inv.purchasePrice)
      }
      continue
    }
    if (inv.type === 'bond') {
      for (const t of inv.transactions) {
        const month = yearMonthOf(t.date)
        // Buys draw money out; redeems and coupons pay back in.
        add(outflow, month, t.kind === 'buy' ? t.amount : -t.amount)
      }
      continue
    }
    if (inv.type === 'gold') {
      for (const it of inv.items) {
        if (!it.sold) continue
        add(outflow, yearMonthOf(it.sold.date), -it.sold.amount)
      }
      continue
    }
    for (const tx of inv.transactions) {
      const month = yearMonthOf(tx.date)
      const amount = tx.units * tx.unitPrice
      if (tx.kind === 'buy') {
        if (tx.accountIdFrom) add(outflow, month, amount)
      } else if (tx.accountIdTo) {
        add(outflow, month, -amount)
      }
    }
  }
  return outflow
}

// Build the report for one financial year (April → March). The net-worth
// series reuses netWorthAsOf with a month-end cutoff for every FY month —
// including months still in the future, which read today's value.
export const buildFiscalYearReport = (
  store: WorthSnapshot,
  fy: string,
): FiscalYearReport => {
  const months = financialYearMonths(fy)
  const invOutflow = investmentMonthlyFlow(store.investments)

  const monthSummaries: MonthSummary[] = months.map((month) => {
    let income = 0
    let transfers = 0
    let creditBills = 0
    let payments = 0
    let investments = invOutflow.get(month) ?? 0
    for (const a of store.actions) {
      if (yearMonthOf(a.date) !== month) continue
      if (a.type === 'salary') {
        income += a.amount
        continue
      }
      const category = actionCategory(a)
      if (category === 'transfers') transfers += a.amount
      else if (category === 'payments') payments += a.amount
      else if (category === 'investments') investments += a.amount
      else creditBills += Math.abs(a.amount)
    }
    return {
      month,
      income,
      outflowByCategory: {
        transfers,
        creditBills,
        payments,
        investments,
      },
    }
  })

  const totals = monthSummaries.reduce(
    (acc, m) => ({
      income: acc.income + m.income,
      transfers: acc.transfers + m.outflowByCategory.transfers,
      creditBills: acc.creditBills + m.outflowByCategory.creditBills,
      payments: acc.payments + m.outflowByCategory.payments,
      investments: acc.investments + m.outflowByCategory.investments,
    }),
    { income: 0, transfers: 0, creditBills: 0, payments: 0, investments: 0 },
  )

  const netWorthSeries = months.map((month) => ({
    month,
    value: netWorthAsOf(store, endOfMonthISO(month)),
  }))

  return { fy, months: monthSummaries, totals, netWorthSeries }
}

// Net worth just before the financial year starts (the last day of March),
// the true "start of FY" value for the year-over-year change. Like the
// series itself this re-derives from records: manually valued holdings read
// their current value at that cutoff.
export const netWorthBeforeFy = (
  store: WorthSnapshot,
  fy: string,
): number => {
  const [startYear] = fy.split('-').map(Number)
  return netWorthAsOf(store, endOfMonthISO(`${startYear}-03`))
}

// The financial years the data covers, newest first: derived from action
// dates, debt start and repayment dates, and every investment money-movement
// date (start dates, RD deposits, bond/security transactions, gold purchases
// and sales — not just each holding's start, so activity-only years stay
// selectable), plus the current FY so the selector always defaults to
// something meaningful.
export const availableFinancialYears = (
  store: WorthSnapshot,
  today: string = todayISO(),
): string[] => {
  const years = new Set<string>()
  for (const a of store.actions) years.add(financialYearOf(a.date))
  for (const inv of store.investments) {
    const addFy = (iso: string) => {
      if (iso) years.add(financialYearOf(iso))
    }
    addFy(investmentStartDate(inv))
    if (inv.type === 'recurring_deposit') {
      for (const dep of inv.deposits) addFy(dep.date)
    }
    if (inv.type === 'bond' || inv.type === 'stock' || inv.type === 'mutual_fund') {
      for (const t of inv.transactions) addFy(t.date)
    }
    if (inv.type === 'gold') {
      for (const it of inv.items) {
        addFy(it.purchaseDate) // '' when unknown: skipped
        addFy(it.sold?.date ?? '')
      }
    }
  }
  for (const d of store.debts) {
    const addFy = (iso: string) => {
      if (iso) years.add(financialYearOf(iso))
    }
    addFy(d.startDate)
    for (const p of d.payments) addFy(p.date)
  }
  years.add(financialYearOf(today))
  return [...years].sort().reverse()
}
