// Correct an account's balance: shows the current derived balance and lets
// the user enter the correct figure with an optional reason. Saving records
// a balance-correction entry in the account's history (old balance, new
// balance, reason) — never a silent overwrite. A correction is dated the
// day it is made; earlier as-of views are unchanged.
import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import { FormIncomplete } from '../../ui/FormIncomplete'
import type { StoreApi } from '../../core/useStore'
import { accountBalance, correctBalanceReasons } from './logic'
import { formatCurrency, formatDate } from '../../shared/format'
import type { Account } from './types'

interface Props {
  store: StoreApi
  account: Account
  onClose: () => void
}

export const CorrectBalanceModal = ({ store, account, onClose }: Props) => {
  const { actions, investments } = store
  const current = accountBalance(account, actions, investments)
  const [balance, setBalance] = useState(String(current))
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const corrected = parseFloat(balance)
  // The single source of truth for the save gate: the same pure reasons the
  // store validator enforces, so a refused save is explained before the
  // click. The adjustment preview shows what will be recorded.
  const missing = correctBalanceReasons(current, corrected)
  const adjustment = Number.isFinite(corrected) ? corrected - current : null

  const corrections = account.corrections ?? []
  const history = [...corrections].reverse() // newest first

  const save = () => {
    if (missing.length > 0) {
      setError(missing[0])
      return
    }
    try {
      store.correctBalance(account.id, {
        newBalance: corrected,
        reason: reason.trim() === '' ? undefined : reason.trim(),
      })
      store.notify('Balance corrected')
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not correct balance.')
    }
  }

  return (
    <Modal open title={`Correct balance — ${account.name}`} onClose={onClose}>
      <div className="field">
        <label>Current balance</label>
        <div className="account-item-balance">
          {formatCurrency(current, account.currency)}
        </div>
        <p className="muted small">
          Derived from the opening balance, recorded actions and corrections.
        </p>
      </div>
      <div className="field">
        <label htmlFor="correct-balance">Correct balance *</label>
        <input
          id="correct-balance"
          type="number"
          step="0.01"
          value={balance}
          onChange={(e) => setBalance(e.target.value)}
        />
        {adjustment !== null && adjustment !== 0 && (
          <p className="muted small">
            Adjustment: {adjustment > 0 ? '+' : '−'}
            {formatCurrency(Math.abs(adjustment), account.currency)}
          </p>
        )}
        <p className="muted small">
          The correction applies from today; earlier views are unchanged.
        </p>
      </div>
      <div className="field">
        <label htmlFor="correct-balance-reason">Reason (optional)</label>
        <input
          id="correct-balance-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Untracked interest credit"
        />
      </div>

      {history.length > 0 && (
        <div className="field">
          <label>Correction history</label>
          <ul className="correction-history">
            {history.map((c) => (
              <li key={c.id} className="muted small">
                {formatDate(c.date)} · {formatCurrency(c.oldBalance, account.currency)} →{' '}
                {formatCurrency(c.newBalance, account.currency)}
                {c.reason ? ` · ${c.reason}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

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
          Correct balance
        </button>
      </div>
    </Modal>
  )
}