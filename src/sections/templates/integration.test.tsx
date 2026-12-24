import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  cleanup,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import  { CashFlowPage } from '../../sections/cash-flow/CashFlowPage'
import  { useStore } from '../../core/useStore'
import type { StoreApi } from '../../core/useStore'
import type { ReactNode } from 'react'

const mount = async (Page: (s: StoreApi) => ReactNode) => {
  let store!: StoreApi
  let resolveStore!: (s: StoreApi) => void
  const storeReady = new Promise<StoreApi>((resolve) => {
    resolveStore = resolve
  })
  const inner = (
    <Provider
      key={mountKey}
      onReady={(s) => {
        resolveStore(s)
        store = s
      }}
      Page={Page}
    />
  )
  try {
    mountCalls++
    console.log('[MOUNT] #', mountCalls, 'mountKey=', mountKey, 'key=', mountKey)
    render(<MemoryRouter>{inner}</MemoryRouter>)
    store = await storeReady
    console.log('MOUNT_RESOLVED keys:', store ? Object.keys(store) : 'NO STORE')
    console.log('MOUNT_RESOLVED addAccount type:', typeof store?.addAccount)
  } catch (e) {
    console.log('RENDER_THROW:', (e as Error).message)
    console.log('RENDER_STACK:', (e as Error).stack)
    throw e
  }
  console.log('MOUNT_RETURN store defined?', store !== undefined, 'current test index', mountKey)
  return store
}

let mountKey = 0
let mountCalls = 0

const Provider = ({
  onReady,
  Page,
}: {
  onReady: (s: StoreApi) => void
  Page: (s: StoreApi) => ReactNode
}) => {
  console.log('PROVIDER_RENDER mountKey=', mountKey)
  const store = useStore(mountKey)
  console.log('PROVIDER_HAVE_STORE mountKey=', mountKey, 'defined=', !!store)
  try {
    onReady(store)
    console.log('PROVIDER_READY fired mountKey=', mountKey)
  } catch (e) {
    console.log('PROVIDER_READY_ERROR:', (e as Error).message)
    console.log('PROVIDER_STORE:', JSON.stringify(store))
    throw e
  }
  return <div>{Page(store)}</div>
}

