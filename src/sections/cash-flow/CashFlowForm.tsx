import { useMemo, useState } from 'react'
import { Modal } from '../../ui/Modal'
import { FormIncomplete } from '../../ui/FormIncomplete'
import { StoreApi } from '../../core/useStore'
import { useReopen } from '../../core/reopen'
import { useRoutePath } from '../../core/routePath'
import { Action } from './types'
import { todayISO, formatCurrency } from '../../shared/format'
import { accountBalance } from '../accounts/logic'
import { isValidAmountFor, knownPayees, EXTERNAL_TARGET } from './logic'
import { PayeeFields } from './PayeeFields'
import { CURRENCY } from '../../config'

interface Props {
  store: StoreApi
}

// The submitted draft, held by the store so an undo can refill the form
// with it even after a route change unmounted this component.
interface CashFlowDraft {
  type: Action['type']
  date: string
  amount: string
  currency: string
  sourceLabel: string
  accountIdTo: string
  accountIdFrom: string
  payee: string
  investmentId: string
  notes: string
}

export const CashFlowForm = ({ store }: Props) => {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<Action['type']>('salary')
  const [date, setDate] = useState(todayISO())
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState(CURRENCY)
  const [sourceLabel, setSourceLabel] = useState('')
  const [accountIdTo, setAccountIdTo] = useState('')
  const [accountIdFrom, setAccountIdFrom] = useState('')
  const [payee, setPayee] = useState('')
  const [investmentId, setInvestmentId] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const resetForm = () => {
    setType('salary')
    setDate(todayISO())
    setAmount('')
    setCurrency(CURRENCY)
    setSourceLabel('')
    setAccountIdTo('')
    setAccountIdFrom('')
    setPayee('')
    setInvestmentId('')
    setNotes('')
    setError(null)
  }

  const openAdd = () => {
    resetForm()
    setOpen(true)
  }

  // Switching action type drops any account selection, which is type-specific.
  // This stops a stale savings account from lingering as the credit-bill target
  // (or vice versa), which would otherwise surface a confusing validation error
  // on save. An existing credit-card selection is kept when switching to the
  // bill type. A no-op click on the already-active type is ignored so the
  // current selection is never wiped by accident.
  const changeType = (next: Action['type']) => {
    if (next === type) return
    setType(next)
    setAccountIdFrom('')
    setPayee('')
    setInvestmentId('')
    const keepsCard =
      next === 'creditBill' &&
      store.accounts.some(
        (a) => a.id === accountIdTo && a.accountType === 'credit_card',
      )
    if (!keepsCard) setAccountIdTo('')
  }

  const accounts = store.accounts
  const creditCards = accounts.filter((a) => a.accountType === 'credit_card')
  // Salary deposits and transfer sources are bank accounts; credit cards are
  // debt accounts, so they're offered only as a bill's target / payoff's dest.
  const bankAccounts = accounts.filter((a) => a.accountType === 'savings')
  // Transfers can also move money between a bank account and a stock broker
  // account (top up the broker, or pull cash back out).
  const transferAccounts = accounts.filter(
    (a) => a.accountType === 'savings' || a.accountType === 'broker',
  )

  // Distinct salary sources seen before, offered as autocomplete suggestions.
  const recentSources = useMemo(() => {
    const seen = new Set<string>()
    for (const a of store.actions) {
      if (a.type === 'salary' && a.sourceLabel) seen.add(a.sourceLabel)
    }
    return [...seen].sort()
  }, [store.actions])

  // External payees named on past payments, offered as autocomplete
  // suggestions. Payees are free text — nothing is tracked as an entity.
  const payees = useMemo(() => knownPayees(store.actions), [store.actions])

  // Mutual-fund holdings a SIP can invest in.
  const mutualFunds = store.investments.filter(
    (inv) => inv.type === 'mutual_fund',
  )

  // Live preview of how this action will change account balances.
  const amt = parseFloat(amount)
  const isCreditBill = type === 'creditBill'
  const preview = useMemo(() => {
    // A credit-card bill is a negative amount; other actions are positive.
    if (!isValidAmountFor(type, amt)) return null
    const lines: string[] = []
    const to = accounts.find((a) => a.id === accountIdTo)
    if (to) {
      const projected = accountBalance(to, store.actions, store.investments) + amt
      lines.push(
        `${to.name} will become ${formatCurrency(projected, to.currency)}`,
      )
    }
    if (type === 'payment' || type === 'donation' || type === 'sip') {
      // Money leaves the paying/funding account, so it is the one that shrinks.
      const from = accounts.find((a) => a.id === accountIdFrom)
      if (from) {
        const projected = accountBalance(from, store.actions, store.investments) - amt
        lines.push(
          `${from.name} will become ${formatCurrency(projected, from.currency)}`,
        )
      }
      return lines.length > 0 ? lines.join(' · ') : null
    }
    if (type === 'transfer') {
      // Only show a transfer preview when both accounts are chosen and they
      // are different; suppress the preview for a same-account "transfer".
      const from = accounts.find((a) => a.id === accountIdFrom)
      if (from && accountIdTo && from.id !== accountIdTo) {
        const projected = accountBalance(from, store.actions, store.investments) - amt
        lines.push(
          `${from.name} will become ${formatCurrency(projected, from.currency)}`,
        )
      }
    }
    // For creditBill the destination projection above already uses the
    // signed (negative) amount.
    return lines.length > 0 ? lines.join(' · ') : null
  }, [amt, accounts, accountIdTo, accountIdFrom, store.actions, store.investments, type])

  const routePath = useRoutePath()

  const save = () => {
    try {
      const isPayment = type === 'payment' || type === 'donation'
      const isSip = type === 'sip'
      store.addAction({
        type,
        date,
        amount: parseFloat(amount),
        currency,
        accountIdFrom:
          type === 'transfer' || isPayment || isSip
            ? accountIdFrom || null
            : null,
        accountIdTo: isPayment || isSip ? EXTERNAL_TARGET : accountIdTo,
        sourceLabel: sourceLabel.trim(),
        payee: isPayment ? payee.trim() : '',
        investmentId: isSip ? investmentId || null : null,
        notes,
      })
      setOpen(false)
      // Undo rolls the store back, reactivates this route and reopens the
      // form with the submitted draft restored; explicit opens stay fresh.
      store.notify('Action recorded', {
        path: routePath,
        form: 'cash-flow',
        draft: {
          type,
          date,
          amount,
          currency,
          sourceLabel,
          accountIdTo,
          accountIdFrom,
          payee,
          investmentId,
          notes,
        },
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record action.')
    }
  }

  useReopen(store, 'cash-flow', (draft) => {
    const d = draft as CashFlowDraft
    setType(d.type)
    setDate(d.date)
    setAmount(d.amount)
    setCurrency(d.currency)
    setSourceLabel(d.sourceLabel)
    setAccountIdTo(d.accountIdTo)
    setAccountIdFrom(d.accountIdFrom)
    setPayee(d.payee)
    setInvestmentId(d.investmentId)
    setNotes(d.notes)
    setError(null)
    setOpen(true)
  })

  // A payment or donation needs both the paying account and a payee name; a
  // credit card bill needs the card; a SIP needs both the funding account and
  // the mutual fund. The amount sign rule lives in isValidAmountFor. These
  // reasons are the single source of truth for the Record button's gate and
  // for the "Still needed" hint; they mirror the store-side rules in
  // validateAddAction that actually block saving from this form.
  const missing: string[] = []
  if (!Number.isFinite(amt)) {
    missing.push('Amount must be a number.')
  } else if (!isValidAmountFor(type, amt)) {
    missing.push(
      type === 'creditBill'
        ? 'A credit card bill must be entered as a negative amount, e.g. -2500.'
        : 'Amount must be greater than zero.',
    )
  }
  if ((type === 'payment' || type === 'donation') && !accountIdFrom) {
    missing.push('Choose the account to pay from.')
  }
  if (type === 'payment' && !payee.trim()) {
    missing.push('Enter the payee name.')
  }
  if (type === 'donation' && !payee.trim()) {
    missing.push('Name the cause of the donation.')
  }
  if (type === 'creditBill' && !accountIdTo) {
    missing.push('Choose the credit card the bill belongs to.')
  }
  if (type === 'sip' && !accountIdFrom) {
    missing.push('Choose the bank account the SIP is paid from.')
  }
  if (type === 'sip' && !investmentId) {
    missing.push('Choose the mutual fund the SIP invests in.')
  }
  if (type === 'salary' && !accountIdTo) {
    missing.push('Choose the bank account to deposit the salary into.')
  }
  if (type === 'transfer' && !accountIdFrom) {
    missing.push('Choose the account to transfer from.')
  }
  if (type === 'transfer' && !accountIdTo) {
    missing.push('Choose the account to transfer to.')
  }
  if (
    type === 'transfer' &&
    accountIdFrom &&
    accountIdTo &&
    accountIdFrom === accountIdTo
  ) {
    missing.push('A transfer needs two different accounts.')
  }

  return (
    <>
      <button className="btn primary" onClick={openAdd}>
        + Record Action
      </button>
      <Modal open={open} title="Record Action" onClose={() => setOpen(false)}>
        <div className="field">
          <label>Action type</label>
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${type === 'salary' ? 'active' : ''}`}
              onClick={() => changeType('salary')}
            >
              Income (salary)
            </button>
            <button
              type="button"
              className={`segmented-btn ${type === 'transfer' ? 'active' : ''}`}
              onClick={() => changeType('transfer')}
            >
              Transfer
            </button>
            <button
              type="button"
              className={`segmented-btn ${type === 'creditBill' ? 'active' : ''}`}
              onClick={() => changeType('creditBill')}
            >
              Credit card bill
            </button>
            <button
              type="button"
              className={`segmented-btn ${type === 'payment' ? 'active' : ''}`}
              onClick={() => changeType('payment')}
            >
              Pay external payee
            </button>
            <button
              type="button"
              className={`segmented-btn ${type === 'sip' ? 'active' : ''}`}
              onClick={() => changeType('sip')}
            >
              SIP
            </button>
            <button
              type="button"
              className={`segmented-btn ${type === 'donation' ? 'active' : ''}`}
              onClick={() => changeType('donation')}
            >
              Donation
            </button>
          </div>
        </div>

        <div className="field">
          <label htmlFor="cf-date">Date</label>
          <input id="cf-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>

        <div className="field">
          <label htmlFor="cf-amount">Amount *</label>
          <input
            id="cf-amount"
            type="number"
            min={isCreditBill ? undefined : 0}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          {isCreditBill && (
            <p className="muted small">
              Enter the bill as a negative amount, e.g. -2500. Pay it off later
              with a transfer into the card.
            </p>
          )}
        </div>

        {type === 'payment' || type === 'donation' ? (
          <PayeeFields
            idPrefix="cf"
            accounts={accounts}
            accountIdFrom={accountIdFrom}
            payee={payee}
            suggestions={payees}
            showCardHint
            onChange={(patch) => {
              if (patch.accountIdFrom !== undefined) setAccountIdFrom(patch.accountIdFrom)
              if (patch.payee !== undefined) setPayee(patch.payee)
            }}
          />
        ) : type === 'sip' ? (
          <>
            <div className="field">
              <label htmlFor="cf-sip-from">Paid from</label>
              <select
                id="cf-sip-from"
                value={accountIdFrom}
                onChange={(e) => setAccountIdFrom(e.target.value)}
              >
                <option value="">Select…</option>
                {/* SIPs are funded from bank accounts only. */}
                {bankAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="cf-sip-fund">Mutual fund *</label>
              <select
                id="cf-sip-fund"
                value={investmentId}
                onChange={(e) => setInvestmentId(e.target.value)}
              >
                <option value="">Select…</option>
                {mutualFunds.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.name}
                  </option>
                ))}
              </select>
              {mutualFunds.length === 0 && (
                <p className="muted small">
                  No mutual-fund holdings yet — add one from the Investments
                  page first. The units are unknown until the NAV is entered;
                  the SIP then shows as a to-do to complete it.
                </p>
              )}
            </div>
          </>
        ) : type === 'creditBill' ? (
          <div className="field">
            <label htmlFor="cf-card">Credit card</label>
            <select id="cf-card" value={accountIdTo} onChange={(e) => setAccountIdTo(e.target.value)}>
              <option value="">Select…</option>
              {creditCards.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            {creditCards.length === 0 && (
              <p className="muted small">
                No credit cards yet — add one from the Accounts page first.
              </p>
            )}
          </div>
        ) : type === 'salary' ? (
          <div className="field">
            <label htmlFor="cf-source">From (external source)</label>
            <input
              id="cf-source"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              placeholder="e.g. Acme Corp"
              list="cf-source-suggestions"
            />
            <datalist id="cf-source-suggestions">
              {recentSources.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
        ) : (
          <div className="field two-col">
            <div>
              <label htmlFor="cf-from">From</label>
              <select id="cf-from" value={accountIdFrom} onChange={(e) => setAccountIdFrom(e.target.value)}>
                <option value="">Select…</option>
                {transferAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cf-to">To</label>
              <select id="cf-to" value={accountIdTo} onChange={(e) => setAccountIdTo(e.target.value)}>
                <option value="">Select…</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {type === 'salary' && (
          <div className="field">
            <label htmlFor="cf-to">Deposit into</label>
            <select id="cf-to" value={accountIdTo} onChange={(e) => setAccountIdTo(e.target.value)}>
              <option value="">Select…</option>
              {bankAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="field">
          <label htmlFor="cf-notes">Notes</label>
          <input
            id="cf-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="optional"
          />
        </div>

        {preview && <div className="form-preview muted small">{preview}</div>}

        {error && <div className="error-banner">{error}</div>}

        <FormIncomplete reasons={missing} />

        <div className="modal-actions">
          <button className="btn ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={missing.length > 0}>
            Record
          </button>
        </div>
      </Modal>
    </>
  )
}
