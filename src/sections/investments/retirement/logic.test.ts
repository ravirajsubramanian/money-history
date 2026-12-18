// Unit tests for the EPF / NPS retirement schemes.
//
// Model: like PPF and SSY — an asset whose principal is deducted from the
// funding bank account and added to net worth, so funding leaves net worth
// unchanged — but with no derived maturity date (EPF has no fixed statutory
// term; NPS locks in until age 60, which is not tracked).
import { describe, it, expect } from 'vitest'
import {
  accountBalance,
  accountBalanceAsOf,
} from '../../../sections/accounts/logic'
import {
  addRetirementInvestment,
  updateRetirementInvestment,
  validateAddRetirementInvestment,
} from '../../../sections/investments/retirement/logic'
import {
  createEmptyStore,
} from '../../../core/storage'
import {
  hasLinkedRecords,
} from '../../../core/links'
import {
  netWorth,
  netWorthAsOf,
} from '../../../core/netWorth'
import {
  removeInvestment,
  restoreInvestment,
} from '../../../sections/investments/logic'
import {
  ValidationError,
} from '../../../shared/errors'
import type {
  Account,
} from '../../../sections/accounts/types'
import type {
  AddRetirementInvestmentPayload,
  EpfInvestment,
  NpsInvestment,
} from '../../../sections/investments/retirement/types'
import type {
  Store,
} from '../../../core/types'
import { createEmptyAdvanceTaxCalculator } from '../../tools/logic'
import { createEmptyDiaryState } from '../../diary/logic'

const bank = (id: string, openingBalance = 0): Account => ({
  id,
  name: id,
  bank: 'Bank',
  accountType: 'savings',
  currency: 'INR',
  openingBalance,
})

const card = (id: string): Account => ({
  ...bank(id),
  accountType: 'credit_card',
})

const retirementPayload = (
  over: Partial<AddRetirementInvestmentPayload> = {},
): AddRetirementInvestmentPayload => ({
  type: 'epf',
  name: 'My EPF',
  currency: 'INR',
  principal: 12_000,
  fundingAccountId: 'bank-1',
  startDate: '2020-04-01',
  interestRatePct: 8.25,
  ...over,
})

const storeWith = (accounts: Account[]): Store => ({
  accounts,
  actions: [],
  templates: [],
  investments: [],
  debts: [],
  tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] },
  tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] },
  diary: createEmptyDiaryState(),
})

describe('addRetirementInvestment', () => {
  it('constructs an EPF with no maturity date', () => {
    const inv = addRetirementInvestment(
      createEmptyStore(),
      retirementPayload(),
    ) as EpfInvestment
    expect(inv.type).toBe('epf')
    expect(inv.name).toBe('My EPF')
    expect(inv.principal).toBe(12_000)
    expect(inv.fundingAccountId).toBe('bank-1')
    expect(inv.startDate).toBe('2020-04-01')
    expect(inv.interestRatePct).toBe(8.25)
    expect('maturityDate' in inv).toBe(false)
  })

  it('constructs an NPS with no maturity date', () => {
    const inv = addRetirementInvestment(
      createEmptyStore(),
      retirementPayload({ type: 'nps', name: 'My NPS', principal: 5_000 }),
    ) as NpsInvestment
    expect(inv.type).toBe('nps')
    expect(inv.name).toBe('My NPS')
    expect(inv.principal).toBe(5_000)
    expect('maturityDate' in inv).toBe(false)
  })

  it('trims the name and allows a null interest rate', () => {
    const inv = addRetirementInvestment(
      createEmptyStore(),
      retirementPayload({ name: '  Padded  ', interestRatePct: null }),
    )
    expect(inv.name).toBe('Padded')
    expect(inv.interestRatePct).toBeNull()
  })
})

