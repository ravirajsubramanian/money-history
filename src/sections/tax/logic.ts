// Tax section: pure logic for the per-financial-year capital-gains report.
// Gains come from two sources:
// - the transactions the app already stores — security redeems
//   (average-cost basis, holding period matched FIFO) and gold sales with
//   a known purchase price;
// - the manually entered gains the section collects — foreign stocks
//   (short term under 2 years at the slab rate, long term at a flat 20%),
//   intraday gains (slab rate) and other interest/gains at the tax rate the
//   user enters.
// Losses are never taxed: within a financial year a short-term loss is set
// off against both short-term and long-term gains, and a long-term loss
// only against long-term gains. Bonds are deliberately excluded: buying
// below or above face value moves net worth instantly and cost basis is not
// modelled (AGENTS.md).

import type {
  AddManualGainPayload,
  AdvanceTaxPayment,
  ManualGain,
  RecordAdvanceTaxPayload,
  TaxBucketRow,
  TaxSettings,
  TaxYearReport,
  UpdateTaxSettingsPayload,
} from './types'
import type { Investment } from '../investments/types'
import type { GoldInvestment } from '../investments/gold/types'
import type { SecurityInvestment } from '../investments/securities/types'
import { fundCategoryOf, isSecurity } from '../investments/securities/logic'
import { addMonths } from '../../shared/dates'
import { newId } from '../../shared/ids'
import { ValidationError } from '../../shared/errors'
import { CURRENCY } from '../../config'

// The Indian financial year an ISO date falls in: April 1 to March 31.
// '2025-04-15' and '2026-02-01' are both FY '2025-26'.
export const financialYearOf = (iso: string): string => {
  const year = Number(iso.slice(0, 4))
  const month = Number(iso.slice(5, 7))
  const start = month >= 4 ? year : year - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}

// Holding periods (in months) beyond which a gain is long term. A gain is
// short term when it is realised on or before the threshold date — held
// exactly 12/36 months still counts as short term.
export const SHORT_TERM_MONTHS_STOCK = 12
export const SHORT_TERM_MONTHS_EQUITY_FUND = 12
export const SHORT_TERM_MONTHS_OTHER = 36
// Foreign stocks: the user's stated rule — under 2 years is short term.
// (The split is entered manually; the constant documents the cut-off.)
export const FOREIGN_STOCK_SHORT_TERM_MONTHS = 24
// The flat rate on foreign long-term gains.
export const FOREIGN_STOCK_LONG_TERM_RATE_PCT = 20

// A realised gain event: the date it happened, the gain (can be negative —
// a loss reduces the year's total) and whether it is short or long term.
export interface GainEvent {
  date: string
  gain: number
  shortTerm: boolean
}

// A buy lot kept for the holding-period match: its date and the units still
// unmatched.
interface Lot {
  date: string
  units: number
}

// The holding-period threshold of one security: stocks and equity funds use
// 12 months; debt and gold funds use 36. Records saved before the fund
// category existed are treated as equity funds.
export const shortTermMonthsFor = (inv: SecurityInvestment): number => {
  if (inv.type === 'stock') return SHORT_TERM_MONTHS_STOCK
  const category = fundCategoryOf(inv)
  return category === 'debt' || category === 'gold'
    ? SHORT_TERM_MONTHS_OTHER
    : SHORT_TERM_MONTHS_EQUITY_FUND
}

