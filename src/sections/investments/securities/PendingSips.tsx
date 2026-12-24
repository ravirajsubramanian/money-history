// The mutual-fund SIP to-do list: SIP deductions that have already left the
// bank account but whose purchase (units and NAV) has not been recorded yet.
// Entering the NAV records a buy of units = amount ÷ NAV with no funding
// account — the SIP action already moved the money. Shown on both the
// Investments page and the Dashboard, per issue #3.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { FormIncomplete } from '../../../ui/FormIncomplete'
import { pendingSipActions } from './logic'
import type { StoreApi } from '../../../core/useStore'
import { useReopen } from '../../../core/reopen'
import { useRoutePath } from '../../../core/routePath'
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
  initialNav,
  onClose,
  onConfirm,
}: {
  action: Action
  accounts: StoreApi['accounts']
  // The draft an undo restores; explicit opens start empty.
  initialNav: string
  onClose: () => void
  onConfirm: (nav: number) => boolean
}) => {
  const [nav, setNav] = useState(initialNav)
  const [error, setError] = useState<string | null>(null)
  const from = accounts.find((a) => a.id === action.accountIdFrom)
  const parsed = parseFloat(nav)
  // The derived units must be a finite positive number: a pathological NAV
  // could overflow the division, and an invalid purchase must not clear the
  // to-do. One short reason per missing or wrong field — the single source
  // of truth for the save gate; it mirrors the same units check.
  const parsedUnits =
    Number.isFinite(parsed) && parsed > 0 ? action.amount / parsed : NaN
  const missing: string[] = []
  if (!Number.isFinite(parsed)) {
    missing.push('Enter the NAV as a number.')
  } else if (parsed <= 0) {
    missing.push('The NAV must be greater than zero.')
  } else if (parsedUnits === 0) {
    // A huge NAV underflows the division to zero units — the fix is a
    // smaller NAV, not a larger one.
    missing.push(
      'The NAV is so large the derived units round to zero — enter a smaller NAV.',
    )
  } else if (!(Number.isFinite(parsedUnits) && parsedUnits > 0)) {
    missing.push('The NAV makes the derived units overflow — enter a larger NAV.')
  }

  const save = () => {
    if (missing.length > 0) {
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
        {missing.length === 0 && (
          <p className="muted small">
            Units purchased: {parsedUnits.toFixed(4)}
          </p>
        )}
      </div>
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
          Record purchase
        </button>
      </div>
    </Modal>
  )
}

export const PendingSips = ({ store }: Props) => {
  // The open NAV modal and the draft it reopens with after an undo.
  const [navFor, setNavFor] = useState<{
    action: Action
    nav: string
  } | null>(null)
  const routePath = useRoutePath()
  // An undo of "SIP purchase recorded" restores the draft and reopens the
  // originating form — even when the purchase removed the last pending SIP
  // (the store restore brings the to-do back first).
  useReopen(store, 'sip-nav', (draft) => {
    const d = draft as { action: Action; nav: string }
    setNavFor({ action: d.action, nav: d.nav })
  })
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
              onClick={() => setNavFor({ action: a, nav: '' })}
              aria-label={`Enter NAV for SIP of ${formatCurrency(a.amount, a.currency)} on ${a.date}`}
            >
              Enter NAV
            </button>
          </li>
        ))}
      </ul>
      {navFor && (
        <SipNavModal
          key={navFor.action.id}
          action={navFor.action}
          accounts={store.accounts}
          initialNav={navFor.nav}
          onClose={() => setNavFor(null)}
          onConfirm={(nav) => {
            const tx = store.recordSipPurchase(navFor.action.id, nav)
            if (tx) {
              const action = navFor.action
              setNavFor(null)
              // The store holds the draft: undoing rolls the store back and
              // reopens this form with the NAV still filled in.
              store.notify('SIP purchase recorded', {
                path: routePath,
                form: 'sip-nav',
                draft: { action, nav: String(nav) },
              })
              return true
            }
            return false
          }}
        />
      )}
    </section>
  )
}