// Dashboard section: pure logic for the homepage heads-up alerts and the
// asset-allocation breakdown (issue #25). All functions here are pure —
// they read the store shape but never mutate it.
import type { Account } from '../accounts/types'
import type { Investment } from '../investments/types'
import type { CashFlowTemplate } from '../templates/types'
import type { Store } from '../../core/types'
import { isAutomaticType } from '../cash-flow/logic'
import { investmentValue } from '../investments/valuation'
import { bondUnits } from '../investments/bonds/logic'
import { generatePendingRepeats, templateHasActionInMonth } from '../templates/logic'
import { clampDayOfMonth, parseYearMonth } from '../../shared/dates'
// How far ahead the homepage looks for heads-up alerts.
export const ALERT_WINDOW_DAYS = 45

// The ISO date `days` days after `iso`, built from local calendar parts so it
// agrees with the rest of the app's local-date handling.
export const isoAfterDays = (iso: string, days: number): string => {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// One upcoming maturity for the alerts list.
export interface UpcomingMaturity {
  id: string
  name: string
  type: Investment['type']
  date: string // ISO YYYY-MM-DD, the maturity date
  value: number // the holding's current value
  currency: string
  // The bank account the holding is funded from, when the kind has one
  // (bonds are funded per-transaction and have none here).
  fundingAccountId: string | null
}

// True for the investment kinds that carry a maturity date: fixed and
// recurring deposits, bonds and the PPF/SSY lock-in schemes. (EPF and NPS
// deliberately have no derived maturity; securities, gold, real estate and
// foreign holdings never mature.)
const hasMaturityDate = (
  inv: Investment,
): inv is Investment & { maturityDate: string } =>
  inv.type === 'fixed_deposit' ||
  inv.type === 'recurring_deposit' ||
  inv.type === 'bond' ||
  inv.type === 'ppf' ||
  inv.type === 'ssy'

// Maturities falling between today (inclusive) and `withinDays` days later
// (inclusive), sorted by date. Already-matured holdings are not "upcoming"
// and are left to the Investments page. A bond with no remaining units (fully
// redeemed) is not an upcoming maturity either; a partially redeemed bond
// still is, and an unfunded RD counts like any other RD.
export const upcomingMaturities = (
  investments: Investment[],
  todayIso: string,
  withinDays: number = ALERT_WINDOW_DAYS,
): UpcomingMaturity[] => {
  const until = isoAfterDays(todayIso, withinDays)
  return investments
    .filter(hasMaturityDate)
    .filter(
      (inv) =>
        inv.maturityDate >= todayIso &&
        inv.maturityDate <= until &&
        (inv.type !== 'bond' || bondUnits(inv) > 0),
    )
    .map((inv) => ({
      id: inv.id,
      name: inv.name,
      type: inv.type,
      date: inv.maturityDate,
      value: investmentValue(inv),
      currency: inv.currency,
      fundingAccountId:
        inv.type === 'fixed_deposit' ||
        inv.type === 'recurring_deposit' ||
        inv.type === 'ppf' ||
        inv.type === 'ssy'
          ? inv.fundingAccountId
          : null,
    }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

// One upcoming recurring payment: the template and the date its next
// occurrence falls on.
export interface UpcomingRecurring {
  template: CashFlowTemplate
  date: string // ISO YYYY-MM-DD, the day-of-month clamped to the target month
}

const dueDateOf = (yearMonth: string, dayOfMonth: number): string => {
  const { year, month } = parseYearMonth(yearMonth)
  return `${yearMonth}-${String(clampDayOfMonth(year, month, dayOfMonth)).padStart(2, '0')}`
}

const nextYearMonth = (yearMonth: string): string => {
  const { year, month } = parseYearMonth(yearMonth)
  return month === 12
    ? `${year + 1}-01`
    : `${year}-${String(month + 1).padStart(2, '0')}`
}

// Upcoming recurring payments in the next `withinDays` days: every owed
// occurrence of each active template, from the current month through the
// window's end. Owed means: for manual types, the month's repeat is still a
// pending repeat (not paid or dismissed); for automatic types (SIPs,
// donations) the occurrence is not yet recorded and not dismissed. An
// overdue-but-owed occurrence is listed with its past date (the UI labels it
// overdue) rather than silently skipped. A SIP whose fund no longer exists
// never fires (see autoRecordDueActions) and is not advertised.
export const upcomingRecurring = (
  store: Store,
  todayIso: string,
  withinDays: number = ALERT_WINDOW_DAYS,
): UpcomingRecurring[] => {
  const until = isoAfterDays(todayIso, withinDays)
  const untilYearMonth = until.slice(0, 7)
  // Pending repeats per month, computed once per month instead of once per
  // template: the walk below is templates × months.
  const pendingByMonth = new Map<string, Set<string>>()
  const pendingTemplateIds = (yearMonth: string): Set<string> => {
    let ids = pendingByMonth.get(yearMonth)
    if (!ids) {
      ids = new Set(
        generatePendingRepeats(store, yearMonth).map((r) => r.templateId),
      )
      pendingByMonth.set(yearMonth, ids)
    }
    return ids
  }
  const items: UpcomingRecurring[] = []
  for (const t of store.templates) {
    if (t.status !== 'active') continue
    // Mirror the automatic sweep: a SIP template whose fund no longer exists
    // must never fire, so it must not be advertised either.
    if (
      t.type === 'sip' &&
      !store.investments.some(
        (i) => i.id === t.investmentId && i.type === 'mutual_fund',
      )
    ) {
      continue
    }
    for (
      let yearMonth = todayIso.slice(0, 7);
      yearMonth <= untilYearMonth;
      yearMonth = nextYearMonth(yearMonth)
    ) {
      const date = dueDateOf(yearMonth, t.dayOfMonth)
      if (date > until) break
      const owed = isAutomaticType(t.type)
        ? // The sweep's own same-month handled rule (paid, dismissed or
          // recorded this month), so the alert never promises an occurrence
          // the sweep has already taken care of — even when the recorded
          // action sits on a different day than the template's current one.
          !templateHasActionInMonth(store, t, yearMonth)
        : pendingTemplateIds(yearMonth).has(t.id)
      if (owed) items.push({ template: t, date })
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date))
}

// One allocation slice: a category of holdings with its total value.
export interface AllocationSlice {
  key: string
  label: string
  value: number // total across currencies, as entered (no conversion)
  // Amounts per record currency. The app never converts, so a slice spanning
  // currencies shows each currency's total separately instead of mixing them
  // under one symbol.
  amounts: Record<string, number>
}

// The allocation category an investment belongs to. Related kinds are merged
// (stocks + mutual funds, PPF + SSY, EPF + NPS, RSU + foreign) so the chart
// stays readable; cash is added by the caller, not by this mapping.
const allocationCategory = (inv: Investment): { key: string; label: string } => {
  switch (inv.type) {
    case 'fixed_deposit':
      return { key: 'fixed_deposit', label: 'Fixed deposits' }
    case 'recurring_deposit':
      return { key: 'recurring_deposit', label: 'Recurring deposits' }
    case 'bond':
      return { key: 'bond', label: 'Bonds' }
    case 'stock':
    case 'mutual_fund':
      return { key: 'stocks_and_funds', label: 'Stocks & mutual funds' }
    case 'gold':
      return { key: 'gold', label: 'Gold' }
    case 'ppf':
    case 'ssy':
      return { key: 'lock_ins', label: 'PPF & SSY' }
    case 'epf':
    case 'nps':
      return { key: 'retirement', label: 'EPF & NPS' }
    case 'real_estate':
      return { key: 'real_estate', label: 'Real estate' }
    case 'rsu':
    case 'foreign_investment':
      return { key: 'foreign', label: 'Foreign holdings' }
  }
}

// The broad asset class an investment belongs to, for the by-class view of
// the allocation. Only five classes are distinguished: everything that is a
// savings-type instrument (deposits, bonds, PPF/SSY, EPF/NPS) counts as
// savings; stocks, mutual funds, RSUs and foreign holdings are equity.
const allocationAssetClass = (
  inv: Investment,
): { key: string; label: string } => {
  switch (inv.type) {
    case 'fixed_deposit':
    case 'recurring_deposit':
    case 'bond':
    case 'ppf':
    case 'ssy':
    case 'epf':
    case 'nps':
      return { key: 'savings', label: 'Savings instruments' }
    case 'gold':
      return { key: 'gold', label: 'Gold' }
    case 'stock':
    case 'mutual_fund':
    case 'rsu':
    case 'foreign_investment':
      return { key: 'equity', label: 'Equity' }
    case 'real_estate':
      return { key: 'real_estate', label: 'Real estate' }
  }
}

// The asset-allocation breakdown of the homepage: bank-account cash plus
// every investment grouped into categories. Slices with no positive value
// are omitted (an all-redeemed security or an overdrawn account does not
// get a slice), and slices are sorted by value descending. `accounts` is
// expected to be bank accounts only — credit-card balances are debts, not
// an allocation.
export const assetAllocation = (
  accounts: Account[],
  balances: Record<string, number>,
  investments: Investment[],
): AllocationSlice[] =>
  aggregateAllocations(
    [
      ...accounts.map((a) => ({
        key: 'cash',
        label: 'Cash',
        currency: a.currency,
        value: balances[a.id] ?? 0,
      })),
      ...investments.map((inv) => {
        const category = allocationCategory(inv)
        return {
          key: category.key,
          label: category.label,
          currency: inv.currency,
          value: investmentValue(inv),
        }
      }),
    ],
  )

// The by-asset-class breakdown of the homepage: the same records collapsed
// into the five broad classes (cash, savings instruments, gold, equity, real
// estate) so the split between asset classes is readable at a glance.
export const assetClassAllocation = (
  accounts: Account[],
  balances: Record<string, number>,
  investments: Investment[],
): AllocationSlice[] =>
  aggregateAllocations(
    [
      ...accounts.map((a) => ({
        key: 'cash',
        label: 'Cash',
        currency: a.currency,
        value: balances[a.id] ?? 0,
      })),
      ...investments.map((inv) => {
        const category = allocationAssetClass(inv)
        return {
          key: category.key,
          label: category.label,
          currency: inv.currency,
          value: investmentValue(inv),
        }
      }),
    ],
  )

// Shared aggregation: sums the entries by key, dropping non-positive values
// and returning slices sorted by value descending.
const aggregateAllocations = (
  entries: {
    key: string
    label: string
    currency: string
    value: number
  }[],
): AllocationSlice[] => {
  const totals = new Map<string, AllocationSlice>()
  for (const { key, label, currency, value } of entries) {
    if (!(value > 0)) continue
    let existing = totals.get(key)
    if (!existing) {
      existing = { key, label, value: 0, amounts: {} }
      totals.set(key, existing)
    }
    existing.value += value
    existing.amounts[currency] = (existing.amounts[currency] ?? 0) + value
  }
  return [...totals.values()].sort((a, b) => b.value - a.value)
}