// Unit tests for the tax section's pure logic: financial-year derivation,
// realised capital gains from securities and gold (with the short/long-term
// split), the per-year report with loss set-off, the manual gain entries
// (foreign stocks, intraday, other interest/gains), advance-tax CRUD
// helpers, and validation.
import { describe, it, expect } from 'vitest'
import {
  capitalGainsByFinancialYear,
  createAdvanceTaxPayment,
  createManualGain,
  financialYearOf,
  gainsBucketsByFinancialYear,
  gainsIncludeForeignCurrencies,
  goldRealizedGains,
  isWellFormedManualGain,
  isValidFinancialYear,
  removeAdvanceTax,
  removeManualGain,
  restoreAdvanceTax,
  restoreManualGain,
  securityRealizedGains,
  shortTermMonthsFor,
  taxReport,
  taxReportTotals,
  validateAddManualGain,
  validateAdvanceTax,
  validateUpdateTaxSettings,
} from './logic'
import { ValidationError } from '../../shared/errors'
import type {
  AdvanceTaxPayment,
  ManualGain,
  TaxSettings,
} from './types'
import type { Investment } from '../investments/types'
import type { GoldInvestment } from '../investments/gold/types'
import type { SecurityInvestment } from '../investments/securities/types'

const security = (over: Partial<SecurityInvestment> = {}): SecurityInvestment => ({
  id: 'sec-1',
  type: 'stock',
  name: 'Reliance',
  currency: 'INR',
  transactions: [],
  ...over,
})

const fund = (
  fundCategory: 'equity' | 'debt' | 'gold' | undefined,
  over: Partial<SecurityInvestment> = {},
): SecurityInvestment => ({
  id: 'mf-1',
  type: 'mutual_fund',
  name: 'Index Fund',
  currency: 'INR',
  transactions: [],
  ...(fundCategory ? { fundCategory } : {}),
  ...over,
})

const gold = (over: Partial<GoldInvestment> = {}): GoldInvestment => ({
  id: 'gold-1',
  type: 'gold',
  name: 'Gold',
  currency: 'INR',
  items: [],
  ...over,
})

const noSettings: TaxSettings = {
  regime: 'new',
  slabRatePct: 0,
  advanceTaxes: [],
  manualGains: [],
}

describe('financialYearOf', () => {
  it('maps an April date to the year it starts', () => {
    expect(financialYearOf('2025-04-01')).toBe('2025-26')
  })

  it('maps a March date to the year that ended in March', () => {
    expect(financialYearOf('2026-03-31')).toBe('2025-26')
  })

  it('pads the second year to two digits', () => {
    expect(financialYearOf('2099-06-15')).toBe('2099-00')
  })
})

describe('isValidFinancialYear', () => {
  it('accepts years whose trailing digits are the year they end in', () => {
    expect(isValidFinancialYear('2025-26')).toBe(true)
    expect(isValidFinancialYear('1999-00')).toBe(true)
  })

  it('rejects impossible or malformed years', () => {
    expect(isValidFinancialYear('2025-99')).toBe(false)
    expect(isValidFinancialYear('2025-13')).toBe(false)
    expect(isValidFinancialYear('2025')).toBe(false)
    expect(isValidFinancialYear('')).toBe(false)
  })
})

describe('shortTermMonthsFor', () => {
  it('uses 12 months for stocks and equity funds', () => {
    expect(shortTermMonthsFor(security())).toBe(12)
    expect(shortTermMonthsFor(fund('equity'))).toBe(12)
  })

  it('uses 36 months for debt and gold funds', () => {
    expect(shortTermMonthsFor(fund('debt'))).toBe(36)
    expect(shortTermMonthsFor(fund('gold'))).toBe(36)
  })

  it('treats a fund saved without a category as equity', () => {
    expect(shortTermMonthsFor(fund(undefined))).toBe(12)
  })
})

