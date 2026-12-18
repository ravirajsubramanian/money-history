// Unit tests for the Diary section's pure logic (issue #59): the template
// categories and their field lists, item validation, the field
// normalisation, the list operations with their undo restore, the reminder
// computations (due-soon for the dashboard, due-now for the browser-
// notification sweep) and the persistence normalisation.
import { describe, it, expect } from 'vitest'
import { ValidationError } from '../../shared/errors'
import type { AddDiaryItemPayload, DiaryItem } from './types'
import {
  addDiaryItem,
  createEmptyDiaryState,
  DIARY_CATEGORY_TEMPLATES,
  diaryCategoryLabel,
  diaryReminderKey,
  dueDiaryReminders,
  isDiaryCategory,
  localTodayISO,
  markDiaryRemindersNotified,
  minutesOfDay,
  minutesOfDayFromHM,
  normalizeDiaryState,
  normalizeFields,
  mergeCustomRows,
  repartitionCategoryFields,
  removeDiaryItem,
  restoreDiaryItem,
  updateDiaryItem,
  upcomingDiaryReminders,
  validateDiaryItem,
} from './logic'

const payload = (
  over: Partial<AddDiaryItemPayload> = {},
): AddDiaryItemPayload => ({
  category: 'bankAccount',
  title: 'HDFC savings',
  fields: { 'Bank name': '  HDFC  ', 'Account number': '123456', 'IFSC code': '' },
  notes: '  joint account  ',
  ...over,
})

const item = (over: Partial<DiaryItem> = {}): DiaryItem => ({
  id: 'd1',
  category: 'bankAccount',
  title: 'HDFC savings',
  fields: { 'Bank name': 'HDFC' },
  notes: '',
  ...over,
})

describe('template categories', () => {
  it('covers the nine categories the diary groups information under', () => {
    expect(DIARY_CATEGORY_TEMPLATES.map((t) => t.key)).toEqual([
      'bankAccount',
      'lifeInsurance',
      'healthInsurance',
      'dematAccount',
      'realEstatePapers',
      'goldJewelry',
      'subscriptions',
      'applianceAmc',
      'others',
    ])
  })

  it('gives every templated category its suggested fields', () => {
    for (const template of DIARY_CATEGORY_TEMPLATES) {
      expect(template.label, template.key).not.toBe('')
      expect(template.description, template.key).not.toBe('')
      // Only the catch-all starts without suggestions.
      expect(
        template.fields.length > 0 || template.key === 'others',
        template.key,
      ).toBe(true)
      // No duplicate suggested labels within a template.
      expect(new Set(template.fields).size, template.key).toBe(
        template.fields.length,
      )
    }
  })

  it('labels a category and recognises known keys', () => {
    expect(diaryCategoryLabel('lifeInsurance')).toBe('Life insurance')
    expect(isDiaryCategory('others')).toBe(true)
    expect(isDiaryCategory('nope')).toBe(false)
    expect(isDiaryCategory(42)).toBe(false)
  })
})

describe('validateDiaryItem', () => {
  it('accepts a well-formed payload with and without a reminder', () => {
    expect(() => validateDiaryItem(payload())).not.toThrow()
    expect(() =>
      validateDiaryItem(
        payload({
          reminder: { date: '2026-06-01', time: '09:30', label: 'Renewal' },
        }),
      ),
    ).not.toThrow()
  })

  it('refuses an empty title and an unknown category', () => {
    expect(() => validateDiaryItem(payload({ title: '   ' }))).toThrow(
      ValidationError,
    )
    expect(() =>
      validateDiaryItem(payload({ category: 'nope' as never })),
    ).toThrow(ValidationError)
  })

  it('refuses a reminder on a date that is not a real calendar day', () => {
    expect(() =>
      validateDiaryItem(
        payload({ reminder: { date: '2026-02-30', time: '', label: '' } }),
      ),
    ).toThrow(ValidationError)
    expect(() =>
      validateDiaryItem(
        payload({ reminder: { date: '2026-13-45', time: '', label: '' } }),
      ),
    ).toThrow(ValidationError)
  })

  it('refuses a malformed reminder time but allows an empty one', () => {
    expect(() =>
      validateDiaryItem(
        payload({ reminder: { date: '2026-06-01', time: '25:00', label: '' } }),
      ),
    ).toThrow(ValidationError)
    expect(() =>
      validateDiaryItem(
        payload({ reminder: { date: '2026-06-01', time: '9:30 am', label: '' } }),
      ),
    ).toThrow(ValidationError)
    expect(() =>
      validateDiaryItem(
        payload({ reminder: { date: '2026-06-01', time: '', label: '' } }),
      ),
    ).not.toThrow()
    expect(() =>
      validateDiaryItem(
        payload({ reminder: { date: '2026-06-01', time: '00:00', label: '' } }),
      ),
    ).not.toThrow()
    expect(() =>
      validateDiaryItem(
        payload({ reminder: { date: '2026-06-01', time: '23:59', label: '' } }),
      ),
    ).not.toThrow()
  })

  it('refuses an over-long reminder label', () => {
    expect(() =>
      validateDiaryItem(
        payload({
          reminder: {
            date: '2026-06-01',
            time: '',
            label: 'x'.repeat(81),
          },
        }),
      ),
    ).toThrow(ValidationError)
  })

  it('allows a past reminder date — the sweep catches it up', () => {
    expect(() =>
      validateDiaryItem(
        payload({ reminder: { date: '2020-01-01', time: '', label: '' } }),
      ),
    ).not.toThrow()
  })
})

