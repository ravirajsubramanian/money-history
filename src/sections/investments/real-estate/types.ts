// Real-estate section: property holdings valued at their buying value only.
export interface RealEstateInvestment {
  id: string
  type: 'real_estate'
  name: string
  currency: string
  yieldsIncome: boolean // gives rent/returns, or is held without income
  location: string // free-form: city, address, society…
  purchasePrice: number // what was paid, > 0; never changes after creation
  purchaseDate: string // ISO YYYY-MM-DD
  currentValue: number // user-editable; starts at purchasePrice, >= 0
  fundingAccountId: string | null // bank the buy came from; null = no transaction
  notes: string // free-form
}

export interface AddRealEstatePayload {
  name: string
  currency: string
  yieldsIncome: boolean
  location: string
  purchasePrice: number // > 0
  purchaseDate: string // ISO YYYY-MM-DD
  fundingAccountId: string | null // null = no transaction; '' is normalized to null
  notes: string
}

// Store methods the real-estate kind exposes to the UI.
export interface RealEstateApi {
  addRealEstate: (payload: AddRealEstatePayload) => RealEstateInvestment
  updateRealEstateValue: (id: string, currentValue: number) => void
}