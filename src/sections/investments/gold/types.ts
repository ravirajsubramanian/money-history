// Physical-gold section: a collection of coin / jewellery items valued at
// weight × the rate for the karat.

// Gold purity levels covered by the rate table in config.ts (karats).
export type GoldKarat = 24 | 22 | 18 | 14

// The kind of physical item held.
export type GoldItemForm = 'coin' | 'jewellery'

// A recorded sale of a gold item. Selling is an edit of the item (not a
// deletion): the sale record keeps what was received and where, and the
// item stops counting towards net worth.
export interface GoldSale {
  date: string // ISO YYYY-MM-DD
  accountId: string // bank account the proceeds were paid into
  amount: number // cash actually received, > 0
}

// One coin or piece of jewellery. Its value is weight × the current rate
// for its karat; purchase attributes (date, price, notes) are stored for
// reference only and never affect the value.
export interface GoldItem {
  id: string
  name: string
  form: GoldItemForm
  karat: GoldKarat
  weightGrams: number // > 0
  purchaseDate: string // ISO YYYY-MM-DD, '' when unknown
  purchasePrice: number | null // amount paid, for reference only
  notes: string // free-form
  sold: GoldSale | null // set when the item was sold
}

// A physical-gold holding: the collection of items the user owns. Value is
// the sum of the unsold items, each at its weight × the rate for its karat.
export interface GoldInvestment {
  id: string
  type: 'gold'
  name: string
  currency: string
  items: GoldItem[]
}

export interface AddGoldPayload {
  name: string
  currency: string
}

export interface AddGoldItemPayload {
  name: string
  form: GoldItemForm
  karat: GoldKarat
  weightGrams: number // > 0
  purchaseDate: string // '' when unknown
  purchasePrice: number | null // for reference only
  notes: string
}

export interface SellGoldItemPayload {
  date: string
  accountId: string // bank account the proceeds are paid into
  amount: number // cash received, > 0
}

// Store methods the gold kind exposes to the UI.
export interface GoldApi {
  addGold: (payload: AddGoldPayload) => GoldInvestment
  addGoldItem: (investmentId: string, payload: AddGoldItemPayload) => GoldItem
  updateGoldItem: (
    investmentId: string,
    itemId: string,
    payload: AddGoldItemPayload,
  ) => GoldItem
  sellGoldItem: (
    investmentId: string,
    itemId: string,
    payload: SellGoldItemPayload,
  ) => GoldSale
  removeGoldItem: (investmentId: string, itemId: string) => void
}