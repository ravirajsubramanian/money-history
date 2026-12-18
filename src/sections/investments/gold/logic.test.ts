// Unit tests for the physical-gold investment kind.
//
// Model: a gold holding is a collection of items (coins / jewellery), each
// with a weight in grams and a purity in karats. Value is weight × the rate
// constant for the karat; sold items are worth nothing and their proceeds
// pay into a bank account. Purchase attributes are reference-only.
import { describe, it, expect } from 'vitest'
import {
  accountBalance,
  accountBalanceAsOf,
} from '../../../sections/accounts/logic'
import {
  addGold,
  addGoldItem,
  goldHoldingValue,
  goldItemValue,
  removeGoldItem,
  restoreGoldItem,
  sellGoldItem,
  updateGoldItem,
  validateAddGold,
  validateAddGoldItem,
} from '../../../sections/investments/gold/logic'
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
import  { GOLD_RATES_PER_GRAM } from '../../../config'
import type {
  Account,
} from '../../../sections/accounts/types'
import type {
  AddGoldItemPayload,
  GoldInvestment,
  GoldItem,
} from '../../../sections/investments/gold/types'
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

const itemPayload = (
  over: Partial<AddGoldItemPayload> = {},
): AddGoldItemPayload => ({
  name: 'Bridal necklace',
  form: 'jewellery',
  karat: 22,
  weightGrams: 20,
  purchaseDate: '2023-05-01',
  purchasePrice: 1_20_000,
  notes: 'SVR Jewellers',
  ...over,
})

// A holding with one 22K item of 20 g.
const withItem = (over: Partial<AddGoldItemPayload> = {}): GoldInvestment => {
  const store = storeWith([bank('bank-1')])
  const gold = addGold(store, { name: 'Family Gold', currency: 'INR' })
  const item = addGoldItem({ ...store, investments: [gold] }, gold.id, itemPayload(over))
  return { ...gold, items: [item] }
}

// A gold holding that already lives in the returned store, so item-level
// helpers (which look the holding up in the store) can find it.
const holdingIn = (
  store: Store,
  name = 'G',
): { store: Store; gold: GoldInvestment } => {
  const gold = addGold(store, { name, currency: 'INR' })
  return {
    store: { ...store, investments: [...store.investments, gold] },
    gold,
  }
}

describe('addGold and validateAddGold', () => {
  it('constructs an empty gold holding', () => {
    const gold = addGold(storeWith([]), {
      name: '  Family Gold  ',
      currency: 'INR',
    })
    expect(gold.type).toBe('gold')
    expect(gold.name).toBe('Family Gold')
    expect(gold.items).toEqual([])
    expect(investmentValue(gold)).toBe(0)
  })

  it('rejects a missing name', () => {
    expect(() => validateAddGold(storeWith([]), { name: '  ', currency: 'INR' })).toThrow(
      ValidationError,
    )
  })
})

