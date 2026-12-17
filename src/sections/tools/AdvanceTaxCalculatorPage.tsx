// Advance-tax calculator page (issue #55): income inputs — slab rate,
// bank interest, dividends, equity / gold-ETF / debt-fund gains, and the
// advance tax already paid — with a live results breakdown from total
// earnings to what is left to pay. The inputs are saved in the store and
// reopened on the next visit. The tool is standalone: none of these
// numbers are read from the app's other records (not even the Tax
// section's slab rate — the calculator is deliberately disconnected).
import { useMemo, useState } from 'react'
import type { StoreApi } from '../../core/useStore'
import { useReopen } from '../../core/reopen'
import { useRoutePath } from '../../core/routePath'
import { Modal } from '../../ui/Modal'
import {
  computeAdvanceTaxEstimate,
  createEmptyAdvanceTaxCalculator,
  EQUITY_SHORT_TERM_RATE_PCT,
  LONG_TERM_EXEMPTION,
  LONG_TERM_RATE_PCT,
  SLAB_RATE_OPTIONS,
  validateAdvanceTaxCalculatorInputs,
} from './logic'
import type {
  AdvanceTaxCalculatorInputs,
  CalculatorCategoryKey,
  CalculatorEntry,
} from './types'
import { newId } from '../../shared/ids'
import { formatCurrency } from '../../shared/format'

// One row of the calculator form. Amounts are held as strings while typed;
// they become numbers only when the estimate is computed or saved.
interface FormEntry {
  id: string
  name: string
  amount: string
}

// The form sections, in display order: what each category is and how the
// estimate taxes it. The rate wording interpolates the constants from
// logic.ts so the prose cannot drift from the math.
const CATEGORIES: {
  key: CalculatorCategoryKey
  label: string
  hint: string
  nameLabel: string
  amountLabel: string
}[] = [
  {
    key: 'bankInterest',
    label: 'Bank & deposit interest',
    hint: 'Interest from savings accounts, fixed deposits and similar — taxed at your slab rate.',
    nameLabel: 'Bank / source (optional)',
    amountLabel: 'Interest (₹)',
  },
  {
    key: 'dividends',
    label: 'Dividends',
    hint: 'Dividends received — taxed at your slab rate.',
    nameLabel: 'Payer / source (optional)',
    amountLabel: 'Dividend (₹)',
  },
  {
    key: 'equityShortTerm',
    label: 'Equity — short-term capital gains',
    hint: `Stocks or equity funds sold within 1 year — taxed at ${EQUITY_SHORT_TERM_RATE_PCT}%.`,
    nameLabel: 'Stock / fund (optional)',
    amountLabel: 'Short-term gain (₹)',
  },
  {
    key: 'equityLongTerm',
    label: 'Equity — long-term capital gains',
    hint: `Stocks or equity funds held over 1 year — taxed at ${LONG_TERM_RATE_PCT}% over the ${formatCurrency(LONG_TERM_EXEMPTION)} exemption.`,
    nameLabel: 'Stock / fund (optional)',
    amountLabel: 'Long-term gain (₹)',
  },
  {
    key: 'goldEtfShortTerm',
    label: 'Gold ETF — short-term gains',
    hint: 'Gold ETF units sold within 1 year — taxed at your slab rate.',
    nameLabel: 'Fund (optional)',
    amountLabel: 'Short-term gain (₹)',
  },
  {
    key: 'goldEtfLongTerm',
    label: 'Gold ETF — long-term gains',
    hint: `Gold ETF units held over 1 year — taxed at ${LONG_TERM_RATE_PCT}%; the ${formatCurrency(LONG_TERM_EXEMPTION)} long-term exemption is equity-only and does not apply.`,
    nameLabel: 'Fund (optional)',
    amountLabel: 'Long-term gain (₹)',
  },
  {
    key: 'debtFunds',
    label: 'Debt funds',
    hint: 'Debt-fund gains — taxed at your slab rate at every holding period.',
    nameLabel: 'Fund (optional)',
    amountLabel: 'Gain (₹)',
  },
  {
    key: 'advanceTaxPaid',
    label: 'Advance tax already paid',
    hint: 'Advance tax instalments already paid — subtracted from the estimate.',
    nameLabel: 'Remarks (optional)',
    amountLabel: 'Amount paid (₹)',
  },
]

const toFormEntries = (entries: CalculatorEntry[]): FormEntry[] =>
  entries.map((e) => ({ id: e.id, name: e.name, amount: String(e.amount) }))

// An amount field is in a bad-input state when it is not genuinely blank
// but does not parse to a finite number of ₹0 or more. The live estimate
// treats such a field as zero meanwhile and shows a field error; the save
// is blocked until the entry is corrected or cleared (a genuinely blank
// amount still saves as zero).
const isBadAmount = (amount: string): boolean => {
  if (amount.trim() === '') return false
  const parsed = Number(amount)
  return !Number.isFinite(parsed) || parsed < 0
}