// Realised gains of one security: each redeem realises units × (redeem
// price − the average cost of the units held at that moment). Buys are read
// in chronological order with same-day ties in recording order, so the
// average cost matches the running balance the holding itself validates.
// The short/long-term split of one redeem is matched FIFO against the buy
// lots: a redeem spanning both short- and long-term lots yields one event
// per part, its gain proportional to the units in that part.
export const securityRealizedGains = (
  inv: SecurityInvestment,
): GainEvent[] => {
  const thresholdMonths = shortTermMonthsFor(inv)
  const dated = [...inv.transactions].sort((a, b) =>
    a.date.localeCompare(b.date),
  )
  let units = 0
  let cost = 0 // total cost basis of the units held
  const lots: Lot[] = []
  const gains: GainEvent[] = []
  for (const tx of dated) {
    if (tx.kind === 'buy') {
      units += tx.units
      cost += tx.units * tx.unitPrice
      lots.push({ date: tx.date, units: tx.units })
    } else {
      const avgCost = units > 0 ? cost / units : 0
      const total = tx.units * (tx.unitPrice - avgCost)
      // Match the redeemed units against the buy lots FIFO and split the
      // gain by how many units came from short- vs long-term lots. This
      // relies on the securities section's redeem validation (a redeem can
      // never exceed the units held), so every unit matches a lot; a
      // hand-edited store could break that, and the surplus would match no
      // lot.
      let remaining = tx.units
      let stUnits = 0
      let ltUnits = 0
      // A cursor at the first not-yet-exhausted lot: consumed lots are
      // never rescanned across redemptions, and a partially consumed lot
      // is matched again by the next redemption.
      let cursor = 0
      while (remaining > 0 && cursor < lots.length) {
        const lot = lots[cursor]
        const take = Math.min(remaining, lot.units)
        const shortTerm =
          tx.date <= addMonths(lot.date, thresholdMonths)
        if (shortTerm) stUnits += take
        else ltUnits += take
        lot.units -= take
        remaining -= take
        if (lot.units === 0) cursor += 1
      }
      const share = tx.units > 0 ? 1 / tx.units : 0
      if (stUnits > 0) {
        gains.push({
          date: tx.date,
          gain: total * stUnits * share,
          shortTerm: true,
        })
      }
      if (ltUnits > 0) {
        gains.push({
          date: tx.date,
          gain: total * ltUnits * share,
          shortTerm: false,
        })
      }
      units -= tx.units
      cost -= tx.units * avgCost
    }
  }
  return gains
}

// Realised gains of a gold holding: each sold item realises the cash
// received minus its recorded purchase price. Items sold with no purchase
// price recorded yield no gain event — the cost basis is unknown. With no
// purchase date the holding period cannot be judged, so the gain counts as
// long term (the 36-month rule is unevaluable; gold is taxed at the slab
// rate either way).
export const goldRealizedGains = (inv: GoldInvestment): GainEvent[] =>
  inv.items
    .filter((it) => it.sold !== null && it.purchasePrice !== null)
    .map((it) => ({
      date: it.sold!.date,
      gain: it.sold!.amount - it.purchasePrice!,
      shortTerm: it.purchaseDate
        ? it.sold!.date <=
          addMonths(it.purchaseDate, SHORT_TERM_MONTHS_OTHER)
        : false,
    }))

// Realised gains of one investment, from whichever source applies.
export const realizedGains = (inv: Investment): GainEvent[] => {
  if (isSecurity(inv)) return securityRealizedGains(inv)
  if (inv.type === 'gold') return goldRealizedGains(inv)
  return []
}

// The derived-gain sections of the report, each with its short- and
// long-term totals. 'mf_equity' / 'mf_debt' / 'mf_gold' are mutual funds
// by their category; records saved before the category existed count as
// equity.
export interface GainsBreakdown {
  stock: { st: number; lt: number }
  mf_equity: { st: number; lt: number }
  mf_debt: { st: number; lt: number }
  mf_gold: { st: number; lt: number }
  gold: { st: number; lt: number }
}

export const emptyBreakdown = (): GainsBreakdown => ({
  stock: { st: 0, lt: 0 },
  mf_equity: { st: 0, lt: 0 },
  mf_debt: { st: 0, lt: 0 },
  mf_gold: { st: 0, lt: 0 },
  gold: { st: 0, lt: 0 },
})

// The key of the derived section one investment's gains fall into.
const breakdownKeyOf = (inv: Investment): keyof GainsBreakdown | null => {
  if (inv.type === 'stock') return 'stock'
  if (inv.type === 'gold') return 'gold'
  if (inv.type === 'mutual_fund') {
    const category = fundCategoryOf(inv)
    return category === 'debt'
      ? 'mf_debt'
      : category === 'gold'
        ? 'mf_gold'
        : 'mf_equity'
  }
  return null
}

