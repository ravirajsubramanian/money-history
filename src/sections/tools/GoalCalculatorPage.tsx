// Goal calculator page (issue #57): a standalone goal-based investing
// planner. Each goal carries a name, a theme colour, a current-phase risk
// level and the inputs the plan is computed from (target amount and date,
// current savings, expected return and inflation). Goals are saved in the
// store; the tool is disconnected from the app's other records entirely.
import { useMemo, useState } from 'react'
import type { StoreApi } from '../../core/useStore'
import { useReopen } from '../../core/reopen'
import { useRoutePath } from '../../core/routePath'
import { Modal } from '../../ui/Modal'
import type { Goal } from './types'
import {
  computeGoalPlan,
  dateYearsFromNow,
  GOAL_RISK_LEVELS,
  GOAL_TEMPLATES,
  GOAL_THEME_COLORS,
  projectedValueAtMonth,
  validateGoal,
} from './logic'
import type { GoalTemplate } from './logic'
import { formatCurrency } from '../../shared/format'

// The goal form fields as the user types them: amounts and percentages
// stay strings while typing and become numbers only on save.
interface GoalForm {
  name: string
  themeColor: string
  riskLevel: string
  targetAmount: string
  targetDate: string
  currentSavings: string
  expectedReturnPct: string
  inflationPct: string
}

const blankForm = (): GoalForm => ({
  name: '',
  themeColor: GOAL_THEME_COLORS[0],
  riskLevel: 'medium',
  targetAmount: '',
  targetDate: '',
  currentSavings: '',
  expectedReturnPct: '',
  inflationPct: '',
})

// The form the quick-start templates seed: name, risk phase, colour,
// expectations, and a target date `yearsFromNow` ahead. Everything is
// still editable before the goal is saved.
const formFromTemplate = (template: GoalTemplate): GoalForm => ({
  name: template.label,
  themeColor: template.themeColor,
  riskLevel: template.riskLevel,
  targetAmount: '',
  targetDate: dateYearsFromNow(template.yearsFromNow),
  currentSavings: '0',
  expectedReturnPct: String(template.expectedReturnPct),
  inflationPct: String(template.inflationPct),
})

const formFromGoal = (goal: Goal): GoalForm => ({
  name: goal.name,
  themeColor: goal.themeColor,
  riskLevel: goal.riskLevel,
  targetAmount: String(goal.targetAmount),
  targetDate: goal.targetDate,
  currentSavings: String(goal.currentSavings),
  expectedReturnPct: String(goal.expectedReturnPct),
  inflationPct: String(goal.inflationPct),
})

// A field is in a bad-input state when it is not genuinely blank but does
// not parse to a finite number of ₹0 or more; the save is blocked until it
// is corrected (the same convention as the advance-tax calculator).
const isBadNumber = (value: string): boolean => {
  if (value.trim() === '') return false
  const parsed = Number(value)
  return !Number.isFinite(parsed) || parsed < 0
}

// The save path builds the payload from the raw form strings — a blank or
// unparseable amount stays NaN and is what the single pure validator in
// logic.ts refuses.
const payloadFromForm = (form: GoalForm) => ({
  name: form.name,
  themeColor: form.themeColor,
  riskLevel: form.riskLevel as Goal['riskLevel'],
  targetAmount: form.targetAmount.trim() === '' ? NaN : Number(form.targetAmount),
  targetDate: form.targetDate,
  currentSavings:
    form.currentSavings.trim() === '' ? NaN : Number(form.currentSavings),
  expectedReturnPct:
    form.expectedReturnPct.trim() === '' ? NaN : Number(form.expectedReturnPct),
  inflationPct: form.inflationPct.trim() === '' ? NaN : Number(form.inflationPct),
})

// The projected-value curve for the graph view: one point per month up to
// the goal's horizon, in equal steps so the polyline stays light.
const PROJECTION_STEPS = 12