describe('addGoldItem and validateAddGoldItem', () => {
  it('constructs an unsold item from the payload', () => {
    const store = storeWith([])
    const gold = addGold(store, { name: 'Family Gold', currency: 'INR' })
    const item = addGoldItem({ ...store, investments: [gold] }, gold.id, itemPayload())
    expect(item.name).toBe('Bridal necklace')
    expect(item.form).toBe('jewellery')
    expect(item.karat).toBe(22)
    expect(item.weightGrams).toBe(20)
    expect(item.purchaseDate).toBe('2023-05-01')
    expect(item.purchasePrice).toBe(1_20_000)
    expect(item.notes).toBe('SVR Jewellers')
    expect(item.sold).toBeNull()
  })

  it('accepts an item with unknown purchase attributes', () => {
    const store = storeWith([])
    const gold = addGold(store, { name: 'G', currency: 'INR' })
    const item = addGoldItem({ ...store, investments: [gold] }, gold.id, itemPayload({
      purchaseDate: '',
      purchasePrice: null,
    }))
    expect(item.purchaseDate).toBe('')
    expect(item.purchasePrice).toBeNull()
  })

  it('accepts a blank item identity, rejects non-positive weight or negative price', () => {
    const store = storeWith([])
    // The item identity is optional: a blank name is stored as ''.
    expect(() =>
      validateAddGoldItem(store, itemPayload({ name: ' ' })),
    ).not.toThrow()
    expect(() =>
      validateAddGoldItem(store, itemPayload({ weightGrams: 0 })),
    ).toThrow(/greater than zero/)
    expect(() =>
      validateAddGoldItem(store, itemPayload({ weightGrams: -5 })),
    ).toThrow(ValidationError)
    expect(() =>
      validateAddGoldItem(store, itemPayload({ purchasePrice: -1 })),
    ).toThrow(/zero or greater/)
    // Zero price is allowed (e.g. an item with no receipt).
    expect(() =>
      validateAddGoldItem(store, itemPayload({ purchasePrice: 0 })),
    ).not.toThrow()
  })

  it('rejects a karat outside the rate table', () => {
    // A hand-edited save could carry an unsupported karat.
    const store = storeWith([])
    expect(() =>
      validateAddGoldItem(
        store,
        itemPayload({ karat: 21 as GoldItem['karat'] }),
      ),
    ).toThrow(/Karat/)
  })

  it('stores the colour and the optional reference details', () => {
    const store = storeWith([])
    const gold = addGold(store, { name: 'G', currency: 'INR' })
    const item = addGoldItem(
      { ...store, investments: [gold] },
      gold.id,
      itemPayload({
        color: 'rose',
        broker: 'MVJ Jewellers',
        storage: 'home locker',
        photos: 'https://example.com/a.jpg',
      }),
    )
    expect(item.color).toBe('rose')
    expect(item.broker).toBe('MVJ Jewellers')
    expect(item.storage).toBe('home locker')
    expect(item.photos).toBe('https://example.com/a.jpg')
  })

  it('defaults the reference details when the payload omits them', () => {
    // Saves that predate the fields stay valid: colour and details are
    // optional at the logic level (the form requires the colour).
    const store = storeWith([])
    const gold = addGold(store, { name: 'G', currency: 'INR' })
    const item = addGoldItem({ ...store, investments: [gold] }, gold.id, {
      name: '',
      form: 'coin',
      karat: 24,
      weightGrams: 8,
      purchaseDate: '',
      purchasePrice: null,
      notes: '',
    })
    expect(item.name).toBe('')
    expect(item.color).toBeNull()
    expect(item.broker).toBe('')
    expect(item.storage).toBe('')
    expect(item.photos).toBe('')
  })

  it('rejects an unknown gold colour', () => {
    const store = storeWith([])
    expect(() =>
      validateAddGoldItem(
        store,
        itemPayload({ color: 'green' as GoldItem['color'] }),
      ),
    ).toThrow(/colour/)
  })

  it('throws for a missing or non-gold investment', () => {
    const store = storeWith([])
    expect(() => addGoldItem(store, 'nope', itemPayload())).toThrow(
      ValidationError,
    )
    const fd = addInvestment(store, {
      type: 'fixed_deposit',
      name: 'FD',
      currency: 'INR',
      principal: 5_000,
      fundingAccountId: '',
      brokerAccountId: null,
      startDate: '2024-01-01',
      maturityDate: '2029-01-01',
      interestRatePct: null,
      interestPayout: 'on_maturity',
      maturityHandling: 'reinvest_all',
    })
    expect(() => addGoldItem(store, fd.id, itemPayload())).toThrow(
      /does not exist/,
    )
  })
})

