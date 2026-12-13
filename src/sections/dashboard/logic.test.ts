// Tests for the homepage logic (issue #25): upcoming maturity alerts,
// upcoming recurring payments and the asset-allocation breakdown.
import { describe, it, expect } from 'vitest'
import { createEmptyStore } from '../../core/storage'
import { addAccount } from '../accounts/logic'
import { createTemplate } from '../templates/logic'
import { addInvestment } from '../investments/fixed-deposit/logic'
import { addRecurringDeposit } from '../investments/recurring-deposit/logic'
import { addSecurity } from '../investments/securities/logic'
import { addBond } from '../investments/bonds/logic'
import { addLockInInvestment } from '../investments/lock-in/logic'
import { addForeignHolding } from '../investments/foreign/logic'
import {
  ALERT_WINDOW_DAYS,
  assetAllocation,
  assetClassAllocation,
  isoAfterDays,
  upcomingMaturities,
  upcomingRecurring,
} from './logic'
import type { Store } from '../../core/types'
import type { Investment } from '../investments/types'
import type { CashFlowTemplate } from '../templates/types'
import type { AddTemplatePayload } from '../templates/types'

// createEmptyStore + a funded bank account, the usual fixture base.
const baseStore = (): { store: Store; accountId: string } => {
  const store = createEmptyStore()
  const account = addAccount(store, {
    name: 'HDFC Savings',
    bank: 'HDFC',
    currency: 'INR',
    openingBalance: 1000,
  })
  return { store: { ...store, accounts: [account] }, accountId: account.id }
}

const fdPayload = (accountId: string, name: string, maturityDate: string) => ({
  type: 'fixed_deposit' as const,
  name,
  currency: 'INR',
  principal: 100000,
  fundingAccountId: accountId,
  brokerAccountId: null,
  startDate: '2024-01-01',
  maturityDate,
  interestRatePct: null,
  interestPayout: 'on_maturity' as const,
  maturityHandling: 'credit_to_savings' as const,
})

describe('isoAfterDays', () => {
  it('adds days across a month boundary', () => {
    expect(isoAfterDays('2026-01-25', 10)).toBe('2026-02-04')
  })

  it('rolls over a year', () => {
    expect(isoAfterDays('2025-12-31', 1)).toBe('2026-01-01')
  })
})

