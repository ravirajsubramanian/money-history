// Integration tests for the Tax feature (#39): the per-financial-year
// capital-gains report on the Tax page, tax settings, advance-tax recording
// with undo, persistence, and migration of persisted stores.
import { describe, it, expect, beforeEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../../core/useStore'
import { loadStore } from '../../core/storage'
import { createDefaultTaxSettings } from './logic'
import { TaxPage } from './TaxPage'
import type { StoreApi } from '../../core/useStore'
import type { ReactNode } from 'react'

const mount = (Page: (s: StoreApi) => ReactNode) => {
  let store!: StoreApi
  const inner = (
    <Provider onReady={(s) => { store = s }} Page={Page} />
  )
  render(<MemoryRouter>{inner}</MemoryRouter>)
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

// A bank account and a stock holding bought at 100/unit in FY 2023-24 and
// redeemed at 150/unit in FY 2024-25: a realised gain of 500.
const seedHolding = (store: StoreApi, currency = 'INR') => {
  let accountId = ''
  let invId = ''
  act(() => {
    accountId = store
      .addAccount({
        name: 'Bank Account 2',
        bank: 'HDFC Bank',
        currency: 'INR',
        openingBalance: 10_000,
      })
      .id
    invId = store.addSecurity({ type: 'stock', name: 'Reliance', currency }).id
    store.recordSecurityTransaction(invId, {
      date: '2024-01-01',
      kind: 'buy',
      units: 10,
      unitPrice: 100,
      accountIdFrom: null,
      accountIdTo: '',
    })
    store.recordSecurityTransaction(invId, {
      date: '2024-12-01',
      kind: 'redeem',
      units: 10,
      unitPrice: 150,
      accountIdFrom: null,
      accountIdTo: accountId,
    })
  })
}

describe('tax page', () => {
  beforeEach(() => localStorage.clear())

  it('shows an empty report when nothing is recorded yet', () => {
    mount((s) => <TaxPage store={s} />)
    expect(screen.getByText(/Nothing to report yet/)).toBeInTheDocument()
  })

  it('starts from the default tax settings', () => {
    const store = mount((s) => <TaxPage store={s} />)
    expect(store.tax).toEqual(createDefaultTaxSettings())
  })

  it('saves the tax regime and slab rate from the form', () => {
    const store = mount((s) => <TaxPage store={s} />)

    fireEvent.change(screen.getByLabelText('Tax regime'), {
      target: { value: 'old' },
    })
    fireEvent.change(screen.getByLabelText('Current slab rate (%)'), {
      target: { value: '30' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(store.tax.regime).toBe('old')
    expect(store.tax.slabRatePct).toBe(30)
  })

  it('keeps the save button disabled until a valid slab rate is entered', () => {
    mount((s) => <TaxPage store={s} />)
    const save = screen.getByRole('button', { name: 'Save settings' })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Current slab rate (%)'), {
      target: { value: '150' },
    })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Current slab rate (%)'), {
      target: { value: '30' },
    })
    expect(save).toBeEnabled()
  })

  it('shows the realised gain and the tax on it per financial year', () => {
    const store = mount((s) => <TaxPage store={s} />)
    seedHolding(store)
    act(() => {
      store.updateTaxSettings({ regime: 'new', slabRatePct: 30 })
    })

    const report = screen.getByLabelText('Tax report')
    expect(report).toHaveTextContent('2024-25')
    expect(report).toHaveTextContent('₹500.00') // capital gains
    expect(report).toHaveTextContent('₹150.00') // tax on gains at 30%
  })

  it('records advance tax from the form and deducts it from the balance', () => {
    const store = mount((s) => <TaxPage store={s} />)
    seedHolding(store)
    act(() => {
      store.updateTaxSettings({ regime: 'new', slabRatePct: 30 })
    })

    fireEvent.change(screen.getByLabelText('Financial year *'), {
      target: { value: '2024-25' },
    })
    fireEvent.change(screen.getByLabelText('Amount paid (₹) *'), {
      target: { value: '200' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record advance tax' }))

    expect(store.tax.advanceTaxes).toHaveLength(1)
    expect(store.tax.advanceTaxes[0].amount).toBe(200)

    // Tax on gains 150 − advance tax 200 = −50: overpaid.
    const report = screen.getByLabelText('Tax report')
    expect(report).toHaveTextContent('-₹50.00')
  })

  it('undo of the record restores the submitted amount and notes', () => {
    const store = mount((s) => <TaxPage store={s} />)
    seedHolding(store)

    fireEvent.change(screen.getByLabelText('Amount paid (₹) *'), {
      target: { value: '200' },
    })
    fireEvent.change(screen.getByLabelText('Notes (optional)'), {
      target: { value: 'Q1 instalment' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record advance tax' }))
    expect(store.tax.advanceTaxes).toHaveLength(1)
    // The form clears after a successful record.
    expect(
      (screen.getByLabelText('Amount paid (₹) *') as HTMLInputElement).value,
    ).toBe('')

    act(() => {
      store.undoNotice(store.notices[0].id)
    })
    expect(store.tax.advanceTaxes).toHaveLength(0)
    // The draft is back, ready to correct and resubmit.
    expect(
      (screen.getByLabelText('Amount paid (₹) *') as HTMLInputElement).value,
    ).toBe('200')
    expect(
      (screen.getByLabelText('Notes (optional)') as HTMLInputElement).value,
    ).toBe('Q1 instalment')
  })

  it('undo of the settings save restores the displayed regime and slab rate', () => {
    const store = mount((s) => <TaxPage store={s} />)

    // Save a change away from the defaults (new regime, no slab rate).
    fireEvent.change(screen.getByLabelText('Tax regime'), {
      target: { value: 'old' },
    })
    fireEvent.change(screen.getByLabelText('Current slab rate (%)'), {
      target: { value: '30' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(store.tax.regime).toBe('old')

    act(() => {
      store.undoNotice(store.notices[0].id)
    })
    expect(store.tax.regime).toBe('new')
    // The controlled inputs follow the store, not the reverted save.
    expect(screen.getByLabelText('Tax regime')).toHaveValue('new')
    expect(
      (screen.getByLabelText('Current slab rate (%)') as HTMLInputElement)
        .value,
    ).toBe('')
  })

  it('deletes an advance-tax payment and undoes the deletion', async () => {
    const store = mount((s) => <TaxPage store={s} />)
    seedHolding(store)
    act(() => {
      store.recordAdvanceTax({
        financialYear: '2024-25',
        amount: 200,
        notes: 'Q1',
      })
    })

    fireEvent.click(
      screen.getByRole('button', { name: 'Delete advance tax of 2024-25' }),
    )
    // The delete asks for confirmation first.
    fireEvent.click(screen.getByRole('button', { name: 'Delete payment' }))
    expect(store.tax.advanceTaxes).toHaveLength(0)
    expect(store.lastDeleted?.kind).toBe('advance_tax')

    act(() => {
      store.undoDelete()
    })
    expect(store.tax.advanceTaxes).toHaveLength(1)
  })

  it('rejects an advance tax for a malformed financial year', () => {
    mount((s) => <TaxPage store={s} />)
    fireEvent.change(screen.getByLabelText('Financial year *'), {
      target: { value: '2024' },
    })
    fireEvent.change(screen.getByLabelText('Amount paid (₹) *'), {
      target: { value: '200' },
    })
    const record = screen.getByRole('button', { name: 'Record advance tax' })
    expect(record).toBeDisabled()
  })

  it('discloses foreign-currency gains without conversion', () => {
    const store = mount((s) => <TaxPage store={s} />)
    seedHolding(store, 'USD')
    expect(screen.getByText(/foreign-currency holdings/)).toBeInTheDocument()
  })

  it('persists tax settings and advance tax across reloads', () => {
    const store = mount((s) => <TaxPage store={s} />)
    seedHolding(store)
    act(() => {
      store.updateTaxSettings({ regime: 'old', slabRatePct: 30 })
      store.recordAdvanceTax({
        financialYear: '2024-25',
        amount: 200,
        notes: 'Q1',
      })
    })

    const raw = localStorage.getItem('money-history.v1')
    expect(raw).toContain('"tax"')
    expect(raw).toContain('2024-25')

    const reloaded = mount((s) => <TaxPage store={s} />)
    expect(reloaded.tax.regime).toBe('old')
    expect(reloaded.tax.slabRatePct).toBe(30)
    expect(reloaded.tax.advanceTaxes).toHaveLength(1)
  })

  it('falls back to default settings when the persisted tax is missing', () => {
    const store = mount((s) => <TaxPage store={s} />)
    seedHolding(store)

    // A store persisted before the tax section existed has no tax field.
    const raw = JSON.parse(localStorage.getItem('money-history.v1') ?? '{}')
    delete raw.tax
    localStorage.setItem('money-history.v1', JSON.stringify(raw))

    const reloaded = loadStore()
    expect(reloaded.tax).toEqual(createDefaultTaxSettings())
  })

  it('drops malformed persisted advance-tax payments', () => {
    const store = mount((s) => <TaxPage store={s} />)
    seedHolding(store)
    act(() => {
      store.recordAdvanceTax({
        financialYear: '2024-25',
        amount: 200,
        notes: 'Q1',
      })
    })

    const raw = JSON.parse(localStorage.getItem('money-history.v1') ?? '{}')
    raw.tax.advanceTaxes.push({ id: 'broken', financialYear: 'nope' })
    // A hand-edited negative amount is not the shape this version writes.
    raw.tax.advanceTaxes.push({ id: 'negative', financialYear: '2024-25', amount: -5, notes: '' })
    localStorage.setItem('money-history.v1', JSON.stringify(raw))

    const reloaded = loadStore()
    expect(reloaded.tax.advanceTaxes).toHaveLength(1)
    expect(reloaded.tax.advanceTaxes[0].id).toBe(
      store.tax.advanceTaxes[0].id,
    )
  })

  it('falls back to defaults when the persisted tax settings are malformed', () => {
    const store = mount((s) => <TaxPage store={s} />)
    seedHolding(store)

    const raw = JSON.parse(localStorage.getItem('money-history.v1') ?? '{}')
    raw.tax = { regime: 'x', slabRatePct: 150, advanceTaxes: 'nope' }
    localStorage.setItem('money-history.v1', JSON.stringify(raw))

    const reloaded = loadStore()
    expect(reloaded.tax).toEqual(createDefaultTaxSettings())
  })

  it('drops the report row when the redeem that produced it is deleted', () => {
    const store = mount((s) => <TaxPage store={s} />)
    seedHolding(store)
    expect(screen.getByLabelText('Tax report')).toHaveTextContent('2024-25')

    const inv = store.investments[0]
    const transactions =
      inv.type === 'stock' || inv.type === 'mutual_fund' ? inv.transactions : []
    const redeemId = transactions.find((t) => t.kind === 'redeem')!.id
    act(() => {
      store.removeSecurityTransaction(inv.id, redeemId)
    })

    expect(screen.getByText(/Nothing to report yet/)).toBeInTheDocument()
  })

  it('records a foreign-stock gain and taxes its long-term part at 20%', () => {
    const store = mount((s) => <TaxPage store={s} />)
    act(() => {
      store.updateTaxSettings({ regime: 'new', slabRatePct: 30 })
    })

    fireEvent.change(screen.getByLabelText('Financial year of the gain *'), {
      target: { value: '2025-26' },
    })
    fireEvent.change(screen.getByLabelText('Short-term gain (₹, under 2 years)'), {
      target: { value: '1000' },
    })
    fireEvent.change(screen.getByLabelText('Long-term gain (₹, 2 years or more)'), {
      target: { value: '2000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record gain' }))

    expect(store.tax.manualGains).toHaveLength(1)
    // The breakdown shows both parts with their rates.
    const breakdown = screen.getByLabelText('Gains breakdown')
    expect(breakdown).toHaveTextContent('Foreign stocks — short term (under 2 years)')
    expect(breakdown).toHaveTextContent('Foreign stocks — long term (2 years or more)')
    expect(breakdown).toHaveTextContent('20%')
    // Tax: 1000 × 30% + 2000 × 20% = 700.
    expect(screen.getByLabelText('Tax report')).toHaveTextContent('₹700.00')
  })

  it('records an intraday gain and an other-interest entry at its own rate', () => {
    const store = mount((s) => <TaxPage store={s} />)
    act(() => {
      store.updateTaxSettings({ regime: 'new', slabRatePct: 30 })
    })

    fireEvent.change(screen.getByLabelText('What is the gain?'), {
      target: { value: 'intraday' },
    })
    fireEvent.change(screen.getByLabelText('Financial year of the gain *'), {
      target: { value: '2025-26' },
    })
    fireEvent.change(screen.getByLabelText('Intraday gain / loss (₹) *'), {
      target: { value: '1000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record gain' }))

    fireEvent.change(screen.getByLabelText('What is the gain?'), {
      target: { value: 'other' },
    })
    fireEvent.change(screen.getByLabelText('What is it? *'), {
      target: { value: 'FD interest' },
    })
    fireEvent.change(screen.getByLabelText('Amount (₹) *'), {
      target: { value: '10000' },
    })
    fireEvent.change(screen.getByLabelText('Tax rate (%) *'), {
      target: { value: '10' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Record gain' }))

    expect(store.tax.manualGains).toHaveLength(2)
    // 1000 × 30% + 10000 × 10% = 300 + 1000.
    expect(screen.getByLabelText('Tax report')).toHaveTextContent('₹1,300.00')
  })

  it('deletes a gain entry with a confirmation and undoes the deletion', () => {
    const store = mount((s) => <TaxPage store={s} />)
    act(() => {
      store.addManualGain({
        kind: 'intraday',
        financialYear: '2025-26',
        amount: 1000,
      })
    })

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Delete Intraday gain of 2025-26',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete gain' }))
    expect(store.tax.manualGains).toHaveLength(0)
    expect(store.lastDeleted?.kind).toBe('manual_gain')

    act(() => {
      store.undoDelete()
    })
    expect(store.tax.manualGains).toHaveLength(1)
  })

  it('keeps the gain button disabled until the entry is valid', () => {
    mount((s) => <TaxPage store={s} />)
    const record = screen.getByRole('button', { name: 'Record gain' })
    expect(record).toBeDisabled()
    // Foreign stocks default: both parts empty → nothing to record.
    fireEvent.change(screen.getByLabelText('Financial year of the gain *'), {
      target: { value: '2025' },
    })
    expect(record).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Financial year of the gain *'), {
      target: { value: '2025-26' },
    })
    fireEvent.change(screen.getByLabelText('Short-term gain (₹, under 2 years)'), {
      target: { value: '500' },
    })
    expect(record).toBeEnabled()
  })

  it('lists what the gain form still needs and clears when it is valid', () => {
    mount((s) => <TaxPage store={s} />)
    // Foreign stocks default: both parts empty.
    expect(
      screen.getByText(
        'Enter the short-term or long-term gain amount (at least one, non-zero).',
      ),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('What is the gain?'), {
      target: { value: 'intraday' },
    })
    expect(
      screen.getByText('Enter the intraday gain or loss (a non-zero amount).'),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('What is the gain?'), {
      target: { value: 'other' },
    })
    expect(
      screen.getByText('Describe what the interest or gain is.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Enter the interest or gain amount (a non-zero amount).',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Tax rate must be between 0 and 100%.'),
    ).toBeInTheDocument()

    // The hint is gone once the entry is valid.
    fireEvent.change(screen.getByLabelText('What is it? *'), {
      target: { value: 'FD interest' },
    })
    fireEvent.change(screen.getByLabelText('Amount (₹) *'), {
      target: { value: '10000' },
    })
    fireEvent.change(screen.getByLabelText('Tax rate (%) *'), {
      target: { value: '10' },
    })
    expect(
      screen.queryByText('Describe what the interest or gain is.'),
    ).not.toBeInTheDocument()
  })

  it('lists what the advance-tax form still needs', () => {
    mount((s) => <TaxPage store={s} />)
    expect(
      screen.getByText('Advance tax must be greater than zero.'),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Financial year *'), {
      target: { value: '2024' },
    })
    fireEvent.change(screen.getByLabelText('Amount paid (₹) *'), {
      target: { value: '200' },
    })
    expect(
      screen.getByText(
        'Financial year must look like 2025-26 (April to March).',
      ),
    ).toBeInTheDocument()
  })

  it('persists manual gains across reloads and drops malformed ones', () => {
    const store = mount((s) => <TaxPage store={s} />)
    act(() => {
      store.addManualGain({
        kind: 'foreign_stock',
        financialYear: '2025-26',
        shortTerm: 1000,
        longTerm: 0,
      })
    })

    const raw = JSON.parse(localStorage.getItem('money-history.v1') ?? '{}')
    expect(raw.tax.manualGains).toHaveLength(1)
    // A hand-edited entry of an unknown kind is dropped on load.
    raw.tax.manualGains.push({ id: 'broken', financialYear: '2025-26', kind: 'nope' })
    localStorage.setItem('money-history.v1', JSON.stringify(raw))

    const reloaded = loadStore()
    expect(reloaded.tax.manualGains).toHaveLength(1)
    expect(reloaded.tax.manualGains[0].id).toBe(
      store.tax.manualGains[0].id,
    )
  })
})