// Add a new investment of any kind: a thin orchestrator with the kind
// picker, the shared name field and the save dispatch. Each kind owns its
// fields, readiness check and payload builder in its own folder; securities
// and bonds need no fields here (securities start empty, bonds have their
// own BondForm).
import { useState } from 'react'
import { Modal } from '../../ui/Modal'
import type { StoreApi } from '../../core/useStore'
import { CURRENCY } from '../../config'
import { todayISO } from '../../shared/format'
import {
  FOREIGN_KIND_LABEL,
  LOCK_IN_LABEL,
  RETIREMENT_LABEL,
  SECURITY_KIND_LABEL,
} from '../../shared/labels'
import type { InvestmentFormValues } from './types'
import {
  FixedDepositFields,
  canSaveFixedDeposit,
  fixedDepositPayload,
} from './fixed-deposit/FixedDepositFields'
import {
  RecurringDepositFields,
  canSaveRecurringDeposit,
  recurringDepositPayload,
} from './recurring-deposit/RecurringDepositFields'
import {
  LockInFields,
  canSaveLockIn,
  lockInPayload,
} from './lock-in/LockInFields'
import {
  RetirementFields,
  canSaveRetirement,
  retirementPayload,
} from './retirement/RetirementFields'
import {
  ForeignHoldingFields,
  canSaveForeignHolding,
  foreignHoldingPayload,
} from './foreign/ForeignHoldingFields'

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

const initialValues = (): InvestmentFormValues => ({
  name: '',
  principal: '',
  monthlyAmount: '',
  termMonths: '',
  fundingAccountId: '',
  brokerAccountId: '',
  interestRatePct: '',
  startDate: todayISO(),
  maturityDate: '',
  interestPayout: 'on_maturity',
  maturityHandling: 'reinvest_all',
  currency: CURRENCY,
  value: '',
})

export const InvestmentForm = ({ store }: Props) => {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<InvestmentKind>('fixed_deposit')
  const [values, setValues] = useState<InvestmentFormValues>(initialValues)
  const [error, setError] = useState<string | null>(null)

  const update = (patch: Partial<InvestmentFormValues>) =>
    setValues((v) => ({ ...v, ...patch }))

  const resetForm = () => {
    setKind('fixed_deposit')
    setValues(initialValues())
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

  const isLockIn = kind === 'ppf' || kind === 'ssy'
  const isRetirement = kind === 'epf' || kind === 'nps'
  const isForeign = kind === 'rsu' || kind === 'foreign_investment'
  const isSecurity = kind === 'stock' || kind === 'mutual_fund'

  const canSave =
    kind === 'fixed_deposit'
      ? canSaveFixedDeposit(values)
      : kind === 'recurring_deposit'
        ? canSaveRecurringDeposit(values)
        : isLockIn
          ? canSaveLockIn(values)
          : isRetirement
            ? canSaveRetirement(values)
            : isForeign
              ? canSaveForeignHolding(values)
              : // Securities create an empty holding: the name is all it needs.
                values.name.trim().length > 0

  const save = () => {
    try {
      if (kind === 'fixed_deposit') {
        store.addInvestment(fixedDepositPayload(values))
      } else if (kind === 'recurring_deposit') {
        store.addRecurringDeposit(recurringDepositPayload(values))
      } else if (isLockIn) {
        store.addLockInInvestment(lockInPayload(kind, values))
      } else if (isRetirement) {
        store.addRetirementInvestment(retirementPayload(kind, values))
      } else if (isForeign) {
        store.addForeignHolding(foreignHoldingPayload(kind, values))
      } else {
        store.addSecurity({
          type: kind,
          name: values.name.trim(),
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
          {isSecurity && (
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
            value={values.name}
            onChange={(e) => update({ name: e.target.value })}
            placeholder="e.g. Emergency Fund FD"
          />
        </div>

        {isForeign && (
          <ForeignHoldingFields
            kind={kind}
            values={values}
            update={update}
          />
        )}

        {kind === 'recurring_deposit' && (
          <RecurringDepositFields
            values={values}
            update={update}
            bankAccounts={bankAccounts}
            brokerAccounts={brokerAccounts}
          />
        )}

        {kind === 'fixed_deposit' && (
          <FixedDepositFields
            values={values}
            update={update}
            bankAccounts={bankAccounts}
            brokerAccounts={brokerAccounts}
          />
        )}

        {isLockIn && (
          <LockInFields
            kind={kind}
            values={values}
            update={update}
            bankAccounts={bankAccounts}
          />
        )}

        {isRetirement && (
          <RetirementFields
            kind={kind}
            values={values}
            update={update}
            bankAccounts={bankAccounts}
          />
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