describe('normalizeFields', () => {
  it('trims values, drops blanks and orders template fields first', () => {
    const fields = normalizeFields(
      {
        'Custom one': '  c  ',
        'IFSC code': '  HDFC0001234  ',
        'Bank name': ' HDFC ',
        'Account number': '   ',
        'Custom two': 'two',
        '': 'dropped',
      },
      'bankAccount',
    )
    // Template order first (only the filled ones), custom rows after.
    expect(Object.keys(fields)).toEqual([
      'Bank name',
      'IFSC code',
      'Custom one',
      'Custom two',
    ])
    expect(fields['Bank name']).toBe('HDFC')
    expect(fields['IFSC code']).toBe('HDFC0001234')
    expect(fields['Custom one']).toBe('c')
  })

  it('skips a custom row that repeats a suggested label', () => {
    // ' Bank name' trims onto the suggested label, which already holds a
    // value — the duplicate row is dropped, the original kept.
    const fields = normalizeFields(
      { 'Bank name': 'SBI', ' Bank name': 'duplicate', 'Account number': '1' },
      'bankAccount',
    )
    expect(Object.keys(fields)).toEqual(['Bank name', 'Account number'])
    expect(fields['Bank name']).toBe('SBI')
  })

  it('treats inherited property names as absent, and keeps them as labels', () => {
    // A label like 'constructor' resolves to an inherited property on a
    // plain object: it must never be read from or written into the map
    // through the prototype chain. Built via fromEntries so every label
    // is an own property ('__proto__' in a literal would not be one).
    const fields = normalizeFields(
      Object.fromEntries([
        ['Bank name', 'HDFC'],
        ['constructor', 'a value'],
        ['toString', 'another'],
        ['__proto__', 'third'],
      ]),
      'bankAccount',
    )
    expect(fields['constructor']).toBe('a value')
    expect(fields['toString']).toBe('another')
    expect(
      Object.getOwnPropertyDescriptor(fields, '__proto__')?.value,
    ).toBe('third')
    // The prototype is untouched.
    expect(Object.getPrototypeOf(fields)).toBe(Object.prototype)
  })
})

describe('add / update / remove / restore', () => {
  it('adds an item with a fresh id, trimmed values and a normalised reminder', () => {
    const state = addDiaryItem(createEmptyDiaryState(), payload())
    expect(state.items).toHaveLength(1)
    const added = state.items[0]
    expect(added.id).not.toBe('')
    expect(added.title).toBe('HDFC savings')
    expect(added.notes).toBe('joint account')
    expect(added.fields).toEqual({
      'Bank name': 'HDFC',
      'Account number': '123456',
    })
    expect(added.reminder).toBeUndefined()

    // A blank reminder label falls back to 'Reminder'.
    const withReminder = addDiaryItem(
      createEmptyDiaryState(),
      payload({ reminder: { date: '2026-06-01', time: ' 09:30 ', label: '  ' } }),
    )
    expect(withReminder.items[0].reminder).toEqual({
      date: '2026-06-01',
      time: '09:30',
      label: 'Reminder',
    })
  })

  it('edits an item in place, keeping its id and dropping a removed reminder', () => {
    const base = createEmptyDiaryState()
    const withItem = addDiaryItem(
      base,
      payload({ reminder: { date: '2026-06-01', time: '', label: 'Renewal' } }),
    )
    const id = withItem.items[0].id
    const edited = updateDiaryItem(withItem, id, {
      category: 'subscriptions',
      title: ' Netflix ',
      fields: { 'Service name': 'Netflix', Amount: '199' },
      notes: '',
      reminder: null,
    })
    expect(edited.items).toHaveLength(1)
    expect(edited.items[0].id).toBe(id)
    expect(edited.items[0].category).toBe('subscriptions')
    expect(edited.items[0].title).toBe('Netflix')
    expect(edited.items[0].reminder).toBeUndefined()
    // The custom field carries into the new category's fields map.
    expect(edited.items[0].fields).toEqual({
      'Service name': 'Netflix',
      Amount: '199',
    })
  })

  it('removes an item and restores it at its original slot', () => {
    const base = createEmptyDiaryState()
    const a = addDiaryItem(base, payload({ title: 'A' }))
    const b = addDiaryItem(a, payload({ title: 'B' }))
    const removed = removeDiaryItem(b, b.items[0].id)
    expect(removed.items.map((i) => i.title)).toEqual(['B'])
    const restored = restoreDiaryItem(removed, b.items[0], 0)
    expect(restored.items.map((i) => i.title)).toEqual(['A', 'B'])
    // Without an index the item lands at the end.
    const appended = restoreDiaryItem(removed, b.items[0])
    expect(appended.items.map((i) => i.title)).toEqual(['B', 'A'])
  })
})

