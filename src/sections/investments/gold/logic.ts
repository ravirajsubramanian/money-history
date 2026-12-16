// Physical-gold section: pure logic for gold holdings and their items.
import type {
  AddGoldItemPayload,
  AddGoldPayload,
  GoldColor,
  GoldInvestment,
  GoldItem,
  GoldSale,
  SellGoldItemPayload,
} from './types'
import type { Investment } from '../types'
import type { Store } from '../../../core/types'
import { newId } from '../../../shared/ids'
import { ValidationError } from '../../../shared/errors'
import { GOLD_RATES_PER_GRAM } from '../../../config'

// The gold colours the item form offers; the rate table is keyed by karat,
// so colour never changes the value — it is reference information.
export const GOLD_COLORS: readonly GoldColor[] = [
  'yellow',
  'white',
  'rose',
  'other',
]

// Value of one item: weight × the current rate for its karat. A sold item
// is worth nothing — its cash moved into a bank account instead.
export const goldItemValue = (item: GoldItem): number =>
  item.sold ? 0 : item.weightGrams * GOLD_RATES_PER_GRAM[item.karat]

// Total value of the unsold items in a gold holding.
export const goldHoldingValue = (inv: GoldInvestment): number =>
  inv.items.reduce((sum, it) => sum + goldItemValue(it), 0)

export const validateAddGold = (
  _store: Store,
  payload: AddGoldPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Gold name is required.')
  }
}

// Creates an empty gold holding; items are added one at a time with
// addGoldItem.
export const addGold = (
  _store: Store,
  payload: AddGoldPayload,
): GoldInvestment => ({
  id: newId(),
  type: 'gold',
  name: payload.name.trim(),
  currency: payload.currency,
  items: [],
})

const goldFor = (store: Store, investmentId: string): GoldInvestment => {
  const inv = store.investments.find((i) => i.id === investmentId)
  if (!inv || inv.type !== 'gold') {
    throw new ValidationError('Gold holding does not exist.')
  }
  return inv
}

export const validateAddGoldItem = (
  _store: Store,
  payload: AddGoldItemPayload,
): void => {
  // The item identity is optional: an unnamed item is stored with ''.
  if (!Number.isFinite(payload.weightGrams) || payload.weightGrams <= 0) {
    throw new ValidationError('Weight must be greater than zero.')
  }
  if (!(payload.karat in GOLD_RATES_PER_GRAM)) {
    throw new ValidationError('Karat must be 24, 22, 18 or 14.')
  }
  if (
    payload.color !== undefined &&
    payload.color !== null &&
    !GOLD_COLORS.includes(payload.color)
  ) {
    throw new ValidationError('Gold colour must be yellow, white, rose or other.')
  }
  if (
    payload.purchasePrice !== null &&
    (!Number.isFinite(payload.purchasePrice) || payload.purchasePrice < 0)
  ) {
    throw new ValidationError(
      'Purchase price must be zero or greater, or left empty.',
    )
  }
}

export const addGoldItem = (
  store: Store,
  investmentId: string,
  payload: AddGoldItemPayload,
): GoldItem => {
  goldFor(store, investmentId)
  validateAddGoldItem(store, payload)
  return {
    id: newId(),
    name: payload.name.trim(),
    form: payload.form,
    karat: payload.karat,
    weightGrams: payload.weightGrams,
    color: payload.color ?? null,
    broker: (payload.broker ?? '').trim(),
    storage: (payload.storage ?? '').trim(),
    photos: (payload.photos ?? '').trim(),
    purchaseDate: payload.purchaseDate,
    purchasePrice: payload.purchasePrice,
    notes: payload.notes,
    sold: null,
  }
}

// Replace an item's editable fields. Identity (id) and the sale record are
// preserved — editing never unsells or resells an item.
export const updateGoldItem = (
  store: Store,
  investmentId: string,
  itemId: string,
  payload: AddGoldItemPayload,
): GoldItem => {
  const inv = goldFor(store, investmentId)
  const item = inv.items.find((it) => it.id === itemId)
  if (!item) {
    throw new ValidationError('Gold item does not exist.')
  }
  validateAddGoldItem(store, payload)
  // Editing a sold item must not backdate its purchase past the sale date;
  // other edits to sold items stay available.
  if (
    item.sold &&
    payload.purchaseDate !== '' &&
    payload.purchaseDate > item.sold.date
  ) {
    throw new ValidationError(
      'The purchase date cannot be after the sale date.',
    )
  }
  return {
    ...item,
    name: payload.name.trim(),
    form: payload.form,
    karat: payload.karat,
    weightGrams: payload.weightGrams,
    color: payload.color ?? item.color ?? null,
    broker: (payload.broker ?? item.broker ?? '').trim(),
    storage: (payload.storage ?? item.storage ?? '').trim(),
    photos: (payload.photos ?? item.photos ?? '').trim(),
    purchaseDate: payload.purchaseDate,
    purchasePrice: payload.purchasePrice,
    notes: payload.notes,
  }
}

// Record the sale of an item: the item stops counting towards value and its
// proceeds pay into a bank account. Pure; the UI owns mutation timing.
export const sellGoldItem = (
  store: Store,
  investmentId: string,
  itemId: string,
  payload: SellGoldItemPayload,
): GoldSale => {
  const inv = goldFor(store, investmentId)
  const item = inv.items.find((it) => it.id === itemId)
  if (!item) {
    throw new ValidationError('Gold item does not exist.')
  }
  if (item.sold) {
    throw new ValidationError('This item was already sold.')
  }
  if (!payload.date) {
    throw new ValidationError('Sale date is required.')
  }
  if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
    throw new ValidationError('Amount received must be greater than zero.')
  }
  const acct = store.accounts.find((a) => a.id === payload.accountId)
  if (!acct) {
    throw new ValidationError('Account does not exist.')
  }
  if (acct.accountType !== 'savings') {
    throw new ValidationError(
      'Sale proceeds must be paid into a bank account.',
    )
  }
  if (acct.currency !== inv.currency) {
    throw new ValidationError(
      'The account currency must match the gold holding currency.',
    )
  }
  if (item.purchaseDate !== '' && payload.date < item.purchaseDate) {
    throw new ValidationError(
      'Sale date cannot be before the purchase date.',
    )
  }
  return { date: payload.date, accountId: payload.accountId, amount: payload.amount }
}

// Drop one item from a gold holding. Undo re-inserts it with
// restoreGoldItem.
export const removeGoldItem = (
  store: Store,
  investmentId: string,
  itemId: string,
): Investment[] =>
  store.investments.map((inv) =>
    inv.id === investmentId && inv.type === 'gold'
      ? { ...inv, items: inv.items.filter((it) => it.id !== itemId) }
      : inv,
  )

// Undo support: re-insert a deleted gold item at its original slot (falls
// back to the end when the slot is out of range).
export const restoreGoldItem = (
  store: Store,
  investmentId: string,
  item: GoldItem,
  index?: number,
): Investment[] =>
  store.investments.map((inv) => {
    if (inv.id !== investmentId || inv.type !== 'gold') return inv
    const items = [...inv.items]
    const at =
      index !== undefined && index >= 0 && index <= items.length
        ? index
        : items.length
    items.splice(at, 0, item)
    return { ...inv, items }
  })