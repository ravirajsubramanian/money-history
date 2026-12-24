// Tax page: the per-financial-year gains and tax report (issue #39). Shows
// the realised gains broken down by section — stocks (including foreign
// stocks and intraday), mutual funds by category and physical gold, each
// split into short- and long-term — the manually entered other
// interest/gains, the tax on them after the set-off of losses, the advance
// tax recorded per year and the balance. Salary income tax is assumed
// already paid.
import { useMemo, useState } from 'react'
import type { StoreApi } from '../../core/useStore'
import { useReopen } from '../../core/reopen'
import { useRoutePath } from '../../core/routePath'
import type {
  AddManualGainPayload,
  ManualGain,
  ManualGainKind,
  TaxRegime,
  AdvanceTaxPayment,
} from './types'
import { Modal } from '../../ui/Modal'
import { FormIncomplete } from '../../ui/FormIncomplete'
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

const MANUAL_GAIN_KIND_LABEL: Record<ManualGainKind, string> = {
  foreign_stock: 'Foreign stocks',
  intraday: 'Intraday',
  other: 'Other interest / gains',
}

// A one-line description of an entry, for the delete confirmation and the
// delete button's label.
const manualGainSummary = (g: ManualGain): string => {
  if (g.kind === 'foreign_stock') {
    return `foreign-stock gains of ${formatCurrency(g.shortTerm + g.longTerm)}`
  }
  if (g.kind === 'intraday') {
    return `intraday gain of ${formatCurrency(g.amount)}`
  }
  return `${g.label} at ${g.taxRatePct}%`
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

// The submitted manual-gain draft, restored by an undo the same way.
interface ManualGainDraft {
  kind: ManualGainKind
  financialYear: string
  shortTerm: string
  longTerm: string
  amount: string
  label: string
  taxRatePct: string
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

  // Manual-gain form state.
  const [gainKind, setGainKind] = useState<ManualGainKind>('foreign_stock')
  const [gainFy, setGainFy] = useState(financialYearOf(todayISO()))
  const [gainShortTerm, setGainShortTerm] = useState('')
  const [gainLongTerm, setGainLongTerm] = useState('')
  const [gainAmount, setGainAmount] = useState('')
  const [gainLabel, setGainLabel] = useState('')
  const [gainTaxRate, setGainTaxRate] = useState('')
  const [gainError, setGainError] = useState<string | null>(null)
  const [deletingGain, setDeletingGain] = useState<ManualGain | null>(null)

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

  // What the settings form still needs: the single source of truth for the
  // save gate — the reasons mirror validateUpdateTaxSettings.
  const settingsMissing: string[] = []
  if (!Number.isFinite(parsedSlab)) {
    settingsMissing.push('Enter the current slab rate.')
  } else if (parsedSlab < 0 || parsedSlab > 100) {
    settingsMissing.push('Slab rate must be between 0 and 100%.')
  }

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

  // What the manual-gain form still needs: the single source of truth for
  // the save gate — the reasons mirror validateAddManualGain for the
  // chosen kind.
  const gainMissing: string[] = []
  if (!isValidFinancialYear(gainFy.trim())) {
    gainMissing.push(
      'Financial year must look like 2025-26 (April to March).',
    )
  }
  if (gainKind === 'foreign_stock') {
    const st = parseFloat(gainShortTerm || '0')
    const lt = parseFloat(gainLongTerm || '0')
    if (st === 0 && lt === 0) {
      gainMissing.push(
        'Enter the short-term or long-term gain amount (at least one, non-zero).',
      )
    }
  } else if (gainKind === 'intraday') {
    const amt = parseFloat(gainAmount)
    if (!Number.isFinite(amt) || amt === 0) {
      gainMissing.push(
        'Enter the intraday gain or loss (a non-zero amount).',
      )
    }
  } else {
    if (!gainLabel.trim()) {
      gainMissing.push('Describe what the interest or gain is.')
    }
    const amt = parseFloat(gainAmount)
    if (!Number.isFinite(amt) || amt === 0) {
      gainMissing.push(
        'Enter the interest or gain amount (a non-zero amount).',
      )
    }
    const rate = parseFloat(gainTaxRate)
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      gainMissing.push('Tax rate must be between 0 and 100%.')
    }
  }

  const saveGain = () => {
    const payload: AddManualGainPayload =
      gainKind === 'foreign_stock'
        ? {
            kind: 'foreign_stock',
            financialYear: gainFy.trim(),
            shortTerm: parseFloat(gainShortTerm || '0'),
            longTerm: parseFloat(gainLongTerm || '0'),
          }
        : gainKind === 'intraday'
          ? {
              kind: 'intraday',
              financialYear: gainFy.trim(),
              amount: parseFloat(gainAmount),
            }
          : {
              kind: 'other',
              financialYear: gainFy.trim(),
              label: gainLabel,
              amount: parseFloat(gainAmount),
              taxRatePct: parseFloat(gainTaxRate),
            }
    const entry = store.addManualGain(payload)
    if (entry) {
      setGainError(null)
      // Capture the submitted draft before clearing: an undo restores the
      // fields so the entry is ready to correct and resubmit.
      const draft: ManualGainDraft = {
        kind: gainKind,
        financialYear: gainFy,
        shortTerm: gainShortTerm,
        longTerm: gainLongTerm,
        amount: gainAmount,
        label: gainLabel,
        taxRatePct: gainTaxRate,
      }
      setGainShortTerm('')
      setGainLongTerm('')
      setGainAmount('')
      setGainLabel('')
      setGainTaxRate('')
      store.notify('Gain recorded', {
        path: routePath,
        form: 'manual-gain',
        draft,
      })
    } else {
      setGainError(store.error ?? 'Could not record the gain.')
    }
  }

  // Undo reopens: the settings controls follow store.tax, the advance-tax
  // and manual-gain fields get their submitted drafts back.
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
  useReopen(store, 'manual-gain', (draft) => {
    const d = draft as ManualGainDraft
    setGainKind(d.kind)
    setGainFy(d.financialYear)
    setGainShortTerm(d.shortTerm)
    setGainLongTerm(d.longTerm)
    setGainAmount(d.amount)
    setGainLabel(d.label)
    setGainTaxRate(d.taxRatePct)
  })

  // What the advance-tax form still needs: the single source of truth for
  // the save gate — the reasons mirror validateAdvanceTax.
  const paymentMissing: string[] = []
  if (!isValidFinancialYear(fy.trim())) {
    paymentMissing.push(
      'Financial year must look like 2025-26 (April to March).',
    )
  }
  if (!Number.isFinite(parseFloat(amount)) || parseFloat(amount) <= 0) {
    paymentMissing.push('Advance tax must be greater than zero.')
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Tax</h1>
      </div>
      <p className="muted">
        Capital gains realised from the transactions recorded in this app,
        plus the foreign-stock, intraday and other interest/gain entries
        entered below, taxed per financial year (April–March). Income tax on
        salary is assumed already paid. Losses are set off against profits
        within the year and are never taxed.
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
        <FormIncomplete reasons={settingsMissing} />
        <button
          className="btn primary"
          onClick={saveSettings}
          disabled={settingsMissing.length > 0}
        >
          Save settings
        </button>
      </section>

      <section className="widget" aria-label="Gains breakdown">
        <h2 className="widget-title">Gains per year, by section</h2>
        {nothingToReport ? (
          <p className="empty">
            Nothing to report yet. Record redemptions of stocks or mutual
            funds, sales of gold, foreign-stock / intraday / other gain
            entries, or advance tax payments, and the per-year report will
            show up here.
          </p>
        ) : (
          report.map((row) => (
            <div key={row.financialYear}>
              <h3>{row.financialYear}</h3>
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Section</th>
                    <th>Item</th>
                    <th>Amount</th>
                    <th>Taxed at</th>
                  </tr>
                </thead>
                <tbody>
                  {row.buckets.length === 0 ? (
                    <tr>
                      <td colSpan={4}>
                        <span className="muted">
                          {row.advanceTax > 0
                            ? 'No net gains — only advance tax recorded.'
                            : 'No net gains to show.'}
                        </span>
                      </td>
                    </tr>
                  ) : (
                    row.buckets.map((b) => (
                      <tr key={b.key}>
                        <td>{b.section}</td>
                        <td>{b.detail}</td>
                        <td>
                          <span className={b.amount < 0 ? 'history-delta up' : undefined}>
                            {formatCurrency(b.amount)}
                          </span>
                        </td>
                        <td>{b.rateLabel}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ))
        )}
        <p className="muted small">
          Short term means held up to 12 months (stocks and equity funds) or
          36 months (debt and gold funds, physical gold); foreign stocks use
          2 years. Losses are shown as negative amounts, are never taxed,
          and are set off against the year&apos;s profits within the
          slab-taxed group — a loss never reduces a gain in a separately
          taxed group (foreign long-term, intraday, other entries). Bond
          gains are not included — their cost basis is not tracked yet.
        </p>
        {hasForeign && (
          <p className="muted small">
            Includes gains from foreign-currency holdings counted as entered
            — no conversion.
          </p>
        )}
      </section>

      <section className="widget" aria-label="Tax report">
        <h2 className="widget-title">Taxable gains &amp; tax per year</h2>
        {nothingToReport ? (
          <p className="empty">Nothing to tax yet.</p>
        ) : (
          <table className="history-table">
            <thead>
              <tr>
                <th>Financial year</th>
                <th>Taxable short term</th>
                <th>Taxable long term</th>
                <th>Other taxable</th>
                <th>Tax</th>
                <th>Advance tax</th>
                <th>Balance</th>
              </tr>
            </thead>
            <tbody>
              {report.map((row) => (
                <tr key={row.financialYear}>
                  <td>{row.financialYear}</td>
                  <td>{formatCurrency(row.taxableShortTerm)}</td>
                  <td>{formatCurrency(row.taxableLongTerm)}</td>
                  <td>{formatCurrency(row.otherTaxable)}</td>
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
                <td>{formatCurrency(totals.taxableShortTerm)}</td>
                <td>{formatCurrency(totals.taxableLongTerm)}</td>
                <td>{formatCurrency(totals.otherTaxable)}</td>
                <td>{formatCurrency(totals.taxOnGains)}</td>
                <td>{formatCurrency(totals.advanceTax)}</td>
                <td>{formatCurrency(totals.balance)}</td>
              </tr>
            </tbody>
          </table>
        )}
        <p className="muted small">
          Within a year, short-term losses are set off against both
          short- and long-term gains and long-term losses against long-term
          gains; losses are not carried across years. Set-off stays inside
          the slab-taxed group: a loss there never reduces the separately
          taxed &quot;Other taxable&quot; amounts — foreign long-term gains,
          intraday gains and the other interest/gain entries are each
          clamped at zero and taxed at their own rate.
        </p>
      </section>

      <section className="widget" aria-label="Other gains">
        <h2 className="widget-title">
          Foreign stocks, intraday &amp; other interest / gains
        </h2>
        <p className="muted small">
          Gains the app cannot derive from its records. Foreign stocks are
          entered in ₹ only — under 2 years is short term (slab rate), 2
          years or more is long term (20%). Intraday gains are taxed at the
          slab rate. Other interest/gains are taxed at the rate entered for
          each entry.
        </p>
        <div className="field">
          <label htmlFor="gain-kind">What is the gain?</label>
          <select
            id="gain-kind"
            value={gainKind}
            onChange={(e) => setGainKind(e.target.value as ManualGainKind)}
          >
            {(Object.keys(MANUAL_GAIN_KIND_LABEL) as ManualGainKind[]).map(
              (k) => (
                <option key={k} value={k}>
                  {MANUAL_GAIN_KIND_LABEL[k]}
                </option>
              ),
            )}
          </select>
        </div>
        <div className="field two-col">
          <div>
            <label htmlFor="gain-fy">Financial year of the gain *</label>
            <input
              id="gain-fy"
              type="text"
              value={gainFy}
              onChange={(e) => setGainFy(e.target.value)}
              placeholder="2025-26"
              aria-required
            />
          </div>
          {gainKind === 'foreign_stock' ? (
            <>
              <div>
                <label htmlFor="gain-st">
                  Short-term gain (₹, under 2 years)
                </label>
                <input
                  id="gain-st"
                  type="number"
                  step="any"
                  value={gainShortTerm}
                  onChange={(e) => setGainShortTerm(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div>
                <label htmlFor="gain-lt">
                  Long-term gain (₹, 2 years or more)
                </label>
                <input
                  id="gain-lt"
                  type="number"
                  step="any"
                  value={gainLongTerm}
                  onChange={(e) => setGainLongTerm(e.target.value)}
                  placeholder="0"
                />
              </div>
            </>
          ) : (
            <div>
              <label htmlFor="gain-amount">
                {gainKind === 'intraday'
                  ? 'Intraday gain / loss (₹) *'
                  : 'Amount (₹) *'}
              </label>
              <input
                id="gain-amount"
                type="number"
                step="any"
                value={gainAmount}
                onChange={(e) => setGainAmount(e.target.value)}
                placeholder={gainKind === 'intraday' ? 'e.g. 12000' : 'e.g. 8000'}
                aria-required
              />
            </div>
          )}
        </div>
        {gainKind === 'foreign_stock' && (
          <p className="muted small">
            Enter at least one of the two amounts as a non-zero number — one
            of them may be blank.
          </p>
        )}
        {gainKind === 'other' && (
          <div className="field two-col">
            <div>
              <label htmlFor="gain-label">What is it? *</label>
              <input
                id="gain-label"
                type="text"
                value={gainLabel}
                onChange={(e) => setGainLabel(e.target.value)}
                placeholder="e.g. FD interest"
                aria-required
              />
            </div>
            <div>
              <label htmlFor="gain-rate">Tax rate (%) *</label>
              <input
                id="gain-rate"
                type="number"
                min="0"
                max="100"
                step="any"
                value={gainTaxRate}
                onChange={(e) => setGainTaxRate(e.target.value)}
                placeholder="e.g. 30"
                aria-required
              />
            </div>
          </div>
        )}
        {gainError && <div className="error-banner">{gainError}</div>}
        <FormIncomplete reasons={gainMissing} />
        <button
          className="btn primary"
          onClick={saveGain}
          disabled={gainMissing.length > 0}
        >
          Record gain
        </button>

        {tax.manualGains.length > 0 && (
          <table className="history-table">
            <thead>
              <tr>
                <th>Financial year</th>
                <th>Kind</th>
                <th>Detail</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {tax.manualGains.map((g) => (
                <tr key={g.id}>
                  <td>{g.financialYear}</td>
                  <td>{MANUAL_GAIN_KIND_LABEL[g.kind]}</td>
                  <td>{manualGainSummary(g)}</td>
                  <td>
                    <button
                      className="text-link danger"
                      onClick={() => setDeletingGain(g)}
                      aria-label={`Delete ${MANUAL_GAIN_KIND_LABEL[g.kind]} gain of ${g.financialYear}`}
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
        <FormIncomplete reasons={paymentMissing} />
        <button
          className="btn primary"
          onClick={savePayment}
          disabled={paymentMissing.length > 0}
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

      {deletingGain && (
        <Modal
          open
          title="Delete this gain entry?"
          onClose={() => setDeletingGain(null)}
        >
          <p>
            The {manualGainSummary(deletingGain)} for{' '}
            {deletingGain.financialYear} will be removed from the tax report.
            You can undo this for a 10 seconds afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeletingGain(null)}
            >
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                store.removeManualGain(deletingGain.id)
                setDeletingGain(null)
              }}
            >
              Delete gain
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}