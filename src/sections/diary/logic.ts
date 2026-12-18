// Diary section (issue #59): pure logic — the template categories with
// the field lists each gathers, item validation and list operations, and
// the reminder computations (due-soon for the dashboard, due-now for the
// browser-notification sweep). Everything here is pure; the store wires
// validate → mutate → flush.
import type {
  AddDiaryItemPayload,
  DiaryCategoryKey,
  DiaryItem,
  DiaryReminder,
  DiaryState,
} from './types'
import { newId } from '../../shared/ids'
import { isValidISODate } from '../../shared/dates'
import { ValidationError } from '../../shared/errors'

// ---------------------------------------------------------------------------
// Template categories
// ---------------------------------------------------------------------------

// One template category: what the app calls it on the page and in labels,
// and the suggested field labels its form gathers. The 'others' category
// carries no suggestions — the user adds every field themselves. The field
// lists were gathered per category (issue #59) — static reference details
// worth keeping at hand, in fill order.
export interface DiaryCategoryTemplate {
  key: DiaryCategoryKey
  label: string
  description: string
  // Suggested field labels, in fill order.
  fields: string[]
}

export const DIARY_CATEGORY_TEMPLATES: DiaryCategoryTemplate[] = [
  {
    key: 'bankAccount',
    label: 'Bank account details',
    description: 'Account number, IFSC and other static reference details.',
    fields: [
      'Bank name',
      'Account holder name',
      'Account type',
      'Account number',
      'IFSC code',
      'Branch name',
      'Nominee name',
      'Account opening date',
    ],
  },
  {
    key: 'lifeInsurance',
    label: 'Life insurance',
    description: 'Policy type, cover and premium details.',
    fields: [
      'Insurer',
      'Policy type',
      'Policy number',
      'Policyholder name',
      'Sum assured',
      'Premium amount',
      'Premium frequency',
      'Premium due date',
      'Nominee name',
      'Maturity date',
    ],
  },
  {
    key: 'healthInsurance',
    label: 'Health insurance',
    description: 'Cover, premium and renewal details.',
    fields: [
      'Insurer',
      'Policy number',
      'Policy type',
      'Insured members',
      'Cover amount',
      'Annual premium',
      'Renewal date',
      'Nominee name',
      'Cashless hospital network',
      'Medical waiting period',
    ],
  },
  {
    key: 'dematAccount',
    label: 'Demat account',
    description: 'Broker, client and DP identifiers.',
    fields: [
      'Stock broker name',
      'Client ID',
      'DP ID',
      'Linked bank account',
      'Nominee name',
      'Registered mobile number',
      'Registered email address',
      'Opened on',
    ],
  },
  {
    key: 'realEstatePapers',
    label: 'Real estate papers',
    description: 'Registration and ownership document details.',
    fields: [
      'Property name',
      'Property address',
      'Plot / survey number',
      'Khata number',
      'Sale deed number',
      'Registration date',
      'Stamp duty paid',
      'Encumbrance certificate',
      'Seller / builder',
    ],
  },
  {
    key: 'goldJewelry',
    label: 'Gold jewellery & papers',
    description: 'Jeweller, invoice, purity papers and storage details.',
    fields: [
      'Jewellery name',
      'Jeweller / maker',
      'Invoice number',
      'Purchase date',
      'Purchase price',
      'Purity certificate number',
      'Document photo links',
      'Storage / locker location',
      'Insurance policy number',
    ],
  },
  {
    key: 'subscriptions',
    label: 'Online subscriptions',
    description: 'Service, plan and billing details.',
    fields: [
      'Service name',
      'Plan',
      'Amount',
      'Billing cycle',
      'Payment method',
      'Auto-renew',
      'Next billing date',
    ],
  },
  {
    key: 'applianceAmc',
    label: 'Home appliance AMCs',
    description: 'Service contracts for appliances.',
    fields: [
      'Appliance',
      'Brand / model',
      'Service provider',
      'Contract number',
      'AMC amount',
      'AMC period',
      'Last serviced',
    ],
  },
  {
    key: 'others',
    label: 'Others',
    description: 'Anything else worth keeping — add your own fields.',
    fields: [],
  },
]

