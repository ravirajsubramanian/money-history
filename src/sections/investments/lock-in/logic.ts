// Lock-in schemes section: pure logic for PPF and SSY.
import type {
  AddLockInInvestmentPayload,
  LockInInvestment,
} from './types'
import type { Store } from '../../../core/types'
import { newId } from '../../../shared/ids'
import { LOCK_IN_YEARS } from '../../../config'
import { addYears } from '../../../shared/dates'
import { validateFundedScheme } from '../fundedScheme'

// Creates a PPF or SSY investment. The maturity date is derived from the
// scheme's lock-in (15 / 21 years), so it is never entered by hand.
export const addLockInInvestment = (
  _store: Store,
  payload: AddLockInInvestmentPayload,
): LockInInvestment => ({
  id: newId(),
  type: payload.type,
  name: payload.name.trim(),
  currency: payload.currency,
  principal: payload.principal,
  fundingAccountId: payload.fundingAccountId,
  startDate: payload.startDate,
  maturityDate: addYears(payload.startDate, LOCK_IN_YEARS[payload.type]),
  interestRatePct: payload.interestRatePct,
})

export const validateAddLockInInvestment = (
  store: Store,
  payload: AddLockInInvestmentPayload,
): void => {
  validateFundedScheme(store, payload)
}