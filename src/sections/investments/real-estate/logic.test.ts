// Unit tests for the real-estate investment kind.
//
// Model: a real-estate holding counts towards net worth only at its buying
// value. The purchase may optionally draw from a bank account (which leaves
// net worth intact); the value never grows on assumptions — only an explicit
// edit changes it.
import { describe, it, expect } from 'vitest'
import {
  accountBalance,
} from '../../../sections/accounts/logic'
import {
  addRealEstate,
  updateRealEstateValue,
  validateAddRealEstate,
} from '../../../sections/investments/real-estate/logic'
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
import type {
  Account,
} from '../../../sections/accounts/types'
import type {
  AddRealEstatePayload,
  RealEstateInvestment,
} from '../../../sections/investments/real-estate/types'
import type {
  Investment,
} from '../../../sections/investments/types'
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

const storeWith = (accounts: Account[], investments: Investment[] = []): Store => ({
  accounts,
  actions: [],
  templates: [],
  investments,
  debts: [],
  tax: { regime: 'new', slabRatePct: 0, advanceTaxes: [], manualGains: [] },
  tools: { advanceTaxCalc: createEmptyAdvanceTaxCalculator(), goals: [] },
  diary: createEmptyDiaryState(),
})

const propertyPayload = (
  over: Partial<AddRealEstatePayload> = {},
): AddRealEstatePayload => ({
  name: 'Apartment at Whitefield',
  currency: 'INR',
  yieldsIncome: false,
  location: 'Bengaluru',
  purchasePrice: 4_500_000,
  purchaseDate: '2020-06-15',
  fundingAccountId: null,
  notes: '',
  ...over,
})

const mkProperty = (
  over: Partial<AddRealEstatePayload> = {},
): RealEstateInvestment =>
  addRealEstate(storeWith([bank('bank-1', 10_000_000)]), propertyPayload(over))

describe('addRealEstate', () => {
  it('creates a holding valued at its purchase price', () => {
    const inv = mkProperty()
    expect(inv.type).toBe('real_estate')
    expect(inv.currentValue).toBe(inv.purchasePrice)
    expect(investmentValue(inv)).toBe(4_500_000)
    expect(investmentStartDate(inv)).toBe('2020-06-15')
  })

  it('trims name and location', () => {
    const inv = mkProperty({ name: ' Plot ', location: ' Mysuru ' })
    expect(inv.name).toBe('Plot')
    expect(inv.location).toBe('Mysuru')
  })
})

describe('validateAddRealEstate', () => {
  it('accepts a valid property with no funding account', () => {
    expect(() =>
      validateAddRealEstate(storeWith([]), propertyPayload()),
    ).not.toThrow()
  })

  it('rejects a missing name', () => {
    expect(() =>
      validateAddRealEstate(
        storeWith([]),
        propertyPayload({ name: '  ' }),
      ),
    ).toThrow(ValidationError)
  })

  it('rejects a non-positive purchase price', () => {
    expect(() =>
      validateAddRealEstate(
        storeWith([]),
        propertyPayload({ purchasePrice: 0 }),
      ),
    ).toThrow(/greater than zero/)
  })

  it('rejects a missing purchase date', () => {
    expect(() =>
      validateAddRealEstate(
        storeWith([]),
        propertyPayload({ purchaseDate: '' }),
      ),
    ).toThrow(/purchase date/i)
  })

  it('rejects a funding account that does not exist', () => {
    expect(() =>
      validateAddRealEstate(
        storeWith([]),
        propertyPayload({ fundingAccountId: 'nope' }),
      ),
    ).toThrow(/does not exist/)
  })

  it('rejects funding from a non-bank account', () => {
    const card: Account = { ...bank('card-1'), accountType: 'credit_card' }
    expect(() =>
      validateAddRealEstate(
        storeWith([card]),
        propertyPayload({ fundingAccountId: 'card-1' }),
      ),
    ).toThrow(/bank account/)
  })
})

