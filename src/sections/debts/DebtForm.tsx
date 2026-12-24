// Add a new debt (liability): a mortgage loan or another (non-mortgage) loan,
// with or without EMIs. Credit cards are accounts, listed in the Debts
// section, so they are deliberately not a debt category.
import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { FormIncomplete } from '../../ui/FormIncomplete'
import type { StoreApi } from '../../core/useStore'
import { useReopen } from '../../core/reopen'
import { useRoutePath } from '../../core/routePath'
import { CURRENCY } from '../../config'
import { todayISO } from '../../shared/format'
import { debtCategoryLabel } from '../../shared/labels'
import type { DebtCategory } from './types'

interface Props {
  store: StoreApi
}

// The submitted draft, held by the store so an undo can refill the form
// with it even after a route change unmounted this component.
interface DebtDraft {
  name: string
  category: DebtCategory
  amount: string
  startDate: string
  emiAmount: string
  provider: string
  accountNumber: string
  tenure: string
  completionDate: string
  notes: string
}

// The debt categories, in form order; the display name comes from the
// shared debtCategoryLabel so there is one spelling per concept.
const DEBT_CATEGORIES: DebtCategory[] = ['mortgage', 'loan', 'other']

export const DebtForm = ({ store }: Props) => {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [category, setCategory] = useState<DebtCategory>('loan')
  const [amount, setAmount] = useState('')
  const [startDate, setStartDate] = useState(todayISO())
  const [emiAmount, setEmiAmount] = useState('')
  const [provider, setProvider] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [tenure, setTenure] = useState('')
  const [completionDate, setCompletionDate] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const resetForm = () => {
    setName('')
    setCategory('loan')
    setAmount('')
    setStartDate(todayISO())
    setEmiAmount('')
    setProvider('')
    setAccountNumber('')
    setTenure('')
    setCompletionDate('')
    setNotes('')
    setError(null)
  }

  const openAdd = () => {
    resetForm()
    setOpen(true)
  }

  const amt = parseFloat(amount)
  // The single source of truth for the save gate: each entry names the
  // field and what is wrong or missing, and is shown under the button.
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

  const routePath = useRoutePath()

  const save = () => {
    try {
      store.addDebt({
        name: name.trim(),
        category,
        currency: CURRENCY,
        originalAmount: amt,
        startDate,
        emiAmount: emiAmount.trim() === '' ? null : parseFloat(emiAmount),
        provider,
        accountNumber,
        tenure,
        completionDate,
        notes: notes.trim(),
      })
      setOpen(false)
      // Undo rolls the store back, reactivates this route and reopens the
      // form with the submitted draft restored; explicit opens stay fresh.
      store.notify('Debt added', {
        path: routePath,
        form: 'debt',
        draft: {
          name,
          category,
          amount,
          startDate,
          emiAmount,
          provider,
          accountNumber,
          tenure,
          completionDate,
          notes,
        },
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add debt.')
    }
  }

  useReopen(store, 'debt', (draft) => {
    const d = draft as DebtDraft
    setName(d.name)
    setCategory(d.category)
    setAmount(d.amount)
    setStartDate(d.startDate)
    setEmiAmount(d.emiAmount)
    setProvider(d.provider)
    setAccountNumber(d.accountNumber)
    setTenure(d.tenure)
    setCompletionDate(d.completionDate)
    setNotes(d.notes)
    setError(null)
    setOpen(true)
  })

  return (
    <>
      <button className="btn primary" onClick={openAdd}>
        + Add Debt
      </button>
      <Modal open={open} title="Add Debt" onClose={() => setOpen(false)}>
        <div className="field">
          <label htmlFor="debt-name">Name *</label>
          <input
            id="debt-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Home mortgage"
          />
        </div>

        <div className="field">
          <label htmlFor="debt-category">Category</label>
          <select
            id="debt-category"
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
          <label htmlFor="debt-amount">Original amount *</label>
          <input
            id="debt-amount"
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="What was owed at the start"
          />
        </div>

        <div className="field">
          <label htmlFor="debt-start">Start date</label>
          <input
            id="debt-start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="debt-emi">EMI amount (optional)</label>
          <input
            id="debt-emi"
            type="number"
            min="0"
            step="0.01"
            value={emiAmount}
            onChange={(e) => setEmiAmount(e.target.value)}
            placeholder="Leave empty if there is no EMI"
          />
        </div>

        <div className="field">
          <label htmlFor="debt-provider">Loan provider (optional)</label>
          <input
            id="debt-provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            placeholder="e.g. HDFC Bank"
          />
        </div>

        <div className="field">
          <label htmlFor="debt-account-number">Loan account number (optional)</label>
          <input
            id="debt-account-number"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
          />
        </div>

        <div className="field two-col">
          <div>
            <label htmlFor="debt-tenure">Tenure (optional)</label>
            <input
              id="debt-tenure"
              value={tenure}
              onChange={(e) => setTenure(e.target.value)}
              placeholder="e.g. 20 years"
            />
          </div>
          <div>
            <label htmlFor="debt-completion">Loan completion date (optional)</label>
            <input
              id="debt-completion"
              type="date"
              value={completionDate}
              onChange={(e) => setCompletionDate(e.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="debt-notes">Notes (optional)</label>
          <textarea
            id="debt-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. account numbers, mortgage details, location…"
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
            Add debt
          </button>
        </div>
      </Modal>
    </>
  )
}