describe('upcomingMaturities', () => {
  it('lists maturities from today to the window end, inclusive', () => {
    const { store, accountId } = baseStore()
    const investments: Investment[] = [
      addInvestment(store, fdPayload(accountId, 'today fd', '2026-03-01')),
      addInvestment(
        store,
        fdPayload(accountId, 'edge fd', isoAfterDays('2026-03-01', ALERT_WINDOW_DAYS)),
      ),
      addInvestment(store, fdPayload(accountId, 'past fd', '2026-02-28')),
      addInvestment(
        store,
        fdPayload(accountId, 'beyond fd', isoAfterDays('2026-03-01', ALERT_WINDOW_DAYS + 1)),
      ),
    ]

    const result = upcomingMaturities(investments, '2026-03-01')
    expect(result.map((m) => m.name)).toEqual(['today fd', 'edge fd'])
    expect(result[0].fundingAccountId).toBe(accountId)
    expect(result[0].value).toBe(100000)
  })

  it('includes recurring deposits and sorts by date', () => {
    const { store, accountId } = baseStore()
    const investments: Investment[] = [
      addInvestment(store, fdPayload(accountId, 'FD in April', '2026-04-10')),
      addRecurringDeposit(store, {
        name: 'RD in March',
        currency: 'INR',
        monthlyAmount: 5000,
        termMonths: 12,
        fundingAccountId: accountId,
        brokerAccountId: null,
        startDate: '2025-03-05',
        interestRatePct: null,
        interestPayout: 'on_maturity',
        maturityHandling: 'credit_to_savings',
      }),
    ]

    const result = upcomingMaturities(investments, '2026-03-01')
    // RD matures 2026-03-05 (start + 12 months), FD on 2026-04-10 — sorted.
    expect(result.map((m) => m.name)).toEqual(['RD in March', 'FD in April'])
    expect(result.map((m) => m.date)).toEqual(['2026-03-05', '2026-04-10'])
  })

  it('includes bonds and PPF maturities', () => {
    const { store, accountId } = baseStore()
    const bond = addBond(store, {
      name: 'Govt bond',
      currency: 'INR',
      issuer: 'GoI',
      faceValuePerUnit: 1000,
      couponRatePct: 7,
      couponFrequency: 'yearly',
      issueDate: '2021-01-01',
      maturityDate: '2026-03-15',
      fundingAccountId: accountId,
      initialUnits: 10,
      initialUnitPrice: 1000,
    })
    // PPF maturity is derived: start + 15 years.
    const ppf = addLockInInvestment(store, {
      type: 'ppf',
      name: 'PPF',
      currency: 'INR',
      principal: 150000,
      fundingAccountId: accountId,
      startDate: '2011-03-20',
      interestRatePct: null,
    })
    expect(ppf.maturityDate).toBe('2026-03-20')

    const result = upcomingMaturities([bond, ppf], '2026-03-01')
    expect(result.map((m) => m.name)).toEqual(['Govt bond', 'PPF'])
    // Bonds carry no single funding account at the holding level.
    expect(result[0].fundingAccountId).toBeNull()
    expect(result[0].value).toBe(10000) // units × face value
    expect(result[1].fundingAccountId).toBe(accountId)
  })

  it('excludes fully redeemed bonds but keeps partially redeemed ones', () => {
    const { store, accountId } = baseStore()
    const redeem = (units: number) => ({
      id: `r${units}`,
      date: '2026-02-01',
      kind: 'redeem' as const,
      units,
      unitPrice: 0,
      accountIdTo: accountId,
      amount: units * 1000,
    })
    // addBond records its initial buy, so the redemptions are appended.
    const base = addBond(store, {
      name: 'Base',
      currency: 'INR',
      issuer: 'GoI',
      faceValuePerUnit: 1000,
      couponRatePct: 7,
      couponFrequency: 'yearly',
      issueDate: '2021-01-01',
      maturityDate: '2026-03-15',
      fundingAccountId: accountId,
      initialUnits: 10,
      initialUnitPrice: 1000,
    })
    const fully = {
      ...base,
      name: 'Fully redeemed',
      transactions: [...base.transactions, redeem(10)],
    }
    const partially = {
      ...base,
      name: 'Partially redeemed',
      transactions: [...base.transactions, redeem(4)],
    }
    // An unfunded RD (no deposits recorded yet) is still an eligible RD.
    const rd = addRecurringDeposit(store, {
      name: 'Unfunded RD',
      currency: 'INR',
      monthlyAmount: 5000,
      termMonths: 12,
      fundingAccountId: accountId,
      brokerAccountId: null,
      startDate: '2025-03-10',
      interestRatePct: null,
      interestPayout: 'on_maturity',
      maturityHandling: 'credit_to_savings',
    })

    const result = upcomingMaturities(
      [fully, partially, rd],
      '2026-03-01',
    )
    // RD matures 2026-03-10, the partially redeemed bond 2026-03-15; the
    // fully redeemed bond (no units left) is excluded.
    expect(result.map((m) => m.name)).toEqual([
      'Unfunded RD',
      'Partially redeemed',
    ])
  })

  it('leaves securities and other undated kinds out', () => {
    const { store } = baseStore()
    const fund = addSecurity(store, {
      type: 'mutual_fund',
      name: 'Index fund',
      currency: 'INR',
    })
    expect(upcomingMaturities([fund], '2026-03-01')).toEqual([])
  })
})