export const GoalCalculatorPage = ({ store }: { store: StoreApi }) => {
  const routePath = useRoutePath()
  const goals = store.tools.goals
  const [view, setView] = useState<'table' | 'graph'>('table')
  // The form is null when closed; editingId is null for a new goal.
  const [form, setForm] = useState<GoalForm | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deletingGoal, setDeletingGoal] = useState<Goal | null>(null)

  // Undo reopens: an add rides the submitted form draft in the reopen
  // request, so undoing the "Goal added" toast rolls the store back and
  // refills the form with exactly what was typed — a corrected submission
  // is one click away.
  useReopen(store, 'goal-form', (draft) => {
    if (typeof draft === 'object' && draft !== null && 'name' in draft) {
      setEditingId(null)
      setSaveError(null)
      setForm(draft as GoalForm)
    }
  })

  const openNew = (template?: GoalTemplate) => {
    setEditingId(null)
    setSaveError(null)
    setForm(template ? formFromTemplate(template) : blankForm())
  }

  const openEdit = (goal: Goal) => {
    setEditingId(goal.id)
    setSaveError(null)
    setForm(formFromGoal(goal))
  }

  const save = () => {
    if (!form) return
    const payload = payloadFromForm(form)
    try {
      validateGoal(payload)
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save the goal.')
      return
    }
    if (editingId) {
      try {
        store.updateGoal(editingId, payload)
      } catch (e) {
        setSaveError(
          e instanceof Error ? e.message : 'Could not update the goal.',
        )
        return
      }
      store.notify('Goal updated')
    } else {
      store.addGoal(payload)
      // The submitted draft rides along so undo refills the form.
      store.notify('Goal added', {
        path: routePath,
        form: 'goal-form',
        draft: form,
      })
    }
    setForm(null)
    setSaveError(null)
  }

  const confirmDelete = () => {
    if (!deletingGoal) return
    store.removeGoal(deletingGoal.id)
    store.notify('Goal deleted')
    setDeletingGoal(null)
  }

  // The plans are derived on render — nothing is persisted.
  const plans = useMemo(
    () =>
      new Map(
        goals.map((goal) => [goal.id, computeGoalPlan(goal)]),
      ),
    [goals],
  )

  const update = (patch: Partial<GoalForm>) =>
    setForm((prev) => (prev ? { ...prev, ...patch } : prev))

  return (
    <div className="page">
      <div className="page-head">
        <h1>Goal Calculator</h1>
      </div>
      <p className="muted">
        Plan goal-based investing: each goal gets a target amount and date,
        and the calculator works out the monthly investment needed to get
        there. Nothing here is connected to the records kept elsewhere in
        the app.
      </p>

      <section className="widget" aria-label="Goal templates">
        <h2 className="widget-title">Start a goal</h2>
        <p className="muted small">
          Pick a popular goal to start from, or an empty goal to fill in
          everything yourself.
        </p>
        <div className="goal-template-row">
          {GOAL_TEMPLATES.map((template) => (
            <button
              key={template.key}
              className="btn ghost"
              onClick={() => openNew(template)}
            >
              {template.label}
            </button>
          ))}
          <button className="btn ghost" onClick={() => openNew()}>
            Empty goal
          </button>
        </div>
      </section>

      <section className="widget" aria-label="Goals">
        <div className="goal-view-toggle">
          <h2 className="widget-title">Goals</h2>
          <div className="goal-view-buttons" role="group" aria-label="View">
            <button
              className={view === 'table' ? 'btn primary' : 'btn ghost'}
              aria-pressed={view === 'table'}
              onClick={() => setView('table')}
            >
              Table view
            </button>
            <button
              className={view === 'graph' ? 'btn primary' : 'btn ghost'}
              aria-pressed={view === 'graph'}
              onClick={() => setView('graph')}
            >
              Graph view
            </button>
          </div>
        </div>

        {goals.length === 0 ? (
          <p className="muted">
            No goals yet — start one from a template or an empty goal
            above.
          </p>
        ) : view === 'table' ? (
          <table className="history-table goal-table">
            <thead>
              <tr>
                <th>Goal</th>
                <th>Phase</th>
                <th>Target</th>
                <th>By</th>
                <th>Saved</th>
                <th>Return</th>
                <th>Inflation</th>
                <th>Adjusted target</th>
                <th>Monthly investment</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {goals.map((goal) => {
                const plan = plans.get(goal.id)!
                return (
                  <tr key={goal.id}>
                    <td>
                      <span
                        className="goal-swatch"
                        style={{ background: goal.themeColor }}
                        aria-hidden="true"
                      />{' '}
                      {goal.name}
                    </td>
                    <td>
                      <span
                        className={`goal-risk goal-risk-${goal.riskLevel}`}
                      >
                        {goal.riskLevel}
                      </span>
                    </td>
                    <td>{formatCurrency(goal.targetAmount)}</td>
                    <td>{goal.targetDate}</td>
                    <td>{formatCurrency(goal.currentSavings)}</td>
                    <td>{goal.expectedReturnPct}%</td>
                    <td>{goal.inflationPct}%</td>
                    <td>{formatCurrency(plan.inflationAdjustedTarget)}</td>
                    <td>
                      {plan.months === 0 ? (
                        <span className="muted">
                          Target date reached —{' '}
                          {formatCurrency(plan.monthlyInvestment)}
                        </span>
                      ) : (
                        formatCurrency(plan.monthlyInvestment)
                      )}
                    </td>
                    <td>
                      <button
                        className="text-link"
                        aria-label={`Edit ${goal.name}`}
                        onClick={() => openEdit(goal)}
                      >
                        Edit
                      </button>{' '}
                      <button
                        className="text-link danger"
                        aria-label={`Delete ${goal.name}`}
                        onClick={() => setDeletingGoal(goal)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <div className="goal-graph-grid">
            {goals.map((goal) => {
              const plan = plans.get(goal.id)!
              const step = Math.max(1, Math.ceil(plan.months / PROJECTION_STEPS))
              const points: string[] = []
              const width = 320
              const height = 120
              const maxY = Math.max(plan.inflationAdjustedTarget, 1)
              const x = (month: number) =>
                plan.months === 0 ? 0 : (month / plan.months) * width
              const y = (value: number) =>
                height - Math.min(1, value / maxY) * height
              for (let m = 0; m <= plan.months; m += step) {
                points.push(
                  `${x(m).toFixed(1)},${y(projectedValueAtMonth(goal, plan, m)).toFixed(1)}`,
                )
              }
              points.push(
                `${width.toFixed(1)},${y(
                  projectedValueAtMonth(goal, plan, plan.months),
                ).toFixed(1)}`,
              )
              const targetY = y(plan.inflationAdjustedTarget).toFixed(1)
              return (
                <figure className="goal-graph" key={goal.id}>
                  <figcaption>
                    <span
                      className="goal-swatch"
                      style={{ background: goal.themeColor }}
                      aria-hidden="true"
                    />{' '}
                    {goal.name} — {formatCurrency(plan.monthlyInvestment)}/month
                  </figcaption>
                  <svg
                    viewBox={`0 0 ${width} ${height}`}
                    width={width}
                    height={height}
                    role="img"
                    aria-label={`Projected growth for ${goal.name}`}
                  >
                    <line
                      x1={0}
                      y1={targetY}
                      x2={width}
                      y2={targetY}
                      stroke="#9ca3af"
                      strokeDasharray="4 4"
                    />
                    <polyline
                      fill="none"
                      stroke={goal.themeColor}
                      strokeWidth={2}
                      points={points.join(' ')}
                    />
                  </svg>
                  <p className="muted small">
                    Dashed line: inflation-adjusted target{' '}
                    {formatCurrency(plan.inflationAdjustedTarget)} by{' '}
                    {goal.targetDate}.
                  </p>
                </figure>
              )
            })}
          </div>
        )}
      </section>

      {form && (
        <Modal
          open
          title={editingId ? 'Edit goal' : 'Add goal'}
          onClose={() => setForm(null)}
        >
          <div className="field">
            <label htmlFor="goal-name">Goal name</label>
            <input
              id="goal-name"
              type="text"
              value={form.name}
              onChange={(e) => update({ name: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Theme colour</label>
            <div className="goal-color-row" role="group" aria-label="Theme colour">
              {GOAL_THEME_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className="goal-color-swatch"
                  aria-label={`Theme colour ${color}`}
                  aria-pressed={form.themeColor === color}
                  style={{ background: color }}
                  onClick={() => update({ themeColor: color })}
                />
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="goal-risk">Current phase risk level</label>
            <select
              id="goal-risk"
              value={form.riskLevel}
              onChange={(e) => update({ riskLevel: e.target.value })}
            >
              {GOAL_RISK_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="goal-target-amount">Target amount (₹)</label>
            <input
              id="goal-target-amount"
              type="number"
              min="0"
              step="any"
              value={form.targetAmount}
              aria-invalid={isBadNumber(form.targetAmount) || undefined}
              onChange={(e) => update({ targetAmount: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="goal-target-date">Reach the goal by</label>
            <input
              id="goal-target-date"
              type="date"
              value={form.targetDate}
              onChange={(e) => update({ targetDate: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="goal-savings">Already saved (₹)</label>
            <input
              id="goal-savings"
              type="number"
              min="0"
              step="any"
              value={form.currentSavings}
              aria-invalid={isBadNumber(form.currentSavings) || undefined}
              onChange={(e) => update({ currentSavings: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="goal-return">Expected annual return (%)</label>
            <input
              id="goal-return"
              type="number"
              min="0"
              max="30"
              step="any"
              value={form.expectedReturnPct}
              aria-invalid={isBadNumber(form.expectedReturnPct) || undefined}
              onChange={(e) => update({ expectedReturnPct: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="goal-inflation">Expected inflation (%)</label>
            <input
              id="goal-inflation"
              type="number"
              min="0"
              max="20"
              step="any"
              value={form.inflationPct}
              aria-invalid={isBadNumber(form.inflationPct) || undefined}
              onChange={(e) => update({ inflationPct: e.target.value })}
            />
          </div>
          {saveError && (
            <div className="error-banner" role="alert">
              {saveError}
            </div>
          )}
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setForm(null)}>
              Cancel
            </button>
            <button className="btn primary" onClick={save}>
              {editingId ? 'Save goal' : 'Add goal'}
            </button>
          </div>
        </Modal>
      )}

      {deletingGoal && (
        <Modal
          open
          title={`Delete "${deletingGoal.name}"?`}
          onClose={() => setDeletingGoal(null)}
        >
          <p>
            The goal and its inputs will be removed. You can undo this for
            10 seconds afterwards.
          </p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => setDeletingGoal(null)}
            >
              Cancel
            </button>
            <button className="btn primary" onClick={confirmDelete}>
              Delete goal
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}