describe('gold value', () => {
  it('values an item at weight × the rate for its karat', () => {
    const gold = withItem()
    const item = gold.items[0]
    expect(goldItemValue(item)).toBe(20 * GOLD_RATES_PER_GRAM[22])
    expect(goldHoldingValue(gold)).toBe(20 * GOLD_RATES_PER_GRAM[22])
    expect(investmentValue(gold)).toBe(20 * GOLD_RATES_PER_GRAM[22])
  })

  it('sums every unsold item and excludes sold ones', () => {
    const { store: s2, gold } = holdingIn(storeWith([]))
    const coin = addGoldItem(s2, gold.id, itemPayload({ name: 'Coin', karat: 24, weightGrams: 10 }))
    const necklace = addGoldItem(s2, gold.id, itemPayload({ name: 'Necklace', karat: 22, weightGrams: 20 }))
    const sold: GoldInvestment = {
      ...gold,
      items: [
        { ...coin, sold: { date: '2025-01-01', accountId: 'bank-1', amount: 1 } },
        necklace,
      ],
    }
    expect(goldHoldingValue(sold)).toBe(20 * GOLD_RATES_PER_GRAM[22])
    expect(investmentValue(sold)).toBe(20 * GOLD_RATES_PER_GRAM[22])
  })

  it('investmentValueAsOf counts only items purchased by the cutoff and not sold by it', () => {
    const { store: s2, gold } = holdingIn(storeWith([]))
    const old = addGoldItem(s2, gold.id, itemPayload({ name: 'Old', weightGrams: 10 }))
    const recent = addGoldItem(s2, gold.id, itemPayload({ name: 'Recent', weightGrams: 5, purchaseDate: '2024-06-01' }))
    const sold = addGoldItem(s2, gold.id, itemPayload({ name: 'Sold', weightGrams: 8 }))
    const withSales: GoldInvestment = {
      ...gold,
      items: [
        old,
        recent,
        { ...sold, sold: { date: '2024-09-01', accountId: 'bank-1', amount: 100 } },
      ],
    }
    const gram22 = GOLD_RATES_PER_GRAM[22]
    // 'Sold' was bought 2023-05-01 and sold 2024-09-01; 'Recent' on
    // 2024-06-01; 'Old' (10 g) throughout.
    expect(investmentValueAsOf(withSales, '2023-01-01')).toBe(0)
    expect(investmentValueAsOf(withSales, '2023-04-30')).toBe(0)
    expect(investmentValueAsOf(withSales, '2024-05-31')).toBe(18 * gram22)
    expect(investmentValueAsOf(withSales, '2024-06-01')).toBe(23 * gram22)
    expect(investmentValueAsOf(withSales, '2024-08-31')).toBe(23 * gram22)
    expect(investmentValueAsOf(withSales, '2024-09-01')).toBe(15 * gram22)
    expect(investmentValue(withSales)).toBe(15 * gram22)
  })
})

describe('gold investment start date', () => {
  it('starts at the earliest known purchase date', () => {
    const { store: s2, gold } = holdingIn(storeWith([]))
    expect(investmentStartDate(gold)).toBe('')
    const gold2: GoldInvestment = {
      ...gold,
      items: [
        addGoldItem(s2, gold.id, itemPayload({ purchaseDate: '2023-05-01' })),
        addGoldItem(s2, gold.id, itemPayload({ purchaseDate: '2022-01-10' })),
        addGoldItem(s2, gold.id, itemPayload({ purchaseDate: '' })),
      ],
    }
    expect(investmentStartDate(gold2)).toBe('2022-01-10')
  })
})

describe('gold flows through accounts', () => {
  it('selling an item pays its proceeds into the bank account', () => {
    const base = storeWith([bank('bank-1', 30_000)])
    const { store: s2, gold } = holdingIn(base)
    const item = addGoldItem(s2, gold.id, itemPayload())
    const sold: GoldInvestment = {
      ...gold,
      items: [
        { ...item, sold: { date: '2025-01-01', accountId: 'bank-1', amount: 1_00_000 } },
      ],
    }
    expect(accountBalance(base.accounts[0], [], [sold])).toBe(30_000 + 1_00_000)
    expect(netWorth({ accounts: base.accounts, actions: [], investments: [sold], debts: [] })).toBe(
      30_000 + 1_00_000,
    )
  })

  it('creating a holding or an item moves no cash', () => {
    const store = storeWith([bank('bank-1', 30_000)])
    const gold = withItem()
    const withGold: Store = { ...store, investments: [gold] }
    expect(accountBalance(store.accounts[0], [], [gold])).toBe(30_000)
    expect(netWorth({ ...withGold })).toBe(30_000 + 20 * GOLD_RATES_PER_GRAM[22])
  })
})

