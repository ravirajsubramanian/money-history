// Unit tests for the Reports section: financial-year boundary math, per-month
// category sums, investment outflow matching investmentFlow, the net-worth
// series endpoints, and the empty-store behaviour.
import { describe, it, expect } from 'vitest'
import {
  availableFinancialYears,
  buildFiscalYearReport,
  netWorthBeforeFy,
  actionCategory,
} from './logic'
import {
  endOfMonthISO,
  financialYearMonths,
  financialYearOf,
} from '../../shared/dates'
import { createEmptyStore } from '../../core/storage'
import { netWorthAsOf } from '../../core/netWorth'
import type { Store } from '../../core/types'
import { addAccount } from '../accounts/logic'
import { addAction } from '../cash-flow/logic'
import { addInvestment } from '../investments/fixed-deposit/logic'
import { addRecurringDeposit, recordRDDeposit } from '../investments/recurring-deposit/logic'
import { addBond, recordBondTransaction } from '../investments/bonds/logic'
import { addSecurity } from '../investments/securities/logic'
import { investmentFlow } from '../investments/valuation'

// --- financial year helpers ------------------------------------------------

describe('financialYearOf', () => {
  it('maps an April-onward date to the FY that starts that year', () => {
    expect(financialYearOf('2025-04-01')).toBe('2025-2026')
    expect(financialYearOf('2025-08-14')).toBe('2025-2026')
    expect(financialYearOf('2026-03-31')).toBe('2025-2026')
  })

  it('maps a March date to the FY that started the previous year', () => {
    expect(financialYearOf('2025-03-01')).toBe('2024-2025')
    expect(financialYearOf('2025-03-31')).toBe('2024-2025')
  })
})

describe('financialYearMonths', () => {
  it('lists the twelve FY months, April first', () => {
    expect(financialYearMonths('2025-2026')).toEqual([
      '2025-04',
      '2025-05',
      '2025-06',
      '2025-07',
      '2025-08',
      '2025-09',
      '2025-10',
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
      '2026-03',
    ])
  })
})

describe('endOfMonthISO', () => {
  it('returns the last calendar day of the month', () => {
    expect(endOfMonthISO('2024-02')).toBe('2024-02-29') // leap year
    expect(endOfMonthISO('2025-02')).toBe('2025-02-28')
    expect(endOfMonthISO('2025-04')).toBe('2025-04-30')
    expect(endOfMonthISO('2025-12')).toBe('2025-12-31')
  })
})

// --- report building -------------------------------------------------------

const seedStore = (): Store => {
  let store = createEmptyStore()
  const account = addAccount(store, {
    name: 'Bank Account 2',
    bank: 'HDFC',
    currency: 'INR',
    openingBalance: 10_000,
  })
  store = { ...store, accounts: [account] }
  store = {
    ...store,
    actions: [
      addAction(store, {
        type: 'salary',
        date: '2025-04-01',
        amount: 100_000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: account.id,
        sourceLabel: 'Acme',
        notes: '',
      }),
      addAction(store, {
        type: 'salary',
        date: '2025-10-01',
        amount: 100_000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: account.id,
        sourceLabel: 'Acme',
        notes: '',
      }),
      // Outside the FY: March 2025 belongs to FY 2024-2025.
      addAction(store, {
        type: 'salary',
        date: '2025-03-15',
        amount: 50_000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: account.id,
        sourceLabel: 'Acme',
        notes: '',
      }),
      addAction(store, {
        type: 'transfer',
        date: '2025-05-10',
        amount: 20_000,
        currency: 'INR',
        accountIdFrom: account.id,
        accountIdTo: account.id,
        sourceLabel: 'From X to Y',
        notes: '',
      }),
    ],
  }
  return store
}

