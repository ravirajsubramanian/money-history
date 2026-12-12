import { useMemo, useState, useEffect } from 'react'
import type { Account } from '../accounts/types'
import type { Action } from '../cash-flow/types'
import type { Investment } from '../investments/types'
import type { Debt } from '../debts/types'
import { netWorth, netWorthAsOf } from '../../core/netWorth'
import { isForeignHolding } from '../investments/foreign/logic'
import { formatCurrency } from '../../shared/format'

interface Props {
  accounts: Account[]
  actions: Action[]
  investments?: Investment[]
  debts?: Debt[]
}

const isoOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// The calendar month the current "end of last month" snapshot falls in.
const currentMonthKey = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export const NetWorth = ({ accounts, actions, investments = [], debts = [] }: Props) => {
  // Track the calendar month so the month-end snapshot and MoM delta recompute
  // at a month boundary even if accounts/actions don't change and the page
  // stays mounted.
  const [monthKey, setMonthKey] = useState(currentMonthKey)
  useEffect(() => {
    const id = setInterval(() => setMonthKey(currentMonthKey()), 60_000)
    return () => clearInterval(id)
  }, [])

  const nw = useMemo(
    () => netWorth({ accounts, actions, investments, debts }),
    [accounts, actions, investments, debts],
  )

  // Net worth as it stood at the end of last month, for the MoM delta.
  const { prevEnd, delta } = useMemo(() => {
    const now = new Date()
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0)
    const cutoff = isoOf(endOfLastMonth)
    return {
      prevEnd: cutoff,
      delta: nw - netWorthAsOf({ accounts, actions, investments, debts }, cutoff),
    }
    // monthKey forces a fresh snapshot when the calendar month rolls over.
  }, [accounts, actions, investments, debts, nw, monthKey])

  // Foreign holdings are summed as entered, with no conversion, so the
  // total is only honest with a disclosure when one exists.
  const hasForeignHoldings = investments.some(isForeignHolding)

  return (
    <section className="widget networth" aria-label="Net worth">
      <h2 className="widget-title">Total Net Worth</h2>
      <div className="networth-value">{formatCurrency(nw)}</div>
      {hasForeignHoldings && (
        <p className="muted small">
          Includes foreign-currency holdings counted as entered — no conversion.
        </p>
      )}
      {delta !== 0 && (
        <div className={`networth-delta ${delta > 0 ? 'up' : 'down'}`}>
          {delta > 0 ? '▲' : '▼'} {formatCurrency(Math.abs(delta))} since end of{' '}
          {new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(
            new Date(`${prevEnd}T00:00:00`),
          )}
        </div>
      )}
      <div className="networth-meta">
        {accounts.length} account{accounts.length === 1 ? '' : 's'} ·{' '}
        {investments.length} investment{investments.length === 1 ? '' : 's'} ·{' '}
        {debts.length} debt{debts.length === 1 ? '' : 's'}
      </div>
    </section>
  )
}