// Integration tests for the Tools section's goal calculator (issue #57):
// the Tools homepage entry, adding a goal from a template, editing, the
// delete confirmation with its undo, the table / graph views, and the
// goals persisting across a reload (including migration of a corrupted
// persisted value).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useStore } from '../../core/useStore'
import { loadStore, STORAGE_KEY } from '../../core/storage'
import { ToolsPage } from './ToolsPage'
import { GoalCalculatorPage } from './GoalCalculatorPage'
import { UndoToast } from '../../ui/UndoToast'
import { computeGoalPlan, createEmptyAdvanceTaxCalculator, dateYearsFromNow } from './logic'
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
  // The toast host renders the undo toast app-wide (as App does), so the
  // tests see the operation toasts and their undo button.
  return (
    <div>
      {Page(store)}
      <UndoToast store={store} />
    </div>
  )
}

const RETIREMENT_DATE = dateYearsFromNow(20)

describe('tools homepage', () => {
  beforeEach(() => localStorage.clear())

  it('links to the goal calculator', () => {
    mount(() => <ToolsPage />, '/tools')
    const link = screen.getByRole('link', {
      name: 'Open the goal calculator',
    })
    expect(link).toBeInTheDocument()
    expect(link).toHaveAttribute('href', '/tools/goals')
  })
})

