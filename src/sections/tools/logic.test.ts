// Unit tests for the Tools section logic (issue #55): the advance-tax
// estimate — slab-rate income, flat-rate equity short-term gains, the
// equity-only long-term exemption, the advance-tax offset — plus input
// validation and persistence normalisation.
import { describe, it, expect } from 'vitest'
import {
  ADVANCE_TAX_DUE_DATES,
  computeAdvanceTaxEstimate,
  createEmptyAdvanceTaxCalculator,
  LONG_TERM_EXEMPTION,
  newCalculatorEntry,
  normalizeAdvanceTaxCalculatorInputs,
  SLAB_RATE_OPTIONS,
  TAX_PORTAL_LINKS,
  validateAdvanceTaxCalculatorInputs,
} from './logic'
import type {
  AdvanceTaxCalculatorInputs,
  CalculatorEntry,
} from './types'

const entry = (amount: number, name = ''): CalculatorEntry => ({
  id: `e-${name || amount}`,
  name,
  amount,
})

const inputs = (
  over: Partial<AdvanceTaxCalculatorInputs> = {},
): AdvanceTaxCalculatorInputs => ({
  ...createEmptyAdvanceTaxCalculator(),
  ...over,
})

describe('SLAB_RATE_OPTIONS', () => {
  it('offers 0 to 30 in 5% gaps', () => {
    expect(SLAB_RATE_OPTIONS).toEqual([0, 5, 10, 15, 20, 25, 30])
  })
})

