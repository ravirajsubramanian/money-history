// Integration tests for the loan-repayment flow: a template that repays a
// tracked debt, its "mark as paid" recording the debt payment alongside the
// funding action, deletion removing both (and Undo restoring both), and the
// validation rules around the repayment amount.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../../core/useStore'
import { CashFlowPage } from '../cash-flow/CashFlowPage'
import { debtBalance } from './logic'
import { accountBalance } from '../accounts/logic'
import type { StoreApi } from '../../core/useStore'
import type { ReactNode } from 'react'

const mount = (
  Page: (s: StoreApi) => ReactNode,
  { router = false }: { router?: boolean } = {},
) => {
  let store!: StoreApi
  const inner = <Provider onReady={(s) => { store = s }} Page={Page} />
  render(router ? <MemoryRouter>{inner}</MemoryRouter> : inner)
  return store
}

const Provider = ({
  onReady,
  Page,
}: {
  onReady: (s: StoreApi) => void
  Page: (s: StoreApi) => ReactNode
}) => {
  const store = useStore()
  onReady(store)
  return <div>{Page(store)}</div>
}

const seed = (store: StoreApi) => {
  let bankId = ''
  let debtId = ''
  act(() => {
    bankId = store.addAccount({
      name: 'Bank Account 2',
      bank: 'HDFC Bank',
      currency: 'INR',
      openingBalance: 10_000,
    }).id
    debtId = store.addDebt({
      name: 'Car loan',
      category: 'loan',
      currency: 'INR',
      originalAmount: 100_000,
      startDate: '2024-01-01',
      emiAmount: 25_000,
      provider: 'Maruti Finance',
      accountNumber: 'LN-42',
      tenure: '5 years',
      completionDate: '2029-01-01',
      notes: '',
    }).id
    store.createTemplate({
      type: 'loanRepayment',
      dayOfMonth: 5,
      amount: 25_000,
      currency: 'INR',
      accountIdFrom: bankId,
      accountIdTo: '',
      sourceLabel: '',
      debtId,
      notes: 'Monthly EMI',
    })
  })
  return { bankId, debtId }
}

