// Fixed-deposit section: pure logic for fixed deposits.
import type {
  AddInvestmentPayload,
  FixedDepositInvestment,
} from './types'
import type { Investment } from '../types'
import type { Store } from '../../../core/types'
import { newId } from '../../../shared/ids'
import { ValidationError } from '../../../shared/errors'

// Creates a fixed deposit. Bonds are created with addBond instead.
export const addInvestment = (
  _store: Store,
  payload: AddInvestmentPayload,
): FixedDepositInvestment => ({
  id: newId(),
  type: payload.type,
  name: payload.name.trim(),
  currency: payload.currency,
  principal: payload.principal,
  fundingAccountId: payload.fundingAccountId,
  brokerAccountId: payload.brokerAccountId,
  startDate: payload.startDate,
  maturityDate: payload.maturityDate,
  interestRatePct: payload.interestRatePct,
  interestPayout: payload.interestPayout,
  maturityHandling: payload.maturityHandling,
})

// Edits an existing fixed deposit in place. Identity (id, type) is kept;
// every other field is replaced by the payload (validated by the caller).
export const updateInvestment = (
  store: Store,
  id: string,
  payload: AddInvestmentPayload,
): Investment[] => {
  const existing = store.investments.find((i) => i.id === id)
  if (!existing || existing.type !== 'fixed_deposit') {
    throw new ValidationError('Fixed deposit does not exist.')
  }
  return store.investments.map((i) =>
    i.id === id && i.type === 'fixed_deposit'
      ? {
          ...i,
          name: payload.name.trim(),
          principal: payload.principal,
          fundingAccountId: payload.fundingAccountId,
          brokerAccountId: payload.brokerAccountId,
          startDate: payload.startDate,
          maturityDate: payload.maturityDate,
          interestRatePct: payload.interestRatePct,
          interestPayout: payload.interestPayout,
          maturityHandling: payload.maturityHandling,
        }
      : i,
  )
}

export const validateAddInvestment = (
  store: Store,
  payload: AddInvestmentPayload,
): void => {
  if (!Number.isFinite(payload.principal) || payload.principal <= 0) {
    throw new ValidationError('Principal must be greater than zero.')
  }
  const from = store.accounts.find((a) => a.id === payload.fundingAccountId)
  if (!from) {
    throw new ValidationError('Funding account does not exist.')
  }
  if (from.accountType !== 'savings') {
    throw new ValidationError(
      'Investments must be funded from a bank account.',
    )
  }
  if (payload.brokerAccountId) {
    const broker = store.accounts.find((a) => a.id === payload.brokerAccountId)
    if (!broker) {
      throw new ValidationError('Broker account does not exist.')
    }
  }
  if (!payload.startDate || !payload.maturityDate) {
    throw new ValidationError('Start date and maturity date are required.')
  }
  if (payload.maturityDate < payload.startDate) {
    throw new ValidationError(
      'Maturity date must not be before the start date.',
    )
  }
  if (
    payload.interestRatePct === null ||
    !Number.isFinite(payload.interestRatePct) ||
    payload.interestRatePct < 0
  ) {
    throw new ValidationError(
      'Interest rate is required and must be zero or greater.',
    )
  }
}