// Add a new investment of any kind. The form opens with an asset-class
// choice — fixed income, gold, real estate or equity — and then shows the
// fields for the chosen kind. Each kind owns its fields, readiness check and
// payload builder in its own folder; securities and gold need no fields
// beyond the shared name (securities start empty; gold holdings take their
// items one at a time on the holding card).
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
import {
  BondFields,
  canSaveBond,
  emptyBondValues,
  type BondFormValues,
} from './bonds/BondFields'
import {
  RealEstateFields,
  canSaveRealEstate,
  emptyRealEstateValues,
  type RealEstateFormValues,
} from './real-estate/RealEstateFields'

interface Props {
  store: StoreApi
}

type InvestmentKind =
  | 'fixed_deposit'
  | 'recurring_deposit'
  | 'bond'
  | 'gold'
  | 'real_estate'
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
  bond: 'Bond',
  gold: 'Gold',
  real_estate: 'Real estate',
  ...LOCK_IN_LABEL,
  ...RETIREMENT_LABEL,
  ...SECURITY_KIND_LABEL,
  ...FOREIGN_KIND_LABEL,
}

// The asset classes offered first, and the kinds each one covers.
export type AssetClass = 'fixed_income' | 'gold' | 'real_estate' | 'equity'

const ASSET_CLASS_LABEL: Record<AssetClass, string> = {
  fixed_income: 'Fixed income',
  gold: 'Gold',
  real_estate: 'Real estate',
  equity: 'Equity',
}

const ASSET_CLASS_HINT: Record<AssetClass, string> = {
  fixed_income:
    'Deposits, bonds and government or retirement schemes (FD, RD, bond, PPF, SSY, EPF, NPS)',
  gold: 'Physical gold — coins and jewellery, valued at weight × the karat rate',
  real_estate: 'Property holdings, valued at the buying value',
  equity:
    'Stocks, mutual funds, RSUs and foreign investments held in their own currency',
}

const ASSET_CLASS_KINDS: Record<AssetClass, InvestmentKind[]> = {
  fixed_income: [
    'fixed_deposit',
    'recurring_deposit',
    'bond',
    'ppf',
    'ssy',
    'epf',
    'nps',
  ],
  gold: ['gold'],
  real_estate: ['real_estate'],
  equity: ['stock', 'mutual_fund', 'rsu', 'foreign_investment'],
}