describe('upcomingRecurring', () => {
  const rentTemplate = (
    store: Store,
    accountId: string,
    overrides: Partial<AddTemplatePayload> = {},
  ): CashFlowTemplate =>
    createTemplate(store, {
      type: 'payment',
      dayOfMonth: 15,
      amount: 20000,
      currency: 'INR',
      accountIdFrom: accountId,
      accountIdTo: '',
      sourceLabel: '',
      payee: 'Landlord',
      notes: '',
      ...overrides,
    })

  it('lists every owed occurrence inside the window, not just the next one', () => {
    const { store, accountId } = baseStore()
    const withTemplate: Store = {
      ...store,
      templates: [rentTemplate(store, accountId, { dayOfMonth: 10 })],
    }

    // A monthly template fires twice inside the 45-day window (10 March and
    // 10 April, the window ending 15 April); both owed occurrences show.
    const result = upcomingRecurring(withTemplate, '2026-03-01')
    expect(result.map((r) => r.date)).toEqual(['2026-03-10', '2026-04-10'])
    expect(result[0].template.payee).toBe('Landlord')
  })

  it('skips a paid or dismissed occurrence without hiding the next one', () => {
    const { store, accountId } = baseStore()
    const template = rentTemplate(store, accountId, { dayOfMonth: 10 })
    const base: Store = { ...store, templates: [template] }
    // Paid this month: the occurrence is no longer upcoming.
    const paid: Store = {
      ...base,
      actions: [
        {
          id: 'a1',
          type: 'payment',
          date: '2026-03-10',
          amount: 20000,
          currency: 'INR',
          accountIdFrom: accountId,
          accountIdTo: '',
          sourceLabel: '',
          payee: 'Landlord',
          notes: '',
          status: 'repeated',
          templateId: template.id,
        },
      ],
    }
    // The paid March occurrence is skipped, but the owed April one (inside
    // the window ending 15 April) is still headed up.
    expect(upcomingRecurring(paid, '2026-03-01').map((r) => r.date)).toEqual([
      '2026-04-10',
    ])

    // Dismissed this month: same — only the next owed occurrence shows.
    const dismissed: Store = {
      ...base,
      templates: [{ ...template, dismissedMonths: ['2026-03'] }],
    }
    expect(
      upcomingRecurring(dismissed, '2026-03-01').map((r) => r.date),
    ).toEqual(['2026-04-10'])
  })

  it('lists an overdue-but-owed occurrence with its past date', () => {
    const { store, accountId } = baseStore()
    const withTemplate: Store = {
      ...store,
      templates: [rentTemplate(store, accountId, { dayOfMonth: 5 })],
    }
    // On the 10th the 5th has passed unpaid: the overdue occurrence stays
    // visible (the UI labels it overdue) alongside the owed 5 April one.
    const result = upcomingRecurring(withTemplate, '2026-03-10')
    expect(result.map((r) => r.date)).toEqual(['2026-03-05', '2026-04-05'])
  })

  it('clamps day-of-month 31 into shorter months', () => {
    const { store, accountId } = baseStore()
    const withTemplate: Store = {
      ...store,
      templates: [rentTemplate(store, accountId, { dayOfMonth: 31 })],
    }
    const result = upcomingRecurring(withTemplate, '2026-02-01')
    expect(result).toHaveLength(1)
    expect(result[0].date).toBe('2026-02-28')
  })

  it('skips inactive templates and occurrences beyond the window', () => {
    const { store, accountId } = baseStore()
    const template = rentTemplate(store, accountId, { dayOfMonth: 28 })
    // Templates are created active; flip the status by hand.
    const inactive: Store = {
      ...store,
      templates: [{ ...template, status: 'inactive' }],
    }
    expect(upcomingRecurring(inactive, '2026-03-01')).toEqual([])

    // Active again: 28 March is 27 days after 1 March — inside the default
    // 45-day window, and outside a 10-day one.
    const active: Store = { ...store, templates: [template] }
    expect(upcomingRecurring(active, '2026-03-01')).toHaveLength(1)
    expect(upcomingRecurring(active, '2026-03-01', 10)).toEqual([])
  })

  it('lists automatic SIP templates and skips ones already recorded', () => {
    const { store, accountId } = baseStore()
    const fund = addSecurity(store, {
      type: 'mutual_fund',
      name: 'Index fund',
      currency: 'INR',
    })
    const withFund: Store = { ...store, investments: [fund] }
    const template = createTemplate(withFund, {
      type: 'sip',
      dayOfMonth: 1,
      amount: 5000,
      currency: 'INR',
      accountIdFrom: accountId,
      accountIdTo: 'external',
      sourceLabel: '',
      investmentId: fund.id,
      notes: '',
    })
    const base: Store = { ...withFund, templates: [template] }
    // A monthly SIP fires twice in the 45-day window (1 March and 1 April);
    // both owed occurrences show.
    expect(upcomingRecurring(base, '2026-03-01').map((r) => r.date)).toEqual([
      '2026-03-01',
      '2026-04-01',
    ])
    // Once the sweep has recorded this month's deduction, only the next
    // occurrence shows.
    const recorded: Store = {
      ...base,
      actions: [
        {
          id: 'a1',
          type: 'sip',
          date: '2026-03-01',
          amount: 5000,
          currency: 'INR',
          accountIdFrom: accountId,
          accountIdTo: 'external',
          sourceLabel: '',
          notes: '',
          status: 'auto',
          investmentId: fund.id,
          templateId: template.id,
        },
      ],
    }
    expect(upcomingRecurring(recorded, '2026-03-01').map((r) => r.date)).toEqual([
      '2026-04-01',
    ])
  })

  it('applies the sweep’s same-month handled rule to automatic types', () => {
    const { store, accountId } = baseStore()
    const fund = addSecurity(store, {
      type: 'mutual_fund',
      name: 'Index fund',
      currency: 'INR',
    })
    const withFund: Store = { ...store, investments: [fund] }
    // The template's day moved to the 10th, but this month's deduction was
    // already recorded on the 5th: the sweep counts the month handled, and
    // so must the alert — April's occurrence stays visible.
    const template = createTemplate(withFund, {
      type: 'sip',
      dayOfMonth: 10,
      amount: 5000,
      currency: 'INR',
      accountIdFrom: accountId,
      accountIdTo: 'external',
      sourceLabel: '',
      investmentId: fund.id,
      notes: '',
    })
    const base: Store = { ...withFund, templates: [template] }
    const recordedElsewhere: Store = {
      ...base,
      actions: [
        {
          id: 'a1',
          type: 'sip',
          date: '2026-03-05',
          amount: 5000,
          currency: 'INR',
          accountIdFrom: accountId,
          accountIdTo: 'external',
          sourceLabel: '',
          notes: '',
          status: 'auto',
          investmentId: fund.id,
          templateId: template.id,
        },
      ],
    }
    expect(
      upcomingRecurring(recordedElsewhere, '2026-03-01').map((r) => r.date),
    ).toEqual(['2026-04-10'])

    // A lastRepeatDate in the month counts as handled too, even without an
    // action record.
    const markerOnly: Store = {
      ...base,
      templates: [{ ...template, lastRepeatDate: '2026-03-05' }],
    }
    expect(
      upcomingRecurring(markerOnly, '2026-03-01').map((r) => r.date),
    ).toEqual(['2026-04-10'])
  })

  it('does not advertise a SIP whose fund no longer exists', () => {
    const { store, accountId } = baseStore()
    const fund = addSecurity(store, {
      type: 'mutual_fund',
      name: 'Index fund',
      currency: 'INR',
    })
    // The sweep never fires a SIP whose fund was deleted (see
    // autoRecordDueActions), so the alerts must not promise it either.
    // The template is created while the fund exists, then the fund is
    // removed — createTemplate would reject a never-existing fund.
    const template = createTemplate({ ...store, investments: [fund] }, {
      type: 'sip',
      dayOfMonth: 10,
      amount: 5000,
      currency: 'INR',
      accountIdFrom: accountId,
      accountIdTo: 'external',
      sourceLabel: '',
      investmentId: fund.id,
      notes: '',
    })
    const withTemplate: Store = {
      ...store,
      investments: [], // the fund was deleted
      templates: [template],
    }
    expect(upcomingRecurring(withTemplate, '2026-03-01')).toEqual([])
  })
})

