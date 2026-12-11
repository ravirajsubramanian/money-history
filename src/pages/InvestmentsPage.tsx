// Investments & Debts: assets (fixed deposits, stocks and mutual funds) and,
// later, liabilities. Investments are separate entities from accounts — an FD
// is funded from a bank account but is not itself an account; a security holds
// units transacted at recorded prices/NAV.
import { useState } from 'react'
import { Modal } from '../components/Modal'
import { InvestmentForm } from '../components/InvestmentForm'
import { SecurityTxForm } from '../components/SecurityTxForm'
import { formatCurrency, formatDate, formatUnits } from '../format'
import { SECURITY_KIND_LABEL } from '../components/labels'
import {
  currentUnitPrice,
  investmentValue,
  securityUnits,
} from '../storeLogic'
import type { Investment, SecurityInvestment, SecurityTransaction } from '../types'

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
  const [deletingTx, setDeletingTx] = useState<{
    investment: SecurityInvestment
    tx: SecurityTransaction
  } | null>(null)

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
            No investments yet. Fixed deposits (emergency fund), stocks and
            mutual funds you add will show up here.
          </p>
        ) : (
          <ul className="account-list">
            {investments.map((inv) => (
              <li key={inv.id} className="account-item">
                <div>
                  <div className="account-item-name">{inv.name}</div>
                  {inv.type === 'fixed_deposit' ? (
                    <>
                      <div className="muted small">
                        Fixed deposit · funded from{' '}
                        {accountName(inv.fundingAccountId)}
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
                    </>
                  ) : (
                    <>
                      <div className="muted small">
                        {SECURITY_KIND_LABEL[inv.type]} ·{' '}
                        {formatUnits(securityUnits(inv))} units · latest{' '}
                        {inv.type === 'mutual_fund' ? 'NAV' : 'price'}{' '}
                        {formatCurrency(currentUnitPrice(inv), inv.currency)} ·{' '}
                        {inv.currency}
                      </div>
                      {inv.transactions.length > 0 && (
                        <ul className="tx-list">
                          {[...inv.transactions]
                            .sort((a, b) => a.date.localeCompare(b.date))
                            .map((tx) => (
                              <li key={tx.id} className="tx-item muted small">
                                {formatDate(tx.date)} ·{' '}
                                {tx.kind === 'buy' ? 'Bought' : 'Redeemed'}{' '}
                                {formatUnits(tx.units)} @{' '}
                                {formatCurrency(tx.unitPrice, inv.currency)} ·{' '}
                                {tx.kind === 'buy'
                                  ? tx.accountIdFrom
                                    ? `from ${accountName(tx.accountIdFrom)}`
                                    : 'no transaction'
                                  : `into ${accountName(tx.accountIdTo)}`}{' '}
                                <button
                                  className="text-link danger"
                                  onClick={() =>
                                    setDeletingTx({ investment: inv, tx })
                                  }
                                  aria-label={`Delete transaction of ${formatDate(tx.date)} for ${inv.name}`}
                                >
                                  Delete
                                </button>
                              </li>
                            ))}
                        </ul>
                      )}
                      <SecurityTxForm store={store} investment={inv} />
                    </>
                  )}
                </div>
                <div className="account-item-right">
                  <div className="account-item-balance">
                    {formatCurrency(investmentValue(inv), inv.currency)}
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
            {deleting.type === 'fixed_deposit'
              ? 'The principal will go back to the funding bank account. '
              : 'The holding and all its transactions will be removed. '}
            You can undo this for a few seconds afterwards.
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

      {deletingTx && (
        <Modal
          open
          title="Delete transaction?"
          onClose={() => setDeletingTx(null)}
        >
          <p>
            {deletingTx.tx.kind === 'buy'
              ? deletingTx.tx.accountIdFrom
                ? 'This removes the buy, puts its money back into the account it was drawn from, and undoes its effect on the holding. '
                : 'This removes the buy and its units. No account was involved. '
              : 'This removes the redeem and its units, and takes the money back out of the account it was paid into. '}
            You can undo this for a few seconds afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeletingTx(null)}
            >
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeSecurityTransaction(
                  deletingTx.investment.id,
                  deletingTx.tx.id,
                )
                setDeletingTx(null)
              }}
            >
              Delete transaction
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
