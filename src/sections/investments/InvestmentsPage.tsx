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
import { GoldInvestmentItem } from './gold/GoldInvestmentItem'
import { LockInInvestmentItem } from './lock-in/LockInInvestmentItem'
import { RetirementInvestmentItem } from './retirement/RetirementInvestmentItem'
import { RealEstateInvestmentItem } from './real-estate/RealEstateInvestmentItem'
import { ForeignInvestmentItem } from './foreign/ForeignInvestmentItem'
import { DebtsSection } from '../debts/DebtsSection'
import { InvestmentHistory } from '../history/InvestmentHistory'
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

      <InvestmentHistory snapshots={store.snapshots} />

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