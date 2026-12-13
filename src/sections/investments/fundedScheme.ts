// Investments section: the checks every bank-funded principal scheme shares
// (lock-in schemes and retirement schemes alike): a name, a positive
// principal, a savings funding account, a valid start date and a required
// non-negative interest rate.
import type { Store } from '../../core/types'
import { ValidationError } from '../../shared/errors'
import { isValidISODate } from '../../shared/dates'

export const validateFundedScheme = (
  store: Store,
  payload: {
    name: string
    principal: number
    fundingAccountId: string
    startDate: string
    interestRatePct: number | null
  },
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Name is required.')
  }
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
  if (!payload.startDate) {
    throw new ValidationError('Start date is required.')
  }
  if (!isValidISODate(payload.startDate)) {
    throw new ValidationError(
      'Start date must be a valid date (YYYY-MM-DD).',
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