// EPF / NPS fields for the add-investment form: principal, funding account,
// interest rate and start date. Like the lock-in schemes but with no derived
// maturity date at all.
import type { Account } from '../../accounts/types'
import { CURRENCY } from '../../../config'
import type { InvestmentFormValues } from '../types'
import { RETIREMENT_LABEL } from '../../../shared/labels'
import type {
  AddRetirementInvestmentPayload,
  RetirementInvestment,
} from './types'

interface Props {
  kind: 'epf' | 'nps'
  values: InvestmentFormValues
  update: (patch: Partial<InvestmentFormValues>) => void
  bankAccounts: Account[]
}

// One short reason per missing or wrong field — the single source of
// truth for the save gate; canSaveRetirement is derived from it.
export const missingRetirement = (values: InvestmentFormValues): string[] => {
  const missing: string[] = []
  if (values.name.trim().length === 0) {
    missing.push('The scheme name is required.')
  }
  const amt = parseFloat(values.principal)
  if (!Number.isFinite(amt)) {
    missing.push('Enter the principal as a number.')
  } else if (amt <= 0) {
    missing.push('The principal must be greater than zero.')
  }
  if (values.fundingAccountId === '') {
    missing.push('Choose the bank account that funds the scheme.')
  }
  const rate =
    values.interestRatePct.trim() === ''
      ? NaN
      : parseFloat(values.interestRatePct)
  if (!Number.isFinite(rate)) {
    missing.push('Enter the interest rate as a number.')
  } else if (rate < 0) {
    missing.push('The interest rate must be zero or greater.')
  }
  if (values.startDate === '') {
    missing.push('The start date is required.')
  }
  return missing
}

// The form is ready to save when nothing is missing.
export const canSaveRetirement = (values: InvestmentFormValues): boolean =>
  missingRetirement(values).length === 0

export const retirementPayload = (
  kind: 'epf' | 'nps',
  values: InvestmentFormValues,
): AddRetirementInvestmentPayload => ({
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

export const RetirementFields = ({ kind, values, update, bankAccounts }: Props) => (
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
      {RETIREMENT_LABEL[kind]} has no derived maturity date — it is valued at
      the total deposited.
    </p>
  </>
)

// Prefills the shared form-values bag from a stored scheme (used by the
// edit modal).
export const formValuesFromInvestment = (
  inv: RetirementInvestment,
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
