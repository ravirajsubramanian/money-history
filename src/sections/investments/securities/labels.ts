// Human-readable names for the mutual-fund tax categories.
import type { FundCategory } from './types'

export const FUND_CATEGORY_LABEL: Record<FundCategory, string> = {
  equity: 'Equity fund',
  debt: 'Debt fund',
  gold: 'Gold fund',
}
