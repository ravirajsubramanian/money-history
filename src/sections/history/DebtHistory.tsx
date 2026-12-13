// Debt history summary: the summed debt balance across the recorded
// snapshots, shown at the top of the Debts section. Read-only — snapshots
// are recorded from the Dashboard.
import { snapshotsNewestFirst } from './logic'
import { formatCurrency, formatDate } from '../../shared/format'
import type { HistorySnapshot } from './types'

export const DebtHistory = ({
  snapshots,
}: {
  snapshots: HistorySnapshot[]
}) => {
  if (snapshots.length === 0) return null

  return (
    <section className="widget" aria-label="Debt history">
      <h2 className="widget-title">Debt history</h2>
      <table className="history-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Total debts</th>
          </tr>
        </thead>
        <tbody>
          {snapshotsNewestFirst(snapshots).map((s) => (
            <tr key={s.id}>
              <td>{formatDate(s.date)}</td>
              <td>{formatCurrency(s.debts)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Debts in any currency are summed as entered — no conversion.
      </p>
    </section>
  )
}