const emptyForm = (): Record<CalculatorCategoryKey, FormEntry[]> => ({
  bankInterest: [],
  dividends: [],
  equityShortTerm: [],
  equityLongTerm: [],
  goldEtfShortTerm: [],
  goldEtfLongTerm: [],
  debtFunds: [],
  advanceTaxPaid: [],
})

const fromSavedInputs = (
  inputs: AdvanceTaxCalculatorInputs,
): Record<CalculatorCategoryKey, FormEntry[]> => {
  const form = emptyForm()
  for (const { key } of CATEGORIES) {
    form[key] = toFormEntries(inputs[key])
  }
  return form
}

// The clear undo draft: the raw pre-clear form and slab rate, so undoing
// a clear refills the form with exactly what was typed — including
// unsaved edits and unparseable amounts — rather than the saved set.
interface ClearUndoDraft {
  kind: 'clear-form'
  slabRatePct: number
  form: Record<CalculatorCategoryKey, FormEntry[]>
}

// A comparable shape of the form: trimmed names and numeric amounts, so
// '50000.50' typed and the stored 50000.5 compare equal and only a real
// edit counts as unsaved.
const formSignature = (
  slabRatePct: number,
  form: Record<CalculatorCategoryKey, FormEntry[]>,
): string =>
  JSON.stringify({
    slabRatePct,
    ...Object.fromEntries(
      CATEGORIES.map(({ key }) => [
        key,
        form[key].map((e) => [
          e.name.trim(),
          e.amount.trim() === '' ? 0 : Number(e.amount),
        ]),
      ]),
    ),
  })

