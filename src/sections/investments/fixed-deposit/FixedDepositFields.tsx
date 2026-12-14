// Fixed-deposit fields for the add-investment form: principal, funding and
// broker accounts, interest rate, dates, interest payout and maturity
// handling. Readiness and payload building live with this kind too.
import type { Account } from '../../accounts/types'
import { CURRENCY } from '../../../config'
import type { InvestmentFormValues } from '../types'
import {
  INTEREST_PAYOUT_LABEL,
  MATURITY_HANDLING_LABEL,
} from '../labels'
import type {
  FixedDepositInvestment,
  InterestPayout,
  MaturityHandling,
  AddInvestmentPayload,
} from './types'

interface Props {
  values: InvestmentFormValues
  update: (patch: Partial<InvestmentFormValues>) => void
  bankAccounts: Account[]
  brokerAccounts: Account[]
}

// The form is ready to save when the name, a positive principal, a funding
// account, the interest rate and both dates are filled in.
export const canSaveFixedDeposit = (values: InvestmentFormValues): boolean => {
  const amt = parseFloat(values.principal)
  const rate =
    values.interestRatePct.trim() === '' ? NaN : parseFloat(values.interestRatePct)
  return (
    values.name.trim().length > 0 &&
    Number.isFinite(amt) &&
    amt > 0 &&
    values.fundingAccountId !== '' &&
    Number.isFinite(rate) &&
    rate >= 0 &&
    values.maturityDate !== ''
  )
}

export const fixedDepositPayload = (
  values: InvestmentFormValues,
): AddInvestmentPayload => ({
  type: 'fixed_deposit',
  name: values.name.trim(),
  currency: CURRENCY,
  principal: parseFloat(values.principal),
  fundingAccountId: values.fundingAccountId,
  brokerAccountId: values.brokerAccountId || null,
  startDate: values.startDate,
  maturityDate: values.maturityDate,
  interestRatePct:
    values.interestRatePct.trim() === ''
      ? null
      : parseFloat(values.interestRatePct),
  interestPayout: values.interestPayout,
  maturityHandling: values.maturityHandling,
})

export const FixedDepositFields = ({
  values,
  update,
  bankAccounts,
  brokerAccounts,
}: Props) => (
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
        <label htmlFor="inv-start">Start date</label>
        <input
          id="inv-start"
          type="date"
          value={values.startDate}
          onChange={(e) => update({ startDate: e.target.value })}
        />
      </div>
      <div>
        <label htmlFor="inv-maturity">Maturity date *</label>
        <input
          id="inv-maturity"
          type="date"
          value={values.maturityDate}
          onChange={(e) => update({ maturityDate: e.target.value })}
        />
      </div>
    </div>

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
// edit modal). A legacy deposit without a rate starts with an empty
// (thus not-yet-savable) rate.
export const formValuesFromInvestment = (
  inv: FixedDepositInvestment,
): InvestmentFormValues => ({
  name: inv.name,
  principal: String(inv.principal),
  monthlyAmount: '',
  termMonths: '',
  fundingAccountId: inv.fundingAccountId,
  brokerAccountId: inv.brokerAccountId ?? '',
  interestRatePct: inv.interestRatePct !== null ? String(inv.interestRatePct) : '',
  startDate: inv.startDate,
  maturityDate: inv.maturityDate,
  interestPayout: inv.interestPayout,
  maturityHandling: inv.maturityHandling,
  currency: inv.currency,
  value: '',
})