describe('diaryReminderKey / markDiaryRemindersNotified', () => {
  it('keys an occurrence by item and date, and never records duplicates', () => {
    const withItem = addDiaryItem(
      createEmptyDiaryState(),
      payload({ reminder: { date: '2026-06-01', time: '', label: 'x' } }),
    )
    const key = diaryReminderKey(withItem.items[0])
    expect(key).toBe(`${withItem.items[0].id}:2026-06-01`)
    const marked = markDiaryRemindersNotified(withItem, [key, key])
    expect(marked.notifiedReminders).toEqual([key])
  })
})

describe('upcomingDiaryReminders', () => {
  const withReminders = (): DiaryItem[] => [
    item({ id: 'a', reminder: { date: '2026-06-10', time: '', label: 'Soon' } }),
    item({ id: 'b', reminder: { date: '2026-05-01', time: '', label: 'Old' } }),
    item({ id: 'c', reminder: { date: '2026-05-20', time: '', label: 'Overdue' } }),
    item({ id: 'd', reminder: { date: '2027-01-01', time: '', label: 'Far' } }),
    item({ id: 'e' }), // no reminder
  ]

  it('lists reminders within the window plus recent overdue ones, sorted', () => {
    const list = upcomingDiaryReminders(withReminders(), '2026-05-25')
    expect(list.map((r) => r.item.id)).toEqual(['c', 'a'])
    // The window edges: exactly on the boundaries they count
    // (2026-05-25 − 7 days = 2026-05-18; + 45 days = 2026-07-09).
    const exact = upcomingDiaryReminders(
      [
        item({ id: 'edge1', reminder: { date: '2026-05-18', time: '', label: '' } }),
        item({
          id: 'edge2',
          reminder: { date: '2026-07-09', time: '', label: '' },
        }),
        item({ id: 'out1', reminder: { date: '2026-05-17', time: '', label: '' } }),
      ],
      '2026-05-25',
    )
    expect(exact.map((r) => r.item.id)).toEqual(['edge1', 'edge2'])
  })

  it('honours a custom window', () => {
    const list = upcomingDiaryReminders(withReminders(), '2026-05-25', {
      withinDays: 20,
      overdueDays: 0,
    })
    expect(list.map((r) => r.item.id)).toEqual(['a'])
  })
})