describe('validateAddRetirementInvestment', () => {
  const store = storeWith([bank('bank-1'), bank('bank-2'), card('card-1')])

  it('accepts a valid EPF payload', () => {
    expect(() =>
      validateAddRetirementInvestment(store, retirementPayload()),
    ).not.toThrow()
  })

  it('accepts a valid NPS payload', () => {
    expect(() =>
      validateAddRetirementInvestment(store, retirementPayload({ type: 'nps' })),
    ).not.toThrow()
  })

  it('rejects a missing name', () => {
    expect(() =>
      validateAddRetirementInvestment(store, retirementPayload({ name: '  ' })),
    ).toThrow(ValidationError)
  })

  it('rejects a non-positive principal', () => {
    expect(() =>
      validateAddRetirementInvestment(store, retirementPayload({ principal: 0 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddRetirementInvestment(store, retirementPayload({ principal: -100 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddRetirementInvestment(store, retirementPayload({ principal: NaN })),
    ).toThrow(ValidationError)
  })

  it('rejects a missing funding account', () => {
    expect(() =>
      validateAddRetirementInvestment(
        store,
        retirementPayload({ fundingAccountId: 'nope' }),
      ),
    ).toThrow(ValidationError)
  })

  it('rejects funding from a credit card', () => {
    expect(() =>
      validateAddRetirementInvestment(
        store,
        retirementPayload({ fundingAccountId: 'card-1' }),
      ),
    ).toThrow(/bank account/)
  })

  it('rejects a missing start date', () => {
    expect(() =>
      validateAddRetirementInvestment(store, retirementPayload({ startDate: '' })),
    ).toThrow(ValidationError)
  })

  it('rejects malformed or impossible start dates', () => {
    for (const startDate of [
      'not-a-date',
      '2024-1-15', // not zero-padded
      '2024-13-01', // month out of range
      '2024-02-30', // February never has 30 days
      '2023-02-29', // not a leap year
    ]) {
      expect(
        () =>
          validateAddRetirementInvestment(
            store,
            retirementPayload({ startDate }),
          ),
        `expected ${startDate} to be rejected`,
      ).toThrow(/valid date/)
    }
  })

  it('accepts real calendar dates including leap days', () => {
    expect(() =>
      validateAddRetirementInvestment(
        store,
        retirementPayload({ startDate: '2024-02-29' }),
      ),
    ).not.toThrow()
  })

  it('requires an interest rate and rejects a negative or non-finite one', () => {
    expect(() =>
      validateAddRetirementInvestment(
        store,
        retirementPayload({ interestRatePct: -1 }),
      ),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddRetirementInvestment(
        store,
        retirementPayload({ interestRatePct: NaN }),
      ),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddRetirementInvestment(
        store,
        retirementPayload({ interestRatePct: null }),
      ),
    ).toThrow(ValidationError)
  })
})

describe('retirement balances and net worth', () => {
  const accounts = [bank('bank-1', 30_000)]
  const inv = addRetirementInvestment(
    createEmptyStore(),
    retirementPayload({ fundingAccountId: 'bank-1' }),
  )
  const investments = [inv]

  it('the principal is deducted from the funding bank account', () => {
    expect(accountBalance(accounts[0], [], investments)).toBe(18_000)
  })

  it('funding an EPF leaves net worth unchanged', () => {
    expect(netWorth({ accounts, actions: [], investments, debts: [] })).toBe(30_000)
  })

  it('an EPF funded after the cutoff is ignored by the snapshot', () => {
    expect(
      accountBalanceAsOf(accounts[0], [], '2020-03-31', investments),
    ).toBe(30_000)
    expect(
      accountBalanceAsOf(accounts[0], [], '2020-04-01', investments),
    ).toBe(18_000)
    expect(
      netWorthAsOf({ accounts, actions: [], investments, debts: [] }, '2020-03-31'),
    ).toBe(30_000)
    expect(
      netWorthAsOf({ accounts, actions: [], investments, debts: [] }, '2020-04-01'),
    ).toBe(30_000)
  })

  it('an NPS stacks with other investments from the same account', () => {
    const nps = addRetirementInvestment(
      createEmptyStore(),
      retirementPayload({
        type: 'nps',
        fundingAccountId: 'bank-1',
        principal: 3_000,
      }),
    )
    expect(accountBalance(accounts[0], [], [inv, nps])).toBe(15_000)
    expect(
      netWorth({ accounts, actions: [], investments: [inv, nps], debts: [] }),
    ).toBe(30_000)
  })

  it('retirement schemes funded from other accounts do not affect this one', () => {
    const withTwo = [bank('bank-1', 30_000), bank('bank-2', 5_000)]
    const other = addRetirementInvestment(
      createEmptyStore(),
      retirementPayload({ type: 'nps', fundingAccountId: 'bank-2' }),
    )
    expect(accountBalance(withTwo[0], [], [other])).toBe(30_000)
    expect(accountBalance(withTwo[1], [], [other])).toBe(-7_000)
  })
})

describe('retirement removal and undo', () => {
  it('removeInvestment drops it and restoreInvestment re-adds it', () => {
    const inv = addRetirementInvestment(createEmptyStore(), retirementPayload())
    const withInv: Store = { ...storeWith([bank('bank-1')]), investments: [inv] }
    expect(removeInvestment(withInv, inv.id)).toHaveLength(0)
    const removedFrom: Store = { ...withInv, investments: [] }
    expect(restoreInvestment(removedFrom, inv)).toEqual([inv])
  })

  it('a funding bank account is linked and blocks deletion', () => {
    const inv = addRetirementInvestment(createEmptyStore(), retirementPayload())
    const withInv: Store = { ...storeWith([bank('bank-1')]), investments: [inv] }
    expect(hasLinkedRecords(withInv, 'bank-1')).toBe(true)
    expect(hasLinkedRecords(withInv, 'bank-2')).toBe(false)
  })
})
describe('updateRetirementInvestment', () => {
  const store = storeWith([bank('bank-1'), bank('bank-2')])

  it('replaces the editable fields and keeps id, type and currency', () => {
    const inv = addRetirementInvestment(store, retirementPayload())
    const withInv: Store = { ...store, investments: [inv] }
    const updated = updateRetirementInvestment(withInv, inv.id, {
      ...retirementPayload({
        name: '  Renamed  ',
        principal: 20_000,
        fundingAccountId: 'bank-2',
        startDate: '2021-01-01',
        interestRatePct: 7.5,
      }),
    })
    const after = updated.find((i) => i.id === inv.id)
    expect(after).toMatchObject({
      id: inv.id,
      type: 'epf',
      currency: 'INR',
      name: 'Renamed',
      principal: 20_000,
      fundingAccountId: 'bank-2',
      startDate: '2021-01-01',
      interestRatePct: 7.5,
    })
  })

  it('refuses when the investment does not exist', () => {
    expect(() =>
      updateRetirementInvestment(store, 'nope', retirementPayload()),
    ).toThrow(ValidationError)
  })

  it('refuses when the investment is not a retirement scheme', () => {
    const fd = {
      id: 'fd-1',
      type: 'fixed_deposit',
      name: 'FD',
      currency: 'INR',
      principal: 1000,
      fundingAccountId: 'bank-1',
      brokerAccountId: null,
      startDate: '2020-01-01',
      maturityDate: '2025-01-01',
      interestRatePct: 7,
      interestPayout: 'on_maturity',
      maturityHandling: 'reinvest_all',
    } as const
    const withFd: Store = { ...store, investments: [fd as never] }
    expect(() =>
      updateRetirementInvestment(withFd, 'fd-1', retirementPayload()),
    ).toThrow(ValidationError)
  })
})
