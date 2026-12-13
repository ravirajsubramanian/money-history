// History section: pure logic for snapshots. A snapshot captures the current
// net worth, the summed debt balance and the per-investment-kind totals at
// the moment it is recorded.
import type { HistorySnapshot } from './types'
import type { InvestmentType } from '../investments/types'
import type { Store } from '../../core/types'
import { netWorth } from '../../core/netWorth'
import { investmentValue } from '../investments/valuation'
import { debtBalance } from '../debts/logic'
import { newId } from '../../shared/ids'
import { todayISO } from '../../shared/format'

// Capture a snapshot of the whole store as it is right now.
export const captureSnapshot = (
  store: Store,
  date: string = todayISO(),
): HistorySnapshot => {
  const investments: HistorySnapshot['investments'] = {}
  for (const inv of store.investments) {
    investments[inv.type] = (investments[inv.type] ?? 0) + investmentValue(inv)
  }
  return {
    id: newId(),
    date,
    netWorth: netWorth(store),
    debts: store.debts.reduce((sum, d) => sum + debtBalance(d), 0),
    investments,
  }
}

// Snapshots newest-first. Snapshots are appended when recorded, so the
// insertion order is chronological; same-day snapshots are ordered by that
// insertion order (latest recorded first), not by id (ids are random).
export const snapshotsNewestFirst = (
  snapshots: HistorySnapshot[],
): HistorySnapshot[] =>
  snapshots
    .map((snapshot, index) => ({ snapshot, index }))
    .sort((a, b) =>
      a.snapshot.date === b.snapshot.date
        ? b.index - a.index
        : a.snapshot.date < b.snapshot.date
          ? 1
          : -1,
    )
    .map(({ snapshot }) => snapshot)

export const removeSnapshot = (
  snapshots: HistorySnapshot[],
  id: string,
): HistorySnapshot[] => snapshots.filter((s) => s.id !== id)

// Undo support: re-insert a previously deleted snapshot at its original slot.
export const restoreSnapshot = (
  snapshots: HistorySnapshot[],
  snapshot: HistorySnapshot,
  index?: number,
): HistorySnapshot[] => {
  const next = [...snapshots]
  const at =
    index !== undefined && index >= 0 && index <= next.length
      ? index
      : next.length
  next.splice(at, 0, snapshot)
  return next
}

// True when a snapshot recorded a value for a kind that is entered in a
// foreign currency (RSUs, foreign investments) — the tables show these sums
// as ₹ with no conversion, so they disclose it like the Net Worth widget.
export const snapshotHasForeignInvestments = (
  snapshot: HistorySnapshot,
): boolean =>
  'rsu' in snapshot.investments || 'foreign_investment' in snapshot.investments

// The investment kinds that appear in at least one snapshot, in the order
// they are declared, for stable table columns.
export const snapshotInvestmentTypes = (
  snapshots: HistorySnapshot[],
  kindOrder: readonly InvestmentType[],
): InvestmentType[] => {
  const present = new Set<string>()
  for (const s of snapshots) {
    for (const t of Object.keys(s.investments)) present.add(t)
  }
  return kindOrder.filter((t) => present.has(t))
}