describe('dueDiaryReminders', () => {
  const withReminders = (): DiaryItem[] => [
    item({ id: 'today', reminder: { date: '2026-05-25', time: '', label: 'x' } }),
    item({ id: 'past', reminder: { date: '2026-01-01', time: '', label: 'x' } }),
    item({
      id: 'future',
      reminder: { date: '2026-06-01', time: '', label: 'x' },
    }),
    item({
      id: 'timed-early',
      reminder: { date: '2026-05-25', time: '06:00', label: 'x' },
    }),
    item({
      id: 'timed-late',
      reminder: { date: '2026-05-25', time: '22:00', label: 'x' },
    }),
  ]

  it('fires date-only reminders any time on their day, and past ones too', () => {
    const dateOnly = [
      item({ id: 'today', reminder: { date: '2026-05-25', time: '', label: 'x' } }),
      item({ id: 'past', reminder: { date: '2026-01-01', time: '', label: 'x' } }),
      item({ id: 'future', reminder: { date: '2026-06-01', time: '', label: 'x' } }),
    ]
    const due = dueDiaryReminders(dateOnly, '2026-05-25', [])
    expect(due.map((r) => r.item.id)).toEqual(['past', 'today'])
  })

  it('gates a timed reminder by the minutes of the moment', () => {
    // Before the time (05:00 < 06:00): only the date-only ones are due.
    const early = dueDiaryReminders(withReminders(), '2026-05-25', [], 5 * 60)
    expect(early.map((r) => r.item.id)).toEqual(['past', 'today'])
    // Exactly at and after the times: they join, sorted by date.
    const late = dueDiaryReminders(withReminders(), '2026-05-25', [], 22 * 60)
    expect(late.map((r) => r.item.id)).toEqual([
      'past',
      'today',
      'timed-early',
      'timed-late',
    ])
    // The default (end of day) counts every time as arrived.
    const anytime = dueDiaryReminders(withReminders(), '2026-05-25', [])
    expect(anytime).toHaveLength(4)
  })

  it('skips an occurrence that was already notified', () => {
    const items = withReminders()
    const key = `${items[0].id}:2026-05-25`
    const due = dueDiaryReminders(items, '2026-05-25', [key])
    expect(due.map((r) => r.item.id)).toEqual([
      'past',
      'timed-early',
      'timed-late',
    ])
  })

  it('gates the time only for reminders due today', () => {
    // An earlier date with a time later than the current clock is due
    // anyway — its whole day has passed.
    const items = [
      item({
        id: 'earlier-timed',
        reminder: { date: '2026-01-01', time: '23:30', label: 'x' },
      }),
      item({
        id: 'today-timed',
        reminder: { date: '2026-05-25', time: '23:30', label: 'x' },
      }),
    ]
    const early = dueDiaryReminders(items, '2026-05-25', [], 5 * 60)
    expect(early.map((r) => r.item.id)).toEqual(['earlier-timed'])
    // Once today's clock passes the time, both are due.
    const late = dueDiaryReminders(items, '2026-05-25', [], 23 * 60 + 45)
    expect(late.map((r) => r.item.id)).toEqual(['earlier-timed', 'today-timed'])
  })
})

describe('mergeCustomRows', () => {
  it('merges a row that fills a blank suggested field, and keeps matching ones', () => {
    const merged = mergeCustomRows(
      { 'Bank name': '', 'Account number': '123' },
      [
        { label: 'Bank name', value: 'SBI' },
        { label: 'Account number', value: '123' }, // same value: no conflict
      ],
    )
    expect(merged).toEqual({
      'Bank name': 'SBI',
      'Account number': '123',
    })
    // Blank labels and blank values are dropped.
    const dropped = mergeCustomRows({}, [
      { label: '  ', value: 'x' },
      { label: 'Empty', value: '   ' },
    ])
    expect(dropped).toEqual({})
  })

  it('refuses a custom row whose trimmed label conflicts with a suggested field', () => {
    expect(() =>
      mergeCustomRows(
        { 'IFSC code': 'HDFC0001234' },
        [{ label: ' IFSC code ', value: 'SBIN0001234' }],
      ),
    ).toThrow(ValidationError)
    expect(() =>
      mergeCustomRows(
        { 'IFSC code': 'HDFC0001234' },
        [{ label: 'IFSC code', value: 'HDFC0001234' }],
      ),
    ).not.toThrow()
  })

  it('refuses conflicting non-blank values between custom rows', () => {
    expect(() =>
      mergeCustomRows({}, [
        { label: 'Plan', value: 'Gold' },
        { label: 'Plan ', value: 'Platinum' },
      ]),
    ).toThrow(/Plan/)
    // Two rows with the same value do not conflict.
    expect(
      mergeCustomRows({}, [
        { label: 'Plan', value: 'Gold' },
        { label: 'Plan', value: ' Gold ' },
      ]),
    ).toEqual({ Plan: 'Gold' })
  })

  it('never reads or passes inherited properties to trim', () => {
    // The old lookup read the prototype chain: a row labelled
    // 'constructor' hit the constructor function and crashed on trim.
    expect(() =>
      mergeCustomRows(
        {},
        [
          { label: 'constructor', value: 'a value' },
          { label: 'toString', value: 'another' },
          { label: '__proto__', value: 'third' },
        ],
      ),
    ).not.toThrow()
    const merged = mergeCustomRows(
      {},
      [
        { label: 'constructor', value: 'a value' },
        { label: 'toString', value: 'another' },
        { label: '__proto__', value: 'third' },
      ],
    )
    expect(merged['constructor']).toBe('a value')
    expect(merged['toString']).toBe('another')
    expect(
      Object.getOwnPropertyDescriptor(merged, '__proto__')?.value,
    ).toBe('third')
  })
})

