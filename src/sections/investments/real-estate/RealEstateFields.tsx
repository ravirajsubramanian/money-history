// The real-estate fields of the add-investment form. Its value starts at
// the purchase price and only changes through an explicit edit — it never
// grows on assumptions. The purchase may optionally draw from a bank
// account; "no transaction" records a property with no tracked funding.
// Readiness lives here; the save dispatch lives in InvestmentForm.
import { todayISO } from '../../../shared/format'
import { CURRENCY } from '../../../config'
import type { Account } from '../../accounts/types'
import type { AddRealEstatePayload } from './types'

// The string-state bag the real-estate fields drive; parsed at save time.
export interface RealEstateFormValues {
  name: string
  location: string
  purchasePrice: string
  purchaseDate: string
  yieldsIncome: boolean
  fundingAccountId: string
  notes: string
}

export const emptyRealEstateValues = (): RealEstateFormValues => ({
  name: '',
  location: '',
  purchasePrice: '',
  purchaseDate: todayISO(),
  yieldsIncome: false,
  fundingAccountId: '',
  notes: '',
})

// One short reason per missing or wrong field — the single source of
// truth for the save gate; canSaveRealEstate is derived from it.
export const missingRealEstate = (values: RealEstateFormValues): string[] => {
  const missing: string[] = []
  if (values.name.trim().length === 0) {
    missing.push('The property name is required.')
  }
  const price = parseFloat(values.purchasePrice)
  if (!Number.isFinite(price)) {
    missing.push('Enter the purchase price as a number.')
  } else if (price <= 0) {
    missing.push('The purchase price must be greater than zero.')
  }
  if (values.purchaseDate === '') {
    missing.push('The purchase date is required.')
  }
  return missing
}

// The form is ready to save when nothing is missing.
export const canSaveRealEstate = (values: RealEstateFormValues): boolean =>
  missingRealEstate(values).length === 0

// The store payload for a new property: the string bag parsed at save
// time. Callers gate on canSaveRealEstate first.
export const realEstatePayload = (
  values: RealEstateFormValues,
): AddRealEstatePayload => ({
  name: values.name.trim(),
  currency: CURRENCY,
  yieldsIncome: values.yieldsIncome,
  location: values.location.trim(),
  purchasePrice: parseFloat(values.purchasePrice),
  purchaseDate: values.purchaseDate,
  fundingAccountId: values.fundingAccountId || null,
  notes: values.notes.trim(),
})

interface Props {
  values: RealEstateFormValues
  update: (patch: Partial<RealEstateFormValues>) => void
  // Only savings accounts can fund a purchase (validateAddRealEstate
  // rejects anything else), so brokers are not offered here.
  bankAccounts: Account[]
}

export const RealEstateFields = ({ values, update, bankAccounts }: Props) => {
  return (
    <>
      <div className="field">
        <label htmlFor="re-name">Name *</label>
        <input
          id="re-name"
          value={values.name}
          onChange={(e) => update({ name: e.target.value })}
          placeholder="e.g. Apartment at Whitefield"
        />
      </div>

      <div className="field">
        <label htmlFor="re-location">Location</label>
        <input
          id="re-location"
          value={values.location}
          onChange={(e) => update({ location: e.target.value })}
          placeholder="e.g. Bengaluru"
        />
      </div>

      <div className="field two-col">
        <div>
          <label htmlFor="re-price">Purchase price *</label>
          <input
            id="re-price"
            type="number"
            min="0"
            step="0.01"
            value={values.purchasePrice}
            onChange={(e) => update({ purchasePrice: e.target.value })}
            placeholder="e.g. 4500000"
          />
        </div>
        <div>
          <label htmlFor="re-date">Purchase date *</label>
          <input
            id="re-date"
            type="date"
            value={values.purchaseDate}
            onChange={(e) => update({ purchaseDate: e.target.value })}
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="re-yields">
          <input
            id="re-yields"
            type="checkbox"
            checked={values.yieldsIncome}
            onChange={(e) => update({ yieldsIncome: e.target.checked })}
          />{' '}
          Gives rent / returns
        </label>
        <p className="muted small">
          Tick for a property that earns income; leave unticked for one
          that doesn&apos;t. Rent itself is not tracked yet.
        </p>
      </div>

      <div className="field">
        <label htmlFor="re-funding">Funded from (bank account)</label>
        <select
          id="re-funding"
          value={values.fundingAccountId}
          onChange={(e) => update({ fundingAccountId: e.target.value })}
        >
          <option value="">No transaction</option>
          {bankAccounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <p className="muted small">
          Pick the bank account the purchase came from, or leave it on
          &ldquo;No transaction&rdquo; for a property with no tracked
          funding.
        </p>
      </div>

      <div className="field">
        <label htmlFor="re-notes">Notes</label>
        <input
          id="re-notes"
          value={values.notes}
          onChange={(e) => update({ notes: e.target.value })}
          placeholder="e.g. registration details, society name…"
        />
      </div>
    </>
  )
}