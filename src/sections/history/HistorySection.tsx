// Dashboard history widget: records snapshots of net worth, the total debt
// balance and the per-investment-kind values, and lists them newest-first
// with the change since the previous snapshot.
import { useMemo } from 'react'
import type { StoreApi } from '../../core/useStore'
import {
  snapshotHasForeignInvestments,
  snapshotsNewestFirst,
} from './logic'
import { formatCurrency, formatDate } from '../../shared/format'

interface Props {
  store: StoreApi
}

export const HistorySection = ({ store }: Props) => {
  const { snapshots } = store

  // Newest first, with each row's change against the older snapshot
  // immediately below it (chronological neighbour), if any.
  const rows = useMemo(() => {
    const chrono = snapshotsNewestFirst(snapshots)
    return chrono.map((s, i) => {
      const older = chrono[i + 1]
      return {
        snapshot: s,
        delta: older ? s.netWorth - older.netWorth : null,
      }
    })
  }, [snapshots])

  const hasNothingToRecord =
    store.accounts.length + store.investments.length + store.debts.length === 0
  const hasForeign = snapshots.some(snapshotHasForeignInvestments)

  return (
    <section className="widget" aria-label="History">
      <div className="widget-row">
        <h2 className="widget-title">History</h2>
        <button
          className="btn primary"
          onClick={() => store.addSnapshot()}
          disabled={hasNothingToRecord}
          title={
            hasNothingToRecord
              ? 'Add an account, a debt or an investment first'
              : undefined
          }
          aria-label="Record snapshot"
        >
          Record snapshot
        </button>
      </div>
      {snapshots.length === 0 ? (
        <p className="empty">
          No snapshots yet. Record one to keep a historical record of your net
          worth, debts and investments over time.
        </p>
      ) : (
        <table className="history-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Net worth</th>
              <th>Change</th>
              <th>Debts</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ snapshot, delta }) => (
              <tr key={snapshot.id}>
                <td>{formatDate(snapshot.date)}</td>
                <td>{formatCurrency(snapshot.netWorth)}</td>
                <td>
                  {delta === null ? (
                    <span className="muted">—</span>
                  ) : (
                    <span
                      className={
                        delta > 0
                          ? 'history-delta up'
                          : delta < 0
                            ? 'history-delta down'
                            : 'muted'
                      }
                    >
                      {delta > 0 ? '▲' : delta < 0 ? '▼' : ''}{' '}
                      {formatCurrency(Math.abs(delta))}
                    </span>
                  )}
                </td>
                <td>{formatCurrency(snapshot.debts)}</td>
                <td>
                  <button
                    className="text-link danger"
                    onClick={() => store.removeSnapshot(snapshot.id)}
                    aria-label={`Delete snapshot of ${formatDate(snapshot.date)}`}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {hasForeign && (
        <p className="muted small">
          Includes foreign-currency holdings counted as entered — no
          conversion.
        </p>
      )}
      {snapshots.length > 0 && (
        <p className="muted small">
          Snapshots keep the values as they were when recorded; the net-worth
          delta at the top re-values edited holdings at today&apos;s value.
        </p>
      )}
    </section>
  )
}
