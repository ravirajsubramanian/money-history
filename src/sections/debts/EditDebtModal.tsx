// Edit an existing debt: the same fields as the add form, with the debt's
// current values pre-filled. Saving replaces the debt's fields (validated
// by the store); the id, currency and payment history never change.
import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { FormIncomplete } from '../../ui/FormIncomplete'
import { debtPaid } from './logic'
import type { StoreApi } from '../../core/useStore'
import { debtCategoryLabel } from '../../shared/labels'
import type { AddDebtPayload, Debt, DebtCategory } from './types'

interface Props {
  store: StoreApi
  debt: Debt
  onClose: () => void
}

// The debt categories, in form order; the display name comes from the
// shared debtCategoryLabel so there is one spelling per concept.
const DEBT_CATEGORIES: DebtCategory[] = ['mortgage', 'loan', 'other']

export const EditDebtModal = ({ store, debt, onClose }: Props) => {
  const [name, setName] = useState(debt.name)
  const [category, setCategory] = useState<DebtCategory>(debt.category)
  const [amount, setAmount] = useState(String(debt.originalAmount))
  const [startDate, setStartDate] = useState(debt.startDate)
  const [emiAmount, setEmiAmount] = useState(
    debt.emiAmount === null ? '' : String(debt.emiAmount),
  )
  const [provider, setProvider] = useState(debt.provider ?? '')
  const [accountNumber, setAccountNumber] = useState(
    debt.accountNumber ?? '',
  )
  const [tenure, setTenure] = useState(debt.tenure ?? '')
  const [completionDate, setCompletionDate] = useState(
    debt.completionDate ?? '',
  )
  const [notes, setNotes] = useState(debt.notes)
  const [error, setError] = useState<string | null>(null)

  const amt = parseFloat(amount)
  // The single source of truth for the save gate: mirrors the rules
  // validateUpdateDebt enforces (via validateAddDebt plus the payment-
  // history checks), so a refused edit is explained before the click.
  const missing: string[] = []
  if (name.trim().length === 0) {
    missing.push('The debt name is required.')
  }
  if (!Number.isFinite(amt)) {
    missing.push('Enter the original amount as a number.')
  } else if (amt <= 0) {
    missing.push('The original amount must be greater than zero.')
  }
  if (startDate === '') {
    missing.push('The start date is required.')
  }
  const emi = parseFloat(emiAmount)
  if (
    emiAmount.trim() !== '' &&
    (!Number.isFinite(emi) || emi <= 0)
  ) {
    missing.push(
      'The EMI amount must be greater than zero, or leave it empty for no EMI.',
    )
  }
  if (completionDate && completionDate < startDate) {
    missing.push(
      'The loan completion date cannot be before the start date.',
    )
  }
  if (debt.payments.some((p) => p.date < startDate)) {
    missing.push(
      'Payments were recorded before this date — the start date cannot move past them.',
    )
  }
  if (Number.isFinite(amt) && amt > 0 && amt < debtPaid(debt)) {
    missing.push(
      'The original amount cannot be less than what has already been repaid.',
    )
  }

  const save = () => {
    try {
      const payload: AddDebtPayload = {
        name: name.trim(),
        category,
        currency: debt.currency,
        originalAmount: amt,
        startDate,
        emiAmount: emiAmount.trim() === '' ? null : parseFloat(emiAmount),
        provider,
        accountNumber,
        tenure,
        completionDate,
        notes: notes.trim(),
      }
      store.updateDebt(debt.id, payload)
      store.notify('Debt updated')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update debt.')
    }
  }

  return (
    <Modal open title={`Edit ${debt.name}`} onClose={onClose}>
      <div className="field">
        <label htmlFor="debt-edit-name">Name *</label>
        <input
          id="debt-edit-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="debt-edit-category">Category</label>
        <select
          id="debt-edit-category"
          value={category}
          onChange={(e) => setCategory(e.target.value as DebtCategory)}
        >
          {DEBT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {debtCategoryLabel(cat)}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="debt-edit-amount">Original amount *</label>
        <input
          id="debt-edit-amount"
          type="number"
          min="0"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="debt-edit-start">Start date</label>
        <input
          id="debt-edit-start"
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="debt-edit-emi">EMI amount (optional)</label>
        <input
          id="debt-edit-emi"
          type="number"
          min="0"
          step="0.01"
          value={emiAmount}
          onChange={(e) => setEmiAmount(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="debt-edit-provider">Loan provider (optional)</label>
        <input
          id="debt-edit-provider"
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="debt-edit-account-number">
          Loan account number (optional)
        </label>
        <input
          id="debt-edit-account-number"
          value={accountNumber}
          onChange={(e) => setAccountNumber(e.target.value)}
        />
      </div>

      <div className="field two-col">
        <div>
          <label htmlFor="debt-edit-tenure">Tenure (optional)</label>
          <input
            id="debt-edit-tenure"
            value={tenure}
            onChange={(e) => setTenure(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="debt-edit-completion">
            Loan completion date (optional)
          </label>
          <input
            id="debt-edit-completion"
            type="date"
            value={completionDate}
            onChange={(e) => setCompletionDate(e.target.value)}
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="debt-edit-notes">Notes (optional)</label>
        <textarea
          id="debt-edit-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <p className="muted small">
        The payment history is never changed here. The edit can be undone for
        10 seconds via the notification toast.
      </p>

      {error && <div className="error-banner">{error}</div>}

      <FormIncomplete reasons={missing} />

      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          onClick={save}
          disabled={missing.length > 0}
        >
          Save changes
        </button>
      </div>
    </Modal>
  )
}