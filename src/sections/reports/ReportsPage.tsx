// Reports page: financial-year-wise views of cash flow, investments and net
// worth. Read-only — fix data on the Cash Flow / Investments pages.
import { useMemo, useState } from 'react'
import type { StoreApi } from '../../core/useStore'
import { formatCurrency, todayISO } from '../../shared/format'
import { isForeignHolding } from '../investments/foreign/logic'
import { Tip } from '../../ui/Tip'
import { BarChart, LineChart } from './Chart'
import {
  availableFinancialYears,
  buildFiscalYearReport,
  netWorthBeforeFy,
} from './logic'
import { financialYearOf } from '../../shared/dates'

interface Props {
  store: StoreApi
}

const CATEGORY_COLORS = {
  transfers: '#5b8def',
  creditBills: '#e0a458',
  payments: '#c0696d',
  investments: '#58a55c',
}

export const ReportsPage = ({ store }: Props) => {
  const { accounts, actions, investments, debts } = store
  const fys = availableFinancialYears(store)
  const currentFy = financialYearOf(todayISO())
  const [fy, setFy] = useState(() =>
    fys.includes(currentFy) ? currentFy : fys[0],
  )

  // StoreApi's identity is stable across renders (its fields are reassigned),
  // so the memo keys on the data lists themselves.
  const report = useMemo(
    () => buildFiscalYearReport({ accounts, actions, investments, debts }, fy),
    [accounts, actions, investments, debts, fy],
  )

  // Navigate by adjacent entry in the selectable list (newest first, so
  // "older" is index + 1), keeping years reachable even when the derived FY
  // list has gaps.
  const fyIndex = fys.indexOf(fy)
  const shiftFy = (direction: 'older' | 'newer') => {
    const next = fys[fyIndex + (direction === 'older' ? 1 : -1)]
    if (next) setFy(next)
  }

  const hasData =
    store.actions.length > 0 || store.investments.length > 0

  const hasForeignHoldings = investments.some(isForeignHolding)

  // The FY change runs from net worth just before the FY (end of March) to
  // the last month-end point of the series.
  const startValue = netWorthBeforeFy(
    { accounts, actions, investments, debts },
    fy,
  )
  const endValue = report.netWorthSeries[report.netWorthSeries.length - 1]?.value ?? 0
  const change = endValue - startValue

  const monthLabels = report.months.map((m) => m.month.slice(5)) // '04'..'03'

  return (
    <div className="page reports-page">
      <div className="page-head">
        <h1>Reports</h1>
        <div className="reports-fy-picker">
          <button
            className="icon-btn"
            onClick={() => shiftFy('older')}
            aria-label="Previous financial year"
            disabled={fyIndex >= fys.length - 1}
          >
            ‹
          </button>
          <select
            value={fy}
            onChange={(e) => setFy(e.target.value)}
            aria-label="Financial year"
          >
            {fys.map((f) => (
              <option key={f} value={f}>
                FY {f}
              </option>
            ))}
          </select>
          <button
            className="icon-btn"
            onClick={() => shiftFy('newer')}
            aria-label="Next financial year"
            disabled={fyIndex <= 0}
          >
            ›
          </button>
        </div>
      </div>

      {!hasData && (
        <Tip id="reports-empty">
          No records yet — add some cash flow or investments and the reports
          will fill in.
        </Tip>
      )}

      <section className="widget reports-summary" aria-label="Financial year totals">
        <div className="reports-summary-grid">
          <div>
            <div className="reports-stat-label">Income</div>
            <div className="reports-stat-value">
              {formatCurrency(report.totals.income)}
            </div>
          </div>
          <div>
            <div className="reports-stat-label">Transfers</div>
            <div className="reports-stat-value">
              {formatCurrency(report.totals.transfers)}
            </div>
          </div>
          <div>
            <div className="reports-stat-label">Credit bills</div>
            <div className="reports-stat-value">
              {formatCurrency(report.totals.creditBills)}
            </div>
          </div>
          <div>
            <div className="reports-stat-label">Payments</div>
            <div className="reports-stat-value">
              {formatCurrency(report.totals.payments)}
            </div>
          </div>
          <div>
            <div className="reports-stat-label">Invested</div>
            <div className="reports-stat-value">
              {formatCurrency(report.totals.investments)}
            </div>
          </div>
          <div>
            <div className="reports-stat-label">Net worth change</div>
            <div className="reports-stat-value">
              {formatCurrency(change)}
            </div>
            <div className="networth-meta">
              {formatCurrency(startValue)} → {formatCurrency(endValue)}
            </div>
          </div>
        </div>
      </section>

      <section className="widget" aria-label="Monthly outflows chart">
        <h2 className="widget-title">Monthly outflows</h2>
        <p className="networth-meta">
          Buckets mirror how money is recorded: a card bill and its payoff
          appear in two buckets (credit bills, then transfers when paid), and
          internal account transfers count under transfers.
        </p>
        <BarChart
          labels={monthLabels}
          series={[
            {
              name: 'Transfers',
              values: report.months.map((m) => m.outflowByCategory.transfers),
              color: CATEGORY_COLORS.transfers,
            },
            {
              name: 'Credit bills',
              values: report.months.map((m) => m.outflowByCategory.creditBills),
              color: CATEGORY_COLORS.creditBills,
            },
            {
              name: 'Payments',
              values: report.months.map((m) => m.outflowByCategory.payments),
              color: CATEGORY_COLORS.payments,
            },
            {
              name: 'Investments',
              values: report.months.map((m) => m.outflowByCategory.investments),
              color: CATEGORY_COLORS.investments,
            },
          ]}
        />
      </section>

      <section className="widget" aria-label="Net worth chart">
        <h2 className="widget-title">Net worth over FY {fy}</h2>
        <p className="networth-meta">
          Month-end values are re-derived from your records; edited holdings
          (real estate, RSUs, foreign investments) read their current value at
          every past month-end.
          {hasForeignHoldings
            ? ' Foreign-currency amounts are counted as entered — no conversion.'
            : ''}
        </p>
        <LineChart
          labels={monthLabels}
          values={report.netWorthSeries.map((p) => p.value)}
        />
      </section>

      <section className="widget" aria-label="Monthly table">
        <h2 className="widget-title">Month by month</h2>
        <div className="history-scroll">
          <table className="history-table reports-table">
          <thead>
            <tr>
              <th>Month</th>
              <th>Income</th>
              <th>Transfers</th>
              <th>Credit bills</th>
              <th>Payments</th>
              <th>Investments</th>
              <th>Net worth</th>
            </tr>
          </thead>
          <tbody>
            {report.months.map((m, i) => {
              const idle =
                m.income === 0 &&
                m.outflowByCategory.transfers === 0 &&
                m.outflowByCategory.creditBills === 0 &&
                m.outflowByCategory.payments === 0 &&
                m.outflowByCategory.investments === 0
              return (
                <tr key={m.month} className={idle ? 'reports-month-idle' : ''}>
                  <td>{m.month}</td>
                  <td>{formatCurrency(m.income)}</td>
                  <td>{formatCurrency(m.outflowByCategory.transfers)}</td>
                  <td>{formatCurrency(m.outflowByCategory.creditBills)}</td>
                  <td>{formatCurrency(m.outflowByCategory.payments)}</td>
                  <td>{formatCurrency(m.outflowByCategory.investments)}</td>
                  <td>
                    {formatCurrency(report.netWorthSeries[i]?.value ?? 0)}
                  </td>
                </tr>
              )
            })}
          </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}