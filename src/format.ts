// Formatting helpers.
import { CURRENCY } from './config'

export const formatCurrency = (amount: number, currency: string = CURRENCY): string => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
  }).format(amount)
}

export const formatDate = (iso: string): string => {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(iso + 'T00:00:00'))
  } catch {
    return iso
  }
}

export const todayISO = (): string => {
  return new Date().toISOString().slice(0, 10)
}

// Human-friendly 'YYYY-MM' -> e.g. 'June 2024'. Falls back to the raw input.
export const yearMonthLabel = (iso: string): string => {
  const [y, m] = iso.split('-').map(Number)
  if (!y || !m) return iso
  try {
    return new Intl.DateTimeFormat('en-IN', {
      year: 'numeric',
      month: 'long',
    }).format(new Date(`${iso}-01T00:00:00`))
  } catch {
    return iso
  }
}
