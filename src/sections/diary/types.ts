// Diary section (issue #59): notes down the financial information the
// app's records do not model — account details, policy papers, document
// references and other things worth keeping at hand. Items are stored in
// the store like every other record, grouped under a template category,
// and an item may carry one reminder (a renewal, a maturity or any custom
// action) that surfaces on the dashboard and fires a browser notification
// on its date and time.

// The template categories a diary item belongs to. The first eight have a
// template (a suggested field list to gather); 'others' is the catch-all
// that accepts any fields the user adds.
export type DiaryCategoryKey =
  | 'bankAccount'
  | 'lifeInsurance'
  | 'healthInsurance'
  | 'dematAccount'
  | 'realEstatePapers'
  | 'goldJewelry'
  | 'subscriptions'
  | 'applianceAmc'
  | 'others'

// The reminder of a diary item: what to do and when. The label describes
// the case (renewal, maturity, a custom action …); the time is optional
// and the notification fires once the date — and the time, when given —
// has arrived. One reminder per item keeps the model simple; an item
// with several events can be noted as several items.
export interface DiaryReminder {
  // ISO YYYY-MM-DD the reminder is due on.
  date: string
  // 'HH:MM' in 24-hour time, or '' when the whole day is due.
  time: string
  // What the reminder is for, e.g. 'Renewal premium' or 'Maturity'.
  label: string
}

// One diary item. The fields map holds the gathered information as
// label → value pairs (trimmed; empty values are not stored): the
// template's suggested labels for its category plus any custom labels
// the user added. Values are free-form strings — the diary records
// information, it never computes with it.
export interface DiaryItem {
  id: string
  category: DiaryCategoryKey
  // Short title identifying the item, e.g. 'HDFC savings account'.
  title: string
  // Label → value pairs in display order.
  fields: Record<string, string>
  // Free-form notes; '' when none.
  notes: string
  // The item's reminder, when one is set.
  reminder?: DiaryReminder
}

// The payload of adding or editing a diary item (the id is assigned by
// the section, never by the caller).
export interface AddDiaryItemPayload {
  category: DiaryCategoryKey
  title: string
  fields: Record<string, string>
  notes: string
  // The reminder, or undefined / null when the item has none.
  reminder?: DiaryReminder | null
}

// The persisted diary state.
export interface DiaryState {
  items: DiaryItem[]
  // Keys `${itemId}:${reminderDate}` of reminders already notified, so a
  // reminder fires its browser notification at most once per date.
  notifiedReminders: string[]
}

// Store methods the diary section exposes to the UI.
export interface DiaryApi {
  diary: DiaryState
  // Adds a diary item, validates it, and persists it.
  addDiaryItem: (payload: AddDiaryItemPayload) => DiaryItem
  // Edits a diary item in place, validating the same rules plus existence.
  updateDiaryItem: (id: string, payload: AddDiaryItemPayload) => void
  // Removes a diary item (the UI confirms first); keeps its undo record.
  removeDiaryItem: (id: string) => void
  // Marks reminders as notified (the browser-notification sweep's job),
  // so each one never fires twice for the same date.
  markDiaryRemindersNotified: (keys: string[]) => void
}