// Total realised capital gains per financial year, keyed 'YYYY-YY', signed
// (losses make a year negative). Years with no gains are absent.
export const capitalGainsByFinancialYear = (
  investments: Investment[],
): Record<string, number> => {
  const byYear: Record<string, number> = {}
  for (const inv of investments) {
    for (const event of realizedGains(inv)) {
      const fy = financialYearOf(event.date)
      byYear[fy] = (byYear[fy] ?? 0) + event.gain
    }
  }
  return byYear
}

// The derived gains per financial year split into their report sections
// and short/long-term parts.
export const gainsBucketsByFinancialYear = (
  investments: Investment[],
): Record<string, GainsBreakdown> => {
  const byYear: Record<string, GainsBreakdown> = {}
  for (const inv of investments) {
    const key = breakdownKeyOf(inv)
    if (!key) continue
    for (const event of realizedGains(inv)) {
      const fy = financialYearOf(event.date)
      const bucket = (byYear[fy] ??= emptyBreakdown())
      if (event.shortTerm) bucket[key].st += event.gain
      else bucket[key].lt += event.gain
    }
  }
  return byYear
}

// True when a gain came from a holding entered in a foreign currency — the
// report shows the sums as ₹ with no conversion, so the page discloses it
// like the Net Worth widget does.
export const gainsIncludeForeignCurrencies = (
  investments: Investment[],
): boolean =>
  investments.some(
    (inv) =>
      inv.currency !== CURRENCY &&
      realizedGains(inv).length > 0,
  )

const advanceTaxTotal = (
  advanceTaxes: AdvanceTaxPayment[],
): Record<string, number> => {
  const byYear: Record<string, number> = {}
  for (const p of advanceTaxes) {
    byYear[p.financialYear] = (byYear[p.financialYear] ?? 0) + p.amount
  }
  return byYear
}

// The manual gain entries of one financial year, in recording order.
const manualGainsOf = (
  manualGains: ManualGain[],
  financialYear: string,
): ManualGain[] => manualGains.filter((g) => g.financialYear === financialYear)

