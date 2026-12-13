// Unit tests for the tax section's pure logic (issue #39): financial-year
// derivation, realised capital gains from securities and gold, the
// per-year report, advance-tax CRUD helpers, and validation.
import { describe, it, expect } from 'vitest'
import {
  capitalGainsByFinancialYear,
  createAdvanceTaxPayment,
  financialYearOf,
  gainsIncludeForeignCurrencies,
  goldRealizedGains,
  isValidFinancialYear,
  removeAdvanceTax,
  restoreAdvanceTax,
  securityRealizedGains,
  taxReport,
  taxReportTotals,
  validateAdvanceTax,
  validateUpdateTaxSettings,
} from './logic'
import { ValidationError } from '../../shared/errors'
import type { AdvanceTaxPayment, TaxSettings } from './types'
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
    expect(gains).toEqual([{ date: '2024-04-01', gain: 500 }])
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
    expect(gains).toEqual([{ date: '2025-06-01', gain: 25_000 }])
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
        id: 's1',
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
    expect(report[0]).toEqual({
      financialYear: '2025-26',
      capitalGains: 500,
      taxOnGains: 150,
      advanceTax: 200,
      balance: -50,
    })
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
      },
    )
    expect(taxReportTotals(report)).toEqual({
      capitalGains: 500,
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