describe('gold snapshots (netWorthAsOf)', () => {
  it('counts the holding from its earliest purchase and drops sold items', () => {
    const accounts = [bank('bank-1', 30_000)]
    const gold = withItem({ purchaseDate: '2023-05-01' })
    const snapshot = { accounts, actions: [], investments: [gold], debts: [] }
    expect(netWorthAsOf(snapshot, '2023-04-30')).toBe(30_000)
    expect(netWorthAsOf(snapshot, '2023-05-01')).toBe(
      30_000 + 20 * GOLD_RATES_PER_GRAM[22],
    )

    const sold: GoldInvestment = {
      ...gold,
      items: [
        { ...gold.items[0], sold: { date: '2024-01-15', accountId: 'bank-1', amount: 1_40_000 } },
      ],
    }
    const snap = { ...snapshot, investments: [sold] }
    expect(netWorthAsOf(snap, '2024-01-14')).toBe(
      30_000 + 20 * GOLD_RATES_PER_GRAM[22],
    )
    expect(netWorthAsOf(snap, '2024-01-15')).toBe(30_000 + 1_40_000)
    expect(accountBalanceAsOf(accounts[0], [], '2024-01-14', [sold])).toBe(30_000)
    expect(accountBalanceAsOf(accounts[0], [], '2024-01-15', [sold])).toBe(
      30_000 + 1_40_000,
    )
  })

  it('keeps undated items counted at earlier cutoffs alongside dated ones', () => {
    const accounts = [bank('bank-1', 30_000)]
    const dated = withItem({ purchaseDate: '2023-05-01' })
    const undated = withItem({ purchaseDate: '' })
    const mixed: GoldInvestment = {
      ...dated,
      items: [...dated.items, ...undated.items],
    }
    const snapshot = { accounts, actions: [], investments: [mixed], debts: [] }
    // Before the dated purchase the holding still counts, but only via the
    // undated item (weight × rate) — the dated one is filtered per item.
    expect(netWorthAsOf(snapshot, '2023-01-01')).toBe(
      30_000 + 20 * GOLD_RATES_PER_GRAM[22],
    )
    expect(netWorthAsOf(snapshot, '2023-05-01')).toBe(
      30_000 + 40 * GOLD_RATES_PER_GRAM[22],
    )
  })
})

describe('updateGoldItem', () => {
  it('replaces the editable fields but keeps identity and the sale record', () => {
    const { store: s1, gold } = holdingIn(storeWith([]))
    const item = addGoldItem(s1, gold.id, itemPayload())
    const sold: GoldInvestment = {
      ...gold,
      items: [{ ...item, sold: { date: '2025-01-01', accountId: 'bank-1', amount: 1 } }],
    }
    const store2: Store = { ...s1, investments: [sold] }
    const updated = updateGoldItem(store2, gold.id, item.id, itemPayload({
      name: 'Renamed',
      weightGrams: 25,
      karat: 24,
    }))
    expect(updated.id).toBe(item.id)
    expect(updated.name).toBe('Renamed')
    expect(updated.weightGrams).toBe(25)
    expect(updated.karat).toBe(24)
    expect(updated.sold).toEqual({ date: '2025-01-01', accountId: 'bank-1', amount: 1 })
  })

  it('rejects a purchase date after the sale date on a sold item', () => {
    const { store: s1, gold } = holdingIn(storeWith([]))
    const item = addGoldItem(s1, gold.id, itemPayload({ purchaseDate: '2023-05-01' }))
    const sold: GoldInvestment = {
      ...gold,
      items: [{ ...item, sold: { date: '2024-01-01', accountId: 'bank-1', amount: 1 } }],
    }
    const store2: Store = { ...s1, investments: [sold] }
    expect(() =>
      updateGoldItem(store2, gold.id, item.id, itemPayload({ purchaseDate: '2024-06-01' })),
    ).toThrow(/after the sale date/)
    // A purchase date on or before the sale, and an undated purchase, stay
    // available; so do other edits.
    expect(() =>
      updateGoldItem(store2, gold.id, item.id, itemPayload({ purchaseDate: '2024-01-01' })),
    ).not.toThrow()
    expect(() =>
      updateGoldItem(store2, gold.id, item.id, itemPayload({ purchaseDate: '', name: 'Renamed' })),
    ).not.toThrow()
    expect(() =>
      updateGoldItem(store2, gold.id, item.id, itemPayload({ name: 'Renamed' })),
    ).not.toThrow()
  })

  it('throws for a missing item or holding, and rejects invalid edits', () => {
    const store = storeWith([])
    const gold = withItem()
    const store2: Store = { ...store, investments: [gold] }
    expect(() => updateGoldItem(store2, gold.id, 'nope', itemPayload())).toThrow(
      ValidationError,
    )
    expect(() => updateGoldItem(store2, 'nope', gold.items[0].id, itemPayload())).toThrow(
      /does not exist/,
    )
    expect(() =>
      updateGoldItem(store2, gold.id, gold.items[0].id, itemPayload({ weightGrams: 0 })),
    ).toThrow(/greater than zero/)
  })
})

