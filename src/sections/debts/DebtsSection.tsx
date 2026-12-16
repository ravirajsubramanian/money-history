// The Debts section of the Investments & Debts page: mortgage/other loans
// plus credit cards. Credit cards are accounts (they carry bills and get
// paid off with transfers) but they are debts, so they are listed here.
import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { DebtForm } from './DebtForm'
import { DebtPayModal } from './DebtPayModal'
import { EditDebtModal } from './EditDebtModal'
import { debtBalance } from './logic'
import { accountBalance, creditCardAccounts } from '../accounts/logic'
import { debtCategoryLabel } from '../../shared/labels'
import { formatCurrency, formatDate } from '../../shared/format'
import type { StoreApi } from '../../core/useStore'
import type { Account } from '../accounts/types'
import type { Debt } from './types'

interface Props {
  store: StoreApi
}

export const DebtsSection = ({ store }: Props) => {
  const { accounts, actions, templates, investments, debts } = store
  const [deletingDebt, setDeletingDebt] = useState<Debt | null>(null)
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null)
  const [payingDebt, setPayingDebt] = useState<Debt | null>(null)
  const [deletingCard, setDeletingCard] = useState<Account | null>(null)

  const creditCards = creditCardAccounts(accounts)

  // A card with linked actions or templates cannot be deleted (the store
  // refuses silently), so the button is disabled and explained up front.
  const cardLinkedCount = (id: string): number =>
    actions.filter((a) => a.accountIdFrom === id || a.accountIdTo === id)
      .length +
    templates.filter((t) => t.accountIdFrom === id || t.accountIdTo === id)
      .length

  return (
    <>
      <section className="widget">
        <div className="widget-row">
          <h2 className="widget-title">Debts</h2>
          <DebtForm store={store} />
        </div>
        {debts.length === 0 && creditCards.length === 0 ? (
          <p className="empty">
            No debts tracked yet. Add a mortgage or other loan here; credit
            cards you add under Accounts also show up in this section.
          </p>
        ) : (
          <ul className="account-list">
            {debts.map((d) => {
              const balance = debtBalance(d)
              return (
                <li key={d.id} className="account-item">
                  <div>
                    <div className="account-item-name">{d.name}</div>
                    <div className="muted small">
                      {debtCategoryLabel(d.category)} · {d.currency} ·{' '}
                      {d.emiAmount !== null
                        ? `EMI ${formatCurrency(d.emiAmount, d.currency)}`
                        : 'No EMI'}{' '}
                      · started {formatDate(d.startDate)}
                    </div>
                    <div className="muted small">
                      {d.payments.length === 0
                        ? 'No payments yet'
                        : `${d.payments.length} payment${
                            d.payments.length === 1 ? '' : 's'
                          } · last ${formatDate(
                            d.payments[d.payments.length - 1].date,
                          )}`}
                      {d.notes ? ` · ${d.notes}` : ''}
                    </div>
                    {(d.provider || d.accountNumber || d.tenure || d.completionDate) && (
                      <div className="muted small">
                        {d.provider ? `${d.provider}` : ''}
                        {d.accountNumber
                          ? `${d.provider ? ' · ' : ''}A/C ${d.accountNumber}`
                          : ''}
                        {d.tenure
                          ? `${d.provider || d.accountNumber ? ' · ' : ''}${d.tenure}`
                          : ''}
                        {d.completionDate
                          ? `${d.provider || d.accountNumber || d.tenure ? ' · ' : ''}ends ${formatDate(
                              d.completionDate,
                            )}`
                          : ''}
                      </div>
                    )}
                  </div>
                  <div className="account-item-right">
                    <div
                      className={`account-item-balance ${balance === 0 ? '' : 'negative'}`}
                    >
                      {balance === 0
                        ? 'Cleared'
                        : formatCurrency(balance, d.currency)}
                    </div>
                    <div className="account-item-actions">
                      <button
                        className="text-link"
                        onClick={() => setEditingDebt(d)}
                        aria-label={`Edit ${d.name}`}
                      >
                        Edit
                      </button>
                      {balance > 0 && (
                        <button
                          className="text-link"
                          onClick={() => setPayingDebt(d)}
                          aria-label={`Pay ${d.name}`}
                        >
                          Pay
                        </button>
                      )}
                      <button
                        className="text-link danger"
                        onClick={() => setDeletingDebt(d)}
                        aria-label={`Delete ${d.name}`}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
            {creditCards.map((a) => (
              <li key={a.id} className="account-item">
                <div>
                  <div className="account-item-name">{a.name}</div>
                  <div className="muted small">
                    Credit card · {a.bank || 'No bank'} · {a.currency}
                  </div>
                </div>
                <div className="account-item-right">
                  <div
                    className={`account-item-balance ${
                      accountBalance(a, actions, investments) < 0 ? 'negative' : ''
                    }`}
                  >
                    {formatCurrency(accountBalance(a, actions, investments), a.currency)}
                  </div>
                  <div className="account-item-actions">
                    {cardLinkedCount(a.id) > 0 ? (
                      <span
                        className="muted small"
                        title="Delete its linked actions or templates first"
                      >
                        Linked — cannot delete
                      </span>
                    ) : (
                      <button
                        className="text-link danger"
                        onClick={() => setDeletingCard(a)}
                        aria-label={`Delete ${a.name}`}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {editingDebt && (
          <EditDebtModal
            store={store}
            debt={editingDebt}
            onClose={() => setEditingDebt(null)}
          />
        )}

        {payingDebt && (
          <DebtPayModal
            debt={payingDebt}
            onClose={() => setPayingDebt(null)}
            onConfirm={(amount, date, notes) => {
              store.addDebtPayment(payingDebt.id, { amount, date, notes })
              setPayingDebt(null)
              store.notify('Payment recorded')
            }}
          />
        )}

        {deletingDebt && (
          <Modal
            open
            title={`Delete ${deletingDebt.name}?`}
            onClose={() => setDeletingDebt(null)}
          >
            <p>
              The debt and its payment history will be removed. You can undo this
              for a 10 seconds afterwards.
            </p>
            <div className="modal-actions">
              <button
                className="btn ghost"
                onClick={() => setDeletingDebt(null)}
              >
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  store.removeDebt(deletingDebt.id)
                  setDeletingDebt(null)
                }}
              >
                Delete debt
              </button>
            </div>
          </Modal>
        )}

        {deletingCard && (
          <Modal
            open
            title={`Delete ${deletingCard.name}?`}
            onClose={() => setDeletingCard(null)}
          >
            <p>
              Credit cards with linked actions or templates cannot be deleted.
              You can undo this for a 10 seconds afterwards.
            </p>
            <div className="modal-actions">
              <button
                className="btn ghost"
                onClick={() => setDeletingCard(null)}
              >
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  store.removeAccount(deletingCard.id)
                  setDeletingCard(null)
                }}
              >
                Delete card
              </button>
            </div>
          </Modal>
        )}
      </section>
    </>
  )
}