describe('net-worth impact', () => {
  it('a purchase funded from a bank leaves net worth intact', () => {
    const store = storeWith(
      [bank('bank-1', 6_000_000)],
      [mkProperty({ fundingAccountId: 'bank-1' })],
    )
    expect(
      accountBalance(store.accounts[0], store.actions, store.investments),
    ).toBe(6_000_000 - 4_500_000)
    expect(netWorth(store)).toBe(6_000_000)
  })

  it('a purchase with no transaction adds the buying value to net worth', () => {
    const store = storeWith([bank('bank-1', 1000)], [mkProperty()])
    expect(netWorth(store)).toBe(1000 + 4_500_000)
  })

  it('the value never grows without an explicit edit', () => {
    const store = storeWith([bank('bank-1', 1000)], [mkProperty()])
    // Same store, same numbers — time passing changes nothing.
    expect(netWorth(store)).toBe(1000 + 4_500_000)
    expect(investmentValueAsOf(mkProperty(), '2030-01-01')).toBe(4_500_000)
  })
})

describe('updateRealEstateValue', () => {
  it('moves net worth by the edited amount', () => {
    const store = storeWith([bank('bank-1', 1000)], [mkProperty()])
    const inv = store.investments[0] as RealEstateInvestment
    const updated = updateRealEstateValue(store, inv.id, 5_200_000)
    expect(investmentValue(updated[0])).toBe(5_200_000)
    expect(netWorth({ ...store, investments: updated })).toBe(
      1000 + 5_200_000,
    )
  })

  it('rejects a negative value', () => {
    const inv = mkProperty()
    expect(() =>
      updateRealEstateValue(storeWith([], [inv]), inv.id, -1),
    ).toThrow(/zero or greater/)
  })

  it('refuses an id that matches no real-estate holding', () => {
    const inv = mkProperty()
    const unknown = storeWith([], [inv])
    expect(() =>
      updateRealEstateValue(unknown, 'no-such-id', 1000),
    ).toThrow(/does not exist/)
    // An id matching a different investment kind is refused too.
    const fd = addInvestment(storeWith([bank('bank-1')]), {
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
      updateRealEstateValue(storeWith([], [fd]), fd.id, 1000),
    ).toThrow(/does not exist/)
  })

  it('leaves other investments untouched', () => {
    const inv = mkProperty()
    const other = { ...inv, id: 'other' }
    const store = storeWith([], [inv, other])
    const updated = updateRealEstateValue(store, inv.id, 999)
    expect(updated[1]).toBe(other) // same identity: untouched
  })
})

describe('historical snapshots', () => {
  it('counts the property from its purchase date', () => {
    const store = storeWith(
      [bank('bank-1', 5_000_000)],
      [mkProperty({ fundingAccountId: 'bank-1' })],
    )
    // Before the purchase: neither the bank debit nor the property exist.
    expect(netWorthAsOf(store, '2020-06-14')).toBe(5_000_000)
    // On and after the purchase: the move is a wash.
    expect(netWorthAsOf(store, '2020-06-15')).toBe(5_000_000)
    expect(netWorthAsOf(store, '2025-01-01')).toBe(5_000_000)
  })
})

describe('hasLinkedRecords', () => {
  it('blocks deleting the funding account of a property', () => {
    const store = storeWith(
      [bank('bank-1')],
      [mkProperty({ fundingAccountId: 'bank-1' })],
    )
    expect(hasLinkedRecords(store, 'bank-1')).toBe(true)
  })

  it('does not block deleting an unrelated account', () => {
    const store = storeWith(
      [bank('bank-1'), bank('bank-2')],
      [mkProperty({ fundingAccountId: 'bank-1' })],
    )
    expect(hasLinkedRecords(store, 'bank-2')).toBe(false)
  })
})

describe('empty store', () => {
  it('starts with no investments', () => {
    expect(createEmptyStore().investments).toEqual([])
  })
})