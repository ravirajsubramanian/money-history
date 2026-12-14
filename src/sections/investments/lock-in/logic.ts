// Lock-in schemes section: pure logic for PPF and SSY.
import type {
  AddLockInInvestmentPayload,
  LockInInvestment,
} from './types'
import type { Investment } from '../types'
import type { Store } from '../../../core/types'
import { newId } from '../../../shared/ids'
import { LOCK_IN_YEARS } from '../../../config'
import { addYears } from '../../../shared/dates'
import { validateFundedScheme } from '../fundedScheme'
import { ValidationError } from '../../../shared/errors'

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

// Edits an existing PPF / SSY scheme in place. Identity (id, type) and the
// currency never change; the maturity date is re-derived from the (possibly
// edited) start date, exactly like on creation.
export const updateLockInInvestment = (
  store: Store,
  id: string,
  payload: AddLockInInvestmentPayload,
): Investment[] => {
  const existing = store.investments.find((i) => i.id === id)
  if (!existing || (existing.type !== 'ppf' && existing.type !== 'ssy')) {
    throw new ValidationError('Lock-in scheme does not exist.')
  }
  // Derived from the (possibly edited) start date, like on creation.
  const maturityDate = addYears(payload.startDate, LOCK_IN_YEARS[existing.type])
  return store.investments.map((i) =>
    i.id === id
      ? {
          ...i,
          name: payload.name.trim(),
          principal: payload.principal,
          fundingAccountId: payload.fundingAccountId,
          startDate: payload.startDate,
          maturityDate,
          interestRatePct: payload.interestRatePct,
        }
      : i,
  )
}
