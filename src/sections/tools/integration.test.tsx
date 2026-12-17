// Integration tests for the Tools section (issue #55): the Tools homepage,
// the advance-tax calculator page — live estimate, saving the inputs, and
// their persistence across a reload (including migration of a corrupted
// persisted value).
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../../core/useStore'
import { loadStore, STORAGE_KEY } from '../../core/storage'
import { ToolsPage } from './ToolsPage'
import { AdvanceTaxCalculatorPage } from './AdvanceTaxCalculatorPage'
import { createEmptyAdvanceTaxCalculator } from './logic'
import { formatCurrency } from '../../shared/format'
import type { StoreApi } from '../../core/useStore'
import type { ReactNode } from 'react'

const mount = (
  Page: (s: StoreApi) => ReactNode,
  route = '/',
): StoreApi => {
  let store!: StoreApi
  const inner = (
    <Provider onReady={(s) => { store = s }} Page={Page} />
  )
  render(
    <MemoryRouter initialEntries={[route]}>
      {inner}
    </MemoryRouter>,
  )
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

describe('tools homepage', () => {
  beforeEach(() => localStorage.clear())

  it('shows the advance-tax due dates and the tax portal links', () => {
    mount(() => <ToolsPage />, '/tools')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Tools' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Advance Tax Due Dates')).toBeInTheDocument()
    expect(screen.getByText('15 June')).toBeInTheDocument()
    expect(screen.getByText('15 March')).toBeInTheDocument()
    expect(screen.getByText('Tax portal')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Income Tax e-Filing portal' }),
    ).toHaveAttribute('href', 'https://www.incometax.gov.in/iec/foportal/')
    expect(
      screen.getByRole('link', { name: 'Open the calculator' }),
    ).toHaveAttribute('href', '/tools/advance-tax')
  })
})