describe('repartitionCategoryFields', () => {
  it('moves values the new category does not suggest into custom rows', () => {
    const { fields, customFields } = repartitionCategoryFields(
      {
        'Bank name': 'HDFC',
        'Account number': '123456',
        'IFSC code': 'HDFC0001234',
      },
      [{ label: 'Branch city', value: 'Bengaluru' }],
      'subscriptions',
    )
    // The new template's suggested fields come up blank-editioned ...
    expect(fields['Service name']).toBe('')
    // ... and every entered value the new template does not suggest
    // becomes an editable custom row, values preserved.
    expect(customFields).toEqual([
      { label: 'Bank name', value: 'HDFC' },
      { label: 'Account number', value: '123456' },
      { label: 'IFSC code', value: 'HDFC0001234' },
      { label: 'Branch city', value: 'Bengaluru' },
    ])
  })

  it('promotes custom rows into the new category\u2019s suggested fields', () => {
    const { fields, customFields } = repartitionCategoryFields(
      {
        'Insurer': 'LIC',
        'Policy number': 'LIC-1',
      },
      [
        { label: 'Nominee name', value: 'Ravi' },
        { label: 'Maturity date', value: '2040-01-01' },
        { label: 'Claim contact', value: '9000000000' },
      ],
      'lifeInsurance',
    )
    expect(fields['Nominee name']).toBe('Ravi')
    expect(fields['Maturity date']).toBe('2040-01-01')
    // The promoted rows leave the custom list; the rest stays.
    expect(customFields).toEqual([
      { label: 'Claim contact', value: '9000000000' },
    ])
    // Shared labels ('Insurer', 'Policy number') keep their values in
    // the suggested fields.
    expect(fields['Insurer']).toBe('LIC')
    expect(fields['Policy number']).toBe('LIC-1')
  })

  it('seeds a suggested field from its blank field but a filled custom row', () => {
    const { fields, customFields } = repartitionCategoryFields(
      { 'Bank name': '', 'Account number': '' },
      [{ label: 'Nominee name', value: 'Ravi' }],
      'healthInsurance',
    )
    expect(fields['Nominee name']).toBe('Ravi')
    expect(fields['Insurer']).toBe('')
    // The row fed the suggested field, so it is consumed; the blank
    // old entries create no rows.
    expect(customFields).toEqual([])
  })
})

describe('minutesOfDay helpers', () => {
  it('reads the local clock and a HH:MM string', () => {
    expect(minutesOfDay(new Date(2026, 4, 25, 14, 30))).toBe(14 * 60 + 30)
    expect(minutesOfDayFromHM('00:00')).toBe(0)
    expect(minutesOfDayFromHM('23:59')).toBe(23 * 60 + 59)
  })

  it('formats the local calendar date, independent of UTC', () => {
    // 23:30 local on May 25 — whatever the UTC offset, the local date is
    // the one the sweep's time gate reads from.
    expect(localTodayISO(new Date(2026, 4, 25, 23, 30))).toBe('2026-05-25')
    expect(localTodayISO(new Date(2026, 0, 1, 0, 15))).toBe('2026-01-01')
  })
})

describe('normalizeDiaryState', () => {
  it('falls back to the empty state for anything hand-edited', () => {
    expect(normalizeDiaryState(undefined)).toEqual(createEmptyDiaryState())
    expect(normalizeDiaryState(null)).toEqual(createEmptyDiaryState())
    expect(normalizeDiaryState('nope')).toEqual(createEmptyDiaryState())
  })

  it('keeps well-formed items and drops the malformed ones', () => {
    const good = item()
    const state = normalizeDiaryState({
      items: [
        good,
        { ...good, id: 'bad-category', category: 'nope' },
        { ...good, id: 'bad-title', title: 42 },
        { ...good, id: 'bad-fields', fields: { a: 1 } },
        { ...good, id: 'bad-reminder', reminder: { date: 'nope' } },
        {
          ...good,
          id: 'impossible-date',
          reminder: { date: '2026-02-30', time: '', label: 'x' },
        },
        'not an object',
        null,
      ],
      notifiedReminders: ['k1', 5, null, 'k2'],
    })
    expect(state.items.map((i) => i.id)).toEqual(['d1'])
    expect(state.notifiedReminders).toEqual(['k1', 'k2'])
  })

  it('keeps an item whose reminder is well formed', () => {
    const state = normalizeDiaryState({
      items: [
        {
          ...item(),
          reminder: { date: '2026-06-01', time: '09:30', label: 'Renewal' },
        },
      ],
    })
    expect(state.items).toHaveLength(1)
    expect(state.items[0].reminder?.label).toBe('Renewal')
  })
})