// The template of a category key; throws when the key is unknown.
export const diaryCategoryTemplate = (
  key: DiaryCategoryKey,
): DiaryCategoryTemplate => {
  const template = DIARY_CATEGORY_TEMPLATES.find((t) => t.key === key)
  if (!template) {
    throw new ValidationError('Choose a diary category.')
  }
  return template
}

// Human-readable name of a category key.
export const diaryCategoryLabel = (key: DiaryCategoryKey): string =>
  diaryCategoryTemplate(key).label

// True for a known category key.
export const isDiaryCategory = (value: unknown): value is DiaryCategoryKey =>
  typeof value === 'string' &&
  DIARY_CATEGORY_TEMPLATES.some((t) => t.key === value)

// ---------------------------------------------------------------------------
// Item validation
// ---------------------------------------------------------------------------

// A 'HH:MM' 24-hour time, or '' for the whole day.
const isValidTime = (value: string): boolean =>
  value === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

// Normalises a reminder from the payload: trims the label and the time;
// a blank label falls back to 'Reminder' so the notification always names
// the case. Returns undefined when no reminder is set.
const normalizeReminder = (
  reminder: DiaryReminder | null | undefined,
): DiaryReminder | undefined => {
  if (!reminder) return undefined
  return {
    date: reminder.date,
    time: reminder.time.trim(),
    label: reminder.label.trim() === '' ? 'Reminder' : reminder.label.trim(),
  }
}

// Validates an add/edit payload: a known category, a non-empty title, and
// — when a reminder is set — a real calendar date, an optional well-formed
// 'HH:MM' time and a label of reasonable length. Throws a ValidationError
// on the first violation.
export const validateDiaryItem = (payload: AddDiaryItemPayload): void => {
  if (!isDiaryCategory(payload.category)) {
    throw new ValidationError('Choose a diary category.')
  }
  if (payload.title.trim() === '') {
    throw new ValidationError('Give the diary item a title.')
  }
  const reminder = payload.reminder
  if (reminder) {
    if (!isValidISODate(reminder.date)) {
      throw new ValidationError(
        'Choose the date the reminder is due on (YYYY-MM-DD).',
      )
    }
    if (!isValidTime(reminder.time.trim())) {
      throw new ValidationError(
        'The reminder time must be a HH:MM time of day, or left empty.',
      )
    }
    if (reminder.label.trim().length > 80) {
      throw new ValidationError(
        'The reminder label is too long — keep it under 80 characters.',
      )
    }
  }
}

// The fields map as it is stored: values trimmed, blank labels and blank
// values dropped, template fields first (in their order) and the user's
// custom fields after, in the order they were added.
export const normalizeFields = (
  fields: Record<string, string>,
  category: DiaryCategoryKey,
): Record<string, string> => {
  const suggested = diaryCategoryTemplate(category).fields
  const result: Record<string, string> = {}
  for (const label of suggested) {
    const value = (fields[label] ?? '').trim()
    if (value !== '') result[label] = value
  }
  for (const [label, value] of Object.entries(fields)) {
    if (suggested.includes(label)) continue
    const trimmedLabel = label.trim()
    const trimmedValue = (value ?? '').trim()
    if (trimmedLabel === '' || trimmedValue === '') continue
    if (result[trimmedLabel] !== undefined) continue
    result[trimmedLabel] = trimmedValue
  }
  return result
}

// ---------------------------------------------------------------------------
// List operations
// ---------------------------------------------------------------------------

// A fresh, empty diary state.
export const createEmptyDiaryState = (): DiaryState => ({
  items: [],
  notifiedReminders: [],
})

