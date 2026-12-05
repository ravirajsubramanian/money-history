import { useState } from 'react'
import { Modal } from './Modal'
import { StoreApi } from '../useStore'
import { Action } from '../types'
import { todayISO } from '../format'

interface Props {
  store: StoreApi
}

export const CashFlowForm = ({ store }: Props) => {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<Action['type']>('salary')
  const [date, setDate] = useState(todayISO())
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('INR')
  const [sourceLabel, setSourceLabel] = useState('')
  const [accountIdTo, setAccountIdTo] = useState('')
  const [accountIdFrom, setAccountIdFrom] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const resetForm = () => {
    setType('salary')
    setDate(todayISO())
    setAmount('')
    setCurrency('INR')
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

  const accounts = store.accounts

  const save = () => {
    try {
      store.addAction({
        type,
        date,
        amount: parseFloat(amount),
        currency,
        accountIdFrom: type === 'transfer' ? accountIdFrom || null : null,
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

  const hasAmount = amount && parseFloat(amount) > 0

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
              onClick={() => setType('salary')}
            >
              Income (salary)
            </button>
            <button
              type="button"
              className={`segmented-btn ${type === 'transfer' ? 'active' : ''}`}
              onClick={() => setType('transfer')}
            >
              Transfer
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
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>

        {type === 'salary' ? (
          <div className="field">
            <label htmlFor="cf-source">From (external source)</label>
            <input
              id="cf-source"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              placeholder="e.g. Acme Corp"
            />
          </div>
        ) : (
          <div className="field two-col">
            <div>
              <label htmlFor="cf-from">From</label>
              <select id="cf-from" value={accountIdFrom} onChange={(e) => setAccountIdFrom(e.target.value)}>
                <option value="">Select…</option>
                {accounts.map((a) => (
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
              {accounts.map((a) => (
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