describe('assetAllocation', () => {
  it('groups cash and investments by category, sorted by value', () => {
    const { store, accountId } = baseStore()
    const investments: Investment[] = [
      addInvestment(store, {
        ...fdPayload(accountId, 'FD', '2027-01-01'),
        principal: 300000,
      }),
      addSecurity(store, { type: 'stock', name: 'Stock A', currency: 'INR' }),
      addSecurity(store, {
        type: 'mutual_fund',
        name: 'Fund B',
        currency: 'INR',
      }),
    ]

    const slices = assetAllocation(
      store.accounts,
      { [accountId]: 100000 },
      investments,
    )

    // FD 300000 > cash 100000 > zero-value securities (omitted entirely).
    expect(slices.map((s) => s.key)).toEqual(['fixed_deposit', 'cash'])
    expect(slices[0].value).toBe(300000)
    expect(slices[1].value).toBe(100000)
  })

  it('merges stocks with mutual funds and skips empty categories', () => {
    const { store } = baseStore()
    const stock = addSecurity(store, {
      type: 'stock',
      name: 'Stock A',
      currency: 'INR',
    })
    const fund = addSecurity(store, {
      type: 'mutual_fund',
      name: 'Fund B',
      currency: 'INR',
    })
    const withTx: Investment[] = [
      {
        ...stock,
        transactions: [
          {
            id: 't1',
            date: '2026-01-01',
            kind: 'buy',
            units: 10,
            unitPrice: 10,
            accountIdFrom: null,
            accountIdTo: '',
          },
        ],
      },
      {
        ...fund,
        transactions: [
          {
            id: 't2',
            date: '2026-01-01',
            kind: 'buy',
            units: 5,
            unitPrice: 20,
            accountIdFrom: null,
            accountIdTo: '',
          },
        ],
      },
    ]
    const slices = assetAllocation([], {}, withTx)
    expect(slices).toHaveLength(1)
    expect(slices[0].key).toBe('stocks_and_funds')
    expect(slices[0].value).toBe(10 * 10 + 5 * 20)
  })

  it('keeps per-currency amounts separate within a slice', () => {
    const { store } = baseStore()
    const rsu = addForeignHolding(store, {
      type: 'rsu',
      name: 'RSU grant',
      currency: 'USD',
      currentValue: 500,
    })
    const slices = assetAllocation([], {}, [rsu])
    expect(slices).toHaveLength(1)
    expect(slices[0].key).toBe('foreign')
    expect(slices[0].amounts).toEqual({ USD: 500 })
    // The mixed total is only for ordering/percentages; the display amounts
    // stay per currency.
    expect(slices[0].value).toBe(500)
  })

  it('drops overdrawn accounts without hiding positive ones', () => {
    const { store, accountId } = baseStore()
    const overdraft = addAccount(store, {
      name: 'Overdrawn',
      bank: 'HDFC',
      currency: 'INR',
      openingBalance: -5000,
    })
    const slices = assetAllocation(
      [...store.accounts, overdraft],
      { [accountId]: 100000, [overdraft.id]: -5000 },
      [],
    )
    expect(slices).toHaveLength(1)
    expect(slices[0].key).toBe('cash')
    expect(slices[0].value).toBe(100000)
  })
})