describe('CashFlowPage recurring template flow', () => {
  const createTemplate = async (store: StoreApi, amount: string, day = '15') => {
    act(() => {
      const acc = store.addAccount({ name: 'HDFC Savings', bank: 'HDFC', currency: 'INR', openingBalance: 0 })
      store.addAction({
        type: 'salary',
        date: '2024-01-05',
        amount: 3000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: acc.id,
        sourceLabel: 'Acme Corp',
        notes: 'January',
      })
    })
    await waitFor(() => {
      expect(screen.getByText('Recurring templates')).toBeInTheDocument()
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: /Recurring template/i }))
    })
    act(() => {
      fireEvent.change(screen.getByLabelText(/From \(external source\)/), { target: { value: 'Acme Corp' } })
      fireEvent.change(screen.getByLabelText(/Recurring day of month/), { target: { value: day } })
      fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: amount } })
    })
    await act(async () => {
      const select = screen.getByLabelText(/Deposit into/) as HTMLSelectElement
      fireEvent.change(select, { target: { value: select.options[1]?.value ?? select.value } })
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create template/i }))
    })
    await waitFor(() => {
      expect(document.querySelector('.pending-item')).not.toBeNull()
    })
  }


  beforeEach(() => {
    localStorage.clear()
    // Force the Provider (and thus useStore's module-level state ref) to remount
    // fresh, since useStore caches its store in a module-level ref that survives
    // React unmounting.
    mountKey++
  })
  afterEach(() => cleanup())

  it('shows a fresh page: no accounts, no actions', async () => {
    mount((s) => <CashFlowPage store={s} />)

    expect(screen.getByText('Cash Flow')).toBeInTheDocument()
    expect(
      document.querySelector('.empty-big')?.textContent,
    ).toContain('No accounts yet.')
    expect(screen.getByText(/Add a bank account first/)).toBeInTheDocument()
  })

  it('does not list any template until one is created', async () => {
    const store = await mount((s) => <CashFlowPage store={s} />)

    act(() => {
      store.addAccount({
        name: 'HDFC Savings',
        bank: 'HDFC',
        currency: 'INR',
        openingBalance: 0,
      })
    })

    await waitFor(() => {
      expect(screen.getByText('Recurring templates')).toBeInTheDocument()
    })
    expect(screen.getByText(/No templates yet/)).toBeInTheDocument()
  })

  it('records a salary action, then adds a template that shows up as pending and can be marked paid', async () => {
    const store = await mount((s) => <CashFlowPage store={s} />)

    act(() => {
      const acc = store.addAccount({
        name: 'HDFC Savings',
        bank: 'HDFC',
        currency: 'INR',
        openingBalance: 0,
      })
      store.addAction({
        type: 'salary',
        date: '2024-01-05',
        amount: 3000,
        currency: 'INR',
        accountIdFrom: null,
        accountIdTo: acc.id,
        sourceLabel: 'Acme Corp',
        notes: 'January',
      })
    })

    await waitFor(() => {
      expect(screen.getByText('Acme Corp')).toBeInTheDocument()
      expect(screen.getByText('+₹3,000.00')).toBeInTheDocument()
    })

    // Open the template form and create a recurring template.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Recurring template/i }))
    })

    await act(async () => {
      fireEvent.change(screen.getByLabelText(/From \(external source\)/), {
        target: { value: 'Acme Corp' },
      })
      fireEvent.change(screen.getByLabelText(/Recurring day of month/), {
        target: { value: '15' },
      })
      fireEvent.change(screen.getByLabelText(/Amount/), {
        target: { value: '4000' },
      })
    })

    // Select deposit target.
    await act(async () => {
      const select = screen.getByLabelText(/Deposit into/) as HTMLSelectElement
      fireEvent.change(select, {
        target: { value: select.options[1]?.value ?? select.value },
      })
    })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create template/i }))
    })

    // Template now listed.
    expect(screen.getByText('Recurring templates')).toBeInTheDocument()
    expect(screen.getAllByText('Acme Corp').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText(/4,000\.00/).length).toBeGreaterThanOrEqual(2)

    // Pending repeats should surface the same label in the pending section.
    await waitFor(() => {
      expect(screen.getAllByText('Acme Corp').length).toBeGreaterThanOrEqual(2)
    })

    expect(
      document.querySelector('.pending-item')?.textContent,
    ).toContain('Acme Corp')

    // Mark the pending repeat as paid: this opens a modal where the amount
    // can be adjusted for this month only. Confirm with the default amount;
    // it moves into the action list as a repeated action, and the pending
    // section clears.
    const markButton = screen.getByRole('button', {
      name: /Mark Acme Corp as paid/,
    })
    await act(async () => {
      fireEvent.click(markButton)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Mark as paid$/ }))
    })

    await waitFor(() => {
      expect(screen.getAllByText('Acme Corp').length).toBeGreaterThanOrEqual(1)
      expect(
        document.querySelector('.pending-item'),
      ).toBeNull()
    })
    expect(document.querySelector('.action-item .badge')).toHaveTextContent(
      'repeated',
    )
  })

  it('pauses a template so it stops generating pending repeats', async () => {
    const store = await mount((s) => <CashFlowPage store={s} />)

    act(() => {
      store.addAccount({
        name: 'HDFC Savings',
        bank: 'HDFC',
        currency: 'INR',
        openingBalance: 0,
      })
    })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Recurring template/i }))
    })
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/From \(external source\)/), {
        target: { value: 'Acme Corp' },
      })
      fireEvent.change(screen.getByLabelText(/Recurring day of month/), {
        target: { value: '15' },
      })
      fireEvent.change(screen.getByLabelText(/Amount/), {
        target: { value: '2000' },
      })
    })
    await act(async () => {
      const select = screen.getByLabelText(/Deposit into/) as HTMLSelectElement
      fireEvent.change(select, {
        target: { value: select.options[1]?.value ?? select.value },
      })
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create template/i }))
    })

    await waitFor(() => {
      expect(screen.getAllByText('Acme Corp').length).toBeGreaterThanOrEqual(2)
    })

    // Pause the template.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Pause Acme Corp/ }))
    })

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Resume Acme Corp/ })).toBeInTheDocument()
    })
    // Paused templates should no longer generate pending repeats.
    await waitFor(() => {
      expect(document.querySelector('.pending-item')).toBeNull()
    })
  })

  it('deletes a template', async () => {
    const store = await mount((s) => <CashFlowPage store={s} />)

    act(() => {
      store.addAccount({
        name: 'HDFC Savings',
        bank: 'HDFC',
        currency: 'INR',
        openingBalance: 0,
      })
    })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Recurring template/i }))
    })
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/From \(external source\)/), {
        target: { value: 'Acme Corp' },
      })
      fireEvent.change(screen.getByLabelText(/Recurring day of month/), {
        target: { value: '15' },
      })
      fireEvent.change(screen.getByLabelText(/Amount/), {
        target: { value: '2000' },
      })
    })
    await act(async () => {
      const select = screen.getByLabelText(/Deposit into/) as HTMLSelectElement
      fireEvent.change(select, {
        target: { value: select.options[1]?.value ?? select.value },
      })
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create template/i }))
    })

    await waitFor(() => {
      expect(screen.getAllByText('Acme Corp').length).toBeGreaterThanOrEqual(2)
    })

    await act(async () => {
      const buttons = screen.getAllByLabelText('Delete template Acme Corp')
      fireEvent.click(buttons[0])
    })

    // Confirmation modal appears first.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Delete template$/i }))
    })

    await waitFor(() => {
      expect(document.querySelector('.template-list')).toBeNull()
    })
    expect(screen.getByText(/No templates yet/)).toBeInTheDocument()
  })

  it('marks a pending repeat with a month-specific amount, leaving the template unchanged', async () => {
    const store = await mount((s) => <CashFlowPage store={s} />)
    await createTemplate(store, '2000')

    await waitFor(() => {
      expect(screen.getAllByText(/2,000.00/).length).toBeGreaterThanOrEqual(2)
    })

    // Open the Mark as paid modal and adjust the amount for this month only.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Mark Acme Corp as paid/ }))
    })
    const amountInput = screen.getByLabelText(/Amount for this month/) as HTMLInputElement
    await act(async () => {
      fireEvent.change(amountInput, { target: { value: '2500' } })
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Mark as paid$/ }))
    })

    // The recorded action uses the edited amount for this month.
    await waitFor(() => {
      expect(document.querySelector('.pending-item')).toBeNull()
    })
    expect(
      document.querySelector('.action-item .amount'),
    ).toHaveTextContent('+₹2,500.00')
    expect(document.querySelector('.action-item .badge')).toHaveTextContent(
      'repeated',
    )
    // The template amount stays the same.
    expect(
      screen.getAllByText(/2,000.00/).length,
    ).toBeGreaterThanOrEqual(1)
    expect(store.templates[0]?.amount).toBe(2000)
  })

  it('deletes a pending repeat, which is removed for the month', async () => {
    const store = await mount((s) => <CashFlowPage store={s} />)
    await createTemplate(store, '2000')

    await waitFor(() => {
      expect(document.querySelector('.pending-item')).not.toBeNull()
    })
    // template section has its own 'Delete Acme Corp' button, so scope the
    // click to the pending item.
    await act(async () => {
      fireEvent.click(
        document.querySelector('.pending-item .text-link.danger')!,
      )
    })
    // The dismiss asks for confirmation first.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    })

    await waitFor(() => {
      expect(document.querySelector('.pending-item')).toBeNull()
    })

    // The template itself remains (still recurring); a pending repeat for a
    // future month is regenerated for it.
    expect(screen.getByText('Recurring templates')).toBeInTheDocument()
    expect(screen.getAllByText('Acme Corp').length).toBeGreaterThanOrEqual(1)
    await waitFor(() => {
      expect(
        screen.getByRole('button', {
          name: /Delete template Acme Corp/,
        }),
      ).toBeInTheDocument()
    })
  })

  it('dismisses repeats per month independently across December 2026 and January 2027', async () => {
    const store = await mount((s) => <CashFlowPage store={s} />)
    await createTemplate(store, '2000')

    // Dismiss the repeat for December 2026.
    act(() => {
      store.advanceMonth('2026-12')
    })
    await waitFor(() => {
      expect(document.querySelector('.pending-item')).not.toBeNull()
    })
    await act(async () => {
      fireEvent.click(
        document.querySelector('.pending-item .text-link.danger')!,
      )
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    })
    await waitFor(() => {
      expect(document.querySelector('.pending-item')).toBeNull()
    })

    // Dismiss the repeat for January 2027.
    act(() => {
      store.advanceMonth('2027-01')
    })
    await waitFor(() => {
      expect(document.querySelector('.pending-item')).not.toBeNull()
    })
    await act(async () => {
      fireEvent.click(
        document.querySelector('.pending-item .text-link.danger')!,
      )
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    })
    await waitFor(() => {
      expect(document.querySelector('.pending-item')).toBeNull()
    })

    // Returning to December must not restore its dismissed repeat.
    act(() => {
      store.advanceMonth('2026-12')
    })
    await waitFor(() => {
      expect(document.querySelector('.pending-item')).toBeNull()
    })

    // An untouched month (February 2027) still generates its repeat.
    act(() => {
      store.advanceMonth('2027-02')
    })
    await waitFor(() => {
      expect(document.querySelector('.pending-item')).not.toBeNull()
    })
  })

  it('marks pending repeats as visually distinct', async () => {
    const store = await mount((s) => <CashFlowPage store={s} />)
    await createTemplate(store, '2000')

    await waitFor(() => {
      expect(screen.getByText(/pending/)).toBeInTheDocument()
    })
    // The pending section is distinct from the "Recorded actions" section.
    expect(document.querySelector('.pending-section')).not.toBeNull()
    expect(screen.getByText(/To pay ·/)).toBeInTheDocument()
  })

  it('edits a template so all future recurring payments use the new values', async () => {
    const store = await mount((s) => <CashFlowPage store={s} />)
    await createTemplate(store, '2000')

    // Open the edit modal from the template item.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Edit template Acme Corp' }))
    })
    // Fields are pre-filled with the current template values.
    const amountInput = screen.getByLabelText(/Amount \*/) as HTMLInputElement
    expect(amountInput.value).toBe('2000')
    await act(async () => {
      fireEvent.change(amountInput, { target: { value: '3000' } })
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save changes/ }))
    })

    // The template list reflects the new amount.
    await waitFor(() => {
      expect(screen.getAllByText(/3,000.00/).length).toBeGreaterThanOrEqual(2)
    })
    // The store keeps a single template with the updated amount and the
    // same identity.
    expect(store.templates).toHaveLength(1)
    expect(store.templates[0].amount).toBe(3000)
    // The pending repeat for the viewed month is regenerated with the new
    // amount, not the old one.
    await waitFor(() => {
      expect(document.querySelector('.pending-item .amount')?.textContent).toContain('3,000.00')
    })
    expect(screen.queryByText(/2,000.00/)).toBeNull()
  })

  it('keeps months already paid at the old amount after a template edit', async () => {
    const store = await mount((s) => <CashFlowPage store={s} />)
    await createTemplate(store, '2000')

    // Pay the current month with an adjusted amount via the mark-paid modal.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Mark Acme Corp as paid/ }))
    })
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/Amount for this month/), {
        target: { value: '2500' },
      })
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Mark as paid$/ }))
    })
    await waitFor(() => {
      expect(document.querySelector('.pending-item')).toBeNull()
    })

    // Edit the template amount for all future payments.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Edit template Acme Corp' }))
    })
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/Amount \*/), { target: { value: '3000' } })
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save changes/ }))
    })

    // The recorded action for the paid month keeps the old amount; the
    // template (and therefore future months) uses the new one.
    expect(store.actions.some((a) => a.amount === 2500 && a.status === 'repeated')).toBe(true)
    expect(store.templates[0].amount).toBe(3000)
    await waitFor(() => {
      expect(screen.getByText('Monthly on the 15 · ₹3,000.00')).toBeInTheDocument()
    })
  })

  it('gates the credit-card-bill template on a negative amount and a selected card', async () => {
    const store = await mount((s) => <CashFlowPage store={s} />)
    let cardId = ''
    act(() => {
      cardId = store.addAccount({
        name: 'Amazon Pay ICICI',
        bank: 'ICICI',
        currency: 'INR',
        openingBalance: 0,
        accountType: 'credit_card',
      }).id
    })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Recurring template/i }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Credit card bill' }))
    })

    // A positive bill amount (the natural instinct for a "payment") keeps the
    // Create button disabled — and visibly so: the "Still needed" hint says
    // the amount must be negative and the card is still missing.
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/Amount/), {
        target: { value: '2500' },
      })
    })
    expect(screen.getByRole('button', { name: 'Create template' })).toBeDisabled()
    // Scope to the "Still needed" hint (role=status) — the field itself also
    // carries a muted note about the negative amount.
    let hint = screen.getByRole('status')
    expect(
      within(hint).getByText(/Enter the bill as a negative amount/),
    ).toBeInTheDocument()
    expect(
      within(hint).getByText(/Choose the credit card the bill is for/),
    ).toBeInTheDocument()

    // A negative amount is not enough either: the hint drops the amount
    // reason and keeps asking for the card.
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/Amount/), {
        target: { value: '-2500' },
      })
    })
    expect(screen.getByRole('button', { name: 'Create template' })).toBeDisabled()
    hint = screen.getByRole('status')
    expect(
      within(hint).queryByText(/Enter the bill as a negative amount/),
    ).not.toBeInTheDocument()
    expect(
      within(hint).getByText(/Choose the credit card the bill is for/),
    ).toBeInTheDocument()

    // Selecting the card enables the button, the hint clears and the
    // template saves.
    await act(async () => {
      const select = screen.getByLabelText(/Credit card/) as HTMLSelectElement
      fireEvent.change(select, { target: { value: cardId } })
    })
    expect(screen.getByRole('button', { name: 'Create template' })).toBeEnabled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create template' }))
    })
    expect(store.templates.some((t) => t.type === 'creditBill' && t.amount === -2500)).toBe(true)
  })
})
