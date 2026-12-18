// Unit tests for the PPF / SSY investment types.
//
// Model: a PPF or SSY scheme is an asset like an FD — its principal is
// deducted from the funding bank account and its value is added to net worth,
// so the funding move leaves net worth unchanged. Its maturity date is
// derived from the scheme's lock-in (15 years for PPF, 21 for SSY).
import { describe, it, expect } from 'vitest'
import {
  accountBalance,
  accountBalanceAsOf,
} from '../../../sections/accounts/logic'
import {
  addLockInInvestment,
  updateLockInInvestment,
  validateAddLockInInvestment,
} from '../../../sections/investments/lock-in/logic'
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
import  { LOCK_IN_YEARS } from '../../../config'
import type {
  Account,
} from '../../../sections/accounts/types'
import type {
  AddLockInInvestmentPayload,
  PpfInvestment,
  SsyInvestment,
} from '../../../sections/investments/lock-in/types'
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

const lockInPayload = (
  over: Partial<AddLockInInvestmentPayload> = {},
): AddLockInInvestmentPayload => ({
  type: 'ppf',
  name: 'My PPF',
  currency: 'INR',
  principal: 1500,
  fundingAccountId: 'bank-1',
  startDate: '2024-01-15',
  interestRatePct: 7.1,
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

describe('addLockInInvestment', () => {
  it('constructs a PPF with a 15-year lock-in', () => {
    const inv = addLockInInvestment(
      createEmptyStore(),
      lockInPayload(),
    ) as PpfInvestment
    expect(inv.type).toBe('ppf')
    expect(inv.name).toBe('My PPF')
    expect(inv.principal).toBe(1500)
    expect(inv.fundingAccountId).toBe('bank-1')
    expect(inv.startDate).toBe('2024-01-15')
    expect(inv.maturityDate).toBe('2039-01-15')
    expect(inv.interestRatePct).toBe(7.1)
  })

  it('constructs an SSY with a 21-year lock-in', () => {
    const inv = addLockInInvestment(
      createEmptyStore(),
      lockInPayload({ type: 'ssy', name: 'Daughter SSY' }),
    ) as SsyInvestment
    expect(inv.type).toBe('ssy')
    expect(inv.name).toBe('Daughter SSY')
    expect(inv.maturityDate).toBe('2045-01-15')
  })

  it('derives maturity from the scheme lock-in constants', () => {
    const ppf = addLockInInvestment(
      createEmptyStore(),
      lockInPayload({ type: 'ppf', startDate: '2020-06-01' }),
    )
    const ssy = addLockInInvestment(
      createEmptyStore(),
      lockInPayload({ type: 'ssy', startDate: '2020-06-01' }),
    )
    expect(ppf.maturityDate).toBe(`${2020 + LOCK_IN_YEARS.ppf}-06-01`)
    expect(ssy.maturityDate).toBe(`${2020 + LOCK_IN_YEARS.ssy}-06-01`)
  })

  it('clamps Feb 29 starts to Feb 28 at maturity', () => {
    const ppf = addLockInInvestment(
      createEmptyStore(),
      lockInPayload({ type: 'ppf', startDate: '2020-02-29' }),
    )
    // 2035 is not a leap year.
    expect(ppf.maturityDate).toBe('2035-02-28')
    // A leap start whose target year is also a leap year keeps Feb 29.
    const ssy = addLockInInvestment(
      createEmptyStore(),
      lockInPayload({ type: 'ssy', startDate: '2004-02-29' }),
    )
    // 2004 + 21 = 2025, not a leap year: clamps.
    expect(ssy.maturityDate).toBe('2025-02-28')
    // 2000-02-29 + 15 = 2015 clamps; 2003-02-28 + 15 stays Feb 28.
    expect(
      addLockInInvestment(
        createEmptyStore(),
        lockInPayload({ type: 'ppf', startDate: '2000-02-29' }),
      ).maturityDate,
    ).toBe('2015-02-28')
  })

  it('trims the name and allows a null interest rate', () => {
    const inv = addLockInInvestment(
      createEmptyStore(),
      lockInPayload({ name: '  Padded  ', interestRatePct: null }),
    )
    expect(inv.name).toBe('Padded')
    expect(inv.interestRatePct).toBeNull()
  })
})

describe('validateAddLockInInvestment', () => {
  const store = storeWith([bank('bank-1'), bank('bank-2'), card('card-1')])

  it('accepts a valid PPF payload', () => {
    expect(() => validateAddLockInInvestment(store, lockInPayload())).not.toThrow()
  })

  it('accepts a valid SSY payload', () => {
    expect(() =>
      validateAddLockInInvestment(store, lockInPayload({ type: 'ssy' })),
    ).not.toThrow()
  })

  it('rejects a missing name', () => {
    expect(() =>
      validateAddLockInInvestment(store, lockInPayload({ name: '  ' })),
    ).toThrow(ValidationError)
  })

  it('rejects a non-positive principal', () => {
    expect(() =>
      validateAddLockInInvestment(store, lockInPayload({ principal: 0 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddLockInInvestment(store, lockInPayload({ principal: -100 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddLockInInvestment(store, lockInPayload({ principal: NaN })),
    ).toThrow(ValidationError)
  })

  it('rejects a missing funding account', () => {
    expect(() =>
      validateAddLockInInvestment(store, lockInPayload({ fundingAccountId: 'nope' })),
    ).toThrow(ValidationError)
  })

  it('rejects funding from a credit card', () => {
    expect(() =>
      validateAddLockInInvestment(store, lockInPayload({ fundingAccountId: 'card-1' })),
    ).toThrow(/bank account/)
  })

  it('rejects a missing start date', () => {
    expect(() =>
      validateAddLockInInvestment(store, lockInPayload({ startDate: '' })),
    ).toThrow(ValidationError)
  })

  it('rejects malformed or impossible start dates', () => {
    for (const startDate of [
      'not-a-date',
      '2024-1-15', // not zero-padded
      '24-01-15',
      '2024-13-01', // month out of range
      '2024-00-15',
      '2024-02-30', // February never has 30 days
      '2023-02-29', // not a leap year
      '2024-04-31', // April has 30 days
      '2024-01-00',
    ]) {
      expect(
        () => validateAddLockInInvestment(store, lockInPayload({ startDate })),
        `expected ${startDate} to be rejected`,
      ).toThrow(/valid date/)
    }
  })

  it('accepts real calendar dates including leap days', () => {
    expect(() =>
      validateAddLockInInvestment(store, lockInPayload({ startDate: '2024-02-29' })),
    ).not.toThrow()
    expect(() =>
      validateAddLockInInvestment(store, lockInPayload({ startDate: '2024-12-31' })),
    ).not.toThrow()
  })

  it('requires an interest rate and rejects a negative one', () => {
    expect(() =>
      validateAddLockInInvestment(store, lockInPayload({ interestRatePct: -1 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddLockInInvestment(store, lockInPayload({ interestRatePct: null })),
    ).toThrow(ValidationError)
  })
})

describe('lock-in balances and net worth', () => {
  const accounts = [bank('bank-1', 30_000)]
  const inv = addLockInInvestment(
    createEmptyStore(),
    lockInPayload({ fundingAccountId: 'bank-1' }),
  )
  const investments = [inv]

  it('the principal is deducted from the funding bank account', () => {
    expect(accountBalance(accounts[0], [], investments)).toBe(28_500)
  })

  it('funding a PPF leaves net worth unchanged', () => {
    expect(netWorth({ accounts, actions: [], investments, debts: [] })).toBe(30_000)
  })

  it('a PPF funded after the cutoff is ignored by the snapshot', () => {
    expect(accountBalanceAsOf(accounts[0], [], '2024-01-14', investments)).toBe(30_000)
    expect(accountBalanceAsOf(accounts[0], [], '2024-01-15', investments)).toBe(28_500)
    expect(netWorthAsOf({ accounts, actions: [], investments, debts: [] }, '2024-01-14')).toBe(30_000)
    expect(netWorthAsOf({ accounts, actions: [], investments, debts: [] }, '2024-01-15')).toBe(30_000)
  })

  it('an SSY stacks with other investments from the same account', () => {
    const ssy = addLockInInvestment(
      createEmptyStore(),
      lockInPayload({ type: 'ssy', fundingAccountId: 'bank-1', principal: 500 }),
    )
    expect(accountBalance(accounts[0], [], [inv, ssy])).toBe(28_000)
    expect(netWorth({ accounts, actions: [], investments: [inv, ssy], debts: [] })).toBe(30_000)
  })

  it('lock-ins funded from other accounts do not affect this one', () => {
    const withTwo = [bank('bank-1', 30_000), bank('bank-2', 5_000)]
    const other = addLockInInvestment(
      createEmptyStore(),
      lockInPayload({ fundingAccountId: 'bank-2' }),
    )
    expect(accountBalance(withTwo[0], [], [other])).toBe(30_000)
    expect(accountBalance(withTwo[1], [], [other])).toBe(3_500)
  })
})

describe('lock-in removal and undo', () => {
  it('removeInvestment drops it and restoreInvestment re-adds it', () => {
    const inv = addLockInInvestment(createEmptyStore(), lockInPayload())
    const withInv: Store = { ...storeWith([bank('bank-1')]), investments: [inv] }
    expect(removeInvestment(withInv, inv.id)).toHaveLength(0)
    const removedFrom: Store = { ...withInv, investments: [] }
    expect(restoreInvestment(removedFrom, inv)).toEqual([inv])
  })

  it('a funding bank account is linked and blocks deletion', () => {
    const inv = addLockInInvestment(createEmptyStore(), lockInPayload())
    const withInv: Store = { ...storeWith([bank('bank-1')]), investments: [inv] }
    expect(hasLinkedRecords(withInv, 'bank-1')).toBe(true)
    expect(hasLinkedRecords(withInv, 'bank-2')).toBe(false)
  })
})
describe('updateLockInInvestment', () => {
  const store = storeWith([bank('bank-1'), bank('bank-2')])

  it('replaces the editable fields and re-derives the maturity date', () => {
    const inv = addLockInInvestment(store, lockInPayload({ type: 'ppf' }))
    const withInv: Store = { ...store, investments: [inv] }
    const updated = updateLockInInvestment(withInv, inv.id, {
      ...lockInPayload({
        name: '  Renamed  ',
        principal: 30_000,
        fundingAccountId: 'bank-2',
        startDate: '2021-06-01',
        interestRatePct: 7.1,
      }),
    })
    const after = updated.find((i) => i.id === inv.id) as PpfInvestment
    expect(after).toMatchObject({
      id: inv.id,
      type: 'ppf',
      currency: 'INR',
      name: 'Renamed',
      principal: 30_000,
      fundingAccountId: 'bank-2',
      startDate: '2021-06-01',
      interestRatePct: 7.1,
      // Derived: start + the scheme's lock-in.
      maturityDate: `${2021 + LOCK_IN_YEARS.ppf}-06-01`,
    })
  })

  it('refuses when the investment does not exist', () => {
    expect(() =>
      updateLockInInvestment(store, 'nope', lockInPayload()),
    ).toThrow(ValidationError)
  })

  it('refuses when the investment is not a lock-in scheme', () => {
    const epf = {
      id: 'epf-1',
      type: 'epf',
      name: 'EPF',
      currency: 'INR',
      principal: 1000,
      fundingAccountId: 'bank-1',
      startDate: '2020-01-01',
      interestRatePct: 8,
    } as const
    const withEpf: Store = { ...store, investments: [epf as never] }
    expect(() =>
      updateLockInInvestment(withEpf, 'epf-1', lockInPayload()),
    ).toThrow(ValidationError)
  })
})
