// The bond fields of the add-investment form: face-value units with a
// coupon rate and maturity. The initial buy is recorded in the same call
// (same pattern as funding an FD from a bank account). Readiness and the
// field JSX live here; the save dispatch lives in InvestmentForm.
import { COUPON_FREQUENCY_LABEL } from '../../../shared/labels'
import { todayISO } from '../../../shared/format'
import { CURRENCY } from '../../../config'
import type { Account } from '../../accounts/types'
import type { AddBondPayload, CouponFrequency } from './types'

// The string-state bag the bond fields drive; parsed at save time.
export interface BondFormValues {
  name: string
  issuer: string
  faceValuePerUnit: string
  couponRatePct: string
  couponFrequency: CouponFrequency
  issueDate: string
  maturityDate: string
  fundingAccountId: string
  initialUnits: string
  initialUnitPrice: string
}

export const emptyBondValues = (): BondFormValues => ({
  name: '',
  issuer: '',
  faceValuePerUnit: '',
  couponRatePct: '',
  couponFrequency: 'yearly',
  issueDate: todayISO(),
  maturityDate: '',
  fundingAccountId: '',
  initialUnits: '',
  initialUnitPrice: '',
})

export const canSaveBond = (values: BondFormValues): boolean => {
  const face = parseFloat(values.faceValuePerUnit)
  const coupon = parseFloat(values.couponRatePct)
  const units = parseFloat(values.initialUnits)
  const price = parseFloat(values.initialUnitPrice)
  return (
    values.name.trim().length > 0 &&
    Number.isFinite(face) &&
    face > 0 &&
    Number.isFinite(coupon) &&
    coupon >= 0 &&
    values.maturityDate !== '' &&
    values.fundingAccountId !== '' &&
    Number.isFinite(units) &&
    units > 0 &&
    Number.isFinite(price) &&
    price >= 0
  )
}

// The store payload for a new bond: the string bag parsed at save time.
// Callers gate on canSaveBond first.
export const bondPayload = (values: BondFormValues): AddBondPayload => ({
  name: values.name.trim(),
  currency: CURRENCY,
  issuer: values.issuer.trim(),
  faceValuePerUnit: parseFloat(values.faceValuePerUnit),
  couponRatePct: parseFloat(values.couponRatePct),
  couponFrequency: values.couponFrequency,
  issueDate: values.issueDate,
  maturityDate: values.maturityDate,
  fundingAccountId: values.fundingAccountId,
  initialUnits: parseFloat(values.initialUnits),
  initialUnitPrice: parseFloat(values.initialUnitPrice),
})

interface Props {
  values: BondFormValues
  update: (patch: Partial<BondFormValues>) => void
  bankAccounts: Account[]
}

export const BondFields = ({ values, update, bankAccounts }: Props) => {
  return (
    <>
      <div className="field">
        <label htmlFor="bond-name">Name *</label>
        <input
          id="bond-name"
          value={values.name}
          onChange={(e) => update({ name: e.target.value })}
          placeholder="e.g. Govt Bond 2029"
        />
      </div>

      <div className="field">
        <label htmlFor="bond-issuer">Issuer</label>
        <input
          id="bond-issuer"
          value={values.issuer}
          onChange={(e) => update({ issuer: e.target.value })}
          placeholder="e.g. Govt of India"
        />
      </div>

      <div className="field two-col">
        <div>
          <label htmlFor="bond-face">Face value / unit *</label>
          <input
            id="bond-face"
            type="number"
            min="0"
            step="0.01"
            value={values.faceValuePerUnit}
            onChange={(e) => update({ faceValuePerUnit: e.target.value })}
            placeholder="e.g. 1000"
          />
        </div>
        <div>
          <label htmlFor="bond-coupon">Coupon rate % p.a. *</label>
          <input
            id="bond-coupon"
            type="number"
            min="0"
            step="0.01"
            value={values.couponRatePct}
            onChange={(e) => update({ couponRatePct: e.target.value })}
            placeholder="e.g. 7.5"
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="bond-frequency">Coupon frequency</label>
        <select
          id="bond-frequency"
          value={values.couponFrequency}
          onChange={(e) =>
            update({
              couponFrequency: e.target.value as CouponFrequency,
            })
          }
        >
          {(Object.keys(COUPON_FREQUENCY_LABEL) as CouponFrequency[]).map(
            (freq) => (
              <option key={freq} value={freq}>
                {COUPON_FREQUENCY_LABEL[freq]}
              </option>
            ),
          )}
        </select>
      </div>
      <div className="field two-col">
        <div>
          <label htmlFor="bond-issue">Issue date</label>
          <input
            id="bond-issue"
            type="date"
            value={values.issueDate}
            onChange={(e) => update({ issueDate: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="bond-maturity">Maturity date *</label>
          <input
            id="bond-maturity"
            type="date"
            value={values.maturityDate}
            onChange={(e) => update({ maturityDate: e.target.value })}
          />
        </div>
      </div>

      <div className="field">
        <label htmlFor="bond-funding">Funded from (bank account) *</label>
        <select
          id="bond-funding"
          value={values.fundingAccountId}
          onChange={(e) => update({ fundingAccountId: e.target.value })}
        >
          <option value="">Select…</option>
          {bankAccounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        {bankAccounts.length === 0 && (
          <p className="muted small">
            No bank accounts yet — add one from the Accounts page first.
          </p>
        )}
        <p className="muted small">
          The initial buy is paid from this account.
        </p>
      </div>

      <div className="field two-col">
        <div>
          <label htmlFor="bond-units">Initial units *</label>
          <input
            id="bond-units"
            type="number"
            min="0"
            step="0.01"
            value={values.initialUnits}
            onChange={(e) => update({ initialUnits: e.target.value })}
            placeholder="e.g. 10"
          />
        </div>
        <div>
          <label htmlFor="bond-price">Buy price / unit *</label>
          <input
            id="bond-price"
            type="number"
            min="0"
            step="0.01"
            value={values.initialUnitPrice}
            onChange={(e) => update({ initialUnitPrice: e.target.value })}
            placeholder="e.g. 1000"
          />
        </div>
      </div>
    </>
  )
}