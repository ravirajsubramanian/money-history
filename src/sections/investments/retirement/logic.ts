// Retirement schemes section: pure logic for EPF and NPS.
import type {
  AddRetirementInvestmentPayload,
  RetirementInvestment,
} from './types'
import type { Store } from '../../../core/types'
import { newId } from '../../../shared/ids'
import { validateFundedScheme } from '../fundedScheme'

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