// The per-financial-year report, newest year first: one row per year that
// has derived or manual gains, advance tax, or both.
//
// Taxation, as a simplified estimate:
// - the slab rate applies to the derived gains, the foreign-stock
//   short-term part and intraday gains;
// - foreign long-term gains are taxed at a flat 20%;
// - other entries are taxed at their own entered rate;
// - losses are set off within the year: a short-term loss reduces both
//   short- and long-term gains, a long-term loss only long-term gains,
//   and nothing negative is ever taxed. Set-off happens inside the
//   slab-taxed group and inside each fixed-rate group separately.
export const taxReport = (
  investments: Investment[],
  tax: TaxSettings,
): TaxYearReport[] => {
  const derived = gainsBucketsByFinancialYear(investments)
  const advance = advanceTaxTotal(tax.advanceTaxes)
  const years = [
    ...new Set([
      ...Object.keys(derived),
      ...tax.manualGains.map((g) => g.financialYear),
      ...Object.keys(advance),
    ]),
  ].sort()
  return years
    .reverse()
    .map((financialYear) => {
      const d = derived[financialYear] ?? emptyBreakdown()
      const manual = manualGainsOf(tax.manualGains, financialYear)

      // The slab-taxed capital-gains group: the derived sections plus the
      // foreign-stock short-term part.
      const slabST =
        d.stock.st +
        d.mf_equity.st +
        d.mf_debt.st +
        d.mf_gold.st +
        d.gold.st +
        manual.reduce(
          (sum, g) => sum + (g.kind === 'foreign_stock' ? g.shortTerm : 0),
          0,
        )
      const slabLT =
        d.stock.lt + d.mf_equity.lt + d.mf_debt.lt + d.mf_gold.lt + d.gold.lt

      // Fixed-rate and per-entry groups.
      let foreignLT = 0
      let intraday = 0
      let otherTaxable = 0
      let otherTax = 0
      const buckets: TaxBucketRow[] = []
      const slabLabel = `Slab (${tax.slabRatePct}%)`

      const pushIfNonZero = (
        key: string,
        section: string,
        detail: string,
        amount: number,
        rateLabel: string,
      ) => {
        if (amount !== 0) {
          buckets.push({ key, section, detail, amount, rateLabel })
        }
      }

      pushIfNonZero('stock_st', 'Stocks', 'Short term (STCG)', d.stock.st, slabLabel)
      pushIfNonZero('stock_lt', 'Stocks', 'Long term (LTCG)', d.stock.lt, slabLabel)
      pushIfNonZero(
        'mf_equity_st',
        'Mutual funds — Equity',
        'Short term (STCG)',
        d.mf_equity.st,
        slabLabel,
      )
      pushIfNonZero(
        'mf_equity_lt',
        'Mutual funds — Equity',
        'Long term (LTCG)',
        d.mf_equity.lt,
        slabLabel,
      )
      pushIfNonZero(
        'mf_debt_st',
        'Mutual funds — Debt',
        'Short term (STCG)',
        d.mf_debt.st,
        slabLabel,
      )
      pushIfNonZero(
        'mf_debt_lt',
        'Mutual funds — Debt',
        'Long term (LTCG)',
        d.mf_debt.lt,
        slabLabel,
      )
      pushIfNonZero(
        'mf_gold_st',
        'Mutual funds — Gold',
        'Short term (STCG)',
        d.mf_gold.st,
        slabLabel,
      )
      pushIfNonZero(
        'mf_gold_lt',
        'Mutual funds — Gold',
        'Long term (LTCG)',
        d.mf_gold.lt,
        slabLabel,
      )
      pushIfNonZero('gold_st', 'Gold (physical)', 'Short term (STCG)', d.gold.st, slabLabel)
      pushIfNonZero('gold_lt', 'Gold (physical)', 'Long term (LTCG)', d.gold.lt, slabLabel)

      for (const g of manual) {
        if (g.kind === 'foreign_stock') {
          pushIfNonZero(
            `foreign_st:${g.id}`,
            'Stocks',
            'Foreign stocks — short term (under 2 years)',
            g.shortTerm,
            slabLabel,
          )
          pushIfNonZero(
            `foreign_lt:${g.id}`,
            'Stocks',
            'Foreign stocks — long term (2 years or more)',
            g.longTerm,
            `${FOREIGN_STOCK_LONG_TERM_RATE_PCT}%`,
          )
          foreignLT += g.longTerm
        } else if (g.kind === 'intraday') {
          pushIfNonZero('intraday:' + g.id, 'Stocks', 'Intraday', g.amount, slabLabel)
          intraday += g.amount
        } else {
          pushIfNonZero(
            `other:${g.id}`,
            'Other interest & gains',
            g.label,
            g.amount,
            `${g.taxRatePct}%`,
          )
          otherTaxable += Math.max(0, g.amount)
          otherTax += (Math.max(0, g.amount) * g.taxRatePct) / 100
        }
      }

      // Set-off within the slab-taxed capital-gains group: a long-term
      // loss only reduces long-term gains; a short-term loss reduces
      // short-term gains first, then long-term gains. Nothing is taxed
      // below zero.
      let taxableShortTerm = 0
      let taxableLongTerm = 0
      if (slabST >= 0) {
        taxableShortTerm = slabST
        taxableLongTerm = Math.max(0, slabLT)
      } else {
        taxableLongTerm = Math.max(0, slabLT + slabST)
      }

      const foreignLTTaxable = Math.max(0, foreignLT)
      const intradayTaxable = Math.max(0, intraday)

      const taxOnGains =
        ((taxableShortTerm + taxableLongTerm) * tax.slabRatePct) / 100 +
        (foreignLTTaxable * FOREIGN_STOCK_LONG_TERM_RATE_PCT) / 100 +
        (intradayTaxable * tax.slabRatePct) / 100 +
        otherTax

      const advanceTax = advance[financialYear] ?? 0
      return {
        financialYear,
        buckets,
        taxableShortTerm,
        taxableLongTerm,
        otherTaxable: foreignLTTaxable + intradayTaxable + otherTaxable,
        capitalGains:
          slabST + slabLT + foreignLT + intraday +
          manual.reduce(
            (sum, g) =>
              sum + (g.kind === 'other' ? g.amount : 0),
            0,
          ),
        taxOnGains,
        advanceTax,
        balance: taxOnGains - advanceTax,
      }
    })
}

