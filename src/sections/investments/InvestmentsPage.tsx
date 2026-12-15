// Investments & Debts page: a thin composition of the per-kind investment
// list items and the Debts section. Each investment kind owns its list item
// (and its modals) in its own folder; the Debts section lives in
// src/sections/debts.
import { InvestmentForm } from './InvestmentForm'
import { BondForm } from './bonds/BondForm'
import { GoldForm } from './gold/GoldForm'
import { RealEstateForm } from './real-estate/RealEstateForm'
import { FixedDepositInvestmentItem } from './fixed-deposit/FixedDepositInvestmentItem'
import { RecurringDepositInvestmentItem } from './recurring-deposit/RecurringDepositInvestmentItem'
import { BondInvestmentItem } from './bonds/BondInvestmentItem'
import { SecurityInvestmentItem } from './securities/SecurityInvestmentItem'
import { PendingSips } from './securities/PendingSips'
import { GoldInvestmentItem } from './gold/GoldInvestmentItem'
import { LockInInvestmentItem } from './lock-in/LockInInvestmentItem'
import { RetirementInvestmentItem } from './retirement/RetirementInvestmentItem'
import { RealEstateInvestmentItem } from './real-estate/RealEstateInvestmentItem'
import { ForeignInvestmentItem } from './foreign/ForeignInvestmentItem'
import { DebtsSection } from '../debts/DebtsSection'
import { StatCard } from '../../ui/StatCard'
import { GroupedAmounts } from '../../ui/GroupedAmounts'
import { summaryTotals } from '../../core/netWorth'
import { isForeignHolding } from './foreign/logic'
import type { StoreApi } from '../../core/useStore'
import type { Investment } from './types'

interface Props {
  store: StoreApi
}

// One holding's list item, delegated to the kind that owns it.
const InvestmentItem = ({
  store,
  inv,
  accountName,
}: {
  store: StoreApi
  inv: Investment
  accountName: (id: string | null) => string
}) => {
  switch (inv.type) {
    case 'fixed_deposit':
      return (
        <FixedDepositInvestmentItem store={store} inv={inv} accountName={accountName} />
      )
    case 'recurring_deposit':
      return (
        <RecurringDepositInvestmentItem
          store={store}
          inv={inv}
          accountName={accountName}
        />
      )
    case 'bond':
      return (
        <BondInvestmentItem store={store} inv={inv} accountName={accountName} />
      )
    case 'stock':
    case 'mutual_fund':
      return (
        <SecurityInvestmentItem store={store} inv={inv} accountName={accountName} />
      )
    case 'gold':
      return <GoldInvestmentItem store={store} inv={inv} />
    case 'ppf':
    case 'ssy':
      return (
        <LockInInvestmentItem store={store} inv={inv} accountName={accountName} />
      )
    case 'epf':
    case 'nps':
      return (
        <RetirementInvestmentItem
          store={store}
          inv={inv}
          accountName={accountName}
        />
      )
    case 'real_estate':
      return (
        <RealEstateInvestmentItem
          store={store}
          inv={inv}
          accountName={accountName}
        />
      )
    case 'rsu':
    case 'foreign_investment':
      return <ForeignInvestmentItem store={store} inv={inv} />
  }
}

export const InvestmentsPage = ({ store }: Props) => {
  const { accounts, investments } = store

  // Portfolio tiles; totals that include holdings carry the same
  // foreign-currency caveat as the Dashboard's Net Worth widget.
  const totals = summaryTotals({
    accounts,
    actions: store.actions,
    investments,
    debts: store.debts,
  })
  const foreignNote = investments.some(isForeignHolding)
    ? 'Includes foreign-currency holdings counted as entered — no conversion'
    : undefined

  // Net Capital per currency: investment value minus debt, kept separate for
  // each currency rather than subtracting across currencies.
  const netCapital = (() => {
    const sums = new Map<string, number>()
    for (const [cur, amt] of totals.totalInvestments) sums.set(cur, amt)
    for (const [cur, amt] of totals.totalDebts) {
      sums.set(cur, (sums.get(cur) ?? 0) - amt)
    }
    return [...sums.entries()].sort(([a], [b]) => a.localeCompare(b))
  })()

  const accountName = (id: string | null): string =>
    (id && accounts.find((a) => a.id === id)?.name) || '—'

  return (
    <div className="page">
      <div className="page-head">
        <h1>Investments &amp; Debts</h1>
        <div className="page-head-actions">
          <InvestmentForm store={store} />
          <BondForm store={store} />
          <GoldForm store={store} />
          <RealEstateForm store={store} />
        </div>
      </div>


      <div className="stats-grid" role="group" aria-label="Summary">
        <StatCard
          label="Investment Portfolio"
          value={<GroupedAmounts groups={totals.totalInvestments} />}
          sub={foreignNote}
          primary
        />
        <StatCard
          label="Total Debts"
          value={<GroupedAmounts groups={totals.totalDebts} />}
        />
        <StatCard
          label="Net Capital"
          value={<GroupedAmounts groups={netCapital} />}
          sub={
            foreignNote ? (
              <>Investments minus Debts · {foreignNote}</>
            ) : (
              'Investments minus Debts'
            )
          }
        />
      </div>

      <PendingSips store={store} />

      <section className="widget">
        <h2 className="widget-title">Investments</h2>
        {investments.length === 0 ? (
          <p className="empty">
            No investments yet. Fixed deposits, recurring deposits, bonds,
            stocks, mutual funds, physical gold, real-estate properties and
            RSU / foreign holdings you add will show up here.
          </p>
        ) : (
          <ul className="account-list">
            {investments.map((inv) => (
              <InvestmentItem
                key={inv.id}
                store={store}
                inv={inv}
                accountName={accountName}
              />
            ))}
          </ul>
        )}
      </section>

      <DebtsSection store={store} />
    </div>
  )
}