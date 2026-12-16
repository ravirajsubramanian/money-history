// Tax page: the per-financial-year capital-gains report (issue #39). Shows
// gains, the tax on them at the user's slab rate, the advance tax recorded
// per year, and the balance. Salary income tax is assumed already paid, so
// only the gains from transactions recorded here are taxed.
import { useMemo, useState } from 'react'
import type { StoreApi } from '../../core/useStore'
import { useReopen } from '../../core/reopen'
import { useRoutePath } from '../../core/routePath'
import type { TaxRegime, AdvanceTaxPayment } from './types'
import { Modal } from '../../ui/Modal'
import {
  financialYearOf,
  gainsIncludeForeignCurrencies,
  isValidFinancialYear,
  taxReport,
  taxReportTotals,
  validateAdvanceTax,
  validateUpdateTaxSettings,
} from './logic'
import { formatCurrency, todayISO } from '../../shared/format'

const REGIME_LABEL: Record<TaxRegime, string> = {
  old: 'Old regime',
  new: 'New regime',
}

// The settings values displayed before a save, so an undo of the save
// restores them along with store.tax.
interface TaxSettingsDraft {
  regime: TaxRegime
  slabRatePct: number
}

// The submitted advance-tax draft, restored by an undo of the record so it
// is ready to correct and resubmit.
interface AdvanceTaxDraft {
  amount: string
  notes: string
}

