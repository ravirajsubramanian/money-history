// The homepage heads-up alerts (issue #25): upcoming maturities of
// dated holdings (FDs, RDs, bonds, PPF/SSY), upcoming recurring
// payments, and diary reminders (issue #59), all within a fixed
// look-ahead window. Renders nothing when there is nothing upcoming, to
// keep the homepage clean.
//
// The lists are computed directly (not memoised): the store mutates its
// data fields in place, so a memo keyed on store identity would serve a
// stale list while the component re-renders on every update.
import { Link } from 'react-router-dom'
import type { StoreApi } from '../../core/useStore'
import {
  ALERT_WINDOW_DAYS,
  upcomingMaturities,
  upcomingRecurring,
} from './logic'
import { upcomingDiaryReminders, localTodayISO } from '../diary/logic'
import { formatDate, formatCurrency, todayISO } from '../../shared/format'
import { INVESTMENT_TYPE_LABEL, pendingLabel } from '../../shared/labels'
import { isAutomaticType } from '../cash-flow/logic'

interface Props {
  store: StoreApi
}

export const UpcomingAlerts = ({ store }: Props) => {
  const today = todayISO()
  const maturities = upcomingMaturities(store.investments, today)
  const recurring = upcomingRecurring(store, today)
  // The diary group gates on the local calendar date: its reminders carry
  // a time of day, so its date must come from the same clock.
  const diaryToday = localTodayISO()
  const reminders = upcomingDiaryReminders(store.diary.items, diaryToday)

  if (maturities.length === 0 && recurring.length === 0 && reminders.length === 0)
    return null

  const accountName = (accountId: string | null): string =>
    store.accounts.find((a) => a.id === accountId)?.name ?? ''

  return (
    <section className="widget alerts" aria-label="Heads up">
      <h2 className="widget-title">Heads up</h2>

      {maturities.length > 0 && (
        <div className="alerts-group">
          <h3 className="alerts-heading">
            Maturities in the next {ALERT_WINDOW_DAYS} days
          </h3>
          <ul className="account-list">
            {maturities.map((m) => (
              <li key={`maturity-${m.id}`} className="account-item">
                <div>
                  <div className="account-item-name">
                    {INVESTMENT_TYPE_LABEL[m.type]} — {m.name}
                  </div>
                  <div className="muted small">
                    Matures {formatDate(m.date)}
                    {m.fundingAccountId && accountName(m.fundingAccountId)
                      ? ` · funded from ${accountName(m.fundingAccountId)}`
                      : ''}
                  </div>
                </div>
                <div className="account-item-balance">
                  {formatCurrency(m.value, m.currency)}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {recurring.length > 0 && (
        <div className="alerts-group">
          <h3 className="alerts-heading">
            Recurring payments in the next {ALERT_WINDOW_DAYS} days
          </h3>
          <ul className="account-list">
            {recurring.map(({ template, date }) => (
              <li
                key={`recurring-${template.id}-${date}`}
                className="account-item"
              >
                <div>
                  <div className="account-item-name">
                    {pendingLabel(template, store.accounts)}
                  </div>
                  <div className="muted small">
                    {formatDate(date)} ·{' '}
                    {date < today ? 'overdue — ' : ''}
                    {isAutomaticType(template.type)
                      ? 'records itself automatically'
                      : 'needs marking as paid'}
                  </div>
                </div>
                <div className="account-item-balance">
                  {formatCurrency(template.amount, template.currency)}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {reminders.length > 0 && (
        <div className="alerts-group">
          <h3 className="alerts-heading">Diary reminders</h3>
          <ul className="account-list">
            {reminders.map(({ item, reminder }) => (
              <li
                key={`diary-reminder-${item.id}`}
                className="account-item"
              >
                <div>
                  <div className="account-item-name">
                    {item.title} — {reminder.label}
                  </div>
                  <div className="muted small">
                    {formatDate(reminder.date)}
                    {reminder.time === '' ? '' : ` at ${reminder.time}`} ·{' '}
                    {reminder.date < diaryToday ? 'overdue — ' : ''}
                    in the diary
                  </div>
                </div>
                <div className="account-item-actions">
                  <Link className="text-link" to="/diary">
                    Open diary
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}