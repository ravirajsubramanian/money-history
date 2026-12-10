import { useMemo } from 'react'
import { Account, Action } from '../types'
import { netWorth, netWorthAsOf } from '../storeLogic'
import { formatCurrency } from '../format'

interface Props {
  accounts: Account[]
  actions: Action[]
}

const isoOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const NetWorth = ({ accounts, actions }: Props) => {
  const nw = useMemo(() => netWorth(accounts, actions), [accounts, actions])

  // Net worth as it stood at the end of last month, for the MoM delta.
  const { prevEnd, delta } = useMemo(() => {
    const now = new Date()
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0)
    const cutoff = isoOf(endOfLastMonth)
    return { prevEnd: cutoff, delta: nw - netWorthAsOf(accounts, actions, cutoff) }
  }, [accounts, actions, nw])

  return (
    <section className="widget networth" aria-label="Net worth">
      <h2 className="widget-title">Total Net Worth</h2>
      <div className="networth-value">{formatCurrency(nw)}</div>
      {delta !== 0 && (
        <div className={`networth-delta ${delta > 0 ? 'up' : 'down'}`}>
          {delta > 0 ? '▲' : '▼'} {formatCurrency(Math.abs(delta))} since end of{' '}
          {new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(
            new Date(`${prevEnd}T00:00:00`),
          )}
        </div>
      )}
      <div className="networth-meta">
        {accounts.length} account{accounts.length === 1 ? '' : 's'} · Savings
      </div>
    </section>
  )
}