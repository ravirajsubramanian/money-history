import { Route, Routes } from 'react-router-dom'
import { useStore } from './core/useStore'
import { Layout } from './ui/Layout'
import { UndoToast } from './ui/UndoToast'
import { HomePage } from './sections/dashboard/HomePage'
import { CashFlowPage } from './sections/cash-flow/CashFlowPage'
import { AccountsPage } from './sections/accounts/AccountsPage'
import { InvestmentsPage } from './sections/investments/InvestmentsPage'
import { ReportsPage } from './sections/reports/ReportsPage'
import { TaxPage } from './sections/tax/TaxPage'

export const App = () => {
  const store = useStore()
  return (
    <>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<HomePage store={store} />} />
          <Route path="/cash-flow" element={<CashFlowPage store={store} />} />
          <Route path="/accounts" element={<AccountsPage store={store} />} />
          <Route
            path="/investments"
            element={<InvestmentsPage store={store} />}
          />
          <Route path="/reports" element={<ReportsPage store={store} />} />
          <Route path="/tax" element={<TaxPage store={store} />} />
          <Route path="*" element={<HomePage store={store} />} />
        </Route>
      </Routes>
      <UndoToast store={store} />
    </>
  )
}