describe('buildFiscalYearReport', () => {
  it('sums income only from actions inside the FY', () => {
    const report = buildFiscalYearReport(seedStore(), '2025-2026')
    expect(report.fy).toBe('2025-2026')
    expect(report.months).toHaveLength(12)
    expect(report.months[0].month).toBe('2025-04')
    expect(report.months[0].income).toBe(100_000)
    expect(report.months[6].income).toBe(100_000) // October
    expect(report.totals.income).toBe(200_000) // the March salary is excluded
  })

  it('buckets transfers, credit bills and payments into their categories', () => {
    const report = buildFiscalYearReport(seedStore(), '2025-2026')
    const may = report.months.find((m) => m.month === '2025-05')!
    expect(may.outflowByCategory.transfers).toBe(20_000)
    expect(may.outflowByCategory.creditBills).toBe(0)
    expect(may.outflowByCategory.payments).toBe(0)
    expect(report.totals.transfers).toBe(20_000)
  })

  it('reports credit bills at their billed (positive) amount', () => {
    let store = seedStore()
    const card = addAccount(store, {
      name: 'Card',
      bank: 'HDFC',
      accountType: 'credit_card',
      currency: 'INR',
      openingBalance: 0,
    })
    store = { ...store, accounts: [...store.accounts, card] }
    store = {
      ...store,
      actions: [
        ...store.actions,
        addAction(store, {
          type: 'creditBill',
          date: '2025-06-05',
          amount: -2_500,
          currency: 'INR',
          accountIdFrom: null,
          accountIdTo: card.id,
          sourceLabel: 'Card bill',
          notes: '',
        }),
      ],
    }
    const report = buildFiscalYearReport(store, '2025-2026')
    const june = report.months.find((m) => m.month === '2025-06')!
    expect(june.outflowByCategory.creditBills).toBe(2_500)
    expect(report.totals.creditBills).toBe(2_500)
  })

  it('maps every action type to its category', () => {
    const base = {
      id: 'a',
      date: '2025-04-01',
      amount: 1,
      currency: 'INR',
      accountIdFrom: null,
      accountIdTo: '',
      sourceLabel: '',
      notes: '',
      status: 'manual',
    } as const
    expect(actionCategory({ ...base, type: 'transfer' })).toBe('transfers')
    expect(actionCategory({ ...base, type: 'creditBill' })).toBe('creditBills')
    expect(actionCategory({ ...base, type: 'payment' })).toBe('payments')
  })

  it('counts investment outflows per month, matching investmentFlow', () => {
    let store = seedStore()
    const bank = store.accounts[0]
    const fd = addInvestment(store, {
      type: 'fixed_deposit',
      name: 'FD 1',
      currency: 'INR',
      principal: 30_000,
      fundingAccountId: bank.id,
      brokerAccountId: null,
      startDate: '2025-07-01',
      maturityDate: '2028-07-01',
      interestRatePct: null,
      interestPayout: 'on_maturity',
      maturityHandling: 'reinvest_all',
    })
    store = { ...store, investments: [fd] }
    const stock = addSecurity(store, { type: 'stock', name: 'Stock', currency: 'INR' })
    store = {
      ...store,
      investments: [
        ...store.investments,
        {
          ...stock,
          transactions: [
            {
              id: 't1',
              date: '2025-07-15',
              kind: 'buy',
              units: 10,
              unitPrice: 100,
              accountIdFrom: bank.id,
              accountIdTo: '',
            },
          ],
        },
      ],
    }
    const report = buildFiscalYearReport(store, '2025-2026')
    const july = report.months.find((m) => m.month === '2025-07')!
    expect(july.outflowByCategory.investments).toBe(31_000)
    expect(report.totals.investments).toBe(31_000)

    // The same money movement, seen through the balance helper: the report
    // and the account balance math can never disagree.
    expect(investmentFlow(store.investments, bank.id)).toBe(31_000)
  })

  it('endpoints of the net-worth series equal netWorthAsOf at month ends', () => {
    const store = seedStore()
    const report = buildFiscalYearReport(store, '2025-2026')
    expect(report.netWorthSeries).toHaveLength(12)
    expect(report.netWorthSeries[0].value).toBe(
      netWorthAsOf(store, endOfMonthISO('2025-04')),
    )
    expect(report.netWorthSeries[11].value).toBe(
      netWorthAsOf(store, endOfMonthISO('2026-03')),
    )
  })

  it('produces zeroed months and a flat series for an empty store', () => {
    const report = buildFiscalYearReport(createEmptyStore(), '2025-2026')
    expect(report.months).toHaveLength(12)
    for (const m of report.months) {
      expect(m.income).toBe(0)
      expect(m.outflowByCategory).toEqual({
        transfers: 0,
        creditBills: 0,
        payments: 0,
        investments: 0,
      })
    }
    expect(report.totals).toEqual({
      income: 0,
      transfers: 0,
      creditBills: 0,
      payments: 0,
      investments: 0,
    })
    expect(report.netWorthSeries.every((p) => p.value === 0)).toBe(true)
  })
})

