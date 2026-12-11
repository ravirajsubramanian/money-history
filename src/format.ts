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

// Formats unit counts / share quantities as a plain number, trimming
// floating-point noise (0.1 + 0.2 = 0.30000000000000004). Display-only:
// integer paise is not enforced on stored amounts.
export const formatUnits = (units: number): string =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 4 }).format(units)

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
