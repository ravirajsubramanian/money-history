// Add a new investment. Today only fixed deposits exist; the form is kept
// generic enough that more investment kinds can slot in later.
import { useState } from 'react'
import { Modal } from './Modal'
import type { StoreApi } from '../useStore'
import { CURRENCY } from '../config'
import { todayISO } from '../format'
import type { InterestPayout, MaturityHandling } from '../types'

interface Props {
  store: StoreApi
}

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
  const [name, setName] = useState('')
  const [principal, setPrincipal] = useState('')
  const [fundingAccountId, setFundingAccountId] = useState('')
  const [brokerAccountId, setBrokerAccountId] = useState('')
  const [interestRatePct, setInterestRatePct] = useState('')
  const [startDate, setStartDate] = useState(todayISO())
  const [maturityDate, setMaturityDate] = useState('')
  const [interestPayout, setInterestPayout] =
    useState<InterestPayout>('on_maturity')
  const [maturityHandling, setMaturityHandling] =
    useState<MaturityHandling>('reinvest_all')
  const [error, setError] = useState<string | null>(null)

  const resetForm = () => {
    setName('')
    setPrincipal('')
    setFundingAccountId('')
    setBrokerAccountId('')
    setInterestRatePct('')
    setStartDate(todayISO())
    setMaturityDate('')
    setInterestPayout('on_maturity')
    setMaturityHandling('reinvest_all')
    setError(null)
  }

  const openAdd = () => {
    resetForm()
    setOpen(true)
  }

  const bankAccounts = store.accounts.filter(
    (a) => a.accountType === 'savings',
  )

  const amt = parseFloat(principal)
  const canSave =
    name.trim().length > 0 &&
    Number.isFinite(amt) &&
    amt > 0 &&
    fundingAccountId !== '' &&
    maturityDate !== ''

  const save = () => {
    try {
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
        title="Add Investment – Fixed Deposit"
        onClose={() => setOpen(false)}
      >
        <div className="field">
          <label htmlFor="inv-name">Name *</label>
          <input
            id="inv-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Emergency Fund FD"
          />
        </div>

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

        <div className="field">
          <label htmlFor="inv-broker">Broker account (optional)</label>
          <select
            id="inv-broker"
            value={brokerAccountId}
            onChange={(e) => setBrokerAccountId(e.target.value)}
          >
            <option value="">None</option>
            {bankAccounts.map((a) => (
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
            <label htmlFor="inv-start">Start date</label>
            <input
              id="inv-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="inv-maturity">Maturity date *</label>
            <input
              id="inv-maturity"
              type="date"
              value={maturityDate}
              onChange={(e) => setMaturityDate(e.target.value)}
            />
          </div>
        </div>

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