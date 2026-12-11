import { useMemo, useState } from 'react'
import { Modal } from './Modal'
import { StoreApi } from '../useStore'
import { Action } from '../types'
import { todayISO, formatCurrency } from '../format'
import { accountBalance, isValidAmountFor } from '../storeLogic'
import { CURRENCY } from '../config'

interface Props {
  store: StoreApi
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
  // bill type, and an existing fixed-deposit selection is kept when switching
  // to the FD type. A no-op click on the already-active type is ignored so the
  // current selection is never wiped by accident.
  const changeType = (next: Action['type']) => {
    if (next === type) return
    setType(next)
    setAccountIdFrom('')
    const keepsTo =
      (next === 'creditBill' &&
        store.accounts.some(
          (a) => a.id === accountIdTo && a.accountType === 'credit_card',
        )) ||
      (next === 'fixedDeposit' &&
        store.accounts.some(
          (a) => a.id === accountIdTo && a.accountType === 'fixed_deposit',
        ))
    if (!keepsTo) setAccountIdTo('')
  }

  const accounts = store.accounts
  const creditCards = accounts.filter((a) => a.accountType === 'credit_card')
  const fixedDeposits = accounts.filter(
    (a) => a.accountType === 'fixed_deposit',
  )
  // Salary deposits and transfer sources are bank accounts; credit cards are
  // debt accounts, so they're offered only as a bill's target / payoff's dest.
  const bankAccounts = accounts.filter((a) => a.accountType === 'savings')

  // Distinct salary sources seen before, offered as autocomplete suggestions.
  const recentSources = useMemo(() => {
    const seen = new Set<string>()
    for (const a of store.actions) {
      if (a.type === 'salary' && a.sourceLabel) seen.add(a.sourceLabel)
    }
    return [...seen].sort()
  }, [store.actions])

  // Live preview of how this action will change account balances.
  const amt = parseFloat(amount)
  const isCreditBill = type === 'creditBill'
  // A credit-card bill is entered as a negative amount; other actions positive.
  const hasAmount = isValidAmountFor(type, amt)
  const preview = useMemo(() => {
    // A credit-card bill is a negative amount; other actions are positive.
    if (!isValidAmountFor(type, amt)) return null
    const lines: string[] = []
    const to = accounts.find((a) => a.id === accountIdTo)
    if (to) {
      const projected = accountBalance(to, store.actions) + amt
      lines.push(
        `${to.name} will become ${formatCurrency(projected, to.currency)}`,
      )
    }
    if (type === 'transfer' || type === 'fixedDeposit') {
      // Only show a transfer preview when both accounts are chosen and they
      // are different; suppress the preview for a same-account "transfer".
      const from = accounts.find((a) => a.id === accountIdFrom)
      if (from && accountIdTo && from.id !== accountIdTo) {
        const projected = accountBalance(from, store.actions) - amt
        lines.push(
          `${from.name} will become ${formatCurrency(projected, from.currency)}`,
        )
      }
    }
    // For creditBill the destination projection above already uses the
    // signed (negative) amount. For fixedDeposit, money leaves the bank
    // account and lands in the FD.
    return lines.length > 0 ? lines.join(' · ') : null
  }, [amt, accounts, accountIdTo, accountIdFrom, store.actions, type])

  const save = () => {
    try {
      store.addAction({
        type,
        date,
        amount: parseFloat(amount),
        currency,
        accountIdFrom:
          type === 'transfer' || type === 'fixedDeposit'
            ? accountIdFrom || null
            : null,
        accountIdTo,
        sourceLabel: sourceLabel.trim(),
        notes,
      })
      resetForm()
      setOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record action.')
    }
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
              className={`segmented-btn ${type === 'fixedDeposit' ? 'active' : ''}`}
              onClick={() => changeType('fixedDeposit')}
            >
              Fixed deposit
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

        {type === 'fixedDeposit' ? (
          <div className="field two-col">
            <div>
              <label htmlFor="cf-fd-from">From (bank account)</label>
              <select
                id="cf-fd-from"
                value={accountIdFrom}
                onChange={(e) => setAccountIdFrom(e.target.value)}
              >
                <option value="">Select…</option>
                {bankAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cf-fd-to">Fixed deposit</label>
              <select
                id="cf-fd-to"
                value={accountIdTo}
                onChange={(e) => setAccountIdTo(e.target.value)}
              >
                <option value="">Select…</option>
                {fixedDeposits.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            {fixedDeposits.length === 0 && (
              <p className="muted small">
                No fixed deposits yet — add one from the Accounts page first.
              </p>
            )}
          </div>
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
                {bankAccounts.map((a) => (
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

        <div className="modal-actions">
          <button className="btn ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={!hasAmount}>
            Record
          </button>
        </div>
      </Modal>
    </>
  )
}
