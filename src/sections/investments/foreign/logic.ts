// Foreign-holdings section: pure logic for RSU and foreign-investment
// holdings.
import type {
  AddForeignHoldingPayload,
  ForeignHoldingInvestment,
} from './types'
import type { Investment } from '../types'
import type { Store } from '../../../core/types'
import { newId } from '../../../shared/ids'
import { ValidationError } from '../../../shared/errors'
import { SUPPORTED_CURRENCIES } from '../../../config'

// Creates an RSU or foreign-investment holding. Its value is the manually
// entered amount in the holding's own currency and only ever changes through
// an explicit edit (updateForeignHoldingValue). No money moves: there is no
// funding account and no transaction history.
export const addForeignHolding = (
  _store: Store,
  payload: AddForeignHoldingPayload,
): ForeignHoldingInvestment => ({
  id: newId(),
  type: payload.type,
  name: payload.name.trim(),
  currency: payload.currency,
  currentValue: payload.currentValue,
})

export const validateAddForeignHolding = (
  _store: Store,
  payload: AddForeignHoldingPayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Name is required.')
  }
  if (!SUPPORTED_CURRENCIES.includes(payload.currency)) {
    throw new ValidationError(
      `Currency must be one of ${SUPPORTED_CURRENCIES.join(', ')}.`,
    )
  }
  if (
    !Number.isFinite(payload.currentValue) ||
    payload.currentValue <= 0
  ) {
    throw new ValidationError(
      'Value must be greater than zero.',
    )
  }
}

// Edit the value of an RSU or foreign-investment holding. Like the
// real-estate edit, only the (undated) current value moves; the stored
// currency never changes.
export const updateForeignHoldingValue = (
  store: Store,
  id: string,
  currentValue: number,
): Investment[] => {
  if (!Number.isFinite(currentValue) || currentValue < 0) {
    throw new ValidationError(
      'Current value must be zero or greater.',
    )
  }
  // Refuse ids that match no foreign holding instead of silently no-op'ing,
  // so callers cannot report a success that changed nothing.
  const target = store.investments.find(
    (inv) => inv.id === id && isForeignHolding(inv),
  )
  if (!target) {
    throw new ValidationError('Foreign holding does not exist.')
  }
  return store.investments.map((inv) =>
    inv.id === id && isForeignHolding(inv)
      ? { ...inv, currentValue }
      : inv,
  )
}

// True for RSU and foreign-investment holdings (narrows the union).
export const isForeignHolding = (
  inv: Investment,
): inv is ForeignHoldingInvestment =>
  inv.type === 'rsu' || inv.type === 'foreign_investment'