// Investment history summary: the value of each investment kind across the
// recorded snapshots, shown at the top of the Investments page. One column
// per kind that appears in at least one snapshot. Read-only — snapshots are
// recorded from the Dashboard.
import {
  snapshotHasForeignInvestments,
  snapshotInvestmentTypes,
  snapshotsNewestFirst,
} from './logic'
import {
  INVESTMENT_TYPE_LABEL,
  INVESTMENT_TYPE_ORDER,
} from '../../shared/labels'
import { formatCurrency, formatDate } from '../../shared/format'
import type { HistorySnapshot } from './types'

export const InvestmentHistory = ({
  snapshots,
}: {
  snapshots: HistorySnapshot[]
}) => {
  if (snapshots.length === 0) return null

  const types = snapshotInvestmentTypes(snapshots, INVESTMENT_TYPE_ORDER)
  const hasForeign = snapshots.some(snapshotHasForeignInvestments)

  return (
    <section className="widget" aria-label="Investment history">
      <h2 className="widget-title">Investment history</h2>
      <div className="history-scroll">
        <table className="history-table">
          <thead>
            <tr>
              <th>Date</th>
              {types.map((t) => (
                <th key={t}>{INVESTMENT_TYPE_LABEL[t]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {snapshotsNewestFirst(snapshots).map((s) => (
              <tr key={s.id}>
                <td>{formatDate(s.date)}</td>
                {types.map((t) => {
                  const value = s.investments[t]
                  return (
                    <td key={t}>
                      {value === undefined ? (
                        <span className="muted">—</span>
                      ) : (
                        formatCurrency(value)
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hasForeign && (
        <p className="muted small">
          Foreign-currency holdings are counted as entered — no conversion.
        </p>
      )}
    </section>
  )
}
