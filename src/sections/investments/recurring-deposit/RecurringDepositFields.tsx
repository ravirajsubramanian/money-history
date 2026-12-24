// Recurring-deposit fields for the add-investment form: monthly amount,
// term, funding and broker accounts, interest rate, start date, interest
// payout and maturity handling. The maturity date is derived, so it is not
// entered. Readiness and payload building live with this kind too.
import type { Account } from '../../accounts/types'
import { CURRENCY } from '../../../config'
import type { InvestmentFormValues } from '../types'
import {
  INTEREST_PAYOUT_LABEL,
  MATURITY_HANDLING_LABEL,
} from '../labels'
import type {
  InterestPayout,
  MaturityHandling,
} from '../fixed-deposit/types'
import type {
  AddRecurringDepositPayload,
  RecurringDepositInvestment,
} from './types'

interface Props {
  values: InvestmentFormValues
  update: (patch: Partial<InvestmentFormValues>) => void
  bankAccounts: Account[]
  brokerAccounts: Account[]
}

// A recurring deposit pays a monthly amount over a whole number of months;
// the maturity date is derived, like the lock-ins'.
// One short reason per missing or wrong field — the single source of truth
// for the save gate; canSaveRecurringDeposit is derived from it.
export const missingRecurringDeposit = (
  values: InvestmentFormValues,
): string[] => {
  const missing: string[] = []
  if (values.name.trim().length === 0) {
    missing.push('The deposit name is required.')
  }
  const monthly = parseFloat(values.monthlyAmount)
  if (!Number.isFinite(monthly)) {
    missing.push('Enter the monthly amount as a number.')
  } else if (monthly <= 0) {
    missing.push('The monthly amount must be greater than zero.')
  }
  // Number() keeps '1.5' as 1.5 so a fractional term is named instead of
  // parseInt silently truncating it to 1.
  const months =
    values.termMonths.trim() === '' ? NaN : Number(values.termMonths)
  if (!Number.isInteger(months) || months <= 0) {
    missing.push('The term must be a whole number of months greater than zero.')
  }
  if (values.fundingAccountId === '') {
    missing.push('Choose the bank account that funds the deposit.')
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
export const canSaveRecurringDeposit = (
  values: InvestmentFormValues,
): boolean => missingRecurringDeposit(values).length === 0

export const recurringDepositPayload = (
  values: InvestmentFormValues,
): AddRecurringDepositPayload => ({
  name: values.name.trim(),
  currency: CURRENCY,
  monthlyAmount: parseFloat(values.monthlyAmount),
  termMonths: Number(values.termMonths),
  fundingAccountId: values.fundingAccountId,
  brokerAccountId: values.brokerAccountId || null,
  startDate: values.startDate,
  interestRatePct:
    values.interestRatePct.trim() === ''
      ? null
      : parseFloat(values.interestRatePct),
  interestPayout: values.interestPayout,
  maturityHandling: values.maturityHandling,
})

export const RecurringDepositFields = ({
  values,
  update,
  bankAccounts,
  brokerAccounts,
}: Props) => (
  <>
    <div className="field two-col">
      <div>
        <label htmlFor="inv-monthly">Monthly amount *</label>
        <input
          id="inv-monthly"
          type="number"
          min="0"
          step="0.01"
          value={values.monthlyAmount}
          onChange={(e) => update({ monthlyAmount: e.target.value })}
        />
      </div>
      <div>
        <label htmlFor="inv-term">Term (months) *</label>
        <input
          id="inv-term"
          type="number"
          min="1"
          step="1"
          value={values.termMonths}
          onChange={(e) => update({ termMonths: e.target.value })}
        />
      </div>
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
      <label htmlFor="inv-broker">Broker account (optional)</label>
      <select
        id="inv-broker"
        value={values.brokerAccountId}
        onChange={(e) => update({ brokerAccountId: e.target.value })}
      >
        <option value="">None</option>
        {brokerAccounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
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
      Pays the monthly amount every month from the start date for the term;
      maturity is derived. Record each deposit from the investments list as
      it is paid.
    </p>

    <div className="field">
      <label>Interest payout</label>
      <div className="segmented">
        {(Object.keys(INTEREST_PAYOUT_LABEL) as InterestPayout[]).map((mode) => (
          <button
            key={mode}
            type="button"
            className={`segmented-btn ${values.interestPayout === mode ? 'active' : ''}`}
            aria-pressed={values.interestPayout === mode}
            onClick={() => update({ interestPayout: mode })}
          >
            {INTEREST_PAYOUT_LABEL[mode]}
          </button>
        ))}
      </div>
    </div>

    <div className="field">
      <label htmlFor="inv-maturity-handling">On maturity</label>
      <select
        id="inv-maturity-handling"
        value={values.maturityHandling}
        onChange={(e) =>
          update({ maturityHandling: e.target.value as MaturityHandling })
        }
      >
        {(Object.keys(MATURITY_HANDLING_LABEL) as MaturityHandling[]).map(
          (handling) => (
            <option key={handling} value={handling}>
              {MATURITY_HANDLING_LABEL[handling]}
            </option>
          ),
        )}
      </select>
    </div>
  </>
)

// Prefills the shared form-values bag from a stored deposit (used by the
// edit modal).
export const formValuesFromInvestment = (
  inv: RecurringDepositInvestment,
): InvestmentFormValues => ({
  name: inv.name,
  principal: '',
  monthlyAmount: String(inv.monthlyAmount),
  termMonths: String(inv.termMonths),
  fundingAccountId: inv.fundingAccountId,
  brokerAccountId: inv.brokerAccountId ?? '',
  interestRatePct:
    inv.interestRatePct !== null ? String(inv.interestRatePct) : '',
  startDate: inv.startDate,
  maturityDate: '',
  interestPayout: inv.interestPayout,
  maturityHandling: inv.maturityHandling,
  currency: inv.currency,
  value: '',
})
