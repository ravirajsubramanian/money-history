// The mutual-fund SIP to-do list: SIP deductions that have already left the
// bank account but whose purchase (units and NAV) has not been recorded yet.
// Entering the NAV records a buy of units = amount ÷ NAV with no funding
// account — the SIP action already moved the money. Shown on both the
// Investments page and the Dashboard, per issue #3.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { pendingSipActions } from './logic'
import type { StoreApi } from '../../../core/useStore'
import { formatCurrency, formatDate } from '../../../shared/format'
import type { Action } from '../../cash-flow/types'

interface Props {
  store: StoreApi
}

// The NAV entry modal for one SIP deduction. Units are derived from the NAV,
// so only the NAV is asked for.
const SipNavModal = ({
  action,
  accounts,
  onClose,
  onConfirm,
}: {
  action: Action
  accounts: StoreApi['accounts']
  onClose: () => void
  onConfirm: (nav: number) => boolean
}) => {
  const [nav, setNav] = useState('')
  const [error, setError] = useState<string | null>(null)
  const from = accounts.find((a) => a.id === action.accountIdFrom)
  const parsed = parseFloat(nav)
  // The derived units must be a finite positive number: a pathological NAV
  // could overflow the division, and an invalid purchase must not clear the
  // to-do.
  const parsedUnits =
    Number.isFinite(parsed) && parsed > 0 ? action.amount / parsed : NaN
  const canSave = Number.isFinite(parsedUnits) && parsedUnits > 0

  const save = () => {
    if (!canSave) {
      setError('NAV must be greater than zero.')
      return
    }
    if (!onConfirm(parsed)) {
      setError('Could not record the purchase.')
    }
  }

  return (
    <Modal open title="Record SIP purchase" onClose={onClose}>
      <p className="muted small">
        {formatDate(action.date)} · {formatCurrency(action.amount, action.currency)}
        {from ? ` left ${from.name}` : ''}. The money is already out of your
        bank account — enter the NAV the deduction was made at and the units
        are derived from it.
      </p>
      <div className="field">
        <label htmlFor="sip-nav">NAV per unit *</label>
        <input
          id="sip-nav"
          type="number"
          min="0"
          step="any"
          value={nav}
          onChange={(e) => setNav(e.target.value)}
          placeholder="NAV"
        />
        {canSave && (
          <p className="muted small">
            Units purchased: {parsedUnits.toFixed(4)}
          </p>
        )}
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" onClick={save} disabled={!canSave}>
          Record purchase
        </button>
      </div>
    </Modal>
  )
}

export const PendingSips = ({ store }: Props) => {
  const [navFor, setNavFor] = useState<Action | null>(null)
  const pending = pendingSipActions(store)
  if (pending.length === 0) return null

  const fundName = (action: Action): string =>
    store.investments.find((i) => i.id === action.investmentId)?.name ??
    'unknown fund'

  return (
    <section className="widget pending-sips" aria-label="SIPs awaiting purchase entry">
      <h2 className="widget-title">SIPs awaiting purchase entry</h2>
      <p className="muted small">
        These mutual-fund SIP deductions have left your bank account, but the
        units they bought are not recorded yet. Enter the NAV to complete each
        one.
      </p>
      <ul className="account-list">
        {pending.map((a) => (
          <li key={a.id} className="account-item">
            <div>
              <div className="account-item-name">
                SIP – {fundName(a)}
              </div>
              <div className="muted small">
                {formatDate(a.date)} ·{' '}
                {formatCurrency(a.amount, a.currency)}
              </div>
            </div>
            <button
              className="btn ghost"
              onClick={() => setNavFor(a)}
              aria-label={`Enter NAV for SIP of ${formatCurrency(a.amount, a.currency)} on ${a.date}`}
            >
              Enter NAV
            </button>
          </li>
        ))}
      </ul>
      {navFor && (
        <SipNavModal
          action={navFor}
          accounts={store.accounts}
          onClose={() => setNavFor(null)}
          onConfirm={(nav) => {
            const tx = store.recordSipPurchase(navFor.id, nav)
            if (tx) {
              setNavFor(null)
              store.notify('SIP purchase recorded')
              return true
            }
            return false
          }}
        />
      )}
    </section>
  )
}