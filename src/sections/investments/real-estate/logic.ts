// Real-estate section: pure logic for property holdings.
import type { AddRealEstatePayload, RealEstateInvestment } from './types'
import type { Investment } from '../types'
import type { Store } from '../../../core/types'
import { newId } from '../../../shared/ids'
import { ValidationError } from '../../../shared/errors'

// Creates a real-estate holding. Its value starts at the purchase price and
// only ever changes through an explicit edit (updateRealEstateValue).
export const addRealEstate = (
  _store: Store,
  payload: AddRealEstatePayload,
): RealEstateInvestment => ({
  id: newId(),
  type: 'real_estate',
  name: payload.name.trim(),
  currency: payload.currency,
  yieldsIncome: payload.yieldsIncome,
  location: payload.location.trim(),
  purchasePrice: payload.purchasePrice,
  purchaseDate: payload.purchaseDate,
  currentValue: payload.purchasePrice,
  fundingAccountId: payload.fundingAccountId || null,
  notes: payload.notes,
})

export const validateAddRealEstate = (
  store: Store,
  payload: AddRealEstatePayload,
): void => {
  if (!payload.name.trim()) {
    throw new ValidationError('Property name is required.')
  }
  if (
    !Number.isFinite(payload.purchasePrice) ||
    payload.purchasePrice <= 0
  ) {
    throw new ValidationError(
      'Purchase price must be greater than zero.',
    )
  }
  if (!payload.purchaseDate) {
    throw new ValidationError('Purchase date is required.')
  }
  // The funding account is optional (a property owned before tracking
  // started has no transaction), but when one is named it must be a bank
  // account like every other investment.
  if (payload.fundingAccountId) {
    const from = store.accounts.find(
      (a) => a.id === payload.fundingAccountId,
    )
    if (!from) {
      throw new ValidationError('Funding account does not exist.')
    }
    if (from.accountType !== 'savings') {
      throw new ValidationError(
        'Real-estate purchases must be funded from a bank account.',
      )
    }
  }
}

// Edit the current value of a real-estate holding. The purchase price is
// never changed — only the (undated) current value moves.
export const updateRealEstateValue = (
  store: Store,
  id: string,
  currentValue: number,
): Investment[] => {
  if (
    !Number.isFinite(currentValue) ||
    currentValue < 0
  ) {
    throw new ValidationError(
      'Current value must be zero or greater.',
    )
  }
  // Refuse ids that match no real-estate holding instead of silently
  // no-op'ing, so callers cannot report a success that changed nothing.
  const target = store.investments.find(
    (inv) => inv.id === id && inv.type === 'real_estate',
  )
  if (!target) {
    throw new ValidationError('Real-estate holding does not exist.')
  }
  return store.investments.map((inv) =>
    inv.id === id && inv.type === 'real_estate'
      ? { ...inv, currentValue }
      : inv,
  )
}