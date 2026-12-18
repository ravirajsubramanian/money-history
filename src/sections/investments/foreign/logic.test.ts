// Unit tests for the RSU and foreign-investment kinds (#27).
//
// Model: an RSU or foreign-investment holding is valued at a manually
// entered amount stored in the holding's own currency. There is no funding
// account, no transaction history and no derived date: the value only
// changes through an explicit edit, and amounts are not converted to INR.
import { describe, it, expect } from 'vitest'
import {
  addForeignHolding,
  isForeignHolding,
  updateForeignHoldingValue,
  validateAddForeignHolding,
} from '../../../sections/investments/foreign/logic'
import {
  addInvestment,
} from '../../../sections/investments/fixed-deposit/logic'
import {
  createEmptyStore,
} from '../../../core/storage'
import {
  hasLinkedRecords,
} from '../../../core/links'
import {
  investmentStartDate,
  investmentValue,
  investmentValueAsOf,
} from '../../../sections/investments/valuation'
import {
  netWorth,
  netWorthAsOf,
} from '../../../core/netWorth'
import {
  ValidationError,
} from '../../../shared/errors'
import  { SUPPORTED_CURRENCIES } from '../../../config'
import type {
  AddForeignHoldingPayload,
  ForeignHoldingInvestment,
} from '../../../sections/investments/foreign/types'
import type {
  Investment,
} from '../../../sections/investments/types'
import type {
  Store,
} from '../../../core/types'
import { createEmptyAdvanceTaxCalculator } from '../../tools/logic'
import { createEmptyDiaryState } from '../../diary/logic'

const storeWith = (investments: Investment[] = []): Store => ({
  accounts: [],
  actions: [],
  templates: [],
  investments,
  debts: [],
  tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] },
  tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] },
  diary: createEmptyDiaryState(),
})

const rsuPayload = (
  over: Partial<AddForeignHoldingPayload> = {},
): AddForeignHoldingPayload => ({
  type: 'rsu',
  name: 'Acme RSUs',
  currency: 'USD',
  currentValue: 12_500,
  ...over,
})

const mkForeign = (
  over: Partial<AddForeignHoldingPayload> = {},
): ForeignHoldingInvestment =>
  addForeignHolding(storeWith(), rsuPayload(over)) as ForeignHoldingInvestment

describe('addForeignHolding', () => {
  it('creates an RSU holding valued at the entered amount', () => {
    const inv = mkForeign()
    expect(inv.type).toBe('rsu')
    expect(inv.currency).toBe('USD')
    expect(inv.currentValue).toBe(12_500)
    expect(investmentValue(inv)).toBe(12_500)
    expect(isForeignHolding(inv)).toBe(true)
  })

  it('creates a foreign-investment holding too', () => {
    const inv = addForeignHolding(
      storeWith(),
      rsuPayload({
        type: 'foreign_investment',
        name: 'Vanguard ETF',
        currency: 'GBP',
        currentValue: 8_000,
      }),
    )
    expect(inv.type).toBe('foreign_investment')
    expect(investmentValue(inv)).toBe(8_000)
  })

  it('trims the name', () => {
    const inv = mkForeign({ name: '  Acme RSUs  ' })
    expect(inv.name).toBe('Acme RSUs')
  })

  it('is undated: it has no start date', () => {
    expect(investmentStartDate(mkForeign())).toBe('')
  })
})

describe('validateAddForeignHolding', () => {
  it('accepts a valid holding', () => {
    expect(() =>
      validateAddForeignHolding(storeWith(), rsuPayload()),
    ).not.toThrow()
  })

  it('rejects a missing name', () => {
    expect(() =>
      validateAddForeignHolding(storeWith(), rsuPayload({ name: '  ' })),
    ).toThrow(ValidationError)
  })

  it('rejects an unsupported currency', () => {
    expect(() =>
      validateAddForeignHolding(
        storeWith(),
        rsuPayload({ currency: 'CHF' }),
      ),
    ).toThrow(/Currency must be one of/)
    // Every currency in the supported list is accepted.
    for (const currency of SUPPORTED_CURRENCIES) {
      expect(() =>
        validateAddForeignHolding(storeWith(), rsuPayload({ currency })),
      ).not.toThrow()
    }
  })

  it('rejects a non-positive value', () => {
    expect(() =>
      validateAddForeignHolding(
        storeWith(),
        rsuPayload({ currentValue: 0 }),
      ),
    ).toThrow(/greater than zero/)
  })
})

describe('net-worth impact', () => {
  it('the entered value counts towards net worth as-is', () => {
    const store = storeWith([mkForeign()])
    // No conversion: the amount is summed with the rest of the store.
    expect(netWorth(store)).toBe(12_500)
  })

  it('the value never grows without an explicit edit', () => {
    const store = storeWith([mkForeign()])
    expect(netWorth(store)).toBe(12_500)
    expect(investmentValueAsOf(mkForeign(), '2030-01-01')).toBe(12_500)
  })

  it('counts in historical snapshots (it is undated)', () => {
    const store = storeWith([mkForeign()])
    expect(netWorthAsOf(store, '2000-01-01')).toBe(12_500)
    expect(netWorthAsOf(store, '2030-01-01')).toBe(12_500)
  })
})

describe('updateForeignHoldingValue', () => {
  it('moves net worth by the edited amount', () => {
    const store = storeWith([mkForeign()])
    const inv = store.investments[0] as ForeignHoldingInvestment
    const updated = updateForeignHoldingValue(store, inv.id, 20_000)
    expect(investmentValue(updated[0])).toBe(20_000)
    expect(netWorth({ ...store, investments: updated })).toBe(20_000)
  })

  it('never changes the stored currency', () => {
    const store = storeWith([mkForeign()])
    const inv = store.investments[0] as ForeignHoldingInvestment
    const updated = updateForeignHoldingValue(store, inv.id, 1)
    expect(updated[0].type === 'rsu' && updated[0].currency).toBe('USD')
  })

  it('rejects a negative value', () => {
    const inv = mkForeign()
    expect(() =>
      updateForeignHoldingValue(storeWith([inv]), inv.id, -1),
    ).toThrow(/zero or greater/)
  })

  it('refuses an id that matches no foreign holding', () => {
    const inv = mkForeign()
    expect(() =>
      updateForeignHoldingValue(storeWith([inv]), 'no-such-id', 1000),
    ).toThrow(/does not exist/)
    // An id matching a different investment kind is refused too.
    const fd = addInvestment(storeWith(), {
      type: 'fixed_deposit',
      name: 'FD',
      currency: 'INR',
      principal: 1000,
      fundingAccountId: 'bank-1',
      brokerAccountId: null,
      startDate: '2024-01-15',
      maturityDate: '2029-01-15',
      interestRatePct: null,
      interestPayout: 'on_maturity',
      maturityHandling: 'reinvest_all',
    })
    expect(() =>
      updateForeignHoldingValue(storeWith([fd]), fd.id, 1000),
    ).toThrow(/does not exist/)
  })

  it('leaves other investments untouched', () => {
    const inv = mkForeign()
    const other = { ...inv, id: 'other' }
    const store = storeWith([inv, other])
    const updated = updateForeignHoldingValue(store, inv.id, 999)
    expect(updated[1]).toBe(other) // same identity: untouched
  })
})

describe('hasLinkedRecords', () => {
  it('a foreign holding never blocks deleting an account', () => {
    const store = storeWith([mkForeign()])
    expect(hasLinkedRecords(store, 'any-account-id')).toBe(false)
  })
})

describe('empty store', () => {
  it('starts with no investments', () => {
    expect(createEmptyStore().investments).toEqual([])
  })
})