export const TaxPage = ({ store }: { store: StoreApi }) => {
  const { tax } = store
  const routePath = useRoutePath()

  // Settings form state; initialised from the saved settings.
  const [regime, setRegime] = useState<TaxRegime>(tax.regime)
  const [slabRate, setSlabRate] = useState(
    tax.slabRatePct === 0 ? '' : String(tax.slabRatePct),
  )
  const [settingsError, setSettingsError] = useState<string | null>(null)

  // Advance-tax form state; the year defaults to the current one.
  const [fy, setFy] = useState(financialYearOf(todayISO()))
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [paymentError, setPaymentError] = useState<string | null>(null)
  const [deletingPayment, setDeletingPayment] = useState<AdvanceTaxPayment | null>(null)

  const report = useMemo(
    () => taxReport(store.investments, tax),
    [store.investments, tax],
  )
  const totals = taxReportTotals(report)
  const hasForeign = gainsIncludeForeignCurrencies(store.investments)
  const nothingToReport = report.length === 0

  const parsedSlab = parseFloat(slabRate)

  const saveSettings = () => {
    const payload = { regime, slabRatePct: parsedSlab }
    try {
      validateUpdateTaxSettings(payload)
    } catch (e) {
      setSettingsError(
        e instanceof Error ? e.message : 'Could not save the settings.',
      )
      return
    }
    // The displayed values before the save: an undo restores them along
    // with store.tax so the controls never disagree with the store.
    const prev: TaxSettingsDraft = { regime: tax.regime, slabRatePct: tax.slabRatePct }
    store.updateTaxSettings(payload)
    setSettingsError(null)
    store.notify('Tax settings saved', {
      path: routePath,
      form: 'tax-settings',
      draft: prev,
    })
  }

  const canSaveSettings =
    Number.isFinite(parsedSlab) && parsedSlab >= 0 && parsedSlab <= 100

  const savePayment = () => {
    const payload = {
      financialYear: fy.trim(),
      amount: parseFloat(amount),
      notes,
    }
    try {
      validateAdvanceTax(payload)
    } catch (e) {
      setPaymentError(
        e instanceof Error ? e.message : 'Could not record the payment.',
      )
      return
    }
    const payment = store.recordAdvanceTax(payload)
    if (payment) {
      setPaymentError(null)
      // Capture the submitted draft before clearing: an undo restores both
      // fields so it is ready to correct and resubmit.
      const draft: AdvanceTaxDraft = { amount, notes }
      setAmount('')
      setNotes('')
      store.notify('Advance tax recorded', {
        path: routePath,
        form: 'advance-tax',
        draft,
      })
    } else {
      setPaymentError(store.error ?? 'Could not record the payment.')
    }
  }

  // Undo reopens: the settings controls follow store.tax, and the
  // advance-tax fields get their submitted draft back.
  useReopen(store, 'tax-settings', (draft) => {
    const d = draft as TaxSettingsDraft
    setRegime(d.regime)
    setSlabRate(d.slabRatePct === 0 ? '' : String(d.slabRatePct))
  })
  useReopen(store, 'advance-tax', (draft) => {
    const d = draft as AdvanceTaxDraft
    setAmount(d.amount)
    setNotes(d.notes)
  })

  const canSavePayment =
    isValidFinancialYear(fy.trim()) &&
    Number.isFinite(parseFloat(amount)) &&
    parseFloat(amount) > 0

  return (
    <div className="page">
      <div className="page-head">
        <h1>Tax</h1>
      </div>
      <p className="muted">
        Capital gains realised from the transactions recorded in this app,
        taxed at your slab rate per financial year (April–March). Income tax
        on salary is assumed already paid.
      </p>

      <section className="widget" aria-label="Tax settings">
        <h2 className="widget-title">Tax settings</h2>
        <div className="field">
          <label htmlFor="tax-regime">Tax regime</label>
          <select
            id="tax-regime"
            value={regime}
            onChange={(e) => setRegime(e.target.value as TaxRegime)}
          >
            {(Object.keys(REGIME_LABEL) as TaxRegime[]).map((r) => (
              <option key={r} value={r}>
                {REGIME_LABEL[r]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="tax-slab">Current slab rate (%)</label>
          <input
            id="tax-slab"
            type="number"
            min="0"
            max="100"
            step="any"
            value={slabRate}
            onChange={(e) => setSlabRate(e.target.value)}
            placeholder="e.g. 30"
          />
          <p className="muted small">
            Applied to the realised gains as a simple marginal estimate —
            not a full slabs computation.
          </p>
        </div>
        {settingsError && <div className="error-banner">{settingsError}</div>}
        <button
          className="btn primary"
          onClick={saveSettings}
          disabled={!canSaveSettings}
        >
          Save settings
        </button>
      </section>

      <section className="widget" aria-label="Tax report">
        <h2 className="widget-title">Capital gains &amp; tax per year</h2>
        {nothingToReport ? (
          <p className="empty">
            Nothing to report yet. Record redemptions of stocks or mutual
            funds, sales of gold, or advance tax payments, and the per-year
            report will show up here.
          </p>
        ) : (
          <table className="history-table">
            <thead>
              <tr>
                <th>Financial year</th>
                <th>Capital gains</th>
                <th>Tax on gains</th>
                <th>Advance tax</th>
                <th>Balance</th>
              </tr>
            </thead>
            <tbody>
              {report.map((row) => (
                <tr key={row.financialYear}>
                  <td>{row.financialYear}</td>
                  <td>{formatCurrency(row.capitalGains)}</td>
                  <td>{formatCurrency(row.taxOnGains)}</td>
                  <td>{formatCurrency(row.advanceTax)}</td>
                  <td>
                    <span className={row.balance < 0 ? 'history-delta up' : undefined}>
                      {formatCurrency(row.balance)}
                    </span>
                  </td>
                </tr>
              ))}
              <tr>
                <td>Total</td>
                <td>{formatCurrency(totals.capitalGains)}</td>
                <td>{formatCurrency(totals.taxOnGains)}</td>
                <td>{formatCurrency(totals.advanceTax)}</td>
                <td>{formatCurrency(totals.balance)}</td>
              </tr>
            </tbody>
          </table>
        )}
        <p className="muted small">
          A negative balance can mean the advance tax overpaid, or a loss
          year — the simplified model taxes each year&apos;s net gains on its
          own and does not carry losses across years. Bond gains are not
          included — their cost basis is not tracked yet.
        </p>
        {hasForeign && (
          <p className="muted small">
            Includes gains from foreign-currency holdings counted as entered
            — no conversion.
          </p>
        )}
      </section>

      <section className="widget" aria-label="Advance tax">
        <h2 className="widget-title">Advance tax paid</h2>
        <div className="field two-col">
          <div>
            <label htmlFor="advance-fy">Financial year *</label>
            <input
              id="advance-fy"
              type="text"
              value={fy}
              onChange={(e) => setFy(e.target.value)}
              placeholder="2025-26"
            />
          </div>
          <div>
            <label htmlFor="advance-amount">Amount paid (₹) *</label>
            <input
              id="advance-amount"
              type="number"
              min="0.01"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="advance-notes">Notes (optional)</label>
          <input
            id="advance-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        {paymentError && <div className="error-banner">{paymentError}</div>}
        <button
          className="btn primary"
          onClick={savePayment}
          disabled={!canSavePayment}
        >
          Record advance tax
        </button>

        {tax.advanceTaxes.length > 0 && (
          <table className="history-table">
            <thead>
              <tr>
                <th>Financial year</th>
                <th>Amount</th>
                <th>Notes</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {tax.advanceTaxes.map((p) => (
                <tr key={p.id}>
                  <td>{p.financialYear}</td>
                  <td>{formatCurrency(p.amount)}</td>
                  <td>{p.notes || <span className="muted">—</span>}</td>
                  <td>
                    <button
                      className="text-link danger"
                      onClick={() => setDeletingPayment(p)}
                      aria-label={`Delete advance tax of ${p.financialYear}`}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {deletingPayment && (
        <Modal
          open
          title="Delete advance tax payment?"
          onClose={() => setDeletingPayment(null)}
        >
          <p>
            The advance tax of {formatCurrency(deletingPayment.amount)} for{' '}
            {deletingPayment.financialYear} will be removed from the tax on
            gains. You can undo this for a 10 seconds afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeletingPayment(null)}
            >
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeAdvanceTax(deletingPayment.id)
                setDeletingPayment(null)
              }}
            >
              Delete payment
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}