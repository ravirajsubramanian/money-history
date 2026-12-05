import { useMemo } from 'react'
import { Account, Action } from '../types'
import { netWorth } from '../storeLogic'
import { formatCurrency } from '../format'

interface Props {
  accounts: Account[]
  actions: Action[]
}

export const NetWorth = ({ accounts, actions }: Props) => {
  const nw = useMemo(() => netWorth(accounts, actions), [accounts, actions])
  return (
    <section className="widget networth" aria-label="Net worth">
      <h2 className="widget-title">Total Net Worth</h2>
      <div className="networth-value">{formatCurrency(nw)}</div>
      <div className="networth-meta">
        {accounts.length} account{accounts.length === 1 ? '' : 's'} · Savings
      </div>
    </section>
  )
}
