// Record one monthly deposit against a recurring deposit. The money is
// always drawn from the deposit's funding account, so the form only needs
// the date and the amount paid.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { validateRDDeposit } from './logic'
import type { StoreApi } from '../../../core/useStore'
import { formatCurrency, todayISO } from '../../../shared/format'
import type { RecurringDepositInvestment } from './types'

interface Props {
  store: StoreApi
  investment: RecurringDepositInvestment
}

export const RDDepositForm = ({ store, investment }: Props) => {
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(todayISO())
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<string | null>(null)

  const resetForm = () => {
    setDate(todayISO())
    setAmount('')
    setError(null)
  }

  const openAdd = () => {
    resetForm()
    setOpen(true)
  }

  const amt = parseFloat(amount)
  const canSave = date !== '' && Number.isFinite(amt) && amt > 0

  const save = () => {
    const payload = { date, amount: amt }
    // Validate first so the message shown comes from this call: store.error
    // only updates on the next render.
    try {
      validateRDDeposit(store, investment.id, payload)
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not record the deposit.',
      )
      return
    }
    store.recordRDDeposit(investment.id, payload)
    setOpen(false)
    // Undo rolls the store back and reopens this form with the draft still
    // filled in.
    store.notify('Instalment recorded', () => setOpen(true))
  }

  return (
    <>
      <button
        className="text-link"
        onClick={openAdd}
        aria-label={`Record deposit for ${investment.name}`}
      >
        + Record deposit
      </button>
      <Modal
        open={open}
        title={`Record deposit – ${investment.name}`}
        onClose={() => setOpen(false)}
      >
        <p className="muted small">
          Scheduled {formatCurrency(investment.monthlyAmount, investment.currency)}{' '}
          per month. The money is drawn from{' '}
          {store.accounts.find((a) => a.id === investment.fundingAccountId)?.name ??
            'the funding account'}
          .
        </p>

        <div className="field">
          <label htmlFor="rd-date">Date</label>
          <input
            id="rd-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="rd-amount">
            Amount paid * (scheduled{' '}
            {formatCurrency(investment.monthlyAmount, investment.currency)})
          </label>
          <input
            id="rd-amount"
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>

        {error && <div className="error-banner">{error}</div>}

        <div className="modal-actions">
          <button className="btn ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={!canSave}>
            Record deposit
          </button>
        </div>
      </Modal>
    </>
  )
}
