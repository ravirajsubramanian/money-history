// One stock / mutual-fund holding in the investments list: its transaction
// history, the record-transaction form, and its delete confirmations.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { formatCurrency, formatDate, formatUnits } from '../../../shared/format'
import { SECURITY_KIND_LABEL } from '../../../shared/labels'
import type { StoreApi } from '../../../core/useStore'
import type { Investment } from '../types'
import { investmentValue } from '../valuation'
import {
  currentUnitPrice,
  fundCategoryOf,
  removeSecurityTransactionError,
  securityUnits,
} from './logic'
import { FUND_CATEGORY_LABEL } from './labels'
import { SecurityTxForm } from './SecurityTxForm'
import { EditNameModal } from '../EditNameModal'
import type { SecurityTransaction } from './types'

interface Props {
  store: StoreApi
  inv: Investment & ({ type: 'stock' } | { type: 'mutual_fund' })
  accountName: (id: string | null) => string
}

export const SecurityInvestmentItem = ({ store, inv, accountName }: Props) => {
  const [deleting, setDeleting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [deletingTx, setDeletingTx] = useState<{
    tx: SecurityTransaction
    error: string | null
  } | null>(null)
  return (
    <li className="account-item">
      <div>
        <div className="account-item-name">
          {inv.name} <span className="badge">{SECURITY_KIND_LABEL[inv.type]}</span>
          {fundCategoryOf(inv) && (
            <span className="badge">
              {FUND_CATEGORY_LABEL[fundCategoryOf(inv)!]}
            </span>
          )}
        </div>
        <div className="muted small">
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
                    : `into ${accountName(tx.accountIdTo)}`}
                  <button
                    className="text-link danger"
                    onClick={() => setDeletingTx({ tx, error: null })}
                    aria-label={`Delete transaction of ${formatDate(tx.date)} for ${inv.name}`}
                  >
                    Delete
                  </button>
                </li>
              ))}
          </ul>
        )}
        <SecurityTxForm store={store} investment={inv} />
      </div>
      <div className="account-item-right">
        <div className="account-item-balance">
          {formatCurrency(investmentValue(inv), inv.currency)}
        </div>
        <div className="account-item-actions">
          <button
            className="text-link"
            onClick={() => setEditing(true)}
            aria-label={`Edit ${inv.name}`}
          >
            Edit
          </button>
          <button
            className="text-link danger"
            onClick={() => setDeleting(true)}
            aria-label={`Delete ${inv.name}`}
          >
            Delete
          </button>
        </div>
      </div>
      {editing && (
        <EditNameModal
          store={store}
          inv={inv}
          onClose={() => setEditing(false)}
        />
      )}
      {deleting && (
        <Modal
          open
          title={`Delete ${inv.name}?`}
          onClose={() => setDeleting(false)}
        >
          <p>
            The holding and all its transactions will be removed. You can undo
            this for a 10 seconds afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeleting(false)}
            >
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeInvestment(inv.id)
                setDeleting(false)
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
            You can undo this for a 10 seconds afterwards.
          </p>
          {deletingTx.error && (
            <div className="error-banner">{deletingTx.error}</div>
          )}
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
                // A deletion that would leave retained redemptions
                // unfunded is refused before anything changes.
                const error = removeSecurityTransactionError(
                  store,
                  inv.id,
                  deletingTx.tx.id,
                )
                if (error) {
                  setDeletingTx({ ...deletingTx, error })
                  return
                }
                store.removeSecurityTransaction(inv.id, deletingTx.tx.id)
                setDeletingTx(null)
              }}
            >
              Delete transaction
            </button>
          </div>
        </Modal>
      )}
    </li>
  )
}