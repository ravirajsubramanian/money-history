// Application-level configuration.

import type { GoldKarat } from './sections/investments/gold/types'

// Lock-in periods in years for the government schemes tracked as investment
// types. PPF locks for 15 years and SSY (Sukanya Samriddhi Yojana) for 21;
// the scheme's maturity date is the start date plus this term. Stored
// maturities are a snapshot of these constants at creation time — changing a
// value here does not recompute existing investments' maturity.
//
// EPF and NPS are deliberately absent: they have no fixed term to snapshot
// (EPF has no statutory lock-in; NPS locks in until age 60), so they are
// tracked with no derived maturity date at all.
export const LOCK_IN_YEARS: Record<'ppf' | 'ssy', number> = {
  ppf: 15,
  ssy: 21,
}

// The app is single-currency. This is the only place the currency code lives,
// so changing it (or adding support for another currency) touches one file.
export const CURRENCY = 'INR'

// Currencies a foreign holding (RSU or foreign investment) may be recorded
// in (the app currency included — some holdings are India-listed). The
// holding's value is entered by the user and stored in this currency as-is —
// amounts are not converted to INR anywhere yet. Update this list by hand
// when another currency is needed.
export const SUPPORTED_CURRENCIES: string[] = [
  'INR',
  'USD',
  'GBP',
  'EUR',
  'AED',
  'JPY',
]

// Indicative gold rates in INR per gram, by purity (karat). These are the
// constants every gold item is valued against; update them by hand when the
// market moves — nothing derives them automatically.
export const GOLD_RATES_PER_GRAM: Record<GoldKarat, number> = {
  24: 7300,
  22: 6700,
  18: 5500,
  14: 4250,
}