export const AdvanceTaxCalculatorPage = ({ store }: { store: StoreApi }) => {
  const routePath = useRoutePath()
  // The form starts from the saved inputs so a save is reopened intact.
  const [slabRatePct, setSlabRatePct] = useState(store.tools.advanceTaxCalc.slabRatePct)
  const [form, setForm] = useState(() =>
    fromSavedInputs(store.tools.advanceTaxCalc),
  )
  const [saveError, setSaveError] = useState<string | null>(null)
  const [confirmingClear, setConfirmingClear] = useState(false)

  // Undo reopens: a save rides the previously saved inputs in the reopen
  // request (undo restores those), while a clear rides the raw pre-clear
  // form (undo restores exactly what was typed, saved or not). Either
  // way undo restores the controls and the estimate along with the store.
  useReopen(store, 'advance-tax-calculator', (draft) => {
    if (
      typeof draft === 'object' &&
      draft !== null &&
      'kind' in draft &&
      (draft as { kind: unknown }).kind === 'clear-form'
    ) {
      const d = draft as ClearUndoDraft
      setSlabRatePct(d.slabRatePct)
      setForm(d.form)
      setSaveError(null)
      return
    }
    const d = draft as AdvanceTaxCalculatorInputs
    setSlabRatePct(d.slabRatePct)
    setForm(fromSavedInputs(d))
    setSaveError(null)
  })

  // The inputs as they stand in the form: an amount left empty counts as
  // 0, and any amount in the bad-input state (unparseable or negative)
  // also falls back to 0 so the live estimate never breaks while typing —
  // the save is what validates.
  const formInputs = useMemo<AdvanceTaxCalculatorInputs>(() => {
    // The lists are built first as a plain record, then spread with the
    // slab rate — indexing the inputs object by a category key directly is
    // a union-keyed write TypeScript refuses.
    const lists: Record<CalculatorCategoryKey, CalculatorEntry[]> = {
      bankInterest: [],
      dividends: [],
      equityShortTerm: [],
      equityLongTerm: [],
      goldEtfShortTerm: [],
      goldEtfLongTerm: [],
      debtFunds: [],
      advanceTaxPaid: [],
    }
    for (const { key } of CATEGORIES) {
      lists[key] = form[key].map((e) => ({
        id: e.id,
        name: e.name.trim(),
        amount:
          isBadAmount(e.amount) || e.amount.trim() === ''
            ? 0
            : Number(e.amount),
      }))
    }
    return { slabRatePct, ...lists }
  }, [slabRatePct, form])

  const estimate = useMemo(
    () => computeAdvanceTaxEstimate(formInputs),
    [formInputs],
  )

  // The form has drifted from the saved set: edits are only kept when
  // "Save inputs" is pressed, so say so.
  const hasUnsavedChanges =
    formSignature(slabRatePct, form) !==
    formSignature(
      store.tools.advanceTaxCalc.slabRatePct,
      fromSavedInputs(store.tools.advanceTaxCalc),
    )

  const addEntry = (key: CalculatorCategoryKey) =>
    setForm((prev) => ({
      ...prev,
      [key]: [...prev[key], { id: newId(), name: '', amount: '' }],
    }))

  const updateEntry = (
    key: CalculatorCategoryKey,
    id: string,
    patch: Partial<FormEntry>,
  ) =>
    setForm((prev) => ({
      ...prev,
      [key]: prev[key].map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }))

  const removeEntry = (key: CalculatorCategoryKey, id: string) =>
    setForm((prev) => ({
      ...prev,
      [key]: prev[key].filter((e) => e.id !== id),
    }))

  // The save path builds the inputs from the raw form strings — an amount
  // that does not parse stays NaN and is what the validator refuses — and
  // leaves the amount rule to the single pure validator in logic.ts. The
  // live estimate above is the only place unparseable text is coerced.
  const save = () => {
    const lists: Record<CalculatorCategoryKey, CalculatorEntry[]> = {
      bankInterest: [],
      dividends: [],
      equityShortTerm: [],
      equityLongTerm: [],
      goldEtfShortTerm: [],
      goldEtfLongTerm: [],
      debtFunds: [],
      advanceTaxPaid: [],
    }
    for (const { key } of CATEGORIES) {
      lists[key] = form[key].map((e) => ({
        id: e.id,
        name: e.name.trim(),
        amount: e.amount.trim() === '' ? 0 : Number(e.amount),
      }))
    }
    const inputs: AdvanceTaxCalculatorInputs = { slabRatePct, ...lists }
    try {
      validateAdvanceTaxCalculatorInputs(inputs)
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save the inputs.')
      return
    }
    setSaveError(null)
    // The pre-operation inputs ride along so undo refills the form with
    // what was saved before this save.
    const prev = store.tools.advanceTaxCalc
    store.saveAdvanceTaxCalculator(inputs)
    store.notify('Calculator inputs saved', {
      path: routePath,
      form: 'advance-tax-calculator',
      draft: prev,
    })
  }

  // Clearing wipes the whole saved set — the confirmation dialog is the
  // project's delete convention, and the save toast's undo window restores
  // the previous inputs either way.
  const clearInputs = () => {
    // The raw pre-clear form rides along so undo refills the form with
    // what was typed, not merely what was saved.
    const clearUndo: ClearUndoDraft = { kind: 'clear-form', slabRatePct, form }
    store.saveAdvanceTaxCalculator(createEmptyAdvanceTaxCalculator())
    setSlabRatePct(SLAB_RATE_OPTIONS[0])
    setForm(emptyForm())
    setSaveError(null)
    setConfirmingClear(false)
    store.notify('Calculator inputs cleared', {
      path: routePath,
      form: 'advance-tax-calculator',
      draft: clearUndo,
    })
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Advance Tax Calculator</h1>
      </div>
      <p className="muted">
        Enter income and gains by hand to estimate the tax and what advance
        tax is still to pay. Nothing here is connected to the records kept
        elsewhere in the app.
      </p>

      <section className="widget" aria-label="Calculator inputs">
        <h2 className="widget-title">Inputs</h2>
        <div className="field">
          <label htmlFor="calc-slab-rate">Income tax slab rate</label>
          <select
            id="calc-slab-rate"
            value={slabRatePct}
            onChange={(e) => setSlabRatePct(Number(e.target.value))}
          >
            {SLAB_RATE_OPTIONS.map((rate) => (
              <option key={rate} value={rate}>
                {rate}%
              </option>
            ))}
          </select>
        </div>

        {CATEGORIES.map(({ key, label, hint, nameLabel, amountLabel }) => (
          <div className="field" key={key}>
            <h3 className="calc-category-title">{label}</h3>
            <p className="muted small">{hint}</p>
            {form[key].map((entry, index) => (
              <div className="calc-entry-row" key={entry.id}>
                <input
                  type="text"
                  value={entry.name}
                  aria-label={`${label} ${index + 1}: ${nameLabel}`}
                  placeholder={nameLabel}
                  onChange={(e) =>
                    updateEntry(key, entry.id, { name: e.target.value })
                  }
                />
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={entry.amount}
                  aria-label={`${label} ${index + 1}: ${amountLabel}`}
                  aria-invalid={isBadAmount(entry.amount) || undefined}
                  aria-describedby={
                    isBadAmount(entry.amount)
                      ? `calc-amount-error-${entry.id}`
                      : undefined
                  }
                  placeholder={amountLabel}
                  onChange={(e) =>
                    updateEntry(key, entry.id, { amount: e.target.value })
                  }
                />
                {isBadAmount(entry.amount) && (
                  <p
                    className="calc-field-error"
                    id={`calc-amount-error-${entry.id}`}
                    role="alert"
                  >
                    Enter an amount of ₹0 or more.
                  </p>
                )}
                <button
                  className="text-link danger"
                  aria-label={`Remove ${label} ${index + 1}`}
                  onClick={() => removeEntry(key, entry.id)}
                >
                  Remove
                </button>
              </div>
            ))}
            <button
              className="btn ghost"
              onClick={() => addEntry(key)}
            >
              + Add {label}
            </button>
          </div>
        ))}

        {hasUnsavedChanges && (
          <p className="muted small">
            Unsaved changes — press Save inputs to keep them.
          </p>
        )}
        {saveError && <div className="error-banner">{saveError}</div>}
        <div className="calc-actions">
          <button className="btn primary" onClick={save}>
            Save inputs
          </button>
          <button
            className="btn ghost"
            onClick={() => setConfirmingClear(true)}
          >
            Clear inputs
          </button>
        </div>
      </section>

      <section className="widget" aria-label="Calculator results">
        <h2 className="widget-title">Results</h2>
        <table className="history-table">
          <thead>
            <tr>
              <th>What is taxed</th>
              <th>Amount</th>
              <th>Tax</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Bank &amp; deposit interest</td>
              <td>{formatCurrency(estimate.bankInterest)}</td>
              <td>—</td>
            </tr>
            <tr>
              <td>Dividends</td>
              <td>{formatCurrency(estimate.dividends)}</td>
              <td>—</td>
            </tr>
            <tr>
              <td>Gold ETF short-term gains</td>
              <td>{formatCurrency(estimate.goldEtfShortTerm)}</td>
              <td>—</td>
            </tr>
            <tr>
              <td>Debt funds</td>
              <td>{formatCurrency(estimate.debtFunds)}</td>
              <td>—</td>
            </tr>
            <tr>
              <td>
                Slab-rate income × {slabRatePct}%
              </td>
              <td>{formatCurrency(estimate.slabIncome)}</td>
              <td>{formatCurrency(estimate.taxOnSlabIncome)}</td>
            </tr>
            <tr>
              <td>
                Equity short-term gains × {EQUITY_SHORT_TERM_RATE_PCT}%
              </td>
              <td>{formatCurrency(estimate.equityShortTermGains)}</td>
              <td>{formatCurrency(estimate.taxOnEquityShortTerm)}</td>
            </tr>
            <tr>
              <td>Equity long-term gains</td>
              <td>{formatCurrency(estimate.equityLongTerm)}</td>
              <td>—</td>
            </tr>
            <tr>
              <td>Gold ETF long-term gains</td>
              <td>{formatCurrency(estimate.goldEtfLongTerm)}</td>
              <td>—</td>
            </tr>
            <tr>
              <td>
                Long-term gains (equity + gold ETF) —{' '}
                {formatCurrency(estimate.ltcgExemptionApplied)} of the{' '}
                {formatCurrency(LONG_TERM_EXEMPTION)} equity exemption used
              </td>
              <td>{formatCurrency(estimate.longTermGains)}</td>
              <td>{formatCurrency(estimate.taxOnLongTerm)}</td>
            </tr>
            <tr>
              <td>Total earnings</td>
              <td>{formatCurrency(estimate.totalEarnings)}</td>
              <td>{formatCurrency(estimate.totalTax)}</td>
            </tr>
            <tr>
              <td>Advance tax already paid</td>
              <td>{formatCurrency(estimate.advanceTaxPaid)}</td>
              <td>—</td>
            </tr>
            <tr>
              <td>
                {estimate.balance > 0
                  ? 'Balance to pay'
                  : estimate.balance < 0
                    ? 'Overpaid — refund due'
                    : 'Nothing further to pay'}
              </td>
              <td>
                <span
                  className={
                    estimate.balance < 0 ? 'calc-balance overpaid' : undefined
                  }
                >
                  {formatCurrency(Math.abs(estimate.balance))}
                </span>
              </td>
              <td>—</td>
            </tr>
          </tbody>
        </table>
        <p className="muted small">
          A simplified estimate: slab-rate income is taxed at the chosen
          marginal rate, equity short-term gains at{' '}
          {EQUITY_SHORT_TERM_RATE_PCT}%, equity long-term gains over the{' '}
          {formatCurrency(LONG_TERM_EXEMPTION)} exemption (gold-ETF
          long-term gains get no exemption) at {LONG_TERM_RATE_PCT}%. No
          cess, surcharge or full slabs computation is modelled.
        </p>
      </section>

      {confirmingClear && (
        <Modal
          open
          title="Clear calculator inputs?"
          onClose={() => setConfirmingClear(false)}
        >
          <p>
            Every entered category and the saved slab rate will be reset to
            empty. You can undo this for 10 seconds afterwards through the
            notification.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setConfirmingClear(false)}
            >
              Cancel
            </button>
            <button className="btn primary" onClick={clearInputs}>
              Clear inputs
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}