describe('sellGoldItem', () => {
  const setup = () => {
    const store = storeWith([bank('bank-1'), card('card-1')])
    const gold = withItem()
    const store2: Store = { ...store, investments: [gold] }
    return { store: store2, gold }
  }

  it('records the sale with the entered amount and account', () => {
    const { store, gold } = setup()
    const sale = sellGoldItem(store, gold.id, gold.items[0].id, {
      date: '2025-03-01',
      accountId: 'bank-1',
      amount: 1_50_000,
    })
    expect(sale).toEqual({ date: '2025-03-01', accountId: 'bank-1', amount: 1_50_000 })
  })

  it('rejects a missing date, non-positive amount or unknown account', () => {
    const { store, gold } = setup()
    const id = gold.items[0].id
    expect(() =>
      sellGoldItem(store, gold.id, id, { date: '', accountId: 'bank-1', amount: 100 }),
    ).toThrow(/date is required/)
    expect(() =>
      sellGoldItem(store, gold.id, id, { date: '2025-03-01', accountId: 'bank-1', amount: 0 }),
    ).toThrow(/greater than zero/)
    expect(() =>
      sellGoldItem(store, gold.id, id, { date: '2025-03-01', accountId: 'nope', amount: 100 }),
    ).toThrow(/does not exist/)
    expect(() =>
      sellGoldItem(store, gold.id, id, { date: '2025-03-01', accountId: 'card-1', amount: 100 }),
    ).toThrow(/bank account/)
  })

  it('rejects selling an already-sold or missing item', () => {
    const { store, gold } = setup()
    const sold: GoldInvestment = {
      ...gold,
      items: [
        { ...gold.items[0], sold: { date: '2025-01-01', accountId: 'bank-1', amount: 1 } },
      ],
    }
    const store2: Store = { ...store, investments: [sold] }
    expect(() =>
      sellGoldItem(store2, gold.id, gold.items[0].id, {
        date: '2025-03-01',
        accountId: 'bank-1',
        amount: 100,
      }),
    ).toThrow(/already sold/)
    expect(() =>
      sellGoldItem(store2, gold.id, 'nope', {
        date: '2025-03-01',
        accountId: 'bank-1',
        amount: 100,
      }),
    ).toThrow(ValidationError)
  })

  it('rejects a sale dated before the purchase', () => {
    const { store, gold } = setup()
    expect(() =>
      sellGoldItem(store, gold.id, gold.items[0].id, {
        date: '2023-04-30',
        accountId: 'bank-1',
        amount: 100,
      }),
    ).toThrow(/before the purchase/)
    // An item with no known purchase date can be sold on any date.
    const unknown = withItem({ purchaseDate: '' })
    const store3: Store = { ...storeWith([bank('bank-1')]), investments: [unknown] }
    expect(() =>
      sellGoldItem(store3, unknown.id, unknown.items[0].id, {
        date: '2020-01-01',
        accountId: 'bank-1',
        amount: 100,
      }),
    ).not.toThrow()
  })
})

