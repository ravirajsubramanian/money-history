// Date helpers (pure — the app's one automatic date-driven write, the SIP /
// donation sweep, lives in the templates section and runs from useStore's
// mount; nothing in here applies itself)

// Number of days in a month, using 1-based month (1..12).
export const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate()

// Clamp a day-of-month to the valid range of the target month.
export const clampDayOfMonth = (year: number, month: number, dom: number): number =>
  Math.min(Math.max(dom, 1), daysInMonth(year, month))

// Parse an ISO YYYY-MM-DD into { year, month } (1-based month).
export const parseYearMonth = (iso: string): { year: number; month: number } => {
  const [y, m] = iso.split('-').map(Number)
  return { year: y ?? 0, month: m ?? 1 }
}

// 'YYYY-MM' substring of an ISO date.
export const yearMonthOf = (iso: string): string => iso.slice(0, 7)

// A date N months later. The day of month clamps to the last valid day of
// the target month (Jan 31 + 1 month = Feb 28/29). Only ever called with a
// date that passed isValidISODate.
export const addMonths = (iso: string, months: number): string => {
  const [y, m, d] = iso.split('-').map(Number)
  const total = y * 12 + (m - 1) + months
  const year = Math.floor(total / 12)
  const month = (total % 12) + 1
  const day = Math.min(d, daysInMonth(year, month))
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// A date N years later, e.g. the maturity of a lock-in scheme. Feb 29
// clamps to Feb 28 in a non-leap target year (same clamping as addMonths).
export const addYears = (iso: string, years: number): string =>
  addMonths(iso, years * 12)

// The last day of a 'YYYY-MM' month as an ISO date ('2024-02' ->
// '2024-02-29'). Month-end cutoffs for historical queries derive from this.
export const endOfMonthISO = (yearMonth: string): string => {
  const { year, month } = parseYearMonth(yearMonth)
  return `${yearMonth}-${String(daysInMonth(year, month)).padStart(2, '0')}`
}

// India-style financial year of an ISO date (April → March):
// financialYearOf('2025-08-14') === '2025-2026'. April starts the FY.
export const financialYearOf = (isoDate: string): string => {
  const { year, month } = parseYearMonth(isoDate)
  const start = month >= 4 ? year : year - 1
  return `${start}-${start + 1}`
}

// The 'YYYY-MM' months of a financial year, April first:
// financialYearMonths('2025-2026') === ['2025-04', ..., '2026-03'].
export const financialYearMonths = (fy: string): string[] => {
  const [startYearStr] = fy.split('-')
  const startYear = Number(startYearStr)
  const months: string[] = []
  for (let i = 0; i < 12; i++) {
    const total = startYear * 12 + (3 + i) // April is month 4 (0-based index 3)
    const year = Math.floor(total / 12)
    const month = (total % 12) + 1
    months.push(`${year}-${String(month).padStart(2, '0')}`)
  }
  return months
}

// True for a well-formed ISO date: 'YYYY-MM-DD' with a real calendar day
// (e.g. '2024-02-30' is rejected, '2024-02-29' in a leap year is not).
export const isValidISODate = (iso: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const [y, m, d] = iso.split('-').map(Number)
  if (m < 1 || m > 12 || d < 1) return false
  return d <= new Date(y, m, 0).getDate()
}