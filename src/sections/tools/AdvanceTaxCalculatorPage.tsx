// Advance-tax calculator page (issue #55): income inputs — slab rate,
// bank interest, dividends, equity / gold-ETF / debt-fund gains, and the
// advance tax already paid — with a live results breakdown from total
// earnings to what is left to pay. The inputs are saved in the store and
// reopened on the next visit. The tool is standalone: none of these
// numbers are read from the app's other records.
import { useMemo, useState } from 'react'
import type { StoreApi } from '../../core/useStore'
import {
  computeAdvanceTaxEstimate,
  newCalculatorEntry,
  SLAB_RATE_OPTIONS,
  validateAdvanceTaxCalculatorInputs,
} from './logic'
import type {
  AdvanceTaxCalculatorInputs,
  CalculatorCategoryKey,
  CalculatorEntry,
} from './types'
import { formatCurrency } from '../../shared/format'

// One row of the calculator form. Amounts are held as strings while typed;
// they become numbers only when the estimate is computed or saved.
interface FormEntry {
  id: string
  name: string
  amount: string
}

// The form sections, in display order: what each category is and how the
// estimate taxes it.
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
    hint: 'Stocks or equity funds sold within 1 year — taxed at 20%.',
    nameLabel: 'Stock / fund (optional)',
    amountLabel: 'Short-term gain (₹)',
  },
  {
    key: 'equityLongTerm',
    label: 'Equity — long-term capital gains',
    hint: 'Stocks or equity funds held over 1 year — taxed at 12.5% over the ₹1,25,000 exemption.',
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
    hint: 'Gold ETF units held over 1 year — taxed at 12.5% over the ₹1,25,000 exemption.',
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

export const AdvanceTaxCalculatorPage = ({ store }: { store: StoreApi }) => {
  // The form starts from the saved inputs so a save is reopened intact.
  const [slabRatePct, setSlabRatePct] = useState(store.tools.advanceTaxCalc.slabRatePct)
  const [form, setForm] = useState(() =>
    fromSavedInputs(store.tools.advanceTaxCalc),
  )
  const [saveError, setSaveError] = useState<string | null>(null)

  // The inputs as they stand in the form: an amount left empty counts as 0,
  // and any text that is not a number falls back to 0 so the live estimate
  // never breaks while typing — the save is what validates.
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
      lists[key] = form[key].map((e) => {
        const parsed = e.amount.trim() === '' ? 0 : parseFloat(e.amount)
        return {
          id: e.id,
          name: e.name.trim(),
          amount: Number.isFinite(parsed) ? parsed : 0,
        }
      })
    }
    return { slabRatePct, ...lists }
  }, [slabRatePct, form])

  const estimate = useMemo(
    () => computeAdvanceTaxEstimate(formInputs),
    [formInputs],
  )

  const addEntry = (key: CalculatorCategoryKey) =>
    setForm((prev) => ({
      ...prev,
      [key]: [...prev[key], { id: newCalculatorEntry().id, name: '', amount: '' }],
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

  // Every amount the user typed must parse to a number ≥ 0; the slab rate
  // is always one of the offered options, so only amounts can fail here.
  const save = () => {
    const bad = CATEGORIES.some(({ key }) =>
      form[key].some((e) => {
        if (e.amount.trim() === '') return false
        const parsed = parseFloat(e.amount)
        return !Number.isFinite(parsed) || parsed < 0
      }),
    )
    if (bad) {
      setSaveError('Every amount must be a number of ₹0 or more.')
      return
    }
    const inputs = formInputs
    try {
      validateAdvanceTaxCalculatorInputs(inputs)
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save the inputs.')
      return
    }
    setSaveError(null)
    store.saveAdvanceTaxCalculator(inputs)
    store.notify('Calculator inputs saved')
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
                  placeholder={amountLabel}
                  onChange={(e) =>
                    updateEntry(key, entry.id, { amount: e.target.value })
                  }
                />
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

        {saveError && <div className="error-banner">{saveError}</div>}
        <button className="btn primary" onClick={save}>
          Save inputs
        </button>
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
              <td>
                Slab-rate income (interest, dividends, gold ETF short-term,
                debt funds) × {slabRatePct}%
              </td>
              <td>{formatCurrency(estimate.slabIncome)}</td>
              <td>{formatCurrency(estimate.taxOnSlabIncome)}</td>
            </tr>
            <tr>
              <td>
                Equity short-term gains × {20}%
              </td>
              <td>{formatCurrency(estimate.equityShortTermGains)}</td>
              <td>{formatCurrency(estimate.taxOnEquityShortTerm)}</td>
            </tr>
            <tr>
              <td>
                Long-term gains (equity + gold ETF) — {formatCurrency(estimate.ltcgExemptionApplied)} of the
                ₹1,25,000 exemption used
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
              <td>{estimate.balance > 0 ? 'Balance to pay' : estimate.balance < 0 ? 'Overpaid — refund due' : 'Nothing further to pay'}</td>
              <td>
                <span className={estimate.balance < 0 ? 'history-delta up' : undefined}>
                  {formatCurrency(Math.abs(estimate.balance))}
                </span>
              </td>
              <td>—</td>
            </tr>
          </tbody>
        </table>
        <p className="muted small">
          A simplified estimate: slab-rate income is taxed at the chosen
          marginal rate, equity short-term gains at 20%, and long-term gains
          over the ₹1,25,000 exemption at 12.5%. No cess, surcharge or full
          slabs computation is modelled.
        </p>
      </section>
    </div>
  )
}