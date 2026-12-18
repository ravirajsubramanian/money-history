// The browser-notification sweep for diary reminders (issue #59). Mounted
// app-wide from App: every minute it looks for reminders whose date (and
// time, when set) has arrived and that were never notified, fires the
// browser notification for each, and marks them so each occurrence fires
// at most once per date. Nothing fires when the Notification API is
// unavailable (tests, some privacy modes); the occurrence is still marked
// so the sweep never loops on a reminder it cannot deliver.
//
// The session-level set guards the dev StrictMode double-mount: the second
// mount's sweep runs before the first sweep's mark has re-rendered through
// the store object, so it would otherwise see an unmarked reminder and
// fire it twice. (Two tabs open at the moment a reminder comes due can
// still each fire once — localStorage has no cross-tab sync, an accepted
// trade for a single-user tool.)
import { useEffect } from 'react'
import type { StoreApi } from '../../core/useStore'
import {
  diaryReminderKey,
  dueDiaryReminders,
  localTodayISO,
  minutesOfDay,
} from './logic'

// Reminder occurrences this session has already fired or marked.
const sessionSeen = new Set<string>()

export const useDiaryReminders = (store: StoreApi): void => {
  useEffect(() => {
    // The store object is stable and its data fields are replaced in
    // place, so the sweep always reads the latest diary through it.
    const sweep = (): void => {
      const due = dueDiaryReminders(
        store.diary.items,
        // The local calendar date — the same clock the time gate reads,
        // so a reminder never fires on the wrong day.
        localTodayISO(),
        store.diary.notifiedReminders,
        minutesOfDay(new Date()),
      ).filter(({ item }) => !sessionSeen.has(diaryReminderKey(item)))
      if (due.length === 0) return
      const keys = due.map(({ item }) => diaryReminderKey(item))
      if (typeof Notification !== 'undefined') {
        const fire = (): void => {
          for (const { item, reminder } of due) {
            // The captured list can be stale by the time the sweep runs
            // (and especially when it runs after the permission ask):
            // re-read the current item and skip the delivery when the
            // item was deleted or its reminder was rescheduled or edited
            // away in the meantime. An unchanged due reminder still
            // fires.
            const current = store.diary.items.find((i) => i.id === item.id)
            const unchanged =
              current !== undefined &&
              current.reminder !== undefined &&
              current.reminder.date === reminder.date &&
              current.reminder.time === reminder.time &&
              current.reminder.label === reminder.label
            if (!unchanged) continue
            try {
              new Notification(`Diary reminder — ${item.title}`, {
                body:
                  reminder.label +
                  (reminder.time === '' ? '' : ` at ${reminder.time}`),
              })
            } catch {
              // A notification the browser refuses must never break the
              // sweep; the occurrence is marked either way.
            }
          }
        }
        if (Notification.permission === 'granted') {
          fire()
        } else if (Notification.permission === 'default') {
          // Ask once; when the user allows, the pending notifications
          // fire. The occurrences are marked regardless, so a denied ask
          // never re-prompts.
          void Notification.requestPermission().then((permission) => {
            if (permission === 'granted') fire()
          })
        }
      }
      for (const key of keys) sessionSeen.add(key)
      store.markDiaryRemindersNotified(keys)
    }
    sweep()
    const id = window.setInterval(sweep, 60_000)
    return () => window.clearInterval(id)
    // The store instance is stable for the app's lifetime; the sweep
    // reads through it, so neither needs to be a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}