describe('netWorthBeforeFy', () => {
  it('reads net worth at the last day of March before the FY', () => {
    const store = seedStore()
    // The fixture's April salary (100,000 into the account) lands inside
    // FY 2025-2026, so the pre-FY value must not include it.
    expect(netWorthBeforeFy(store, '2025-2026')).toBe(
      netWorthAsOf(store, '2025-03-31'),
    )
    expect(netWorthBeforeFy(store, '2025-2026')).toBe(10_000 + 50_000)
  })
})

// --- available financial years ---------------------------------------------

describe('availableFinancialYears', () => {
  it('derives FYs from action and investment dates, newest first', () => {
    let store = seedStore()
    const fd = addInvestment(store, {
      type: 'fixed_deposit',
      name: 'FD 1',
      currency: 'INR',
      principal: 1_000,
      fundingAccountId: store.accounts[0].id,
      brokerAccountId: null,
      startDate: '2023-06-01',
      maturityDate: '2026-06-01',
      interestRatePct: null,
      interestPayout: 'on_maturity',
      maturityHandling: 'reinvest_all',
    })
    store = { ...store, investments: [fd] }
    // Actions span FY 2024-2025 (March) and FY 2025-2026; the FD adds
    // FY 2023-2024.
    const fys = availableFinancialYears(store, '2025-06-15')
    expect(fys).toEqual(['2025-2026', '2024-2025', '2023-2024'])
  })

  it('always includes the current FY', () => {
    const fys = availableFinancialYears(createEmptyStore(), '2025-06-15')
    expect(fys).toEqual(['2025-2026'])
  })

  it('includes FYs that only hold investment transaction activity', () => {
    // An RD started in FY 2022-2023 whose deposits land in FY 2023-2024:
    // the deposit year must stay selectable even though the holding starts
    // in an earlier FY.
    let store = seedStore()
    const rd = addRecurringDeposit(store, {
      name: 'RD 1',
      currency: 'INR',
      monthlyAmount: 1_000,
      termMonths: 24,
      fundingAccountId: store.accounts[0].id,
      brokerAccountId: null,
      startDate: '2022-06-01',
      interestRatePct: null,
      interestPayout: 'on_maturity',
      maturityHandling: 'reinvest_all',
    })
    const dep = recordRDDeposit(store, rd.id, {
      date: '2023-04-15',
      amount: 1_000,
    })
    store = {
      ...store,
      investments: [{ ...rd, deposits: [dep] }],
    }
    const fys = availableFinancialYears(store, '2025-06-15')
    // ('2024-2025' comes from the fixture's March-2025 salary.)
    expect(fys).toEqual([
      '2025-2026',
      '2024-2025',
      '2023-2024',
      '2022-2023',
    ])
  })
})

// --- investment outflow sign conventions ------------------------------------

describe('investment outflow signs', () => {
  it('reports a coupon-only month as negative outflow (money coming back in)', () => {
    let store = seedStore()
    const bank = store.accounts[0]
    const bond = addBond(store, {
      name: 'Bond 1',
      currency: 'INR',
      issuer: 'Govt',
      faceValuePerUnit: 1_000,
      couponRatePct: 7,
      couponFrequency: 'yearly',
      issueDate: '2024-04-01',
      maturityDate: '2029-04-01',
      fundingAccountId: bank.id,
      initialUnits: 5,
      initialUnitPrice: 1_000,
    })
    store = { ...store, investments: [bond] }
    const coupon = recordBondTransaction(store, bond.id, {
      date: '2025-07-01',
      kind: 'coupon',
      units: 0,
      unitPrice: 0,
      accountIdTo: bank.id,
      amount: 350,
    })
    store = {
      ...store,
      investments: [
        { ...bond, transactions: [...bond.transactions, coupon] },
      ],
    }
    const report = buildFiscalYearReport(store, '2025-2026')
    const july = report.months.find((m) => m.month === '2025-07')!
    expect(july.outflowByCategory.investments).toBe(-350)
    expect(report.totals.investments).toBe(-350)
  })
})