describe('assetClassAllocation', () => {
  it('collapses everything into cash, savings, equity, gold and real estate', () => {
    const { store, accountId } = baseStore()
    const fd = addInvestment(store, {
      ...fdPayload(accountId, 'FD', '2027-01-01'),
      principal: 300000,
    })
    const stock = addSecurity(store, {
      type: 'stock',
      name: 'Stock A',
      currency: 'INR',
    })
    const stockWithTx: Investment = {
      ...stock,
      transactions: [
        {
          id: 't1',
          date: '2026-01-01',
          kind: 'buy',
          units: 10,
          unitPrice: 10,
          accountIdFrom: null,
          accountIdTo: '',
        },
      ],
    }
    const ppf = addLockInInvestment(store, {
      type: 'ppf',
      name: 'PPF',
      currency: 'INR',
      principal: 150000,
      fundingAccountId: accountId,
      startDate: '2011-03-20',
      interestRatePct: null,
    })
    const rsu = addForeignHolding(store, {
      type: 'rsu',
      name: 'RSU grant',
      currency: 'USD',
      currentValue: 500,
    })

    const slices = assetClassAllocation(
      store.accounts,
      { [accountId]: 100000 },
      [fd, stockWithTx, ppf, rsu],
    )

    // Savings merges the FD and PPF; equity merges the stock and the RSU.
    expect(slices.map((s) => s.key)).toEqual(['savings', 'cash', 'equity'])
    const savings = slices.find((s) => s.key === 'savings')
    expect(savings?.value).toBe(300000 + 150000)
    const equity = slices.find((s) => s.key === 'equity')
    expect(equity?.value).toBe(10 * 10 + 500)
    // Per-currency amounts stay separate within the mixed-currency slice.
    expect(equity?.amounts).toEqual({ INR: 100, USD: 500 })
  })

  it('drops overdrawn accounts and non-positive slices', () => {
    const { store, accountId } = baseStore()
    const overdraft = addAccount(store, {
      name: 'Overdrawn',
      bank: 'HDFC',
      currency: 'INR',
      openingBalance: -5000,
    })
    const slices = assetClassAllocation(
      [...store.accounts, overdraft],
      { [accountId]: 100000, [overdraft.id]: -5000 },
      [],
    )
    expect(slices).toHaveLength(1)
    expect(slices[0].key).toBe('cash')
    expect(slices[0].value).toBe(100000)
  })
})