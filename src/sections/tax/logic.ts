// Tax section: pure logic for the per-financial-year capital-gains report.
// Gains come from the transactions the app already stores — security
// redeems (average-cost basis) and gold sales with a known purchase price.
// Bonds are deliberately excluded: buying below or above face value moves
// net worth instantly and cost basis is not modelled (AGENTS.md).

import type {
  AdvanceTaxPayment,
  RecordAdvanceTaxPayload,
  TaxSettings,
  TaxYearReport,
  UpdateTaxSettingsPayload,
} from './types'
import type { Investment } from '../investments/types'
import type { GoldInvestment } from '../investments/gold/types'
import type { SecurityInvestment } from '../investments/securities/types'
import { isSecurity } from '../investments/securities/logic'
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

// A realised gain event: the date it happened and the gain (can be
// negative — a loss reduces the year's total).
interface GainEvent {
  date: string
  gain: number
}

// Realised gains of one security: each redeem realises units × (redeem
// price − the average cost of the units held at that moment). Buys are read
// in chronological order with same-day ties in recording order, so the
// average cost matches the running balance the holding itself validates.
export const securityRealizedGains = (
  inv: SecurityInvestment,
): GainEvent[] => {
  const dated = [...inv.transactions].sort((a, b) =>
    a.date.localeCompare(b.date),
  )
  let units = 0
  let cost = 0 // total cost basis of the units held
  const gains: GainEvent[] = []
  for (const tx of dated) {
    if (tx.kind === 'buy') {
      units += tx.units
      cost += tx.units * tx.unitPrice
    } else {
      const avgCost = units > 0 ? cost / units : 0
      gains.push({ date: tx.date, gain: tx.units * (tx.unitPrice - avgCost) })
      units -= tx.units
      cost -= tx.units * avgCost
    }
  }
  return gains
}

// Realised gains of a gold holding: each sold item realises the cash
// received minus its recorded purchase price. Items sold with no purchase
// price recorded yield no gain event — the cost basis is unknown.
export const goldRealizedGains = (inv: GoldInvestment): GainEvent[] =>
  inv.items
    .filter((it) => it.sold !== null && it.purchasePrice !== null)
    .map((it) => ({
      date: it.sold!.date,
      gain: it.sold!.amount - it.purchasePrice!,
    }))

// Realised gains of one investment, from whichever source applies.
export const realizedGains = (inv: Investment): GainEvent[] => {
  if (isSecurity(inv)) return securityRealizedGains(inv)
  if (inv.type === 'gold') return goldRealizedGains(inv)
  return []
}

// Total realised capital gains per financial year, keyed 'YYYY-YY'. Years
// with no gains are absent.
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

// The per-financial-year report, newest year first: one row per year that
// has gains, advance tax, or both. Tax on gains is the user's slab rate
// applied to the gains — a simple marginal estimate, not a full slabs
// computation. The balance is the tax due, or a negative number when the
// advance tax overpaid it.
export const taxReport = (
  investments: Investment[],
  tax: TaxSettings,
): TaxYearReport[] => {
  const gains = capitalGainsByFinancialYear(investments)
  const advance = advanceTaxTotal(tax.advanceTaxes)
  const years = [
    ...new Set([...Object.keys(gains), ...Object.keys(advance)]),
  ].sort()
  return years
    .reverse()
    .map((financialYear) => {
      const capitalGains = gains[financialYear] ?? 0
      const taxOnGains = (capitalGains * tax.slabRatePct) / 100
      const advanceTax = advance[financialYear] ?? 0
      return {
        financialYear,
        capitalGains,
        taxOnGains,
        advanceTax,
        balance: taxOnGains - advanceTax,
      }
    })
}

// Column totals across the report, for the summary row.
export const taxReportTotals = (
  report: TaxYearReport[],
): { capitalGains: number; taxOnGains: number; advanceTax: number; balance: number } =>
  report.reduce(
    (sum, row) => ({
      capitalGains: sum.capitalGains + row.capitalGains,
      taxOnGains: sum.taxOnGains + row.taxOnGains,
      advanceTax: sum.advanceTax + row.advanceTax,
      balance: sum.balance + row.balance,
    }),
    { capitalGains: 0, taxOnGains: 0, advanceTax: 0, balance: 0 },
  )

// The tax regime / slab-rate defaults used when a persisted store has no
// usable tax settings. Regime 'new' and no slab rate entered yet (0 means
// unset — the tax report shows zero tax until the user sets a rate).
export const createDefaultTaxSettings = (): TaxSettings => ({
  regime: 'new',
  slabRatePct: 0,
  advanceTaxes: [],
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