// Builds a diary item from a validated payload: the id is assigned here,
// the fields are normalised and the reminder normalised (or dropped).
export const createDiaryItem = (
  payload: AddDiaryItemPayload,
): DiaryItem => {
  const item: DiaryItem = {
    id: newId(),
    category: payload.category,
    title: payload.title.trim(),
    fields: normalizeFields(payload.fields, payload.category),
    notes: payload.notes.trim(),
  }
  const reminder = normalizeReminder(payload.reminder)
  if (reminder) item.reminder = reminder
  return item
}

// Adds a diary item to the state (the pure list operation; validation is
// the caller's job — the store validates first).
export const addDiaryItem = (
  state: DiaryState,
  payload: AddDiaryItemPayload,
): DiaryState => ({
  ...state,
  items: [...state.items, createDiaryItem(payload)],
})

// Edits a diary item in place. The id never changes; the category may
// move the item to another group and re-seeds the suggested fields.
export const updateDiaryItem = (
  state: DiaryState,
  id: string,
  payload: AddDiaryItemPayload,
): DiaryState => ({
  ...state,
  items: state.items.map((item) =>
    item.id !== id
      ? item
      : {
          ...item,
          category: payload.category,
          title: payload.title.trim(),
          fields: normalizeFields(payload.fields, payload.category),
          notes: payload.notes.trim(),
          reminder: normalizeReminder(payload.reminder),
        },
  ),
})

// Removes a diary item from the state. The notified-reminder keys of the
// item are deliberately kept: an undone delete must never re-fire a
// reminder that already notified, and a few bytes per fired reminder is
// the cheaper side of that trade.
export const removeDiaryItem = (state: DiaryState, id: string): DiaryState => ({
  ...state,
  items: state.items.filter((item) => item.id !== id),
})

// Undo support: re-insert a previously deleted item at its original slot.
export const restoreDiaryItem = (
  state: DiaryState,
  item: DiaryItem,
  index?: number,
): DiaryState => {
  const items = [...state.items]
  const at =
    index !== undefined && index >= 0 && index <= items.length
      ? index
      : items.length
  items.splice(at, 0, item)
  return { ...state, items }
}

// ---------------------------------------------------------------------------
// Reminders
// ---------------------------------------------------------------------------

// The key that identifies one reminder occurrence: the item plus the date
// it is due on. The notified list carries these keys so a reminder never
// fires its browser notification twice for the same date.
export const diaryReminderKey = (item: DiaryItem): string =>
  `${item.id}:${item.reminder!.date}`

// Marks reminders as notified, keeping the list free of duplicates.
export const markDiaryRemindersNotified = (
  state: DiaryState,
  keys: string[],
): DiaryState => ({
  ...state,
  notifiedReminders: [
    ...new Set([...state.notifiedReminders, ...keys]),
  ],
})

// The ISO date `days` days after `iso`.
const isoAfterDays = (iso: string, days: number): string => {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1)
    .padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// One diary reminder surfaced for the dashboard: the item and its reminder.
export interface UpcomingDiaryReminder {
  item: DiaryItem
  reminder: DiaryReminder
}

// Reminders to show on the homepage: those falling between `overdueDays`
// days before today and `withinDays` days after it (both inclusive),
// sorted by date. Overdue reminders are included on purpose — a missed
// renewal is exactly what the heads-up is for.
export const upcomingDiaryReminders = (
  items: DiaryItem[],
  todayIso: string,
  {
    withinDays = 45,
    overdueDays = 7,
  }: { withinDays?: number; overdueDays?: number } = {},
): UpcomingDiaryReminder[] => {
  const until = isoAfterDays(todayIso, withinDays)
  const since = isoAfterDays(todayIso, -overdueDays)
  return items
    .filter((item) => item.reminder !== undefined)
    .filter(
      (item) =>
        item.reminder!.date >= since && item.reminder!.date <= until,
    )
    .map((item) => ({ item, reminder: item.reminder! }))
    .sort((a, b) => a.reminder.date.localeCompare(b.reminder.date))
}

