// History section: point-in-time snapshots of net worth, the total debt
// balance and the value of each investment kind. Manually valued holdings
// (real estate, RSUs, foreign investments) cannot be reconstructed for past
// dates, so history is stored as explicitly recorded snapshots rather than
// derived from the records.
import type { InvestmentType } from '../investments/types'

export interface HistorySnapshot {
  id: string
  date: string // ISO YYYY-MM-DD, the day the snapshot was recorded
  netWorth: number // net worth at capture time
  debts: number // summed outstanding balance of every debt at capture time
  // Value per investment kind at capture time; kinds with no holdings are
  // absent rather than zero.
  investments: Partial<Record<InvestmentType, number>>
}

// Store methods the History section exposes to the UI.
export interface HistoryApi {
  snapshots: HistorySnapshot[]
  addSnapshot: () => HistorySnapshot
  removeSnapshot: (id: string) => void
}
