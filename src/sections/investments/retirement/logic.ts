// Retirement schemes section: pure logic for EPF and NPS.
import type {
  AddRetirementInvestmentPayload,
  RetirementInvestment,
} from './types'
import type { Investment } from '../types'
import type { Store } from '../../../core/types'
import { newId } from '../../../shared/ids'
import { validateFundedScheme } from '../fundedScheme'
import { ValidationError } from '../../../shared/errors'

// Creates an EPF or NPS investment: like a lock-in scheme — funded from a
// bank account, valued at the total deposited — but with no derived maturity
// date (EPF has no fixed statutory term; NPS locks in until age 60).
export const addRetirementInvestment = (
  _store: Store,
  payload: AddRetirementInvestmentPayload,
): RetirementInvestment => ({
  id: newId(),
  type: payload.type,
  name: payload.name.trim(),
  currency: payload.currency,
  principal: payload.principal,
  fundingAccountId: payload.fundingAccountId,
  startDate: payload.startDate,
  interestRatePct: payload.interestRatePct,
})

export const validateAddRetirementInvestment = (
  store: Store,
  payload: AddRetirementInvestmentPayload,
): void => {
  validateFundedScheme(store, payload)
}

// Edits an existing EPF / NPS scheme in place. Identity (id, type) and the
// currency never change; the other fields are replaced by the payload.
export const updateRetirementInvestment = (
  store: Store,
  id: string,
  payload: AddRetirementInvestmentPayload,
): Investment[] => {
  const existing = store.investments.find((i) => i.id === id)
  if (!existing || (existing.type !== 'epf' && existing.type !== 'nps')) {
    throw new ValidationError('Retirement scheme does not exist.')
  }
  return store.investments.map((i) =>
    i.id === id
      ? {
          ...i,
          name: payload.name.trim(),
          principal: payload.principal,
          fundingAccountId: payload.fundingAccountId,
          startDate: payload.startDate,
          interestRatePct: payload.interestRatePct,
        }
      : i,
  )
}
