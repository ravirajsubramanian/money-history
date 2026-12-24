// Record a buy or redeem against a stocks / mutual-funds holding. A buy can
// draw from a bank or broker account or carry no transaction at all (an
// existing holding entered without money moving); a redeem must pay into a
// bank or broker account.
import { useState } from 'react'
import { Modal } from '../../../ui/Modal'
import { FormIncomplete } from '../../../ui/FormIncomplete'
import { validateSecurityTransaction } from './logic'
import type { StoreApi } from '../../../core/useStore'
import { useReopen } from '../../../core/reopen'
import { useRoutePath } from '../../../core/routePath'
import { todayISO } from '../../../shared/format'
import type { SecurityInvestment, SecurityKind } from './types'

interface Props {
  store: StoreApi
  investment: SecurityInvestment
}

const KIND_LABEL: Record<SecurityKind, string> = {
  buy: 'Buy',
  redeem: 'Redeem',
}

// The submitted draft, held by the store so an undo can refill the form
// with it even after the holding card (or the route) unmounted it.
interface SecurityTxDraft {
  kind: SecurityKind
  date: string
  units: string
  unitPrice: string
  accountIdFrom: string
  accountIdTo: string
}

export const SecurityTxForm = ({ store, investment }: Props) => {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<SecurityKind>('buy')
  const [date, setDate] = useState(todayISO())
  const [units, setUnits] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [accountIdFrom, setAccountIdFrom] = useState('')
  const [accountIdTo, setAccountIdTo] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Cash accounts that can move money for a security transaction.
  const cashAccounts = store.accounts.filter(
    (a) => a.accountType === 'savings' || a.accountType === 'broker',
  )

  const resetForm = () => {
    setKind('buy')
    setDate(todayISO())
    setUnits('')
    setUnitPrice('')
    setAccountIdFrom('')
    setAccountIdTo('')
    setError(null)
  }

  const openAdd = () => {
    resetForm()
    setOpen(true)
  }

  const priceLabel = investment.type === 'mutual_fund' ? 'NAV' : 'Price'

  const u = parseFloat(units)
  const p = parseFloat(unitPrice)
  // One short reason per missing or wrong field — the single source of
  // truth for the save gate. A redeem must name the account the money
  // lands in; a buy may have none.
  const missing: string[] = []
  if (date === '') {
    missing.push('The date is required.')
  }
  if (!Number.isFinite(u)) {
    missing.push('Enter the units as a number.')
  } else if (u <= 0) {
    missing.push('The units must be greater than zero.')
  }
  if (!Number.isFinite(p)) {
    missing.push(`Enter the ${priceLabel} per unit as a number.`)
  } else if (p <= 0) {
    missing.push(`The ${priceLabel} per unit must be greater than zero.`)
  }
  if (kind === 'redeem' && accountIdTo === '') {
    missing.push('Choose the account the money is redeemed into.')
  }

  const routePath = useRoutePath()
  // One form per holding: the reopen id carries the holding, so an undo
  // reopens the form of the holding the transaction was recorded against.
  const formId = `security-tx:${investment.id}`

  const save = () => {
    const payload = {
      date,
      kind,
      units: u,
      unitPrice: p,
      accountIdFrom:
        kind === 'buy' && accountIdFrom !== '' ? accountIdFrom : null,
      accountIdTo: kind === 'redeem' ? accountIdTo : '',
    }
    // Validate against the holding first so the message shown comes from
    // this call: store.error only updates on the next render, so reading it
    // right after a failed record would show a stale (or null) message.
    try {
      validateSecurityTransaction(store, investment, payload)
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not record the transaction.',
      )
      return
    }
    const result = store.recordSecurityTransaction(investment.id, payload)
    if (result) {
      setOpen(false)
      // Undo rolls the store back, reactivates this route and reopens the
      // form with the submitted draft restored; explicit opens stay fresh.
      store.notify('Transaction recorded', {
        path: routePath,
        form: formId,
        draft: {
          kind,
          date,
          units,
          unitPrice,
          accountIdFrom,
          accountIdTo,
        },
      })
    }
    // A refusal is explained by the app-level error banner (store.error).
  }

  useReopen(store, formId, (draft) => {
    const d = draft as SecurityTxDraft
    setKind(d.kind)
    setDate(d.date)
    setUnits(d.units)
    setUnitPrice(d.unitPrice)
    setAccountIdFrom(d.accountIdFrom)
    setAccountIdTo(d.accountIdTo)
    setError(null)
    setOpen(true)
  })

  return (
    <>
      <button
        className="text-link"
        onClick={openAdd}
        aria-label={`Record transaction for ${investment.name}`}
      >
        + Record transaction
      </button>
      <Modal
        open={open}
        title={`Record transaction – ${investment.name}`}
        onClose={() => setOpen(false)}
      >
        <div className="field">
          <label>Kind</label>
          <div className="segmented">
            {(Object.keys(KIND_LABEL) as SecurityKind[]).map((k) => (
              <button
                key={k}
                type="button"
                className={`segmented-btn ${kind === k ? 'active' : ''}`}
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
              >
                {KIND_LABEL[k]}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label htmlFor="tx-date">Date</label>
          <input
            id="tx-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>

        <div className="field two-col">
          <div>
            <label htmlFor="tx-units">Units *</label>
            <input
              id="tx-units"
              type="number"
              min="0"
              step="any"
              value={units}
              onChange={(e) => setUnits(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="tx-price">{priceLabel} per unit *</label>
            <input
              id="tx-price"
              type="number"
              min="0"
              step="any"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              placeholder={investment.type === 'mutual_fund' ? 'NAV' : 'share price'}
            />
          </div>
        </div>

        {kind === 'buy' ? (
          <div className="field">
            <label htmlFor="tx-from">Bought with (optional)</label>
            <select
              id="tx-from"
              value={accountIdFrom}
              onChange={(e) => setAccountIdFrom(e.target.value)}
            >
              <option value="">No transaction</option>
              {cashAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <p className="muted small">
              Choose a bank or broker account the money came from, or leave
              &ldquo;No transaction&rdquo; for an existing holding.
            </p>
          </div>
        ) : (
          <div className="field">
            <label htmlFor="tx-to">Redeemed into *</label>
            <select
              id="tx-to"
              value={accountIdTo}
              onChange={(e) => setAccountIdTo(e.target.value)}
            >
              <option value="">Select…</option>
              {cashAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        )}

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
            Record {KIND_LABEL[kind].toLowerCase()}
          </button>
        </div>
      </Modal>
    </>
  )
}