describe('loan repayment template flow', () => {
  beforeEach(() => localStorage.clear())

  it('records the debt payment and the funding action together on mark as paid', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    const { bankId, debtId } = seed(store)

    await waitFor(() => {
      expect(document.querySelector('.pending-item')).not.toBeNull()
    })

    // Mark the pending repeat as paid (confirm with the default amount).
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Mark Loan repayment as paid' }))
    })
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Mark as paid' }),
      )
    })

    await waitFor(() => {
      expect(store.pendingRepeats).toHaveLength(0)
    })

    // The action left the bank account…
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(
      10_000 - 25_000,
    )
    // …and the debt was repaid by the same amount.
    const debt = store.debts.find((d) => d.id === debtId)!
    expect(debt.payments).toHaveLength(1)
    expect(debt.payments[0].amount).toBe(25_000)
    expect(debt.payments[0].actionId).toBe(store.actions[0].id)
    expect(debtBalance(debt)).toBe(75_000)
  })

  it('deleting the action removes its debt payment too, and Undo restores both', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    const { bankId, debtId } = seed(store)

    await waitFor(() => {
      expect(document.querySelector('.pending-item')).not.toBeNull()
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Mark Loan repayment as paid' }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Mark as paid' }))
    })
    await waitFor(() => {
      const debt = store.debts.find((d) => d.id === debtId)!
      expect(debt.payments).toHaveLength(1)
    })

    // Delete the recorded action — with its confirmation dialog.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Delete Loan repayment/ }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete action' }))
    })
    await waitFor(() => {
      expect(store.actions).toHaveLength(0)
    })
    const debt = store.debts.find((d) => d.id === debtId)!
    expect(debt.payments).toHaveLength(0)
    const bank = store.accounts.find((a) => a.id === bankId)!
    expect(accountBalance(bank, store.actions, store.investments)).toBe(10_000)

    // Undo restores the action AND its debt payment.
    act(() => store.undoDelete())
    await waitFor(() => {
      expect(store.actions).toHaveLength(1)
    })
    const debtAfter = store.debts.find((d) => d.id === debtId)!
    expect(debtAfter.payments).toHaveLength(1)
    expect(debtBalance(debtAfter)).toBe(75_000)
  })

  it('rejects a repayment larger than the outstanding balance', () => {
    const store = mount(() => null)
    const { debtId } = seed(store)
    let result: unknown
    act(() => {
      result = store.markAsPaid({
        id: 'r1',
        date: '2024-01-05',
        type: 'loanRepayment',
        amount: 500_000,
        currency: 'INR',
        accountIdFrom: store.accounts[0].id,
        accountIdTo: '',
        sourceLabel: '',
        debtId,
        notes: '',
        templateId: 't1',
        status: 'auto',
      })
    })
    expect(result).toBe(null)
    expect(store.error).toMatch(/outstanding balance/)
  })

  it('explains a refused repayment inside the open Mark as paid dialog', async () => {
    const store = mount((s) => <CashFlowPage store={s} />, { router: true })
    seed(store)

    await waitFor(() => {
      expect(document.querySelector('.pending-item')).not.toBeNull()
    })
    // Open the dialog and enter an amount above the debt's balance — the
    // confirm button is enabled (the amount is positive), but the store
    // refuses the payment.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Mark Loan repayment as paid' }))
    })
    const dialog = screen.getByRole('dialog')
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/Amount for this month/), {
        target: { value: '500000' },
      })
      fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as paid' }))
    })

    // The refusal is explained inside the still-open dialog (not only in
    // the app-level banner behind the backdrop), so the user can correct
    // the amount without closing.
    await waitFor(() => {
      expect(within(dialog).getByText(/outstanding balance/i)).toBeInTheDocument()
    })
    expect(document.querySelector('.pending-item')).not.toBeNull()
    expect(store.pendingRepeats).toHaveLength(1)
  })

  it('records the optional debt details on the DebtForm', () => {
    const store = mount(() => null)
    seed(store)
    const debt = store.debts[0]
    expect(debt.provider).toBe('Maruti Finance')
    expect(debt.accountNumber).toBe('LN-42')
    expect(debt.tenure).toBe('5 years')
    expect(debt.completionDate).toBe('2029-01-01')
  })

  it('rejects a second-EMI overpayment with a friendly error, not a throw', () => {
    const store = mount(() => null)
    const { debtId } = seed(store)
    // Pay EMI #1 (25k) through the template flow.
    let first: unknown
    act(() => {
      first = store.markAsPaid({
        id: 'r1',
        date: '2024-01-05',
        type: 'loanRepayment',
        amount: 25_000,
        currency: 'INR',
        accountIdFrom: store.accounts[0].id,
        accountIdTo: '',
        sourceLabel: '',
        debtId,
        notes: '',
        templateId: 't1',
        status: 'auto',
      })
    })
    expect(first).not.toBe(null)
    // Now mark a repeat that would overpay the remaining 75k balance.
    let second: unknown
    act(() => {
      second = store.markAsPaid({
        id: 'r2',
        date: '2024-02-05',
        type: 'loanRepayment',
        amount: 90_000,
        currency: 'INR',
        accountIdFrom: store.accounts[0].id,
        accountIdTo: '',
        sourceLabel: '',
        debtId,
        notes: '',
        templateId: 't1',
        status: 'auto',
      })
    })
    expect(second).toBe(null)
    expect(store.error).toMatch(/outstanding balance/)
    // The rejected repeat changed nothing.
    const debt = store.debts.find((d) => d.id === debtId)!
    expect(debt.payments).toHaveLength(1)
  })

  it('rejects a repayment dated before the debt started', () => {
    const store = mount(() => null)
    const { debtId } = seed(store)
    let result: unknown
    act(() => {
      result = store.markAsPaid({
        id: 'r1',
        date: '2023-01-05',
        type: 'loanRepayment',
        amount: 10_000,
        currency: 'INR',
        accountIdFrom: store.accounts[0].id,
        accountIdTo: '',
        sourceLabel: '',
        debtId,
        notes: '',
        templateId: 't1',
        status: 'auto',
      })
    })
    expect(result).toBe(null)
    expect(store.error).toMatch(/before the debt started/)
  })

  it('blocks deleting a debt a loan-repayment template still references', () => {
    const store = mount(() => null)
    const { debtId } = seed(store)
    act(() => {
      store.removeDebt(debtId)
    })
    expect(store.debts).toHaveLength(1)
    expect(store.error).toMatch(/loan repayment still references/i)
  })

  it('editing a loan repayment syncs its payment and locks the debt', () => {
    const store = mount(() => null)
    const { debtId } = seed(store)
    act(() => {
      store.markAsPaid({
        id: 'r1',
        date: '2024-01-05',
        type: 'loanRepayment',
        amount: 25_000,
        currency: 'INR',
        accountIdFrom: store.accounts[0].id,
        accountIdTo: '',
        sourceLabel: '',
        debtId,
        notes: '',
        templateId: 't1',
        status: 'auto',
      })
    })
    const actionId = store.actions[0].id

    // Edit the amount and date: the linked payment follows.
    act(() => {
      store.updateAction(actionId, {
        type: 'loanRepayment',
        date: '2024-01-08',
        amount: 20_000,
        currency: 'INR',
        accountIdFrom: store.accounts[0].id,
        accountIdTo: '',
        sourceLabel: '',
        debtId,
        notes: '',
      })
    })
    const debt = store.debts.find((d) => d.id === debtId)!
    expect(debt.payments).toHaveLength(1)
    expect(debt.payments[0].amount).toBe(20_000)
    expect(debt.payments[0].date).toBe('2024-01-08')
    expect(debtBalance(debt)).toBe(80_000)

    // Changing the debt is refused while the payment is recorded.
    let threw: Error | null = null
    act(() => {
      try {
        store.updateAction(actionId, {
          type: 'loanRepayment',
          date: '2024-01-08',
          amount: 20_000,
          currency: 'INR',
          accountIdFrom: store.accounts[0].id,
          accountIdTo: '',
          sourceLabel: '',
          debtId: 'other-debt',
          notes: '',
        })
      } catch (e) {
        threw = e as Error
      }
    })
    expect(threw).not.toBe(null)
    expect(threw!.message).toMatch(/cannot be changed/)
  })

  it('refuses an undo when a debt edit stranded the deleted payment', () => {
    const store = mount(() => null)
    const { debtId } = seed(store)
    // Record the EMI: the action and its debt payment are created together.
    act(() => {
      store.markAsPaid({
        id: 'r1',
        date: '2024-01-05',
        type: 'loanRepayment',
        amount: 25_000,
        currency: 'INR',
        accountIdFrom: store.accounts[0].id,
        accountIdTo: '',
        sourceLabel: '',
        debtId,
        notes: '',
        templateId: 't1',
        status: 'auto',
      })
    })
    // Delete the action: the payment goes with it and the undo record is
    // set for both.
    act(() => store.removeAction(store.actions[0].id))
    expect(store.actions).toHaveLength(0)
    expect(store.debts.find((d) => d.id === debtId)!.payments).toHaveLength(0)

    // Edit the debt between the delete and the undo: with the payment gone
    // the start date may move past the deleted payment's date.
    act(() => {
      store.updateDebt(debtId, {
        name: 'Car loan',
        category: 'loan',
        currency: 'INR',
        originalAmount: 100_000,
        startDate: '2024-03-01',
        emiAmount: 25_000,
        provider: 'Maruti Finance',
        accountNumber: 'LN-42',
        tenure: '5 years',
        completionDate: '2029-01-01',
        notes: '',
      })
    })

    // Undo is refused: the payment predates the debt's new start date.
    act(() => store.undoDelete())
    expect(store.error).toMatch(/before the debt started/)
    // Neither the action nor the payment came back, and the undo record is
    // intact so the user can retry after fixing the dates.
    expect(store.actions).toHaveLength(0)
    expect(store.debts.find((d) => d.id === debtId)!.payments).toHaveLength(0)
    expect(store.lastDeleted?.kind).toBe('action')

    // A valid undo of the same record still works once the dates agree.
    act(() => {
      store.updateDebt(debtId, {
        name: 'Car loan',
        category: 'loan',
        currency: 'INR',
        originalAmount: 100_000,
        startDate: '2024-01-01',
        emiAmount: 25_000,
        provider: 'Maruti Finance',
        accountNumber: 'LN-42',
        tenure: '5 years',
        completionDate: '2029-01-01',
        notes: '',
      })
    })
    act(() => store.undoDelete())
    expect(store.actions).toHaveLength(1)
    expect(store.debts.find((d) => d.id === debtId)!.payments).toHaveLength(1)
    expect(store.lastDeleted).toBeNull()
  })
})