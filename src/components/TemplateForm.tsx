import { useState } from 'react'
import { Modal } from './Modal'
import { StoreApi } from '../useStore'

interface Props {
  store: StoreApi
}

export const TemplateForm = ({ store }: Props) => {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<'salary' | 'transfer'>('salary')
  const [dayOfMonth, setDayOfMonth] = useState('1')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('INR')
  const [sourceLabel, setSourceLabel] = useState('')
  const [accountIdTo, setAccountIdTo] = useState('')
  const [accountIdFrom, setAccountIdFrom] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const accounts = store.accounts

  const resetForm = () => {
    setType('salary')
    setDayOfMonth('1')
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

  const save = () => {
    try {
      store.createTemplate({
        type,
        dayOfMonth: Number(dayOfMonth),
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
      setError(e instanceof Error ? e.message : 'Could not create template.')
    }
  }

  const hasAmount = amount && parseFloat(amount) > 0

  return (
    <>
      <button className="btn ghost" onClick={openAdd}>
        + Recurring template
      </button>
      <Modal open={open} title="Create recurring template" onClose={() => setOpen(false)}>
        <p className="muted small">
          Templates are not applied automatically. When a pending repeat appears you'll mark it
          paid manually.
        </p>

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
          <label htmlFor="tf-day">Recurring day of month *</label>
          <input
            id="tf-day"
            type="number"
            min="1"
            max="31"
            value={dayOfMonth}
            onChange={(e) => setDayOfMonth(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="tf-amount">Amount *</label>
          <input
            id="tf-amount"
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>

        {type === 'salary' ? (
          <div className="field">
            <label htmlFor="tf-source">From (external source)</label>
            <input
              id="tf-source"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              placeholder="e.g. Acme Corp"
            />
          </div>
        ) : (
          <div className="field two-col">
            <div>
              <label htmlFor="tf-from">From</label>
              <select id="tf-from" value={accountIdFrom} onChange={(e) => setAccountIdFrom(e.target.value)}>
                <option value="">Select…</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tf-to">To</label>
              <select id="tf-to" value={accountIdTo} onChange={(e) => setAccountIdTo(e.target.value)}>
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
            <label htmlFor="tf-deposit">Deposit into</label>
            <select id="tf-deposit" value={accountIdTo} onChange={(e) => setAccountIdTo(e.target.value)}>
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
          <label htmlFor="tf-notes">Notes</label>
          <input
            id="tf-notes"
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
            Create template
          </button>
        </div>
      </Modal>
    </>
  )
}
