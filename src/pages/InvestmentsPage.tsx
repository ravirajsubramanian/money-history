// Investments & Debts: assets (starting with fixed deposits) and, later,
// liabilities. Investments are separate entities from accounts — an FD is
// funded from a bank account but is not itself an account.
import { useState } from 'react'
import { Modal } from '../components/Modal'
import { InvestmentForm } from '../components/InvestmentForm'
import { formatCurrency, formatDate } from '../format'
import type { Investment } from '../types'

interface Props {
  store: import('../useStore').StoreApi
}

const INTEREST_PAYOUT_LABEL: Record<string, string> = {
  monthly: 'Interest paid monthly',
  on_maturity: 'Interest on maturity',
}

const MATURITY_HANDLING_LABEL: Record<string, string> = {
  reinvest_all: 'Renew principal + interest',
  reinvest_principal: 'Renew principal alone',
  credit_to_savings: 'Credit to savings',
}

export const InvestmentsPage = ({ store }: Props) => {
  const { accounts, investments } = store
  const [deleting, setDeleting] = useState<Investment | null>(null)

  const accountName = (id: string | null): string =>
    (id && accounts.find((a) => a.id === id)?.name) || '—'

  return (
    <div className="page">
      <div className="page-head">
        <h1>Investments &amp; Debts</h1>
        <InvestmentForm store={store} />
      </div>

      <section className="widget">
        <h2 className="widget-title">Investments</h2>
        {investments.length === 0 ? (
          <p className="empty">
            No investments yet. Fixed deposits (emergency fund) you create will
            show up here.
          </p>
        ) : (
          <ul className="account-list">
            {investments.map((inv) => (
              <li key={inv.id} className="account-item">
                <div>
                  <div className="account-item-name">{inv.name}</div>
                  <div className="muted small">
                    Fixed deposit · funded from {accountName(inv.fundingAccountId)}
                    {inv.brokerAccountId
                      ? ` · broker ${accountName(inv.brokerAccountId)}`
                      : ''}{' '}
                    · {inv.currency}
                  </div>
                  <div className="muted small">
                    {inv.interestRatePct !== null
                      ? `${inv.interestRatePct}% p.a. · `
                      : ''}
                    {INTEREST_PAYOUT_LABEL[inv.interestPayout]} · matures{' '}
                    {formatDate(inv.maturityDate)} ·{' '}
                    {MATURITY_HANDLING_LABEL[inv.maturityHandling]}
                  </div>
                </div>
                <div className="account-item-right">
                  <div className="account-item-balance">
                    {formatCurrency(inv.principal, inv.currency)}
                  </div>
                  <div className="account-item-actions">
                    <button
                      className="text-link danger"
                      onClick={() => setDeleting(inv)}
                      aria-label={`Delete ${inv.name}`}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="widget">
        <h2 className="widget-title">Debts</h2>
        <p className="empty">
          No debts tracked yet. Credit-card debt lives on the card itself under
          Accounts.
        </p>
      </section>

      {deleting && (
        <Modal
          open
          title={`Delete ${deleting.name}?`}
          onClose={() => setDeleting(null)}
        >
          <p>
            The principal will go back to the funding bank account. You can undo
            this for a few seconds afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeleting(null)}
            >
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeInvestment(deleting.id)
                setDeleting(null)
              }}
            >
              Delete investment
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}