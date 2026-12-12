// Add a new investment of any kind: deposits, lock-in and retirement
// schemes, stocks / mutual funds, RSUs and foreign investments.
// Securities and foreign holdings start without money movement; security
// transactions are recorded from the investments list afterwards.
import { useState } from 'react'
import { Modal } from './Modal'
import type { StoreApi } from '../useStore'
import { CURRENCY, LOCK_IN_YEARS, SUPPORTED_CURRENCIES } from '../config'
import { todayISO } from '../format'
import {
  FOREIGN_KIND_LABEL,
  LOCK_IN_LABEL,
  RETIREMENT_LABEL,
  SECURITY_KIND_LABEL,
} from './labels'
import type { InterestPayout, MaturityHandling } from '../types'

interface Props {
  store: StoreApi
}

type InvestmentKind =
  | 'fixed_deposit'
  | 'recurring_deposit'
  | 'ppf'
  | 'ssy'
  | 'epf'
  | 'nps'
  | 'stock'
  | 'mutual_fund'
  | 'rsu'
  | 'foreign_investment'

const KIND_LABEL: Record<InvestmentKind, string> = {
  fixed_deposit: 'Fixed deposit',
  recurring_deposit: 'Recurring deposit',
  ...LOCK_IN_LABEL,
  ...RETIREMENT_LABEL,
  ...SECURITY_KIND_LABEL,
  ...FOREIGN_KIND_LABEL,
}

// The kinds whose fields mirror a fixed deposit's (funded from a bank
// account, optional interest rate). Lock-ins add a derived maturity; the
// retirement schemes have none.
type DepositKind = 'fixed_deposit' | 'ppf' | 'ssy' | 'epf' | 'nps'
const isDepositKind = (kind: InvestmentKind): kind is DepositKind =>
  kind === 'fixed_deposit' ||
  kind === 'ppf' ||
  kind === 'ssy' ||
  kind === 'epf' ||
  kind === 'nps'

const INTEREST_PAYOUT_LABEL: Record<InterestPayout, string> = {
  monthly: 'Monthly',
  on_maturity: 'On maturity',
}

const MATURITY_HANDLING_LABEL: Record<MaturityHandling, string> = {
  reinvest_all: 'Reinvest principal + interest',
  reinvest_principal: 'Reinvest principal alone',
  credit_to_savings: 'Credit to savings account',
}