describe('securityRealizedGains', () => {
  it('realises units × (price − average cost) on a redeem', () => {
    const gains = securityRealizedGains(
      security({
        transactions: [
          { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
          { id: 't2', date: '2025-05-01', kind: 'redeem', units: 5, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
        ],
      }),
    )
    expect(gains).toHaveLength(1)
    expect(gains[0].date).toBe('2025-05-01')
    expect(gains[0].gain).toBe(5 * 50)
    // Held 13 months: long term for a stock.
    expect(gains[0].shortTerm).toBe(false)
  })

  it('averages the cost across buys at different prices', () => {
    const gains = securityRealizedGains(
      security({
        transactions: [
          { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
          { id: 't2', date: '2024-05-01', kind: 'buy', units: 10, unitPrice: 200, accountIdFrom: null, accountIdTo: '' },
          { id: 't3', date: '2025-05-01', kind: 'redeem', units: 10, unitPrice: 300, accountIdFrom: null, accountIdTo: 'acc' },
        ],
      }),
    )
    // Average cost 150; gain = 10 × (300 − 150).
    expect(gains[0].gain).toBe(10 * 150)
  })

  it('keeps losses as negative gains', () => {
    const gains = securityRealizedGains(
      security({
        transactions: [
          { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
          { id: 't2', date: '2025-05-01', kind: 'redeem', units: 10, unitPrice: 80, accountIdFrom: null, accountIdTo: 'acc' },
        ],
      }),
    )
    expect(gains[0].gain).toBe(-200)
  })

  it('reads transactions in date order regardless of recording order', () => {
    const gains = securityRealizedGains(
      security({
        transactions: [
          { id: 't2', date: '2025-05-01', kind: 'redeem', units: 5, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
          { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
        ],
      }),
    )
    expect(gains[0].gain).toBe(5 * 50)
  })

  it('keeps recording order for same-day buys and redeems', () => {
    // Same-day ties are ordered by recording order (the securities
    // section's own invariant): the buy recorded first funds the redeem.
    const gains = securityRealizedGains(
      security({
        transactions: [
          { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
          { id: 't2', date: '2024-04-01', kind: 'redeem', units: 10, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
        ],
      }),
    )
    expect(gains).toEqual([{ date: '2024-04-01', gain: 500, shortTerm: true }])
  })

  it('classifies a gain held up to exactly 12 months as short term', () => {
    const gains = securityRealizedGains(
      security({
        transactions: [
          { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
          { id: 't2', date: '2025-04-01', kind: 'redeem', units: 10, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
        ],
      }),
    )
    expect(gains[0].shortTerm).toBe(true)
  })

  it('classifies a gain held over 12 months as long term', () => {
    const gains = securityRealizedGains(
      security({
        transactions: [
          { id: 't1', date: '2024-03-31', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
          { id: 't2', date: '2025-04-01', kind: 'redeem', units: 10, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
        ],
      }),
    )
    expect(gains[0].shortTerm).toBe(false)
  })

  it('uses the 36-month threshold for debt and gold funds', () => {
    // 36 months exactly: still short term.
    const at36 = securityRealizedGains(
      fund('debt', { transactions: [
        { id: 't1', date: '2021-01-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
        { id: 't2', date: '2024-01-01', kind: 'redeem', units: 10, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
      ] }),
    )
    expect(at36[0].shortTerm).toBe(true)
    // A day over 36 months: long term. (Same holding, equity threshold
    // would call it long term at 12 months — the 36-month rule differs.)
    const over36 = securityRealizedGains(
      fund('gold', { transactions: [
        { id: 't1', date: '2020-12-31', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
        { id: 't2', date: '2024-01-01', kind: 'redeem', units: 10, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
      ] }),
    )
    expect(over36[0].shortTerm).toBe(false)
  })

  it('splits one redeem across short- and long-term buy lots FIFO', () => {
    const gains = securityRealizedGains(
      security({
        transactions: [
          { id: 't1', date: '2024-01-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
          { id: 't2', date: '2023-01-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
          { id: 't3', date: '2024-06-01', kind: 'redeem', units: 15, unitPrice: 200, accountIdFrom: null, accountIdTo: 'acc' },
        ],
      }),
    )
    // FIFO: the 2023-01-01 lot (long term by 2024-06) is consumed first —
    // 10 units long term — then 5 units from the 2024-01-01 lot (5 months
    // held, short term). Average cost 100; total gain 15 × 100 = 1500.
    const lt = gains.find((g) => !g.shortTerm)
    const st = gains.find((g) => g.shortTerm)
    expect(lt?.gain).toBe(1000)
    expect(st?.gain).toBe(500)
  })

  it('yields no gains without any redeem', () => {
    const gains = securityRealizedGains(
      security({
        transactions: [
          { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
        ],
      }),
    )
    expect(gains).toEqual([])
  })
})

describe('goldRealizedGains', () => {
  it('realises the sale amount minus the recorded purchase price', () => {
    const gains = goldRealizedGains(
      gold({
        items: [
          {
            id: 'g1', name: 'Coin', form: 'coin', karat: 24, weightGrams: 10,
            purchaseDate: '2020-01-01', purchasePrice: 50_000, notes: '',
            sold: { date: '2025-06-01', accountId: 'acc', amount: 75_000 },
          },
        ],
      }),
    )
    expect(gains).toEqual([
      { date: '2025-06-01', gain: 25_000, shortTerm: false },
    ])
  })

  it('classifies a sale within 36 months of purchase as short term', () => {
    const gains = goldRealizedGains(
      gold({
        items: [
          {
            id: 'g1', name: 'Coin', form: 'coin', karat: 22, weightGrams: 5,
            purchaseDate: '2023-06-01', purchasePrice: 30_000, notes: '',
            sold: { date: '2025-06-01', accountId: 'acc', amount: 35_000 },
          },
        ],
      }),
    )
    expect(gains[0].shortTerm).toBe(true)
  })

  it('counts a sale with no purchase date as long term', () => {
    const gains = goldRealizedGains(
      gold({
        items: [
          {
            id: 'g1', name: 'Coin', form: 'coin', karat: 22, weightGrams: 5,
            purchaseDate: '', purchasePrice: 30_000, notes: '',
            sold: { date: '2025-06-01', accountId: 'acc', amount: 35_000 },
          },
        ],
      }),
    )
    expect(gains[0].shortTerm).toBe(false)
  })

  it('skips a sold item with no purchase price recorded', () => {
    const gains = goldRealizedGains(
      gold({
        items: [
          {
            id: 'g1', name: 'Coin', form: 'coin', karat: 22, weightGrams: 5,
            purchaseDate: '', purchasePrice: null, notes: '',
            sold: { date: '2025-06-01', accountId: 'acc', amount: 30_000 },
          },
        ],
      }),
    )
    expect(gains).toEqual([])
  })

  it('ignores unsold items', () => {
    const gains = goldRealizedGains(
      gold({
        items: [
          {
            id: 'g1', name: 'Coin', form: 'coin', karat: 24, weightGrams: 10,
            purchaseDate: '2020-01-01', purchasePrice: 50_000, notes: '', sold: null,
          },
        ],
      }),
    )
    expect(gains).toEqual([])
  })
})

describe('capitalGainsByFinancialYear', () => {
  it('groups gains of several holdings into their financial years', () => {
    const investments: Investment[] = [
      security({
        transactions: [
          { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
          { id: 't2', date: '2025-05-01', kind: 'redeem', units: 10, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
        ],
      }),
      gold({
        id: 'g1',
        items: [
          {
            id: 'gi', name: 'Coin', form: 'coin', karat: 24, weightGrams: 10,
            purchaseDate: '2020-01-01', purchasePrice: 50_000, notes: '',
            sold: { date: '2024-12-01', accountId: 'acc', amount: 80_000 },
          },
        ],
      }),
    ]
    const gains = capitalGainsByFinancialYear(investments)
    expect(gains).toEqual({ '2024-25': 30_000, '2025-26': 500 })
  })

  it('is empty for investments that cannot realise gains', () => {
    const fd: Investment = {
      id: 'fd-1', type: 'fixed_deposit', name: 'FD', currency: 'INR',
      principal: 1000, fundingAccountId: 'acc', brokerAccountId: null,
      startDate: '2024-01-01', maturityDate: '2029-01-01',
      interestRatePct: null, interestPayout: 'on_maturity',
      maturityHandling: 'reinvest_all',
    }
    expect(capitalGainsByFinancialYear([fd])).toEqual({})
  })
})

describe('gainsBucketsByFinancialYear', () => {
  it('splits each section into its short- and long-term parts', () => {
    const buckets = gainsBucketsByFinancialYear([
      security({
        transactions: [
          { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
          { id: 't2', date: '2024-06-01', kind: 'redeem', units: 10, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
        ],
      }),
      fund('debt', {
        transactions: [
          { id: 't3', date: '2020-01-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
          { id: 't4', date: '2024-06-01', kind: 'redeem', units: 10, unitPrice: 120, accountIdFrom: null, accountIdTo: 'acc' },
        ],
      }),
    ])
    expect(buckets['2024-25'].stock).toEqual({ st: 500, lt: 0 })
    expect(buckets['2024-25'].mf_debt).toEqual({ st: 0, lt: 200 })
  })

  it('counts a fund saved without a category as equity', () => {
    const buckets = gainsBucketsByFinancialYear([
      fund(undefined, {
        transactions: [
          { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
          { id: 't2', date: '2024-06-01', kind: 'redeem', units: 10, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
        ],
      }),
    ])
    expect(buckets['2024-25'].mf_equity).toEqual({ st: 500, lt: 0 })
  })
})

describe('gainsIncludeForeignCurrencies', () => {
  it('is true when a gain came from a non-INR holding', () => {
    const usd = security({ currency: 'USD', transactions: [
      { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
      { id: 't2', date: '2025-05-01', kind: 'redeem', units: 10, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
    ] })
    expect(gainsIncludeForeignCurrencies([usd])).toBe(true)
  })

  it('is false for INR-only gains and for held-but-never-sold holdings', () => {
    const inr = security({ transactions: [
      { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
    ] })
    const usdHeld = security({ id: 's2', currency: 'USD' })
    expect(gainsIncludeForeignCurrencies([inr, usdHeld])).toBe(false)
  })
})

describe('taxReport', () => {
  const investments: Investment[] = [
    security({
      transactions: [
        { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
        { id: 't2', date: '2025-05-01', kind: 'redeem', units: 10, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
      ],
    }),
  ]

  it('is empty when there are no gains and no advance tax', () => {
    expect(taxReport([], noSettings)).toEqual([])
  })

  it('taxes the gains at the slab rate, newest year first', () => {
    const report = taxReport(investments, {
      ...noSettings,
      slabRatePct: 30,
      advanceTaxes: [
        { id: 'p1', financialYear: '2025-26', amount: 200, notes: '' },
      ],
    })
    expect(report).toHaveLength(1)
    expect(report[0].financialYear).toBe('2025-26')
    // Held 13 months: long term for a stock.
    expect(report[0].taxableShortTerm).toBe(0)
    expect(report[0].taxableLongTerm).toBe(500)
    expect(report[0].taxOnGains).toBe(150)
    expect(report[0].advanceTax).toBe(200)
    expect(report[0].balance).toBe(-50)
  })

  it('splits a long-term gain into its own taxable column', () => {
    // Bought 2023-01-01, redeemed 2025-05-01: held over 12 months.
    const report = taxReport(
      [
        security({
          transactions: [
            { id: 't1', date: '2023-01-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
            { id: 't2', date: '2025-05-01', kind: 'redeem', units: 10, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
          ],
        }),
      ],
      { ...noSettings, slabRatePct: 30 },
    )
    expect(report[0].taxableShortTerm).toBe(0)
    expect(report[0].taxableLongTerm).toBe(500)
    expect(report[0].taxOnGains).toBe(150)
  })

  it('never taxes a loss and sets a short-term loss off against long-term gains', () => {
    // One holding with a long-term gain of 1000 and a short-term loss of
    // 400 in the same year: the loss reduces the long-term gain to 600.
    const report = taxReport(
      [
        security({
          id: 's1',
          transactions: [
            { id: 't1', date: '2020-01-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
            { id: 't2', date: '2025-05-01', kind: 'redeem', units: 10, unitPrice: 200, accountIdFrom: null, accountIdTo: 'acc' },
          ],
        }),
        security({
          id: 's2',
          transactions: [
            { id: 't3', date: '2025-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
            { id: 't4', date: '2025-05-01', kind: 'redeem', units: 10, unitPrice: 60, accountIdFrom: null, accountIdTo: 'acc' },
          ],
        }),
      ],
      { ...noSettings, slabRatePct: 30 },
    )
    expect(report).toHaveLength(1)
    expect(report[0].taxableShortTerm).toBe(0)
    expect(report[0].taxableLongTerm).toBe(600)
    expect(report[0].taxOnGains).toBe(180)
  })

  it('never sets a long-term loss off against short-term gains', () => {
    // Long-term loss of 400, short-term gain of 1000: only the 1000 is
    // taxed; the long-term loss is not carried.
    const report = taxReport(
      [
        security({
          id: 's1',
          transactions: [
            { id: 't1', date: '2020-01-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
            { id: 't2', date: '2025-05-01', kind: 'redeem', units: 10, unitPrice: 60, accountIdFrom: null, accountIdTo: 'acc' },
          ],
        }),
        security({
          id: 's2',
          transactions: [
            { id: 't3', date: '2025-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
            { id: 't4', date: '2025-05-01', kind: 'redeem', units: 10, unitPrice: 200, accountIdFrom: null, accountIdTo: 'acc' },
          ],
        }),
      ],
      { ...noSettings, slabRatePct: 30 },
    )
    expect(report[0].taxableShortTerm).toBe(1000)
    expect(report[0].taxableLongTerm).toBe(0)
    expect(report[0].taxOnGains).toBe(300)
  })

  it('sorts years newest-first across gains and advance tax', () => {
    const report = taxReport(investments, {
      ...noSettings,
      advanceTaxes: [
        { id: 'p1', financialYear: '2023-24', amount: 100, notes: '' },
      ],
    })
    expect(report.map((r) => r.financialYear)).toEqual(['2025-26', '2023-24'])
  })

  it('sums several advance-tax payments for the same year', () => {
    const report = taxReport(investments, {
      ...noSettings,
      slabRatePct: 30,
      advanceTaxes: [
        { id: 'p1', financialYear: '2025-26', amount: 50, notes: '' },
        { id: 'p2', financialYear: '2025-26', amount: 50, notes: '' },
      ],
    })
    expect(report[0].advanceTax).toBe(100)
    expect(report[0].balance).toBe(50)
  })

  it('taxes foreign long-term gains at 20% and the short part at the slab', () => {
    const report = taxReport([], {
      ...noSettings,
      slabRatePct: 30,
      manualGains: [
        {
          id: 'g1',
          financialYear: '2025-26',
          kind: 'foreign_stock',
          shortTerm: 1000,
          longTerm: 2000,
        },
      ],
    })
    expect(report[0].buckets.map((b) => b.key)).toEqual([
      'foreign_st:g1',
      'foreign_lt:g1',
    ])
    expect(report[0].taxableShortTerm).toBe(1000)
    expect(report[0].taxableLongTerm).toBe(0)
    expect(report[0].otherTaxable).toBe(2000)
    // 1000 × 30% + 2000 × 20% = 300 + 400.
    expect(report[0].taxOnGains).toBe(700)
  })

  it('taxes intraday gains at the slab and never taxes a net loss', () => {
    const report = taxReport([], {
      ...noSettings,
      slabRatePct: 30,
      manualGains: [
        { id: 'g1', financialYear: '2025-26', kind: 'intraday', amount: 1000 },
        { id: 'g2', financialYear: '2025-26', kind: 'intraday', amount: -400 },
      ],
    })
    // The year's intraday entries are summed (1000 − 400 = 600) and the
    // net is taxed; a net loss would be clamped to zero.
    expect(report[0].taxOnGains).toBe(180)
    expect(report[0].otherTaxable).toBe(600)
  })

  it('taxes other entries at their own rate and never below zero', () => {
    const report = taxReport([], {
      ...noSettings,
      manualGains: [
        { id: 'g1', financialYear: '2025-26', kind: 'other', label: 'FD interest', amount: 10_000, taxRatePct: 10 },
        { id: 'g2', financialYear: '2025-26', kind: 'other', label: 'Loss', amount: -500, taxRatePct: 10 },
      ],
    })
    expect(report[0].otherTaxable).toBe(10_000)
    expect(report[0].taxOnGains).toBe(1000)
  })

  it('includes a year that only has manual gains', () => {
    const report = taxReport([], {
      ...noSettings,
      manualGains: [
        { id: 'g1', financialYear: '2023-24', kind: 'intraday', amount: 100 },
      ],
    })
    expect(report.map((r) => r.financialYear)).toEqual(['2023-24'])
  })

  it('shows the section and rate labels of every bucket', () => {
    const report = taxReport([], {
      ...noSettings,
      slabRatePct: 30,
      manualGains: [
        { id: 'g1', financialYear: '2025-26', kind: 'other', label: 'FD interest', amount: 100, taxRatePct: 10 },
      ],
    })
    expect(report[0].buckets).toEqual([
      {
        key: 'other:g1',
        section: 'Other interest & gains',
        detail: 'FD interest',
        amount: 100,
        rateLabel: '10%',
      },
    ])
  })
})

describe('taxReportTotals', () => {
  it('sums every column across the rows', () => {
    const report = taxReport(
      [
        security({
          id: 's1',
          transactions: [
            { id: 't1', date: '2024-04-01', kind: 'buy', units: 10, unitPrice: 100, accountIdFrom: null, accountIdTo: '' },
            { id: 't2', date: '2025-05-01', kind: 'redeem', units: 10, unitPrice: 150, accountIdFrom: null, accountIdTo: 'acc' },
          ],
        }),
      ],
      {
        regime: 'new',
        slabRatePct: 30,
        advanceTaxes: [
          { id: 'p1', financialYear: '2025-26', amount: 50, notes: '' },
        ],
        manualGains: [],
      },
    )
    expect(taxReportTotals(report)).toEqual({
      taxableShortTerm: 0,
      taxableLongTerm: 500,
      otherTaxable: 0,
      taxOnGains: 150,
      advanceTax: 50,
      balance: 100,
    })
  })
})

describe('advance-tax validation and CRUD', () => {
  const payment: AdvanceTaxPayment = {
    id: 'p1',
    financialYear: '2025-26',
    amount: 1000,
    notes: 'Q1 instalment',
  }

  it('accepts a valid payment', () => {
    expect(() =>
      validateAdvanceTax({ financialYear: '2025-26', amount: 1000, notes: '' }),
    ).not.toThrow()
  })

  it('rejects a malformed financial year', () => {
    expect(() =>
      validateAdvanceTax({ financialYear: '2025', amount: 1000, notes: '' }),
    ).toThrow(ValidationError)
    // A well-shaped but impossible year (trailing digits are not the end
    // year) is rejected too.
    expect(() =>
      validateAdvanceTax({ financialYear: '2025-99', amount: 1000, notes: '' }),
    ).toThrow(ValidationError)
    expect(() =>
      validateAdvanceTax({ financialYear: '2025-26', amount: 1000, notes: '' }),
    ).not.toThrow()
  })

  it('rejects a non-positive amount', () => {
    expect(() =>
      validateAdvanceTax({ financialYear: '2025-26', amount: 0, notes: '' }),
    ).toThrow(ValidationError)
  })

  it('creates a payment with a generated id and trimmed notes', () => {
    const created = createAdvanceTaxPayment({
      financialYear: '2025-26',
      amount: 1000,
      notes: '  Q1 instalment  ',
    })
    expect(created.id.length).toBeGreaterThan(0)
    expect(created.notes).toBe('Q1 instalment')
  })

  it('removes a payment by id', () => {
    const next = removeAdvanceTax([payment, { ...payment, id: 'p2' }], 'p1')
    expect(next).toHaveLength(1)
    expect(next[0].id).toBe('p2')
  })

  it('restores a removed payment at its original index', () => {
    const next = restoreAdvanceTax([{ ...payment, id: 'p2' }], payment, 0)
    expect(next.map((p) => p.id)).toEqual(['p1', 'p2'])
  })

  it('appends when the restore index is out of range', () => {
    const next = restoreAdvanceTax([{ ...payment, id: 'p2' }], payment, 99)
    expect(next.map((p) => p.id)).toEqual(['p2', 'p1'])
  })
})

describe('manual-gain validation and CRUD', () => {
  it('accepts a foreign-stock entry with at least one non-zero part', () => {
    expect(() =>
      validateAddManualGain({
        kind: 'foreign_stock',
        financialYear: '2025-26',
        shortTerm: 0,
        longTerm: 500,
      }),
    ).not.toThrow()
  })

  it('refuses a foreign-stock entry with nothing in it', () => {
    expect(() =>
      validateAddManualGain({
        kind: 'foreign_stock',
        financialYear: '2025-26',
        shortTerm: 0,
        longTerm: 0,
      }),
    ).toThrow(ValidationError)
  })

  it('accepts negative (loss) amounts', () => {
    expect(() =>
      validateAddManualGain({
        kind: 'intraday',
        financialYear: '2025-26',
        amount: -500,
      }),
    ).not.toThrow()
  })

  it('refuses a zero or non-finite intraday amount', () => {
    expect(() =>
      validateAddManualGain({
        kind: 'intraday',
        financialYear: '2025-26',
        amount: 0,
      }),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddManualGain({
        kind: 'intraday',
        financialYear: '2025-26',
        amount: NaN,
      }),
    ).toThrow(ValidationError)
  })

  it('requires a label and a sane rate for other entries', () => {
    expect(() =>
      validateAddManualGain({
        kind: 'other',
        financialYear: '2025-26',
        label: '  ',
        amount: 100,
        taxRatePct: 10,
      }),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddManualGain({
        kind: 'other',
        financialYear: '2025-26',
        label: 'FD interest',
        amount: 100,
        taxRatePct: 101,
      }),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddManualGain({
        kind: 'other',
        financialYear: '2025-26',
        label: 'FD interest',
        amount: 100,
        taxRatePct: 10,
      }),
    ).not.toThrow()
  })

  it('rejects a malformed financial year for every kind', () => {
    expect(() =>
      validateAddManualGain({
        kind: 'intraday',
        financialYear: 'nope',
        amount: 100,
      }),
    ).toThrow(ValidationError)
  })

  it('creates entries with a generated id and trimmed labels', () => {
    const created = createManualGain({
      kind: 'other',
      financialYear: '2025-26',
      label: '  FD interest  ',
      amount: 100,
      taxRatePct: 10,
    })
    expect(created.id.length).toBeGreaterThan(0)
    expect(created.kind).toBe('other')
    if (created.kind === 'other') expect(created.label).toBe('FD interest')
  })

  it('removes an entry by id', () => {
    const entry = createManualGain({
      kind: 'intraday',
      financialYear: '2025-26',
      amount: 100,
    })
    const next = removeManualGain([entry, { ...entry, id: 'x' }], entry.id)
    expect(next).toHaveLength(1)
  })

  it('restores a removed entry at its original index', () => {
    const entry = createManualGain({
      kind: 'intraday',
      financialYear: '2025-26',
      amount: 100,
    })
    const other = { ...entry, id: 'x' }
    const next = restoreManualGain([other], entry, 0)
    expect(next.map((g) => g.id)).toEqual([entry.id, 'x'])
  })

  it('trusts only well-formed persisted entries', () => {
    const entry: ManualGain = {
      id: 'g1',
      financialYear: '2025-26',
      kind: 'foreign_stock',
      shortTerm: 100,
      longTerm: -50,
    }
    expect(isWellFormedManualGain(entry)).toBe(true)
    expect(isWellFormedManualGain({ ...entry, kind: 'nope' })).toBe(false)
    expect(isWellFormedManualGain({ ...entry, financialYear: 'nope' })).toBe(false)
    expect(isWellFormedManualGain({ ...entry, shortTerm: 'x' })).toBe(false)
    expect(
      isWellFormedManualGain({
        id: 'g2',
        financialYear: '2025-26',
        kind: 'other',
        label: '',
        amount: 100,
        taxRatePct: 10,
      }),
    ).toBe(false)
    expect(
      isWellFormedManualGain({
        id: 'g3',
        financialYear: '2025-26',
        kind: 'other',
        label: 'FD interest',
        amount: 100,
        taxRatePct: 150,
      }),
    ).toBe(false)
  })
})

describe('validateUpdateTaxSettings', () => {
  it('accepts a valid regime and slab rate', () => {
    expect(() =>
      validateUpdateTaxSettings({ regime: 'old', slabRatePct: 30 }),
    ).not.toThrow()
  })

  it('rejects an unknown regime', () => {
    expect(() =>
      validateUpdateTaxSettings({ regime: 'other' as never, slabRatePct: 30 }),
    ).toThrow(ValidationError)
  })

  it('rejects a slab rate outside 0–100', () => {
    expect(() =>
      validateUpdateTaxSettings({ regime: 'new', slabRatePct: -1 }),
    ).toThrow(ValidationError)
    expect(() =>
      validateUpdateTaxSettings({ regime: 'new', slabRatePct: 101 }),
    ).toThrow(ValidationError)
    expect(() =>
      validateUpdateTaxSettings({ regime: 'new', slabRatePct: NaN }),
    ).toThrow(ValidationError)
  })
})