describe('advance-tax calculator page', () => {
  beforeEach(() => localStorage.clear())

  const addInterest = () => {
    fireEvent.click(
      screen.getByRole('button', { name: '+ Add Bank & deposit interest' }),
    )
  }

  it('starts from the empty input set with a zero estimate', () => {
    const store = mount(
      (s) => <AdvanceTaxCalculatorPage store={s} />,
      '/tools/advance-tax',
    )
    expect(store.tools.advanceTaxCalc).toEqual(
      createEmptyAdvanceTaxCalculator(),
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Advance Tax Calculator' })).toBeInTheDocument()
    // The results table is there from the start and shows zeros: with
    // nothing entered there is nothing further to pay.
    expect(screen.getByText('Nothing further to pay')).toBeInTheDocument()
    expect(screen.getAllByText(formatCurrency(0)).length).toBeGreaterThan(0)
  })

  it('computes the live estimate as the inputs are typed', () => {
    mount((s) => <AdvanceTaxCalculatorPage store={s} />, '/tools/advance-tax')

    // Slab rate 30%, ₹100,000 of bank interest from HDFC.
    fireEvent.change(screen.getByLabelText('Income tax slab rate'), {
      target: { value: '30' },
    })
    addInterest()
    fireEvent.change(
      screen.getByLabelText('Bank & deposit interest 1: Bank / source (optional)'),
      { target: { value: 'HDFC' } },
    )
    fireEvent.change(
      screen.getByLabelText('Bank & deposit interest 1: Interest (₹)'),
      { target: { value: '100000' } },
    )

    // 30% of ₹1,00,000 = ₹30,000 of tax; the amount appears on its
    // category row, the slab-rate subtotal row and the total-earnings
    // row, the tax on the subtotal, total-earnings and balance rows.
    expect(screen.getAllByText(formatCurrency(100_000))).toHaveLength(3)
    expect(screen.getAllByText(formatCurrency(30_000))).toHaveLength(3)
    expect(
      screen.getByText(/Slab-rate income.*30%/),
    ).toBeInTheDocument()
  })

  it('saves the inputs and reopens them after a reload', () => {
    const store = mount(
      (s) => <AdvanceTaxCalculatorPage store={s} />,
      '/tools/advance-tax',
    )

    fireEvent.change(screen.getByLabelText('Income tax slab rate'), {
      target: { value: '20' },
    })
    // Bank interest.
    fireEvent.click(
      screen.getByRole('button', { name: '+ Add Bank & deposit interest' }),
    )
    fireEvent.change(
      screen.getByLabelText('Bank & deposit interest 1: Interest (₹)'),
      { target: { value: '50000' } },
    )
    // Advance tax already paid.
    fireEvent.click(
      screen.getByRole('button', { name: '+ Add Advance tax already paid' }),
    )
    fireEvent.change(
      screen.getByLabelText('Advance tax already paid 1: Amount paid (₹)'),
      { target: { value: '5000' } },
    )

    fireEvent.click(screen.getByRole('button', { name: 'Save inputs' }))

    // The store holds the saved inputs and a toast confirmed the save.
    expect(store.tools.advanceTaxCalc.slabRatePct).toBe(20)
    expect(store.tools.advanceTaxCalc.bankInterest).toHaveLength(1)
    expect(store.tools.advanceTaxCalc.bankInterest[0].amount).toBe(50000)
    expect(store.tools.advanceTaxCalc.advanceTaxPaid[0].amount).toBe(5000)

    // The persisted store round-trips the inputs.
    const persisted = loadStore()
    expect(persisted.tools.advanceTaxCalc).toEqual(store.tools.advanceTaxCalc)

    // A fresh mount (a reload) reopens the saved inputs in the form.
    cleanup()
    render(
      <MemoryRouter>
        <Provider onReady={() => {}} Page={(s) => <AdvanceTaxCalculatorPage store={s} />} />
      </MemoryRouter>,
    )
    expect(
      screen.getByLabelText('Bank & deposit interest 1: Interest (₹)'),
    ).toHaveValue(50000)
    expect(
      screen.getByLabelText('Advance tax already paid 1: Amount paid (₹)'),
    ).toHaveValue(5000)
    expect(screen.getByLabelText('Income tax slab rate')).toHaveValue('20')
  })

  it('falls back to empty defaults when the persisted inputs are malformed', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ tools: { advanceTaxCalc: { slabRatePct: 99, bankInterest: 'junk' } } }),
    )
    const store = mount(
      (s) => <AdvanceTaxCalculatorPage store={s} />,
      '/tools/advance-tax',
    )
    expect(store.tools.advanceTaxCalc).toEqual(
      createEmptyAdvanceTaxCalculator(),
    )
  })

  it('refuses to save an amount that is not a number, with an error banner', () => {
    const store = mount(
      (s) => <AdvanceTaxCalculatorPage store={s} />,
      '/tools/advance-tax',
    )
    fireEvent.click(
      screen.getByRole('button', { name: '+ Add Bank & deposit interest' }),
    )
    // A number input cannot hold 'abc', so a negative-ish invalid value is
    // typed through the raw value path: '-' alone parses to NaN.
    const amountInput = screen.getByLabelText(
      'Bank & deposit interest 1: Interest (₹)',
    ) as HTMLInputElement
    fireEvent.change(amountInput, { target: { value: '-5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save inputs' }))
    expect(
      screen.getByText('Every amount must be a number of ₹0 or more.'),
    ).toBeInTheDocument()
    // The invalid set was not saved.
    expect(store.tools.advanceTaxCalc.bankInterest).toHaveLength(0)
    // The bad-input state is exposed on the field: the input is marked
    // invalid and references its error message by id.
    const fieldError = screen.getByText('Enter an amount of ₹0 or more.')
    expect(amountInput).toHaveAttribute('aria-invalid', 'true')
    expect(amountInput.getAttribute('aria-describedby')).toBe(fieldError.id)
  })

  it('labels the balance as overpaid when more tax was paid than owed', () => {
    mount((s) => <AdvanceTaxCalculatorPage store={s} />, '/tools/advance-tax')
    fireEvent.click(
      screen.getByRole('button', { name: '+ Add Advance tax already paid' }),
    )
    fireEvent.change(
      screen.getByLabelText('Advance tax already paid 1: Amount paid (₹)'),
      { target: { value: '50000' } },
    )
    // Nothing is taxed, so everything paid is overpaid: the paid amount
    // shows on its row and again as the (negative) balance.
    expect(screen.getByText('Overpaid — refund due')).toBeInTheDocument()
    expect(screen.getAllByText(formatCurrency(50_000))).toHaveLength(2)
  })

  it('replaces the whole saved set on save — removing a row shrinks it', () => {
    const store = mount(
      (s) => <AdvanceTaxCalculatorPage store={s} />,
      '/tools/advance-tax',
    )
    // Save two interest rows.
    fireEvent.click(
      screen.getByRole('button', { name: '+ Add Bank & deposit interest' }),
    )
    fireEvent.change(
      screen.getByLabelText('Bank & deposit interest 1: Interest (₹)'),
      { target: { value: '1000' } },
    )
    fireEvent.click(
      screen.getByRole('button', { name: '+ Add Bank & deposit interest' }),
    )
    fireEvent.change(
      screen.getByLabelText('Bank & deposit interest 2: Interest (₹)'),
      { target: { value: '2000' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save inputs' }))
    expect(store.tools.advanceTaxCalc.bankInterest).toHaveLength(2)

    // Remove one row and save again: the persisted set is the new whole set.
    fireEvent.click(screen.getByRole('button', { name: 'Remove Bank & deposit interest 2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save inputs' }))
    expect(store.tools.advanceTaxCalc.bankInterest).toHaveLength(1)
    expect(store.tools.advanceTaxCalc.bankInterest[0].amount).toBe(1000)
    expect(loadStore().tools.advanceTaxCalc.bankInterest).toHaveLength(1)
  })

  it('clears the inputs behind a confirmation dialog', () => {
    const store = mount(
      (s) => <AdvanceTaxCalculatorPage store={s} />,
      '/tools/advance-tax',
    )
    fireEvent.click(
      screen.getByRole('button', { name: '+ Add Bank & deposit interest' }),
    )
    fireEvent.change(
      screen.getByLabelText('Bank & deposit interest 1: Interest (₹)'),
      { target: { value: '1000' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save inputs' }))
    expect(store.tools.advanceTaxCalc.bankInterest).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Clear inputs' }))
    // The confirmation dialog comes first; its own button confirms.
    const dialog = screen.getByRole('dialog', {
      name: 'Clear calculator inputs?',
    })
    expect(dialog).toBeInTheDocument()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Clear inputs' }),
    )
    expect(screen.queryByText('Clear calculator inputs?')).not
      .toBeInTheDocument()
    expect(store.tools.advanceTaxCalc).toEqual(
      createEmptyAdvanceTaxCalculator(),
    )
    expect(loadStore().tools.advanceTaxCalc).toEqual(
      createEmptyAdvanceTaxCalculator(),
    )
  })

  it('undoes a clear by refilling the form and the slab rate from the reopen request', () => {
    const store = mount(
      (s) => <AdvanceTaxCalculatorPage store={s} />,
      '/tools/advance-tax',
    )
    fireEvent.change(screen.getByLabelText('Income tax slab rate'), {
      target: { value: '20' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: '+ Add Bank & deposit interest' }),
    )
    fireEvent.change(
      screen.getByLabelText('Bank & deposit interest 1: Interest (₹)'),
      { target: { value: '50000' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save inputs' }))

    // Make an unsaved edit on top of the saved set before clearing: the
    // clear undo must restore the raw form, not the saved inputs.
    fireEvent.change(
      screen.getByLabelText('Bank & deposit interest 1: Interest (₹)'),
      { target: { value: '77777' } },
    )

    // Clear, then undo the clear through its notice.
    fireEvent.click(screen.getByRole('button', { name: 'Clear inputs' }))
    const dialog = screen.getByRole('dialog', {
      name: 'Clear calculator inputs?',
    })
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Clear inputs' }),
    )
    expect(store.tools.advanceTaxCalc.bankInterest).toHaveLength(0)
    act(() => {
      store.undoNotice(store.notices[0].id)
    })

    // The store is restored from its snapshot and the controls from the
    // raw pre-clear form: the unsaved edit is back in the form even though
    // the saved set still holds 50000.
    expect(store.tools.advanceTaxCalc.bankInterest).toHaveLength(1)
    expect(store.tools.advanceTaxCalc.bankInterest[0].amount).toBe(50000)
    expect(screen.getByLabelText('Income tax slab rate')).toHaveValue('20')
    expect(
      screen.getByLabelText('Bank & deposit interest 1: Interest (₹)'),
    ).toHaveValue(77777)
  })

  it('the store refuses invalid inputs outright', () => {
    const store = mount(
      () => <div />,
      '/tools/advance-tax',
    )
    // act so the store's re-render (which copies the error onto the API
    // object) happens before the assertion reads it.
    act(() => {
      store.saveAdvanceTaxCalculator({
        ...createEmptyAdvanceTaxCalculator(),
        slabRatePct: 7,
      })
    })
    expect(store.tools.advanceTaxCalc).toEqual(
      createEmptyAdvanceTaxCalculator(),
    )
    expect(store.error).toMatch(/slab rate/i)
  })
})