export const InvestmentForm = ({ store }: Props) => {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<InvestmentKind>('fixed_deposit')
  const [name, setName] = useState('')
  const [principal, setPrincipal] = useState('')
  const [monthlyAmount, setMonthlyAmount] = useState('')
  const [termMonths, setTermMonths] = useState('')
  const [fundingAccountId, setFundingAccountId] = useState('')
  const [brokerAccountId, setBrokerAccountId] = useState('')
  const [interestRatePct, setInterestRatePct] = useState('')
  const [startDate, setStartDate] = useState(todayISO())
  const [maturityDate, setMaturityDate] = useState('')
  const [interestPayout, setInterestPayout] =
    useState<InterestPayout>('on_maturity')
  const [maturityHandling, setMaturityHandling] =
    useState<MaturityHandling>('reinvest_all')
  const [currency, setCurrency] = useState(CURRENCY)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)

  const resetForm = () => {
    setKind('fixed_deposit')
    setName('')
    setPrincipal('')
    setMonthlyAmount('')
    setTermMonths('')
    setFundingAccountId('')
    setBrokerAccountId('')
    setInterestRatePct('')
    setStartDate(todayISO())
    setMaturityDate('')
    setInterestPayout('on_maturity')
    setMaturityHandling('reinvest_all')
    setCurrency(CURRENCY)
    setValue('')
    setError(null)
  }

  const openAdd = () => {
    resetForm()
    setOpen(true)
  }

  const bankAccounts = store.accounts.filter(
    (a) => a.accountType === 'savings',
  )
  // Broker accounts are selectable for the optional broker field even though
  // the funding account must be a savings account.
  const brokerAccounts = store.accounts.filter(
    (a) => a.accountType === 'broker',
  )

  const amt = parseFloat(principal)
  const monthly = parseFloat(monthlyAmount)
  // Number() keeps '1.5' as 1.5 so the Number.isInteger check below rejects
  // a fractional term instead of parseInt silently truncating it to 1.
  const months = termMonths.trim() === '' ? NaN : Number(termMonths)
  const isDeposit = isDepositKind(kind)
  const isRD = kind === 'recurring_deposit'
  const isLockIn = kind === 'ppf' || kind === 'ssy'
  const isRetirement = kind === 'epf' || kind === 'nps'
  const isForeign = kind === 'rsu' || kind === 'foreign_investment'
  const amount = isForeign ? parseFloat(value) : amt
  const canSave =
    name.trim().length > 0 &&
    (isForeign
      ? // An RSU or foreign investment is valued by a manually entered
        // amount in the holding's own currency.
        Number.isFinite(amount) &&
        amount > 0
      : isRD
      ? // A recurring deposit pays a monthly amount over a whole number of
        // months; the maturity date is derived, like the lock-ins'.
        (Number.isFinite(monthly) &&
          monthly > 0 &&
          Number.isInteger(months) &&
          months > 0 &&
          fundingAccountId !== '' &&
          startDate !== '')
      : (!isDeposit ||
          (Number.isFinite(amt) &&
            amt > 0 &&
            fundingAccountId !== '' &&
            // Lock-ins derive maturity from the scheme's lock-in and retirement
            // schemes have no maturity at all; the start date is the anchor for
            // both, so it is required instead.
            (isLockIn || isRetirement ? startDate !== '' : maturityDate !== ''))))

  const save = () => {
    try {
      if (isForeign) {
        store.addForeignHolding({
          type: kind,
          name: name.trim(),
          currency,
          currentValue: amount,
        })
      } else if (isRD) {
        store.addRecurringDeposit({
          name: name.trim(),
          currency: CURRENCY,
          monthlyAmount: monthly,
          termMonths: months,
          fundingAccountId,
          brokerAccountId: brokerAccountId || null,
          startDate,
          interestRatePct:
            interestRatePct.trim() === ''
              ? null
              : parseFloat(interestRatePct),
          interestPayout,
          maturityHandling,
        })
      } else if (isRetirement) {
        store.addRetirementInvestment({
          type: kind,
          name: name.trim(),
          currency: CURRENCY,
          principal: amt,
          fundingAccountId,
          startDate,
          interestRatePct:
            interestRatePct.trim() === ''
              ? null
              : parseFloat(interestRatePct),
        })
      } else if (isLockIn) {
        store.addLockInInvestment({
          type: kind,
          name: name.trim(),
          currency: CURRENCY,
          principal: amt,
          fundingAccountId,
          startDate,
          interestRatePct:
            interestRatePct.trim() === ''
              ? null
              : parseFloat(interestRatePct),
        })
      } else if (kind === 'fixed_deposit') {
        store.addInvestment({
          type: 'fixed_deposit',
          name: name.trim(),
          currency: CURRENCY,
          principal: amt,
          fundingAccountId,
          brokerAccountId: brokerAccountId || null,
          startDate,
          maturityDate,
          interestRatePct:
            interestRatePct.trim() === ''
              ? null
              : parseFloat(interestRatePct),
          interestPayout,
          maturityHandling,
        })
      } else {
        store.addSecurity({
          type: kind,
          name: name.trim(),
          currency: CURRENCY,
        })
      }
      setOpen(false)
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not create investment.',
      )
    }
  }

  return (
    <>
      <button className="btn primary" onClick={openAdd}>
        + Add Investment
      </button>
      <Modal
        open={open}
        title={`Add Investment – ${KIND_LABEL[kind]}`}
        onClose={() => setOpen(false)}
      >
        <div className="field">
          <label>Investment kind</label>
          <div className="segmented">
            {(Object.keys(KIND_LABEL) as InvestmentKind[]).map((k) => (
              <button
                key={k}
                type="button"
                className={`segmented-btn ${kind === k ? 'active' : ''}`}
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
              >
                {KIND_LABEL[k]}
              </button>
            ))}
          </div>
          {/* Securities create an empty holding; every funded kind records
              its money at creation. */}
          {!isRD && !isDeposit && !isForeign && (
            <p className="muted small">
              Creates an empty holding. Record buys and redeems from the
              investments list — a buy can move money from a bank or broker
              account, or record existing units with no transaction.
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor="inv-name">Name *</label>
          <input
            id="inv-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Emergency Fund FD"
          />
        </div>

        {isForeign && (
          <>
            <div className="field">
              <label htmlFor="inv-currency">Currency *</label>
              <select
                id="inv-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="inv-value">Current value *</label>
              <input
                id="inv-value"
                type="number"
                min="0"
                step="0.01"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="e.g. 12500"
              />
            </div>

            <p className="muted small">
              The value is entered by you in the holding's own currency and is
              stored as-is — amounts are not converted to {CURRENCY} yet.
              Update it from the investments list as it changes.
            </p>
          </>
        )}

        {isRD && (
          <>
            <div className="field two-col">
              <div>
                <label htmlFor="inv-monthly">Monthly amount *</label>
                <input
                  id="inv-monthly"
                  type="number"
                  min="0"
                  step="0.01"
                  value={monthlyAmount}
                  onChange={(e) => setMonthlyAmount(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="inv-term">Term (months) *</label>
                <input
                  id="inv-term"
                  type="number"
                  min="1"
                  step="1"
                  value={termMonths}
                  onChange={(e) => setTermMonths(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="inv-funding">Funded from (bank account) *</label>
              <select
                id="inv-funding"
                value={fundingAccountId}
                onChange={(e) => setFundingAccountId(e.target.value)}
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
                value={brokerAccountId}
                onChange={(e) => setBrokerAccountId(e.target.value)}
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
              <label htmlFor="inv-rate">Interest rate % p.a. (optional)</label>
              <input
                id="inv-rate"
                type="number"
                min="0"
                step="0.01"
                value={interestRatePct}
                onChange={(e) => setInterestRatePct(e.target.value)}
                placeholder="e.g. 7.1"
              />
            </div>

            <div className="field two-col">
              <div>
                <label htmlFor="inv-start">Start date *</label>
                <input
                  id="inv-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
            </div>

            <p className="muted small">
              Pays the monthly amount every month from the start date for the
              term; maturity is derived. Record each deposit from the
              investments list as it is paid.
            </p>

            <div className="field">
              <label>Interest payout</label>
              <div className="segmented">
                {(Object.keys(INTEREST_PAYOUT_LABEL) as InterestPayout[]).map(
                  (mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`segmented-btn ${interestPayout === mode ? 'active' : ''}`}
                      aria-pressed={interestPayout === mode}
                      onClick={() => setInterestPayout(mode)}
                    >
                      {INTEREST_PAYOUT_LABEL[mode]}
                    </button>
                  ),
                )}
              </div>
            </div>

            <div className="field">
              <label htmlFor="inv-maturity-handling">On maturity</label>
              <select
                id="inv-maturity-handling"
                value={maturityHandling}
                onChange={(e) =>
                  setMaturityHandling(e.target.value as MaturityHandling)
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
        )}

        {isDeposit && (
          <>
            <div className="field">
              <label htmlFor="inv-principal">Principal *</label>
              <input
                id="inv-principal"
                type="number"
                min="0"
                step="0.01"
                value={principal}
                onChange={(e) => setPrincipal(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="inv-funding">Funded from (bank account) *</label>
              <select
                id="inv-funding"
                value={fundingAccountId}
                onChange={(e) => setFundingAccountId(e.target.value)}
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

            {!isLockIn && !isRetirement && (
              <div className="field">
                <label htmlFor="inv-broker">Broker account (optional)</label>
                <select
                  id="inv-broker"
                  value={brokerAccountId}
                  onChange={(e) => setBrokerAccountId(e.target.value)}
                >
                  <option value="">None</option>
                  {brokerAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="field">
              <label htmlFor="inv-rate">Interest rate % p.a. (optional)</label>
              <input
                id="inv-rate"
                type="number"
                min="0"
                step="0.01"
                value={interestRatePct}
                onChange={(e) => setInterestRatePct(e.target.value)}
                placeholder="e.g. 7.1"
              />
            </div>

            <div className="field two-col">
              <div>
                <label htmlFor="inv-start">Start date{isLockIn || isRetirement ? ' *' : ''}</label>
                <input
                  id="inv-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              {!isLockIn && !isRetirement && (
                <div>
                  <label htmlFor="inv-maturity">Maturity date *</label>
                  <input
                    id="inv-maturity"
                    type="date"
                    value={maturityDate}
                    onChange={(e) => setMaturityDate(e.target.value)}
                  />
                </div>
              )}
            </div>

            {isLockIn && (
              <p className="muted small">
                {LOCK_IN_LABEL[kind]} locks in for{' '}
                {LOCK_IN_YEARS[kind]} years from the start date.
              </p>
            )}

            {isRetirement && (
              <p className="muted small">
                {RETIREMENT_LABEL[kind]} has no derived maturity date — it is
                valued at the total deposited.
              </p>
            )}

            {!isLockIn && !isRetirement && (
              <>
                <div className="field">
                  <label>Interest payout</label>
                  <div className="segmented">
                    {(Object.keys(INTEREST_PAYOUT_LABEL) as InterestPayout[]).map(
                      (mode) => (
                        <button
                          key={mode}
                          type="button"
                          className={`segmented-btn ${interestPayout === mode ? 'active' : ''}`}
                          aria-pressed={interestPayout === mode}
                          onClick={() => setInterestPayout(mode)}
                        >
                          {INTEREST_PAYOUT_LABEL[mode]}
                        </button>
                      ),
                    )}
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="inv-maturity-handling">On maturity</label>
                  <select
                    id="inv-maturity-handling"
                    value={maturityHandling}
                    onChange={(e) =>
                      setMaturityHandling(e.target.value as MaturityHandling)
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
            )}
          </>
        )}

        {error && <div className="error-banner">{error}</div>}

        <div className="modal-actions">
          <button className="btn ghost" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={save}
            disabled={!canSave}
          >
            Add investment
          </button>
        </div>
      </Modal>
    </>
  )
}