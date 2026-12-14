// PPF / SSY fields for the add-investment form: principal, funding account,
// interest rate and the lock-in-anchored start date. The maturity date is
// derived from the scheme's lock-in, so it is not entered.
import type { Account } from '../../accounts/types'
import { CURRENCY, LOCK_IN_YEARS } from '../../../config'
import type { InvestmentFormValues } from '../types'
import { LOCK_IN_LABEL } from '../../../shared/labels'
import type {
  AddLockInInvestmentPayload,
  LockInInvestment,
} from './types'

interface Props {
  kind: 'ppf' | 'ssy'
  values: InvestmentFormValues
  update: (patch: Partial<InvestmentFormValues>) => void
  bankAccounts: Account[]
}

// The form is ready to save when the name, a positive principal, a funding
// account and the start date are filled in.
export const canSaveLockIn = (values: InvestmentFormValues): boolean => {
  const amt = parseFloat(values.principal)
  const rate =
    values.interestRatePct.trim() === ''
      ? NaN
      : parseFloat(values.interestRatePct)
  return (
    values.name.trim().length > 0 &&
    Number.isFinite(amt) &&
    amt > 0 &&
    values.fundingAccountId !== '' &&
    Number.isFinite(rate) &&
    rate >= 0 &&
    values.startDate !== ''
  )
}

export const lockInPayload = (
  kind: 'ppf' | 'ssy',
  values: InvestmentFormValues,
): AddLockInInvestmentPayload => ({
  type: kind,
  name: values.name.trim(),
  currency: CURRENCY,
  principal: parseFloat(values.principal),
  fundingAccountId: values.fundingAccountId,
  startDate: values.startDate,
  interestRatePct:
    values.interestRatePct.trim() === ''
      ? null
      : parseFloat(values.interestRatePct),
})

export const LockInFields = ({ kind, values, update, bankAccounts }: Props) => (
  <>
    <div className="field">
      <label htmlFor="inv-principal">Principal *</label>
      <input
        id="inv-principal"
        type="number"
        min="0"
        step="0.01"
        value={values.principal}
        onChange={(e) => update({ principal: e.target.value })}
      />
    </div>

    <div className="field">
      <label htmlFor="inv-funding">Funded from (bank account) *</label>
      <select
        id="inv-funding"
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
    </div>

    <div className="field">
      <label htmlFor="inv-rate">Interest rate % p.a. *</label>
      <input
        id="inv-rate"
        type="number"
        min="0"
        step="0.01"
        value={values.interestRatePct}
        onChange={(e) => update({ interestRatePct: e.target.value })}
        placeholder="e.g. 7.1"
      />
    </div>

    <div className="field two-col">
      <div>
        <label htmlFor="inv-start">Start date *</label>
        <input
          id="inv-start"
          type="date"
          value={values.startDate}
          onChange={(e) => update({ startDate: e.target.value })}
        />
      </div>
    </div>

    <p className="muted small">
      {LOCK_IN_LABEL[kind]} locks in for {LOCK_IN_YEARS[kind]} years from the
      start date.
    </p>
  </>
)

// Prefills the shared form-values bag from a stored scheme (used by the
// edit modal).
export const formValuesFromInvestment = (
  inv: LockInInvestment,
): InvestmentFormValues => ({
  name: inv.name,
  principal: String(inv.principal),
  monthlyAmount: '',
  termMonths: '',
  fundingAccountId: inv.fundingAccountId,
  brokerAccountId: '',
  interestRatePct:
    inv.interestRatePct !== null ? String(inv.interestRatePct) : '',
  startDate: inv.startDate,
  maturityDate: '',
  interestPayout: 'on_maturity',
  maturityHandling: 'reinvest_all',
  currency: inv.currency,
  value: '',
})