// Column totals across the report, for the summary row.
export const taxReportTotals = (
  report: TaxYearReport[],
): {
  taxableShortTerm: number
  taxableLongTerm: number
  otherTaxable: number
  taxOnGains: number
  advanceTax: number
  balance: number
} =>
  report.reduce(
    (sum, row) => ({
      taxableShortTerm: sum.taxableShortTerm + row.taxableShortTerm,
      taxableLongTerm: sum.taxableLongTerm + row.taxableLongTerm,
      otherTaxable: sum.otherTaxable + row.otherTaxable,
      taxOnGains: sum.taxOnGains + row.taxOnGains,
      advanceTax: sum.advanceTax + row.advanceTax,
      balance: sum.balance + row.balance,
    }),
    {
      taxableShortTerm: 0,
      taxableLongTerm: 0,
      otherTaxable: 0,
      taxOnGains: 0,
      advanceTax: 0,
      balance: 0,
    },
  )

// The tax regime / slab-rate defaults used when a persisted store has no
// usable tax settings. Regime 'new' and no slab rate entered yet (0 means
// unset — the tax report shows zero tax until the user sets a rate).
export const createDefaultTaxSettings = (): TaxSettings => ({
  regime: 'new',
  slabRatePct: 0,
  advanceTaxes: [],
  manualGains: [],
})

// True for a well-formed 'YYYY-YY' financial year whose trailing two digits
// are the year it ends in: '2025-26' is valid, '2025-99' or '2025-13' are
// not. A malformed year would create a report row that never merges with
// computed FY keys, so its advance tax would silently deduct nothing.
export const isValidFinancialYear = (fy: string): boolean => {
  const m = /^(\d{4})-(\d{2})$/.exec(fy)
  if (!m) return false
  return Number(m[2]) === (Number(m[1]) + 1) % 100
}

export const validateUpdateTaxSettings = (
  payload: UpdateTaxSettingsPayload,
): void => {
  if (payload.regime !== 'old' && payload.regime !== 'new') {
    throw new ValidationError('Choose a tax regime.')
  }
  if (
    !Number.isFinite(payload.slabRatePct) ||
    payload.slabRatePct < 0 ||
    payload.slabRatePct > 100
  ) {
    throw new ValidationError('Slab rate must be between 0 and 100.')
  }
}

export const validateAdvanceTax = (payload: RecordAdvanceTaxPayload): void => {
  if (!isValidFinancialYear(payload.financialYear)) {
    throw new ValidationError(
      'Financial year must look like 2025-26 (April to March).',
    )
  }
  if (
    !Number.isFinite(payload.amount) ||
    payload.amount <= 0
  ) {
    throw new ValidationError('Advance tax must be greater than zero.')
  }
}

export const createAdvanceTaxPayment = (
  payload: RecordAdvanceTaxPayload,
): AdvanceTaxPayment => ({
  id: newId(),
  financialYear: payload.financialYear,
  amount: payload.amount,
  notes: payload.notes.trim(),
})

export const removeAdvanceTax = (
  advanceTaxes: AdvanceTaxPayment[],
  id: string,
): AdvanceTaxPayment[] => advanceTaxes.filter((p) => p.id !== id)

// Undo support: re-insert a deleted payment at its original slot.
export const restoreAdvanceTax = (
  advanceTaxes: AdvanceTaxPayment[],
  payment: AdvanceTaxPayment,
  index: number,
): AdvanceTaxPayment[] => {
  const next = [...advanceTaxes]
  next.splice(
    index >= 0 && index <= next.length ? index : next.length,
    0,
    payment,
  )
  return next
}