const ASSET_CLASSES = Object.keys(ASSET_CLASS_LABEL) as AssetClass[]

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
  const [assetClass, setAssetClass] = useState<AssetClass | null>(null)
  const [kind, setKind] = useState<InvestmentKind>('fixed_deposit')
  const [values, setValues] = useState<InvestmentFormValues>(initialValues)
  const [bondValues, setBondValues] =
    useState<BondFormValues>(emptyBondValues)
  const [realEstateValues, setRealEstateValues] =
    useState<RealEstateFormValues>(emptyRealEstateValues)
  const [error, setError] = useState<string | null>(null)

  const update = (patch: Partial<InvestmentFormValues>) =>
    setValues((v) => ({ ...v, ...patch }))

  const resetForm = () => {
    setAssetClass(null)
    setKind('fixed_deposit')
    setValues(initialValues())
    setBondValues(emptyBondValues())
    setRealEstateValues(emptyRealEstateValues())
    setError(null)
  }

  const openAdd = () => {
    resetForm()
    setOpen(true)
  }

  // Pick an asset class: single-kind classes (gold, real estate) jump
  // straight to their form; multi-kind classes open with the first kind.
  const chooseClass = (next: AssetClass) => {
    setAssetClass(next)
    setKind(ASSET_CLASS_KINDS[next][0])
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
        : kind === 'bond'
          ? canSaveBond(bondValues)
          : kind === 'gold'
            ? values.name.trim().length > 0
            : kind === 'real_estate'
              ? canSaveRealEstate(realEstateValues)
              : isLockIn
                ? canSaveLockIn(values)
                : isRetirement
                  ? canSaveRetirement(values)
                  : isForeign
                    ? canSaveForeignHolding(values)
                    : // Securities create an empty holding: the name is all it needs.
                      values.name.trim().length > 0

  // The toast message and the undo-reopen behaviour per kind. Undoing rolls
  // the store back to before the save and reopens this form with the draft
  // still filled in.
  const savedMessage =
    kind === 'bond'
      ? 'Bond added'
      : kind === 'gold'
        ? 'Gold holding added'
        : kind === 'real_estate'
          ? 'Property added'
          : 'Investment added'

  const save = () => {
    try {
      if (kind === 'fixed_deposit') {
        store.addInvestment(fixedDepositPayload(values))
      } else if (kind === 'recurring_deposit') {
        store.addRecurringDeposit(recurringDepositPayload(values))
      } else if (kind === 'bond') {
        store.addBond({
          name: bondValues.name.trim(),
          currency: CURRENCY,
          issuer: bondValues.issuer.trim(),
          faceValuePerUnit: parseFloat(bondValues.faceValuePerUnit),
          couponRatePct: parseFloat(bondValues.couponRatePct),
          couponFrequency: bondValues.couponFrequency,
          issueDate: bondValues.issueDate,
          maturityDate: bondValues.maturityDate,
          fundingAccountId: bondValues.fundingAccountId,
          initialUnits: parseFloat(bondValues.initialUnits),
          initialUnitPrice: parseFloat(bondValues.initialUnitPrice),
        })
      } else if (kind === 'gold') {
        store.addGold({ name: values.name.trim(), currency: CURRENCY })
      } else if (kind === 'real_estate') {
        store.addRealEstate({
          name: realEstateValues.name.trim(),
          currency: CURRENCY,
          yieldsIncome: realEstateValues.yieldsIncome,
          location: realEstateValues.location.trim(),
          purchasePrice: parseFloat(realEstateValues.purchasePrice),
          purchaseDate: realEstateValues.purchaseDate,
          fundingAccountId: realEstateValues.fundingAccountId || null,
          notes: realEstateValues.notes.trim(),
        })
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
      store.notify(savedMessage, () => setOpen(true))
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not create investment.',
      )
    }
  }

  const kinds = assetClass ? ASSET_CLASS_KINDS[assetClass] : []
  const title = assetClass
    ? `Add Investment – ${KIND_LABEL[kind]}`
    : 'Add Investment'

  return (
    <>
      <button className="btn primary" onClick={openAdd}>
        + Add Investment
      </button>
      <Modal open={open} title={title} onClose={() => setOpen(false)}>
        {!assetClass ? (
          // Step 1: choose the asset class.
          <div className="asset-class-list">
            {ASSET_CLASSES.map((c) => (
              <button
                key={c}
                type="button"
                className="asset-class-btn"
                aria-label={ASSET_CLASS_LABEL[c]}
                onClick={() => chooseClass(c)}
              >
                <span className="asset-class-name">{ASSET_CLASS_LABEL[c]}</span>
                <span className="asset-class-hint muted small">
                  {ASSET_CLASS_HINT[c]}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <>
            {kinds.length > 1 && (
              <div className="field">
                <label>Investment kind</label>
                <div className="segmented">                  {kinds.map((k) => (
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
                {isSecurity && (
                  <p className="muted small">
                    Creates an empty holding. Record buys and redeems from the
                    investments list — a buy can move money from a bank or
                    broker account, or record existing units with no
                    transaction.
                  </p>
                )}
              </div>
            )}

            {kind === 'gold' && (
              <p className="muted small">
                Items of coins and jewellery are added to this holding one at
                a time from its card, each at its weight in grams times the
                current rate for its karat.
              </p>
            )}

            {kind !== 'bond' && kind !== 'real_estate' && (
              <div className="field">
                <label htmlFor="inv-name">Name *</label>
                <input
                  id="inv-name"
                  value={values.name}
                  onChange={(e) => update({ name: e.target.value })}
                  placeholder={
                    kind === 'gold'
                      ? 'e.g. Family Gold'
                      : 'e.g. Emergency Fund FD'
                  }
                />
              </div>
            )}

            {kind === 'bond' && (
              <BondFields
                values={bondValues}
                update={(patch) =>
                  setBondValues((v) => ({ ...v, ...patch }))
                }
                bankAccounts={bankAccounts}
              />
            )}

            {kind === 'real_estate' && (
              <RealEstateFields
                values={realEstateValues}
                update={(patch) =>
                  setRealEstateValues((v) => ({ ...v, ...patch }))
                }
                bankAccounts={bankAccounts}
              />
            )}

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
                {kind === 'bond'
                  ? 'Add bond'
                  : kind === 'gold'
                    ? 'Add gold'
                    : kind === 'real_estate'
                      ? 'Add property'
                      : 'Add investment'}
              </button>
            </div>
          </>
        )}
      </Modal>
    </>
  )
}