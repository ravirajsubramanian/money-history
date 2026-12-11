import { Route, Routes } from 'react-router-dom'
import { useStore } from './useStore'
import { Layout } from './components/Layout'
import { UndoToast } from './components/UndoToast'
import { HomePage } from './pages/HomePage'
import { CashFlowPage } from './pages/CashFlowPage'
import { AccountsPage } from './pages/AccountsPage'
import { InvestmentsPage } from './pages/InvestmentsPage'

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
          <Route path="*" element={<HomePage store={store} />} />
        </Route>
      </Routes>
      <UndoToast store={store} />
    </>
  )
}