// Minutes since local midnight, e.g. 14 * 60 + 30 for 14:30.
export const minutesOfDay = (date: Date): number =>
  date.getHours() * 60 + date.getMinutes()

// The local-calendar ISO date of a moment. The reminder sweep and the
// dashboard heads-up gate on this rather than the app-wide (UTC-based)
// todayISO: their date and time gates must come from the same clock, or a
// reminder can fire on the wrong day around the UTC rollover.
export const localTodayISO = (date: Date = new Date()): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

// Reminders whose browser notification is due to fire: the date has
// arrived (today or earlier), the time has passed when one is set, and
// the occurrence was never notified. `nowMinutes` is the minutes-since-
// midnight of the moment of the sweep; it defaults to end-of-day so a
// date-only reminder counts as due any time on its day.
export const dueDiaryReminders = (
  items: DiaryItem[],
  todayIso: string,
  notified: string[],
  nowMinutes: number = 24 * 60,
): UpcomingDiaryReminder[] => {
  const notifiedSet = new Set(notified)
  return items
    .filter((item) => item.reminder !== undefined)
    .filter((item) => item.reminder!.date <= todayIso)
    .filter(
      (item) =>
        item.reminder!.time === '' ||
        minutesOfDayFromHM(item.reminder!.time) <= nowMinutes,
    )
    .filter((item) => !notifiedSet.has(diaryReminderKey(item)))
    .map((item) => ({ item, reminder: item.reminder! }))
    .sort((a, b) => a.reminder.date.localeCompare(b.reminder.date))
}

// Minutes since midnight from a validated 'HH:MM' string.
export const minutesOfDayFromHM = (hm: string): number => {
  const [h, m] = hm.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

// ---------------------------------------------------------------------------
// Persistence normalisation
// ---------------------------------------------------------------------------

// True for a well-formed reminder.
const isWellFormedReminder = (value: unknown): value is DiaryReminder => {
  if (typeof value !== 'object' || value === null) return false
  const r = value as Record<string, unknown>
  return (
    typeof r.date === 'string' &&
    isValidISODate(r.date) &&
    typeof r.time === 'string' &&
    isValidTime(r.time) &&
    typeof r.label === 'string' &&
    r.label.trim() !== ''
  )
}

// True for a well-formed diary item: the shape this version writes.
const isWellFormedDiaryItem = (value: unknown): value is DiaryItem => {
  if (typeof value !== 'object' || value === null) return false
  const i = value as Record<string, unknown>
  if (
    typeof i.id !== 'string' ||
    i.id === '' ||
    !isDiaryCategory(i.category) ||
    typeof i.title !== 'string' ||
    typeof i.notes !== 'string' ||
    typeof i.fields !== 'object' ||
    i.fields === null ||
    Array.isArray(i.fields)
  ) {
    return false
  }
  const fields = i.fields as Record<string, unknown>
  for (const v of Object.values(fields)) {
    if (typeof v !== 'string') return false
  }
  return i.reminder === undefined || isWellFormedReminder(i.reminder)
}

// Normalises a persisted diary item list: keeps only well-formed items.
export const normalizeDiaryItems = (value: unknown): DiaryItem[] =>
  Array.isArray(value) ? value.filter(isWellFormedDiaryItem) : []

// Normalises the persisted diary state: keeps only well-formed items and
// string reminder keys, so a hand-edited or truncated value can never
// poison the page.
export const normalizeDiaryState = (value: unknown): DiaryState => {
  if (typeof value !== 'object' || value === null) return createEmptyDiaryState()
  const raw = value as Record<string, unknown>
  return {
    items: normalizeDiaryItems(raw.items),
    notifiedReminders: Array.isArray(raw.notifiedReminders)
      ? raw.notifiedReminders.filter((k): k is string => typeof k === 'string')
      : [],
  }
}