describe('goal calculator page', () => {
  beforeEach(() => localStorage.clear())
  afterEach(cleanup)

  it('starts empty and offers the popular goal templates', () => {
    mount((s) => <GoalCalculatorPage store={s} />, '/tools/goals')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Goal Calculator' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/No goals yet/)).toBeInTheDocument()
    for (const label of [
      'Retirement',
      'Child education',
      'Wedding',
      'House purchase',
      'Vacation',
      'Empty goal',
    ]) {
      expect(
        screen.getByRole('button', { name: label }),
      ).toBeInTheDocument()
    }
  })

  it('adds a goal from the Retirement template and shows its plan', () => {
    mount((s) => <GoalCalculatorPage store={s} />, '/tools/goals')
    fireEvent.click(screen.getByRole('button', { name: 'Retirement' }))
    // The template seeds the form.
    expect(screen.getByLabelText('Goal name')).toHaveValue('Retirement')
    expect(screen.getByLabelText('Reach the goal by')).toHaveValue(
      RETIREMENT_DATE,
    )
    fireEvent.change(screen.getByLabelText('Target amount (₹)'), {
      target: { value: '50000000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add goal' }))

    expect(screen.getByText('Goal added')).toBeInTheDocument()
    expect(
      screen.getByRole('cell', { name: /Retirement/ }),
    ).toBeInTheDocument()
    expect(screen.getByText(formatCurrency(50_000_000))).toBeInTheDocument()
    // The computed monthly investment matches the pure plan.
    const goal = loadStore().tools.goals[0]
    const plan = computeGoalPlan(goal)
    expect(
      screen.getByText(formatCurrency(plan.monthlyInvestment)),
    ).toBeInTheDocument()
    expect(localStorage.getItem(STORAGE_KEY)).toContain('Retirement')
  })

  it('refuses a goal with an invalid form behind an error', () => {    mount((s) => <GoalCalculatorPage store={s} />, '/tools/goals')
    fireEvent.click(screen.getByRole('button', { name: 'Empty goal' }))
    // The name is left empty and no target date set — the save is refused.
    fireEvent.change(screen.getByLabelText('Target amount (₹)'), {
      target: { value: '100000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add goal' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/name/i)
    expect(screen.getByText(/No goals yet/)).toBeInTheDocument()
  })

  it('undoes a "Goal added" notice by reopening the form with the draft', () => {
    mount((s) => <GoalCalculatorPage store={s} />, '/tools/goals')
    fireEvent.click(screen.getByRole('button', { name: 'Wedding' }))
    fireEvent.change(screen.getByLabelText('Goal name'), {
      target: { value: 'Summer wedding' },
    })
    fireEvent.change(screen.getByLabelText('Target amount (₹)'), {
      target: { value: '2500000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add goal' }))
    expect(screen.getByText('Goal added')).toBeInTheDocument()
    expect(loadStore().tools.goals).toHaveLength(1)

    // Undo the add through the notice toast: the store rolls back and the
    // form reopens with the submitted draft restored.
    const undo = document.querySelector<HTMLElement>(
      '.undo-toast .text-link.primary',
    )
    expect(undo).toBeInTheDocument()
    fireEvent.click(undo!)

    expect(loadStore().tools.goals).toHaveLength(0)
    expect(screen.getByRole('dialog', { name: 'Add goal' })).toBeInTheDocument()
    expect(screen.getByLabelText('Goal name')).toHaveValue('Summer wedding')
    expect(screen.getByLabelText('Target amount (₹)')).toHaveValue(2500000)
  })

  it('keeps the goals when the advance-tax inputs are saved', () => {
    // The two tools share one persisted `tools` state; saving the
    // advance-tax inputs must never clobber the goal list.
    const store = mount(
      (s) => <GoalCalculatorPage store={s} />,
      '/tools/goals',
    )
    act(() => {
      store.addGoal({
        name: 'Vacation',
        themeColor: '#d97706',
        riskLevel: 'low',
        targetAmount: 300_000,
        targetDate: RETIREMENT_DATE,
        currentSavings: 0,
        expectedReturnPct: 7,
        inflationPct: 5,
      })
      store.saveAdvanceTaxCalculator({
        ...createEmptyAdvanceTaxCalculator(),
        slabRatePct: 20,
      })
    })
    const persisted = loadStore()
    expect(persisted.tools.advanceTaxCalc.slabRatePct).toBe(20)
    expect(
      persisted.tools.goals.map((g) => g.name),
      'Expected saving the advance-tax inputs to keep the goals',
    ).toEqual(['Vacation'])
  })

  it('edits a goal and keeps its id', () => {
    const store = mount((s) => <GoalCalculatorPage store={s} />, '/tools/goals')
    act(() => {
      store.addGoal({
        name: 'Wedding',
        themeColor: '#7c3aed',
        riskLevel: 'medium',
        targetAmount: 2_000_000,
        targetDate: RETIREMENT_DATE,
        currentSavings: 0,
        expectedReturnPct: 9,
        inflationPct: 6,
      })
    })
    const id = loadStore().tools.goals[0].id

    fireEvent.click(screen.getByRole('button', { name: 'Edit Wedding' }))
    fireEvent.change(screen.getByLabelText('Goal name'), {
      target: { value: 'Dream wedding' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))

    expect(screen.getByText('Goal updated')).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: 'Wedding' })).toBeNull()
    const goals = loadStore().tools.goals
    expect(goals).toHaveLength(1)
    expect(goals[0].id).toBe(id)
    expect(goals[0].name).toBe('Dream wedding')
  })

  it('deletes a goal behind a confirmation and undoes it', () => {
    const store = mount((s) => <GoalCalculatorPage store={s} />, '/tools/goals')
    act(() => {
      store.addGoal({
        name: 'Vacation',
        themeColor: '#d97706',
        riskLevel: 'low',
        targetAmount: 300_000,
        targetDate: RETIREMENT_DATE,
        currentSavings: 0,
        expectedReturnPct: 7,
        inflationPct: 5,
      })
    })

    fireEvent.click(screen.getByRole('button', { name: 'Delete Vacation' }))
    // The confirmation dialog comes first.
    const dialog = screen.getByRole('dialog', { name: 'Delete "Vacation"?' })
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Delete goal' }),
    )

    expect(screen.getByText('Goal deleted')).toBeInTheDocument()
    expect(screen.getByText(/No goals yet/)).toBeInTheDocument()
    expect(loadStore().tools.goals).toHaveLength(0)

    // Undo the delete through the toast's dedicated undo button.
    const undo = document.querySelector<HTMLElement>(
      '.undo-toast .text-link.primary',
    )
    expect(
      undo,
      'Expected the delete toast to offer undo',
    ).toBeInTheDocument()
    fireEvent.click(undo!)
    expect(
      screen.getByRole('cell', { name: /Vacation/ }),
    ).toBeInTheDocument()
    expect(loadStore().tools.goals).toHaveLength(1)
  })

  it('switches between the table and graph views', () => {
    const store = mount(
      (s) => <GoalCalculatorPage store={s} />,
      '/tools/goals',
    )
    act(() => {
      store.addGoal({
        name: 'House purchase',
        themeColor: '#0d9488',
        riskLevel: 'low',
        targetAmount: 5_000_000,
        targetDate: RETIREMENT_DATE,
        currentSavings: 1_000_000,
        expectedReturnPct: 8,
        inflationPct: 6,
      })
    })
    expect(screen.getByRole('table')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Graph view' }))
    expect(screen.queryByRole('table')).toBeNull()
    expect(
      screen.getByRole('img', {
        name: 'Projected growth for House purchase',
      }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Table view' }))
    expect(screen.getByRole('table')).toBeInTheDocument()
  })

  it('persists the goals across a reload and drops corrupted ones', () => {
    const store = mount(
      (s) => <GoalCalculatorPage store={s} />,
      '/tools/goals',
    )
    act(() => {
      store.addGoal({
        name: 'Child education',
        themeColor: '#16a34a',
        riskLevel: 'medium',
        targetAmount: 3_000_000,
        targetDate: RETIREMENT_DATE,
        currentSavings: 0,
        expectedReturnPct: 10,
        inflationPct: 8,
      })
    })
    cleanup()

    // Corrupt the persisted list: a hand-edited goal must be dropped.
    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY)!)
    persisted.tools.goals.push({ id: 'bad', name: 'Broken', targetAmount: -1 })
    localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted))

    mount((s) => <GoalCalculatorPage store={s} />, '/tools/goals')
    expect(
      screen.getByRole('cell', { name: /Child education/ }),
      'Expected the saved goal to persist across a reload',
    ).toBeInTheDocument()
    expect(screen.queryByText('Broken')).toBeNull()
  })
})