describe('static content', () => {
  it('lists the four advance-tax instalments with their cumulative shares', () => {
    expect(ADVANCE_TAX_DUE_DATES).toEqual([
      { dueDate: '15 June', cumulativePct: 15 },
      { dueDate: '15 September', cumulativePct: 45 },
      { dueDate: '15 December', cumulativePct: 75 },
      { dueDate: '15 March', cumulativePct: 100 },
    ])
  })

  it('offers at least one tax portal link with a URL', () => {
    expect(TAX_PORTAL_LINKS.length).toBeGreaterThan(0)
    for (const link of TAX_PORTAL_LINKS) {
      expect(link.url).toMatch(/^https:\/\//)
    }
  })
})

describe('createEmptyAdvanceTaxCalculator', () => {
  it('starts with the lowest slab rate and no entries anywhere', () => {
    const empty = createEmptyAdvanceTaxCalculator()
    expect(empty.slabRatePct).toBe(0)
    expect(empty.bankInterest).toEqual([])
    expect(empty.dividends).toEqual([])
    expect(empty.equityShortTerm).toEqual([])
    expect(empty.equityLongTerm).toEqual([])
    expect(empty.goldEtfShortTerm).toEqual([])
    expect(empty.goldEtfLongTerm).toEqual([])
    expect(empty.debtFunds).toEqual([])
    expect(empty.advanceTaxPaid).toEqual([])
  })
})

describe('newCalculatorEntry', () => {
  it('creates an entry with a fresh id and trims the name', () => {
    const a = newCalculatorEntry(' HDFC ')
    const b = newCalculatorEntry()
    expect(a.id).toBeTruthy()
    expect(a.id).not.toBe(b.id)
    expect(a.name).toBe('HDFC')
    expect(a.amount).toBe(0)
  })
})

describe('computeAdvanceTaxEstimate', () => {
  it('returns zeros for the empty input set', () => {
    const est = computeAdvanceTaxEstimate(createEmptyAdvanceTaxCalculator())
    expect(est.totalEarnings).toBe(0)
    expect(est.totalTax).toBe(0)
    expect(est.advanceTaxPaid).toBe(0)
    expect(est.balance).toBe(0)
    expect(est.ltcgExemptionApplied).toBe(0)
  })

  it('taxes slab-rate income (interest, dividends, gold ETF short-term, debt funds) at the slab rate', () => {
    const est = computeAdvanceTaxEstimate(
      inputs({
        slabRatePct: 30,
        bankInterest: [entry(100_000, 'HDFC'), entry(50_000, 'ICICI')],
        dividends: [entry(25_000)],
        goldEtfShortTerm: [entry(10_000)],
        debtFunds: [entry(15_000)],
      }),
    )
    expect(est.slabIncome).toBe(200_000)
    expect(est.taxOnSlabIncome).toBe(60_000)
    // The per-category subtotals stay traceable in the results.
    expect(est.bankInterest).toBe(150_000)
    expect(est.dividends).toBe(25_000)
    expect(est.goldEtfShortTerm).toBe(10_000)
    expect(est.debtFunds).toBe(15_000)
  })

  it('taxes equity short-term gains at a flat 20% regardless of the slab', () => {
    const est = computeAdvanceTaxEstimate(
      inputs({ slabRatePct: 5, equityShortTerm: [entry(80_000, 'Reliance')] }),
    )
    expect(est.equityShortTermGains).toBe(80_000)
    expect(est.taxOnEquityShortTerm).toBe(16_000)
  })

  it('applies the ₹1,25,000 exemption to the equity long-term gains only', () => {
    const est = computeAdvanceTaxEstimate(
      inputs({
        equityLongTerm: [entry(200_000)],
        goldEtfLongTerm: [entry(50_000)],
      }),
    )
    expect(est.longTermGains).toBe(250_000)
    expect(est.equityLongTerm).toBe(200_000)
    expect(est.goldEtfLongTerm).toBe(50_000)
    // The gold ETF gains get no exemption and stay fully taxable.
    expect(est.ltcgExemptionApplied).toBe(LONG_TERM_EXEMPTION)
    expect(est.taxableLongTerm).toBe(125_000)
    expect(est.taxOnLongTerm).toBe(125_000 * 0.125)
  })

  it('leaves the gold ETF gains fully taxable when the equity base is inside the exemption', () => {
    const est = computeAdvanceTaxEstimate(
      inputs({
        equityLongTerm: [entry(100_000)],
        goldEtfLongTerm: [entry(50_000)],
      }),
    )
    expect(est.longTermGains).toBe(150_000)
    expect(est.ltcgExemptionApplied).toBe(100_000)
    expect(est.taxableLongTerm).toBe(50_000)
    expect(est.taxOnLongTerm).toBe(50_000 * 0.125)
  })

  it('applies no tax when the equity long-term gains fit inside the exemption', () => {
    const est = computeAdvanceTaxEstimate(
      inputs({ equityLongTerm: [entry(100_000)] }),
    )
    expect(est.ltcgExemptionApplied).toBe(100_000)
    expect(est.taxableLongTerm).toBe(0)
    expect(est.taxOnLongTerm).toBe(0)
  })

  it('never lets the exemption exceed the equity long-term base', () => {
    const est = computeAdvanceTaxEstimate(
      inputs({ equityLongTerm: [entry(10_000)] }),
    )
    expect(est.ltcgExemptionApplied).toBe(10_000)
    expect(est.taxableLongTerm).toBe(0)
    expect(est.taxOnLongTerm).toBe(0)
  })

  it('sums total earnings across income categories and subtracts the advance tax paid', () => {
    const est = computeAdvanceTaxEstimate(
      inputs({
        slabRatePct: 20,
        bankInterest: [entry(100_000)],
        dividends: [entry(20_000)],
        equityShortTerm: [entry(30_000)],
        equityLongTerm: [entry(200_000)],
        advanceTaxPaid: [entry(10_000), entry(5_000)],
      }),
    )
    // Earnings: 100k + 20k + 30k + 200k = 350k (advance tax is not earnings)
    expect(est.totalEarnings).toBe(350_000)
    // Tax: 120k×20% = 24k + 30k×20% = 6k + (200k − 125k)×12.5% = 9.375k
    expect(est.totalTax).toBe(24_000 + 6_000 + 9_375)
    expect(est.advanceTaxPaid).toBe(15_000)
    expect(est.balance).toBe(est.totalTax - 15_000)
  })

  it('reports a negative balance when the advance tax overpaid', () => {
    const est = computeAdvanceTaxEstimate(
      inputs({
        bankInterest: [entry(10_000)],
        advanceTaxPaid: [entry(50_000)],
      }),
    )
    expect(est.totalTax).toBe(0)
    expect(est.balance).toBe(-50_000)
  })
})

describe('validateAdvanceTaxCalculatorInputs', () => {
  it('accepts the empty input set', () => {
    expect(() =>
      validateAdvanceTaxCalculatorInputs(createEmptyAdvanceTaxCalculator()),
    ).not.toThrow()
  })

  it('refuses a slab rate that is not one of the offered options', () => {
    expect(() =>
      validateAdvanceTaxCalculatorInputs(inputs({ slabRatePct: 7 })),
    ).toThrow(/slab rate/i)
  })

  it('refuses a negative or non-finite entry amount', () => {
    expect(() =>
      validateAdvanceTaxCalculatorInputs(
        inputs({ bankInterest: [entry(-1)] }),
      ),
    ).toThrow(/amount/i)
    expect(() =>
      validateAdvanceTaxCalculatorInputs(
        inputs({ dividends: [entry(Number.NaN)] }),
      ),
    ).toThrow(/amount/i)
  })

  it('accepts a zero amount', () => {
    expect(() =>
      validateAdvanceTaxCalculatorInputs(inputs({ bankInterest: [entry(0)] })),
    ).not.toThrow()
  })
})

describe('normalizeAdvanceTaxCalculatorInputs', () => {
  it('falls back to the empty defaults for a missing or malformed value', () => {
    expect(normalizeAdvanceTaxCalculatorInputs(undefined)).toEqual(
      createEmptyAdvanceTaxCalculator(),
    )
    expect(normalizeAdvanceTaxCalculatorInputs(42)).toEqual(
      createEmptyAdvanceTaxCalculator(),
    )
    expect(normalizeAdvanceTaxCalculatorInputs({})).toEqual(
      createEmptyAdvanceTaxCalculator(),
    )
  })

  it('drops malformed entries and keeps well-formed ones', () => {
    const normalized = normalizeAdvanceTaxCalculatorInputs({
      slabRatePct: 20,
      bankInterest: [
        entry(1000, 'HDFC'),
        { id: 'x', name: 'no amount' },
        { id: 'y', name: 'bad', amount: -5 },
        null,
        'junk',
      ],
      equityLongTerm: 'not an array',
    })
    expect(normalized.slabRatePct).toBe(20)
    expect(normalized.bankInterest).toEqual([entry(1000, 'HDFC')])
    expect(normalized.equityLongTerm).toEqual([])
  })

  it('refuses a slab rate outside the offered options', () => {
    const normalized = normalizeAdvanceTaxCalculatorInputs({
      slabRatePct: 31,
    })
    expect(normalized.slabRatePct).toBe(SLAB_RATE_OPTIONS[0])
  })
})