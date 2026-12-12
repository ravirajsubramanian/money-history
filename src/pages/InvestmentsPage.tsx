// Investments & Debts: assets (fixed deposits, bonds, stocks, mutual funds
// and real estate) and, later, liabilities. Investments are separate entities
// from accounts — an FD is funded from a bank account but is not itself an
// account; a security holds units transacted at recorded prices/NAV.
import { useState } from 'react'
import { Modal } from '../components/Modal'
import { InvestmentForm } from '../components/InvestmentForm'
import { BondForm } from '../components/BondForm'
import { BondTransactionModal } from '../components/BondTransactionModal'
import { GoldForm } from '../components/GoldForm'
import { GoldItemForm } from '../components/GoldItemForm'
import { GoldSaleModal } from '../components/GoldSaleModal'
import { SecurityTxForm } from '../components/SecurityTxForm'
import { RealEstateForm } from '../components/RealEstateForm'
import { RealEstateValueModal } from '../components/RealEstateValueModal'
import { ForeignValueModal } from '../components/ForeignValueModal'
import { RDDepositForm } from '../components/RDDepositForm'
import { DebtForm } from '../components/DebtForm'
import { DebtPayModal } from '../components/DebtPayModal'
import {
  bondUnits,
  currentUnitPrice,
  debtBalance,
  goldItemValue,
  investmentValue,
  isForeignHolding,
  removeSecurityTransactionError,
  securityUnits,
  accountBalance,
  creditCardAccounts,
} from '../storeLogic'
import {
  BOND_KIND_LABEL,
  COUPON_FREQUENCY_LABEL,
  FOREIGN_KIND_LABEL,
  GOLD_FORM_LABEL,
  LOCK_IN_LABEL,
  RETIREMENT_LABEL,
  SECURITY_KIND_LABEL,
  debtCategoryLabel,
  goldKaratLabel,
} from '../components/labels'
import { formatCurrency, formatDate, formatUnits } from '../format'
import { LOCK_IN_YEARS } from '../config'
import type {
  Account,
  BondInvestment,
  BondTransaction,
  Debt,
  GoldInvestment,
  GoldItem,
  Investment,
  SecurityInvestment,
  SecurityTransaction,
} from '../types'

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