describe('removeGoldItem and undo', () => {
  it('drops the item and restore re-inserts it at its slot', () => {
    const { store: s1, gold } = holdingIn(storeWith([]))
    const first = addGoldItem(s1, gold.id, itemPayload({ name: 'A' }))
    const second = addGoldItem(s1, gold.id, itemPayload({ name: 'B' }))
    const withItems: Store = { ...s1, investments: [{ ...gold, items: [first, second] }] }

    const removed = removeGoldItem(withItems, gold.id, first.id) as GoldInvestment[]
    expect(removed[0].items).toHaveLength(1)
    expect(removed[0].items[0].id).toBe(second.id)

    const restored = restoreGoldItem(
      { ...withItems, investments: removed },
      gold.id,
      first,
      0,
    ) as GoldInvestment[]
    expect(restored[0].items).toHaveLength(2)
    expect(restored[0].items[0]).toEqual(first)
  })

  it('falls back to the end when the saved slot is out of range', () => {
    const { store: s1, gold } = holdingIn(storeWith([]))
    const store2: Store = { ...s1, investments: [{ ...gold, items: [] }] }
    const restored = restoreGoldItem(store2, gold.id, addGoldItem(s1, gold.id, itemPayload()), 99) as GoldInvestment[]
    expect(restored[0].items).toHaveLength(1)
  })

  it('leaves other investments untouched', () => {
    const store = storeWith([])
    const gold = addGold(store, { name: 'G', currency: 'INR' })
    const other = addInvestment(store, {
      type: 'fixed_deposit',
      name: 'FD',
      currency: 'INR',
      principal: 100,
      fundingAccountId: '',
      brokerAccountId: null,
      startDate: '2024-01-01',
      maturityDate: '2029-01-01',
      interestRatePct: null,
      interestPayout: 'on_maturity',
      maturityHandling: 'reinvest_all',
    })
    const both: Store = { ...store, investments: [{ ...gold, items: [] }, other] }
    const after = removeGoldItem(both, gold.id, 'anything')
    expect(after[1]).toEqual(other)
  })
})

describe('hasLinkedRecords with gold', () => {
  it('blocks deleting the bank account that received sale proceeds', () => {
    const store = storeWith([bank('bank-1')])
    const gold = withItem()
    const sold: GoldInvestment = {
      ...gold,
      items: [
        { ...gold.items[0], sold: { date: '2025-01-01', accountId: 'bank-1', amount: 1 } },
      ],
    }
    const withGold: Store = { ...store, investments: [sold] }
    expect(hasLinkedRecords(withGold, 'bank-1')).toBe(true)
    expect(hasLinkedRecords(withGold, 'card-1')).toBe(false)
  })
})

describe('persistence tolerance', () => {
  it('a store loaded from an older save without gold still works', () => {
    const legacy: Store = {
      ...createEmptyStore(),
      investments: [
        addInvestment(createEmptyStore(), {
          type: 'fixed_deposit',
          name: 'Old FD',
          currency: 'INR',
          principal: 5_000,
          fundingAccountId: '',
          brokerAccountId: null,
          startDate: '2020-01-01',
          maturityDate: '2025-01-01',
          interestRatePct: 7,
          interestPayout: 'on_maturity',
          maturityHandling: 'reinvest_all',
        }),
      ],
    }
    expect(netWorth({ accounts: [], actions: [], investments: legacy.investments, debts: [] })).toBe(5_000)
    // Gold can be added on top of the legacy save.
    const gold = addGold(legacy, { name: 'G', currency: 'INR' })
    expect(gold.type).toBe('gold')
  })
})
describe('gold currency coherence', () => {
  it('rejects a sale into an account in another currency', () => {
    const base = storeWith([bank('bank-1')])
    const { store: s1, gold } = holdingIn(base)
    const usd: Account = { ...bank('usd-1'), currency: 'USD' }
    const withUsd: Store = { ...s1, accounts: [...s1.accounts, usd] }
    const item = addGoldItem(withUsd, gold.id, itemPayload())
    const withItem: Store = {
      ...withUsd,
      investments: [{ ...gold, items: [item] }],
    }
    expect(() =>
      sellGoldItem(withItem, gold.id, item.id, {
        date: '2025-03-01',
        accountId: 'usd-1',
        amount: 100,
      }),
    ).toThrow(/currency/)
    // A same-currency account is accepted.
    expect(() =>
      sellGoldItem(withItem, gold.id, item.id, {
        date: '2025-03-01',
        accountId: 'bank-1',
        amount: 100,
      }),
    ).not.toThrow()
  })
})
