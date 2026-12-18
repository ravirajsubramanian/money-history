import { useEffect, useMemo, useState } from 'react'
import { StoreApi } from '../../core/useStore'
import { accountBalance, bankAccounts } from '../accounts/logic'
import { generatePendingRepeats } from '../templates/logic'
import { NetWorth } from './NetWorth'
import { BackupPanel } from './BackupPanel'
import { AccountForm } from '../accounts/AccountForm'
import { PendingSips } from '../investments/securities/PendingSips'
import { UpcomingAlerts } from './UpcomingAlerts'
import { AssetAllocation } from './AssetAllocation'
import { Tip } from '../../ui/Tip'
import { StatCard } from '../../ui/StatCard'
import { GroupedAmounts } from '../../ui/GroupedAmounts'
import { formatCurrency } from '../../shared/format'
import { accountTypeLabel } from '../../shared/labels'
import { summaryTotals } from '../../core/netWorth'
import { isForeignHolding } from '../investments/foreign/logic'
import type { Action } from '../cash-flow/types'

interface Props {
  store: StoreApi
}

// One summary-strip total: a segment per currency group, each formatted in its
// own currency. With no activity (or a single currency) this renders exactly
// one amount, matching the previous single-currency strip.
const GroupedTotal = ({
  label,
  groups,
}: {
  label: string
  groups: [string, number][]
}) => (
  <span>
    {groups.length === 0 ? (
      <>
        <strong>{formatCurrency(0)}</strong> {label}
      </>
    ) : (
      groups.map(([cur, amt]) => (
        <span key={cur}>
          <strong>{formatCurrency(amt, cur)}</strong> {label}{' '}
        </span>
      ))
    )}
  </span>
)

