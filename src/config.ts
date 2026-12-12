// Application-level configuration.

import type { GoldKarat } from './types'

// The app is single-currency. This is the only place the currency code lives,
// so changing it (or adding support for another currency) touches one file.
export const CURRENCY = 'INR'

// Indicative gold rates in INR per gram, by purity (karat). These are the
// constants every gold item is valued against; update them by hand when the
// market moves — nothing derives them automatically.
export const GOLD_RATES_PER_GRAM: Record<GoldKarat, number> = {
  24: 7300,
  22: 6700,
  18: 5500,
  14: 4250,
}
