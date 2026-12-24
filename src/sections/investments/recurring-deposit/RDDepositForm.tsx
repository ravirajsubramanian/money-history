// Record one monthly deposit against a recurring deposit. The money is
// always drawn from the deposit's funding account, so the form only needs
// the date and the amount paid.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { FormIncomplete } from '../../../ui/FormIncomplete'
import { validateRDDeposit } from './logic'
import type { StoreApi } from '../../../core/useStore'
import { useReopen } from '../../../core/reopen'
import { useRoutePath } from '../../../core/routePath'
import { formatCurrency, todayISO } from '../../../shared/format'
import type { RecurringDepositInvestment } from './types'

interface Props {
  store: StoreApi
  investment: RecurringDepositInvestment
}

// The submitted draft, held by the store (not by this component) so it
// survives the deletion or unmounting of the holding card and of the route:
// an undo restores the investment and reopens this form with the draft.
interface RDDepositDraft {
  date: string
  amount: string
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
  // The single source of truth for the save gate.
  const missing: string[] = []
  if (date === '') {
    missing.push('The deposit date is required.')
  }
  if (!Number.isFinite(amt)) {
    missing.push('Enter the amount paid as a number.')
  } else if (amt <= 0) {
    missing.push('The amount paid must be greater than zero.')
  }

  const routePath = useRoutePath()
  // One form per deposit: the reopen id carries the investment, so an undo
  // reopens the form of the RD the instalment was recorded against.
  const formId = `rd-deposit:${investment.id}`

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
    // Undo rolls the store back, reactivates this route and reopens this
    // form with the submitted draft restored; explicit opens stay fresh.
    store.notify('Instalment recorded', {
      path: routePath,
      form: formId,
      draft: { date, amount },
    })
  }

  useReopen(store, formId, (draft) => {
    const d = draft as RDDepositDraft
    setDate(d.date)
    setAmount(d.amount)
    setError(null)
    setOpen(true)
  })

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

        <FormIncomplete reasons={missing} />

        <div className="modal-actions">
          <button className="btn ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={save}
            disabled={missing.length > 0}
          >
            Record deposit
          </button>
        </div>
      </Modal>
    </>
  )
}
