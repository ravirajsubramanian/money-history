import type { ReactNode } from 'react'
import { Route, Routes } from 'react-router-dom'
import { useStore } from './core/useStore'
import { RoutePathContext } from './core/routePath'
import { Layout } from './ui/Layout'
import { UndoToast } from './ui/UndoToast'
import { HomePage } from './sections/dashboard/HomePage'
import { CashFlowPage } from './sections/cash-flow/CashFlowPage'
import { AccountsPage } from './sections/accounts/AccountsPage'
import { InvestmentsPage } from './sections/investments/InvestmentsPage'
import { ReportsPage } from './sections/reports/ReportsPage'
import { TaxPage } from './sections/tax/TaxPage'
import { ToolsPage } from './sections/tools/ToolsPage'
import { AdvanceTaxCalculatorPage } from './sections/tools/AdvanceTaxCalculatorPage'
import { GoalCalculatorPage } from './sections/tools/GoalCalculatorPage'
import { DiaryPage } from './sections/diary/DiaryPage'
import { useDiaryReminders } from './sections/diary/reminders'

// Tag a page with the route path that owns it, so an add form on that page
// can tell the store which route an undo must activate to reopen it.
const withRoute = (path: string, node: ReactNode): ReactNode => (
  <RoutePathContext.Provider value={path}>
    {node}
  </RoutePathContext.Provider>
)

export const App = () => {
  const store = useStore()
  // The diary reminders sweep fires the browser notifications for due
  // reminders wherever the app is open (issue #59).
  useDiaryReminders(store)
  return (
    <>
      <Routes>
        <Route element={<Layout store={store} />}>
          <Route path="/" element={withRoute('/', <HomePage store={store} />)} />
          <Route
            path="/cash-flow"
            element={withRoute('/cash-flow', <CashFlowPage store={store} />)}
          />
          <Route
            path="/accounts"
            element={withRoute('/accounts', <AccountsPage store={store} />)}
          />
          <Route
            path="/investments"
            element={withRoute('/investments', <InvestmentsPage store={store} />)}
          />
          <Route
            path="/reports"
            element={withRoute('/reports', <ReportsPage store={store} />)}
          />
          <Route path="/tax" element={withRoute('/tax', <TaxPage store={store} />)} />
          <Route path="/tools" element={withRoute('/tools', <ToolsPage />)} />
          <Route
            path="/tools/advance-tax"
            element={
              withRoute(
                '/tools/advance-tax',
                <AdvanceTaxCalculatorPage store={store} />,
              )
            }
          />
          <Route
            path="/tools/goals"
            element={
              withRoute('/tools/goals', <GoalCalculatorPage store={store} />)
            }
          />
          <Route
            path="/diary"
            element={withRoute('/diary', <DiaryPage store={store} />)}
          />
          {/* The fallback renders the dashboard; its forms reopen on "/". */}
          <Route path="*" element={withRoute('/', <HomePage store={store} />)} />
        </Route>
      </Routes>
      <UndoToast store={store} />
    </>
  )
}