// Manual-gain validation. Amounts may be negative (a loss — losses are
// never taxed); an entry with nothing in it is refused so the list only
// holds real entries.
export const validateAddManualGain = (payload: AddManualGainPayload): void => {
  if (!isValidFinancialYear(payload.financialYear)) {
    throw new ValidationError(
      'Financial year must look like 2025-26 (April to March).',
    )
  }
  if (payload.kind === 'foreign_stock') {
    if (
      !Number.isFinite(payload.shortTerm) ||
      !Number.isFinite(payload.longTerm)
    ) {
      throw new ValidationError(
        'Enter the short-term and long-term amounts (0 when none).',
      )
    }
    if (payload.shortTerm === 0 && payload.longTerm === 0) {
      throw new ValidationError(
        'Enter a short-term or long-term amount for the foreign-stock gain.',
      )
    }
    return
  }
  if (payload.kind === 'intraday') {
    if (!Number.isFinite(payload.amount) || payload.amount === 0) {
      throw new ValidationError(
        'Enter the intraday gain or loss (a non-zero amount).',
      )
    }
    return
  }
  // 'other'
  if (!payload.label.trim()) {
    throw new ValidationError('Describe what the interest or gain is.')
  }
  if (!Number.isFinite(payload.amount) || payload.amount === 0) {
    throw new ValidationError(
      'Enter the interest or gain amount (a non-zero amount).',
    )
  }
  if (
    !Number.isFinite(payload.taxRatePct) ||
    payload.taxRatePct < 0 ||
    payload.taxRatePct > 100
  ) {
    throw new ValidationError('Tax rate must be between 0 and 100.')
  }
}

export const createManualGain = (
  payload: AddManualGainPayload,
): ManualGain => {
  if (payload.kind === 'foreign_stock') {
    return {
      id: newId(),
      financialYear: payload.financialYear,
      kind: 'foreign_stock',
      shortTerm: payload.shortTerm,
      longTerm: payload.longTerm,
    }
  }
  if (payload.kind === 'intraday') {
    return {
      id: newId(),
      financialYear: payload.financialYear,
      kind: 'intraday',
      amount: payload.amount,
    }
  }
  return {
    id: newId(),
    financialYear: payload.financialYear,
    kind: 'other',
    label: payload.label.trim(),
    amount: payload.amount,
    taxRatePct: payload.taxRatePct,
  }
}

export const removeManualGain = (
  manualGains: ManualGain[],
  id: string,
): ManualGain[] => manualGains.filter((g) => g.id !== id)

// Undo support: re-insert a deleted entry at its original slot.
export const restoreManualGain = (
  manualGains: ManualGain[],
  entry: ManualGain,
  index: number,
): ManualGain[] => {
  const next = [...manualGains]
  next.splice(
    index >= 0 && index <= next.length ? index : next.length,
    0,
    entry,
  )
  return next
}

// A persisted manual-gain entry is trusted only if it has the shape this
// version writes for its kind; a hand-edited or truncated record is
// dropped. Amounts may be negative; the rate must be a sane percentage.
// Deliberately looser than add-time validation: a persisted zero amount
// (refused at add time) is harmless — zero buckets are skipped by the
// report and a zero entry is never taxed.
export const isWellFormedManualGain = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false
  const g = value as Record<string, unknown>
  if (typeof g.id !== 'string' || !g.id) return false
  if (typeof g.financialYear !== 'string' || !isValidFinancialYear(g.financialYear))
    return false
  const finiteNumber = (v: unknown): boolean =>
    typeof v === 'number' && Number.isFinite(v)
  if (g.kind === 'foreign_stock') {
    return finiteNumber(g.shortTerm) && finiteNumber(g.longTerm)
  }
  if (g.kind === 'intraday') {
    return finiteNumber(g.amount)
  }
  if (g.kind === 'other') {
    return (
      typeof g.label === 'string' &&
      !!g.label.trim() &&
      finiteNumber(g.amount) &&
      finiteNumber(g.taxRatePct) &&
      (g.taxRatePct as number) >= 0 &&
      (g.taxRatePct as number) <= 100
    )
  }
  return false
}