export const HomePage = ({ store }: Props) => {
  const { accounts: allAccounts, actions, investments } = store
  // Credit cards are debts, shown under Investments & Debts; the dashboard
  // account list shows bank accounts only.
  const accounts = bankAccounts(allAccounts)
  const bal = useMemo(() => {
    const b: Record<string, number> = {}
    for (const a of accounts) b[a.id] = accountBalance(a, actions, investments)
    return b
  }, [accounts, actions, investments])

  // Track the current calendar month so the summary recomputes across a month
  // boundary even if no data changes and the page stays mounted.
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

  // This calendar month's activity, for the summary strip. Amounts are grouped
  // by record currency (like the Cash Flow page's month subtotals) so mixed-
  // currency months don't combine or relabel values.
  const month = useMemo(() => {
    const subtotalByCurrency = (match: (a: Action) => boolean) => {
      const sums = new Map<string, number>()
      for (const a of actions) {
        if (!a.date.startsWith(ym) || !match(a)) continue
        sums.set(a.currency, (sums.get(a.currency) ?? 0) + a.amount)
      }
      return [...sums.entries()]
    }
    // Pending repeats for the current calendar month, derived independently of
    // the shared viewedYearMonth that Cash Flow tracks. generatePendingRepeats
    // takes the full Store shape but only reads templates and actions — the
    // rest of the state is passed along to satisfy the interface and does
    // not affect the count.
    const pending = generatePendingRepeats(
      { accounts: allAccounts, actions, templates: store.templates, investments: store.investments, debts: store.debts, tax: store.tax, tools: store.tools, diary: store.diary },
      ym,
    ).length
    return {
      income: subtotalByCurrency((a) => a.type === 'salary'),
      transferred: subtotalByCurrency((a) => a.type === 'transfer'),
      billed: subtotalByCurrency((a) => a.type === 'creditBill'),
      paid: subtotalByCurrency((a) => a.type === 'payment'),
      donated: subtotalByCurrency((a) => a.type === 'donation'),
      invested: subtotalByCurrency((a) => a.type === 'sip'),
      pending,
    }
  }, [actions, allAccounts, store.templates, store.investments, store.debts, ym])

  const totalBalance = useMemo(
    () => accounts.reduce((sum, a) => sum + bal[a.id], 0),
    [accounts, bal],
  )

  // Summary tiles: assets are every account plus every holding; debts are
  // outstanding balances plus unpaid credit-card bills; liquid cash is the
  // bank-account total. summaryTotals keeps the identity
  // totalAssets − totalDebts = netWorth, and totals that include holdings
  // carry the same foreign-currency caveat as the Net Worth widget.
  const totals = useMemo(
    () =>
      summaryTotals({
        accounts: allAccounts,
        actions,
        investments: store.investments,
        debts: store.debts,
      }),
    [allAccounts, actions, store.investments, store.debts],
  )
  const hasForeignHoldings = store.investments.some(isForeignHolding)
  const foreignNote =
    'Includes foreign-currency holdings counted as entered — no conversion'

  return (
    <div className="page">
      <div className="page-head">
        <h1>Dashboard</h1>
      </div>

      <div className="stats-grid" role="group" aria-label="Summary">
        <NetWorth
          accounts={allAccounts}
          actions={actions}
          investments={store.investments}
          debts={store.debts}
        />
        <StatCard
          label="Total Assets"
          value={<GroupedAmounts groups={totals.totalAssets} />}
          sub={hasForeignHoldings ? foreignNote : undefined}
        />
        <StatCard
          label="Total Debts"
          value={<GroupedAmounts groups={totals.totalDebts} />}
        />
        <StatCard
          label="Liquid Cash"
          value={<GroupedAmounts groups={totals.liquidCash} />}
        />
      </div>

      <UpcomingAlerts store={store} />

      <AssetAllocation
        accounts={accounts}
        balances={bal}
        investments={store.investments}
      />

      <BackupPanel store={store} />

      <PendingSips store={store} />

      {accounts.length > 0 && (
        <section className="widget month-strip" aria-label="This month">
          <GroupedTotal label="income" groups={month.income} />
          <span className="muted">·</span>
          <GroupedTotal
            label="moved between accounts"
            groups={month.transferred}
          />
          {month.billed.length > 0 && (
            <>
              <span className="muted">·</span>
              <GroupedTotal label="card billed" groups={month.billed} />
            </>
          )}
          {month.paid.length > 0 && (
            <>
              <span className="muted">·</span>
              <GroupedTotal label="paid to external payees" groups={month.paid} />
            </>
          )}
          {month.donated.length > 0 && (
            <>
              <span className="muted">·</span>
              <GroupedTotal label="donated" groups={month.donated} />
            </>
          )}
          {month.invested.length > 0 && (
            <>
              <span className="muted">·</span>
              <GroupedTotal label="SIP invested" groups={month.invested} />
            </>
          )}
          <span className="muted">·</span>
          <span>
            <strong>{month.pending}</strong> pending
          </span>
        </section>
      )}

      {accounts.length > 0 && actions.length === 0 && (
        <Tip id="home-no-actions">
          You haven&apos;t recorded any money movements yet. Go to{' '}
          <strong>Cash Flow</strong> to record your salary or a transfer.
        </Tip>
      )}

      <section className="widget">
        <div className="widget-row">
          <h2 className="widget-title">Accounts</h2>
          <AccountForm store={store} />
        </div>

        {accounts.length === 0 ? (
          <p className="empty">
            No accounts yet. Add your first savings bank account to start tracking net worth.
          </p>
        ) : (
          <>
            <ul className="account-list">
              {accounts.map((a) => (
                <li key={a.id} className="account-item">
                  <div>
                    <div className="account-item-name">
                      {a.name}
                      {a.bank ? <span className="muted"> · {a.bank}</span> : null}
                    </div>
                    <div className="muted small">
                      {accountTypeLabel(a.accountType)} ·{' '}
                      {a.currency}
                    </div>
                  </div>
                  <div
                    className={`account-item-balance ${bal[a.id] < 0 ? 'negative' : ''}`}
                  >
                    {formatCurrency(bal[a.id], a.currency)}
                  </div>
                </li>
              ))}
            </ul>
            <div className="account-total">
              <span className="muted small">Total</span>
              <span className="account-total-value">
                {formatCurrency(totalBalance)}
              </span>
            </div>
          </>
        )}
      </section>
    </div>
  )
}