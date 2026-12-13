// The homepage asset-allocation breakdown (issue #25): bank-account cash
// plus every investment grouped into categories, shown as a stacked bar
// with a legend of amounts and percentages. A plain flex bar keeps the app
// dependency-free — there is no charting library.
import { useMemo } from 'react'
import type { Account } from '../accounts/types'
import type { Investment } from '../investments/types'
import { assetAllocation } from './logic'
import { formatCurrency } from '../../shared/format'

interface Props {
  accounts: Account[] // bank accounts only
  balances: Record<string, number> // balance per account id
  investments: Investment[]
}

// Rounded to one decimal, with trailing '.0' trimmed (42.0% → '42%').
const pctLabel = (value: number, total: number): string => {
  const pct = Math.round((value / total) * 1000) / 10
  return `${pct}%`
}

// A slice's amount for display: each currency formatted separately, joined
// with '+' when a category spans currencies. The app never converts, so a
// mixed slice must not show one symbol over another currency's amount.
const formatAmounts = (amounts: Record<string, number>): string =>
  Object.entries(amounts)
    .map(([currency, amount]) => formatCurrency(amount, currency))
    .join(' + ')

export const AssetAllocation = ({ accounts, balances, investments }: Props) => {
  const slices = useMemo(
    () => assetAllocation(accounts, balances, investments),
    [accounts, balances, investments],
  )
  if (slices.length === 0) return null

  const total = slices.reduce((sum, s) => sum + s.value, 0)
  // Overdrawn accounts get no slice (a negative amount is not an
  // allocation); disclose the exclusion so this widget's numbers don't look
  // contradictory next to the net-worth widget. Grouped by account currency:
  // the app never converts, so each currency's total is formatted on its own.
  const overdrawn: Record<string, number> = {}
  for (const a of accounts) {
    const balance = balances[a.id] ?? 0
    if (balance < 0) {
      overdrawn[a.currency] = (overdrawn[a.currency] ?? 0) - balance
    }
  }

  return (
    <section className="widget allocation" aria-label="Asset allocation">
      <h2 className="widget-title">Asset allocation</h2>
      <div
        className="allocation-bar"
        role="img"
        aria-label={`Asset allocation: ${slices
          .map((s) => `${s.label} ${pctLabel(s.value, total)}`)
          .join(', ')}`}
      >
        {slices.map((s) => (
          <div
            key={s.key}
            className="allocation-segment"
            data-key={s.key}
            style={{ width: `${(s.value / total) * 100}%` }}
            title={`${s.label}: ${formatAmounts(s.amounts)}`}
          />
        ))}
      </div>
      <ul className="allocation-legend">
        {slices.map((s) => (
          <li key={s.key}>
            <span className="allocation-swatch" data-key={s.key} />
            <span className="allocation-label">{s.label}</span>
            <span className="allocation-value">
              {formatAmounts(s.amounts)}
            </span>
            <span className="allocation-pct muted">
              {pctLabel(s.value, total)}
            </span>
          </li>
        ))}
      </ul>
      {Object.keys(overdrawn).length > 0 && (
        <p className="muted small">
          Excludes {formatAmounts(overdrawn)} of overdrawn account balances.
        </p>
      )}
      {/* No foreign-currency disclosure here: the Net Worth widget above the
          chart already carries it, and duplicating it broke that widget's
          uniqueness assertion in the foreign-holding tests. */}
    </section>
  )
}