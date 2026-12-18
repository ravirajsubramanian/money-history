// Tools homepage (issue #55): a landing page for the standalone tools.
// Shows the advance-tax instalment due dates and links to the tax portal,
// plus the entry point to the advance-tax calculator. The tools are
// deliberately not connected to the rest of the app's records.
import { Link } from 'react-router-dom'
import {
  ADVANCE_TAX_DUE_DATES,
  TAX_PORTAL_LINKS,
} from './logic'

export const ToolsPage = () => (
  <div className="page">
    <div className="page-head">
      <h1>Tools</h1>
    </div>
    <p className="muted">
      Standalone tools that work on their own — they are not connected to
      the investments or income recorded elsewhere in the app.
    </p>

    <section className="widget" aria-label="Calculator">
      <h2 className="widget-title">Advance Tax Calculator</h2>
      <p className="muted">
        Estimate the income tax on interest, dividends and capital gains,
        then work out how much advance tax is still to pay.
      </p>
      <Link className="btn primary" to="/tools/advance-tax">
        Open the calculator
      </Link>
    </section>

    <section className="widget" aria-label="Goal calculator">
      <h2 className="widget-title">Goal Calculator</h2>
      <p className="muted">
        Plan goal-based investing: set a target amount, date and
        expectations for each goal, and see the monthly investment needed
        to get there.
      </p>
      <Link className="btn primary" to="/tools/goals">
        Open the goal calculator
      </Link>
    </section>

    <section className="widget" aria-label="Advance tax due dates">
      <h2 className="widget-title">Advance Tax Due Dates</h2>
      <table className="history-table">
        <thead>
          <tr>
            <th>Due date</th>
            <th>Cumulative tax to pay</th>
          </tr>
        </thead>
        <tbody>
          {ADVANCE_TAX_DUE_DATES.map((instalment) => (
            <tr key={instalment.dueDate}>
              <td>{instalment.dueDate}</td>
              <td>{instalment.cumulativePct}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Advance tax is paid in instalments through the year: 15% of the
        estimated tax by 15 June, 45% by 15 September, 75% by 15 December
        and 100% by 15 March.
      </p>
    </section>

    <section className="widget" aria-label="Tax portal links">
      <h2 className="widget-title">Tax portal</h2>
      <ul className="account-list">
        {TAX_PORTAL_LINKS.map((link) => (
          <li key={link.url} className="account-item">
            <a href={link.url} target="_blank" rel="noreferrer">
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  </div>
)