const InvestmentItem = ({
  store,
  inv,
  accountName,
  onRecord,
  onDelete,
  onUpdateValue,
  onDeleteTransaction,
  onDeleteSecurityTransaction,
  onAddGoldItem,
  onEditGoldItem,
  onSellGoldItem,
  onDeleteGoldItem,
}: {
  store: Props['store']
  inv: Investment
  accountName: (id: string | null) => string
  onRecord: (bond: BondInvestment) => void
  onDelete: (inv: Investment) => void
  onUpdateValue: (inv: Investment) => void
  onDeleteTransaction: (bond: BondInvestment, txn: BondTransaction) => void
  onDeleteSecurityTransaction: (
    inv: SecurityInvestment,
    tx: SecurityTransaction,
  ) => void
  onAddGoldItem: (inv: GoldInvestment) => void
  onEditGoldItem: (inv: GoldInvestment, item: GoldItem) => void
  onSellGoldItem: (inv: GoldInvestment, item: GoldItem) => void
  onDeleteGoldItem: (inv: GoldInvestment, item: GoldItem) => void
}) => {
  if (inv.type === 'gold') {
    return (
      <li className="account-item">
        <div>
          <div className="account-item-name">
            {inv.name} <span className="badge">Gold</span>
          </div>
          <div className="muted small">
            {inv.items.length} item{inv.items.length === 1 ? '' : 's'} ·{' '}
            {inv.currency}
          </div>
          <ul className="txn-list muted small">
            {inv.items.map((it) => (
              <li key={it.id}>
                {it.name} · {GOLD_FORM_LABEL[it.form]} ·{' '}
                {goldKaratLabel(it.karat)} · {formatUnits(it.weightGrams)} g ·{' '}
                {it.sold
                  ? `sold ${formatDate(it.sold.date)} for ${formatCurrency(it.sold.amount, inv.currency)}`
                  : formatCurrency(goldItemValue(it), inv.currency)}
                {it.purchasePrice !== null
                  ? ` · bought for ${formatCurrency(it.purchasePrice, inv.currency)}`
                  : ''}
                {it.notes ? ` · ${it.notes}` : ''}{' '}
                <button
                  className="text-link"
                  onClick={() => onEditGoldItem(inv, it)}
                  aria-label={`Edit ${it.name}`}
                >
                  Edit
                </button>
                {!it.sold && (
                  <>
                    {' '}
                    <button
                      className="text-link"
                      onClick={() => onSellGoldItem(inv, it)}
                      aria-label={`Sell ${it.name}`}
                    >
                      Sell
                    </button>
                  </>
                )}{' '}
                <button
                  className="text-link danger"
                  onClick={() => onDeleteGoldItem(inv, it)}
                  aria-label={`Delete ${it.name}`}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
          <button
            className="text-link"
            onClick={() => onAddGoldItem(inv)}
            aria-label={`Add gold item to ${inv.name}`}
          >
            + Add item
          </button>
        </div>
        <div className="account-item-right">
          <div className="account-item-balance">
            {formatCurrency(investmentValue(inv), inv.currency)}
          </div>
          <div className="account-item-actions">
            <button
              className="text-link danger"
              onClick={() => onDelete(inv)}
              aria-label={`Delete ${inv.name}`}
            >
              Delete
            </button>
          </div>
        </div>
      </li>
    )
  }
  if (inv.type === 'real_estate') {
    return (
      <li className="account-item">
        <div>
          <div className="account-item-name">
            {inv.name} <span className="badge">Real estate</span>
          </div>
          <div className="muted small">
            {inv.location ? `${inv.location} · ` : ''}
            {inv.yieldsIncome ? 'Gives rent / returns' : 'No income'} · bought{' '}
            {formatDate(inv.purchaseDate)} for{' '}
            {formatCurrency(inv.purchasePrice, inv.currency)} ·{' '}
            {inv.currency}
          </div>
          <div className="muted small">
            {inv.fundingAccountId
              ? `Funded from ${accountName(inv.fundingAccountId)}`
              : 'No funding transaction'}
            {inv.notes ? ` · ${inv.notes}` : ''}
          </div>
        </div>
        <div className="account-item-right">
          <div className="account-item-balance">
            {formatCurrency(investmentValue(inv), inv.currency)}
          </div>
          <div className="account-item-actions">
            <button
              className="text-link"
              onClick={() => onUpdateValue(inv)}
              aria-label={`Update value of ${inv.name}`}
            >
              Update value
            </button>
            <button
              className="text-link danger"
              onClick={() => onDelete(inv)}
              aria-label={`Delete ${inv.name}`}
            >
              Delete
            </button>
          </div>
        </div>
      </li>
    )
  }
  if (inv.type === 'bond') {
    const units = bondUnits(inv)
    return (
      <li className="account-item">
        <div>
          <div className="account-item-name">
            {inv.name} <span className="badge">Bond</span>
          </div>
          <div className="muted small">
            {inv.issuer ? `${inv.issuer} · ` : ''}
            {units} unit{units === 1 ? '' : 's'} held ·{' '}
            {inv.couponRatePct}% p.a. ({COUPON_FREQUENCY_LABEL[inv.couponFrequency]}) ·{' '}
            {inv.currency}
          </div>
          <div className="muted small">
            Matures {formatDate(inv.maturityDate)}
          </div>
          {inv.transactions.length > 0 && (
            <ul className="txn-list muted small">
              {inv.transactions.map((t) => (
                <li key={t.id}>
                  {formatDate(t.date)} · {BOND_KIND_LABEL[t.kind]} ·{' '}
                  {formatCurrency(t.amount, inv.currency)}
                  {t.accountIdTo
                    ? ` · ${accountName(t.accountIdTo)}`
                    : ''}{' '}
                  <button
                    className="text-link danger"
                    onClick={() => onDeleteTransaction(inv, t)}
                    aria-label={`Delete ${BOND_KIND_LABEL[t.kind]} of ${formatDate(t.date)} on ${inv.name}`}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="account-item-right">
          <div className="account-item-balance">
            {formatCurrency(investmentValue(inv), inv.currency)}
          </div>
          <div className="account-item-actions">
            <button
              className="text-link"
              onClick={() => onRecord(inv)}
              aria-label={`Record transaction for ${inv.name}`}
            >
              Record
            </button>
            <button
              className="text-link danger"
              onClick={() => onDelete(inv)}
              aria-label={`Delete ${inv.name}`}
            >
              Delete
            </button>
          </div>
        </div>
      </li>
    )
  }
  if (inv.type === 'ppf' || inv.type === 'ssy') {
    // A PPF or SSY scheme: like an FD, valued at the total deposited.
    return (
      <li className="account-item">
        <div>
          <div className="account-item-name">
            {inv.name} <span className="badge">{LOCK_IN_LABEL[inv.type]}</span>
          </div>
          <div className="muted small">
            {LOCK_IN_YEARS[inv.type]}-year lock-in · funded from{' '}
            {accountName(inv.fundingAccountId)} · {inv.currency}
          </div>
          <div className="muted small">
            {inv.interestRatePct !== null
              ? `${inv.interestRatePct}% p.a. · `
              : ''}
            matures {formatDate(inv.maturityDate)}
          </div>
        </div>
        <div className="account-item-right">
          <div className="account-item-balance">
            {formatCurrency(investmentValue(inv), inv.currency)}
          </div>
          <div className="account-item-actions">
            <button
              className="text-link danger"
              onClick={() => onDelete(inv)}
              aria-label={`Delete ${inv.name}`}
            >
              Delete
            </button>
          </div>
        </div>
      </li>
    )
  }
  if (inv.type === 'epf' || inv.type === 'nps') {
    // An EPF or NPS scheme: like a lock-in scheme, valued at the total
    // deposited, but with no derived maturity date.
    return (
      <li className="account-item">
        <div>
          <div className="account-item-name">
            {inv.name} <span className="badge">{RETIREMENT_LABEL[inv.type]}</span>
          </div>
          <div className="muted small">
            funded from {accountName(inv.fundingAccountId)} · {inv.currency}
          </div>
          <div className="muted small">
            {inv.interestRatePct !== null
              ? `${inv.interestRatePct}% p.a. · `
              : ''}
            no maturity date
          </div>
        </div>
        <div className="account-item-right">
          <div className="account-item-balance">
            {formatCurrency(investmentValue(inv), inv.currency)}
          </div>
          <div className="account-item-actions">
            <button
              className="text-link danger"
              onClick={() => onDelete(inv)}
              aria-label={`Delete ${inv.name}`}
            >
              Delete
            </button>
          </div>
        </div>
      </li>
    )
  }
  if (isForeignHolding(inv)) {
    // An RSU or foreign-investment holding: valued at the manually entered
    // amount in its own currency.
    return (
      <li className="account-item">
        <div>
          <div className="account-item-name">
            {inv.name} <span className="badge">{FOREIGN_KIND_LABEL[inv.type]}</span>
          </div>
          <div className="muted small">
            Manually valued · {inv.currency}
          </div>
        </div>
        <div className="account-item-right">
          <div className="account-item-balance">
            {formatCurrency(inv.currentValue, inv.currency)}
          </div>
          <div className="account-item-actions">
            <button
              className="text-link"
              onClick={() => onUpdateValue(inv)}
              aria-label={`Update value of ${inv.name}`}
            >
              Update value
            </button>
            <button
              className="text-link danger"
              onClick={() => onDelete(inv)}
              aria-label={`Delete ${inv.name}`}
            >
              Delete
            </button>
          </div>
        </div>
      </li>
    )
  }
  if (inv.type === 'recurring_deposit') {
    // A recurring deposit: like an FD paid monthly. Its value is the sum of
    // the deposits recorded so far.
    return (
      <li className="account-item">
        <div>
          <div className="account-item-name">
            {inv.name} <span className="badge">Recurring deposit</span>
          </div>
          <div className="muted small">
            {formatCurrency(inv.monthlyAmount, inv.currency)}/month ×{' '}
            {inv.termMonths} months · funded from{' '}
            {accountName(inv.fundingAccountId)} · {inv.currency}
          </div>
          <div className="muted small">
            {inv.interestRatePct !== null
              ? `${inv.interestRatePct}% p.a. · `
              : ''}
            {INTEREST_PAYOUT_LABEL[inv.interestPayout]} · matures{' '}
            {formatDate(inv.maturityDate)} ·{' '}
            {MATURITY_HANDLING_LABEL[inv.maturityHandling]}
          </div>
          {inv.deposits.length > 0 && (
            <ul className="txn-list muted small">
              {inv.deposits.map((dep) => (
                <li key={dep.id}>
                  {formatDate(dep.date)} ·{' '}
                  {formatCurrency(dep.amount, inv.currency)}{' '}
                  <button
                    className="text-link danger"
                    onClick={() => store.removeRDDeposit(inv.id, dep.id)}
                    aria-label={`Delete deposit of ${formatDate(dep.date)} on ${inv.name}`}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
          <RDDepositForm store={store} investment={inv} />
        </div>
        <div className="account-item-right">
          <div className="account-item-balance">
            {formatCurrency(investmentValue(inv), inv.currency)}
          </div>
          <div className="account-item-actions">
            <button
              className="text-link danger"
              onClick={() => onDelete(inv)}
              aria-label={`Delete ${inv.name}`}
            >
              Delete
            </button>
          </div>
        </div>
      </li>
    )
  }
  if (inv.type !== 'fixed_deposit') {
    // A stock or mutual-fund holding.
    return (
      <li className="account-item">
        <div>
          <div className="account-item-name">
            {inv.name} <span className="badge">{SECURITY_KIND_LABEL[inv.type]}</span>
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
                      onClick={() => onDeleteSecurityTransaction(inv, tx)}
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
              className="text-link danger"
              onClick={() => onDelete(inv)}
              aria-label={`Delete ${inv.name}`}
            >
              Delete
            </button>
          </div>
        </div>
      </li>
    )
  }
  return (
    <li className="account-item">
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
            onClick={() => onDelete(inv)}
            aria-label={`Delete ${inv.name}`}
          >
            Delete
          </button>
        </div>
      </div>
    </li>
  )
}

export const InvestmentsPage = ({ store }: Props) => {
  const { accounts, actions, templates, investments, debts } = store
  const [deleting, setDeleting] = useState<Investment | null>(null)
  const [deletingTx, setDeletingTx] = useState<{
    investment: SecurityInvestment
    tx: SecurityTransaction
    error: string | null
  } | null>(null)
  const [deletingDebt, setDeletingDebt] = useState<Debt | null>(null)
  const [payingDebt, setPayingDebt] = useState<Debt | null>(null)
  const [deletingCard, setDeletingCard] = useState<Account | null>(null)
  const [recordingBond, setRecordingBond] = useState<BondInvestment | null>(
    null,
  )
  const [deletingTxn, setDeletingTxn] = useState<{
    bond: BondInvestment
    txn: BondTransaction
  } | null>(null)
  const [updatingValue, setUpdatingValue] = useState<Investment | null>(null)
  const [goldItemForm, setGoldItemForm] = useState<{
    investment: GoldInvestment
    item: GoldItem | null // null = adding a new item
  } | null>(null)
  const [sellingGold, setSellingGold] = useState<{
    investment: GoldInvestment
    item: GoldItem
  } | null>(null)
  const [deletingGoldItem, setDeletingGoldItem] = useState<{
    investment: GoldInvestment
    item: GoldItem
  } | null>(null)

  // Credit cards are accounts (they carry bills and get paid off with
  // transfers) but they are debts, so they are listed in the Debts section.
  const creditCards = creditCardAccounts(accounts)

  // A card with linked actions or templates cannot be deleted (the store
  // refuses silently), so the button is disabled and explained up front.
  const cardLinkedCount = (id: string): number =>
    actions.filter((a) => a.accountIdFrom === id || a.accountIdTo === id)
      .length +
    templates.filter((t) => t.accountIdFrom === id || t.accountIdTo === id)
      .length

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
                onRecord={setRecordingBond}
                onDelete={setDeleting}
                onUpdateValue={setUpdatingValue}
                onDeleteTransaction={(bond, txn) => setDeletingTxn({ bond, txn })}
                onDeleteSecurityTransaction={(investment, tx) =>
                  setDeletingTx({ investment, tx, error: null })
                }
                onAddGoldItem={(investment) =>
                  setGoldItemForm({ investment, item: null })
                }
                onEditGoldItem={(investment, item) =>
                  setGoldItemForm({ investment, item })
                }
                onSellGoldItem={(investment, item) =>
                  setSellingGold({ investment, item })
                }
                onDeleteGoldItem={(investment, item) =>
                  setDeletingGoldItem({ investment, item })
                }
              />
            ))}
          </ul>
        )}
      </section>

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
      </section>

      {payingDebt && (
        <DebtPayModal
          debt={payingDebt}
          onClose={() => setPayingDebt(null)}
          onConfirm={(amount, date, notes) => {
            store.addDebtPayment(payingDebt.id, { amount, date, notes })
            setPayingDebt(null)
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
            for a few seconds afterwards.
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
            You can undo this for a few seconds afterwards.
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

      {recordingBond && (
        <BondTransactionModal
          bond={recordingBond}
          store={store}
          onClose={() => setRecordingBond(null)}
        />
      )}

      {goldItemForm && (
        <GoldItemForm
          store={store}
          investment={goldItemForm.investment}
          item={goldItemForm.item}
          onClose={() => setGoldItemForm(null)}
        />
      )}

      {sellingGold && (
        <GoldSaleModal
          store={store}
          investment={sellingGold.investment}
          item={sellingGold.item}
          onClose={() => setSellingGold(null)}
        />
      )}

      {deletingGoldItem && (
        <Modal
          open
          title={`Delete ${deletingGoldItem.item.name}?`}
          onClose={() => setDeletingGoldItem(null)}
        >
          <p>
            The gold item and its details will be removed from{' '}
            {deletingGoldItem.investment.name}. You can undo this for a few
            seconds afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeletingGoldItem(null)}
            >
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeGoldItem(
                  deletingGoldItem.investment.id,
                  deletingGoldItem.item.id,
                )
                setDeletingGoldItem(null)
              }}
            >
              Delete item
            </button>
          </div>
        </Modal>
      )}

      {deletingTxn && (
        <Modal
          open
          title="Delete transaction?"
          onClose={() => setDeletingTxn(null)}
        >
          <p>
            The {BOND_KIND_LABEL[deletingTxn.txn.kind].toLowerCase()} of{' '}
            {formatCurrency(deletingTxn.txn.amount, deletingTxn.bond.currency)}{' '}
            on {formatDate(deletingTxn.txn.date)} will be removed from{' '}
            {deletingTxn.bond.name}. You can undo this for a few seconds
            afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeletingTxn(null)}
            >
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeBondTransaction(
                  deletingTxn.bond.id,
                  deletingTxn.txn.id,
                )
                setDeletingTxn(null)
              }}
            >
              Delete transaction
            </button>
          </div>
        </Modal>
      )}

      {updatingValue && updatingValue.type === 'real_estate' && (
        <RealEstateValueModal
          investment={updatingValue}
          onClose={() => setUpdatingValue(null)}
          onConfirm={(currentValue) => {
            store.updateRealEstateValue(updatingValue.id, currentValue)
            setUpdatingValue(null)
          }}
        />
      )}

      {updatingValue && isForeignHolding(updatingValue) && (
        <ForeignValueModal
          investment={updatingValue}
          onClose={() => setUpdatingValue(null)}
          onConfirm={(currentValue) => {
            store.updateForeignHoldingValue(updatingValue.id, currentValue)
            setUpdatingValue(null)
          }}
        />
      )}

      {deleting && (
        <Modal
          open
          title={`Delete ${deleting.name}?`}
          onClose={() => setDeleting(null)}
        >
          <p>
            {deleting.type === 'fixed_deposit' ||
            deleting.type === 'ppf' ||
            deleting.type === 'ssy' ||
            deleting.type === 'epf' ||
            deleting.type === 'nps'
              ? 'The principal will go back to the funding bank account.'
              : deleting.type === 'recurring_deposit'
                ? 'The deposits recorded will go back to the funding bank account.'
                : deleting.type === 'bond'
                ? 'The bond and its transaction history will be removed.'
                : deleting.type === 'gold'
                  ? 'The gold holding and all its items will be removed.'
                  : deleting.type === 'real_estate'
                    ? 'The property will be removed from your investments.'
                    : isForeignHolding(deleting)
                      ? 'The holding and its manually entered value will be removed.'
                      : 'The holding and all its transactions will be removed.'}{' '}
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
                  deletingTx.investment.id,
                  deletingTx.tx.id,
                )
                if (error) {
                  setDeletingTx({ ...deletingTx, error })
                  return
                }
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
