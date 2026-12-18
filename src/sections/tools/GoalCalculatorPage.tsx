// Goal calculator page (issue #57): a standalone goal-based investing
// planner. The page shows the list of all goals; choosing one opens its
// detailed plan — a year-by-year table of the amount growing against the
// inflation-adjusted target, or the enlarged projection graph, switched
// between with the view toggle. The popular templates pre-fill the form
// so the user only edits the numbers; the Plain goal starts empty. Goals
// are saved in the store; the tool is disconnected from the app's other
// records entirely.
import { useEffect, useMemo, useState } from 'react'
import type { StoreApi } from '../../core/useStore'
import { useReopen } from '../../core/reopen'
import { useRoutePath } from '../../core/routePath'
import { Modal } from '../../ui/Modal'
import type { Goal, GoalPlan } from './types'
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
import { formatDate, formatCurrency, todayISO } from '../../shared/format'

// The goal form fields as the user types them: amounts and percentages
// stay strings while typing and become numbers only on save. An empty
// risk level means "not set" — the field is optional.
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
  riskLevel: '',
  targetAmount: '',
  targetDate: '',
  currentSavings: '',
  expectedReturnPct: '',
  inflationPct: '',
})

// The form the quick-start templates pre-fill: everything the plan is
// computed from, so the user just edits the numbers to their own. The
// Plain goal is the only template that starts empty.
const formFromTemplate = (template: GoalTemplate): GoalForm => ({
  name: template.label,
  themeColor: template.themeColor,
  riskLevel: template.riskLevel,
  targetAmount: String(template.targetAmount),
  targetDate: dateYearsFromNow(template.yearsFromNow),
  currentSavings: String(template.currentSavings),
  expectedReturnPct: String(template.expectedReturnPct),
  inflationPct: String(template.inflationPct),
})

const formFromGoal = (goal: Goal): GoalForm => ({
  name: goal.name,
  themeColor: goal.themeColor,
  riskLevel: goal.riskLevel ?? '',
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
// logic.ts refuses. An empty risk level is left unset.
const payloadFromForm = (form: GoalForm) => ({
  name: form.name,
  themeColor: form.themeColor,
  riskLevel:
    form.riskLevel === ''
      ? undefined
      : (form.riskLevel as Goal['riskLevel']),
  targetAmount: form.targetAmount.trim() === '' ? NaN : Number(form.targetAmount),
  targetDate: form.targetDate,
  currentSavings:
    form.currentSavings.trim() === '' ? NaN : Number(form.currentSavings),
  expectedReturnPct:
    form.expectedReturnPct.trim() === '' ? NaN : Number(form.expectedReturnPct),
  inflationPct: form.inflationPct.trim() === '' ? NaN : Number(form.inflationPct),
})

// One year-by-year row of the detail table: how much has been invested so
// far, what the plan has grown it to, and what is still missing from the
// inflation-adjusted target.
interface GoalYearRow {
  label: string
  months: number
  invested: number
  value: number
  gap: number
}

// The year-by-year marks: today, each full year, and the target date when
// it does not land on a full year.
const yearRowsFor = (goal: Goal, plan: GoalPlan): GoalYearRow[] => {
  const marks: number[] = [0]
  for (let m = 12; m <= plan.months; m += 12) marks.push(m)
  if (plan.months > 0 && plan.months % 12 !== 0) marks.push(plan.months)
  return marks.map((m) => {
    const invested =
      goal.currentSavings + plan.monthlyInvestment * Math.min(m, plan.months)
    const value = projectedValueAtMonth(goal, plan, m)
    const label =
      m === 0
        ? 'Today'
        : m === plan.months && m % 12 !== 0
          ? 'Target date'
          : `Year ${m / 12}`
    return {
      label,
      months: m,
      invested,
      value,
      gap: Math.max(0, plan.inflationAdjustedTarget - value),
    }
  })
}

// A short currency label for the graph's per-year value markers — the
// full Indian-style format is too wide to sit on the curve.
const compactCurrency = (value: number): string => {
  if (value >= 1e7) return `₹${(value / 1e7).toFixed(1)}Cr`
  if (value >= 1e5) return `₹${(value / 1e5).toFixed(1)}L`
  if (value >= 1e3) return `₹${Math.round(value / 1e3)}k`
  return `₹${Math.round(value)}`
}

// The enlarged projection graph for one goal: the projected value curve
// (theme colour), the invested-so-far line, the inflation-adjusted target
// line, and the value of the projection labelled at each year mark. The
// scale covers both the target and the projected endpoint, so a
// projection above the target is never clamped to the target line.
const GoalGraph = ({
  goal,
  plan,
}: {
  goal: Goal
  plan: GoalPlan
}) => {
  const width = 720
  const height = 340
  const padLeft = 16
  const padRight = 16
  const padTop = 44
  const padBottom = 34
  const innerWidth = width - padLeft - padRight
  const innerHeight = height - padTop - padBottom
  const maxY = Math.max(plan.inflationAdjustedTarget, plan.projectedTotal, 1)
  const x = (month: number) =>
    plan.months === 0 ? padLeft : padLeft + (month / plan.months) * innerWidth
  const y = (value: number) =>
    padTop + innerHeight * (1 - Math.min(1, Math.max(0, value / maxY)))

  // A smooth curve: one point per month up to the horizon, thinned so a
  // very long horizon keeps the polyline light.
  const step = Math.max(1, Math.ceil(plan.months / 120))
  const curve: string[] = []
  for (let m = 0; m <= plan.months; m += step) {
    curve.push(
      `${x(m).toFixed(1)},${y(projectedValueAtMonth(goal, plan, m)).toFixed(1)}`,
    )
  }
  curve.push(
    `${x(plan.months).toFixed(1)},${y(
      projectedValueAtMonth(goal, plan, plan.months),
    ).toFixed(1)}`,
  )
  const investedLine: string[] = []
  for (let m = 0; m <= plan.months; m += step) {
    const invested =
      goal.currentSavings + plan.monthlyInvestment * Math.min(m, plan.months)
    investedLine.push(`${x(m).toFixed(1)},${y(invested).toFixed(1)}`)
  }
  investedLine.push(
    `${x(plan.months).toFixed(1)},${y(
      goal.currentSavings + plan.monthlyInvestment * plan.months,
    ).toFixed(1)}`,
  )

  // The per-year marks the table shows, labelled on the curve.
  const marks = yearRowsFor(goal, plan)
  const targetY = y(plan.inflationAdjustedTarget).toFixed(1)

  return (
    <figure className="goal-graph">
      <div className="goal-graph-legend" aria-hidden="true">
        <span>
          <span className="goal-legend-line" style={{ background: goal.themeColor }} />
          Projected value
        </span>
        <span>
          <span className="goal-legend-line goal-legend-invested" /> Invested so far
        </span>
        <span>
          <span className="goal-legend-line goal-legend-target" /> Inflation-adjusted
          target
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Projected growth for ${goal.name}`}
      >
        <line
          x1={padLeft}
          y1={Number(targetY)}
          x2={width - padRight}
          y2={Number(targetY)}
          stroke="#9ca3af"
          strokeDasharray="5 5"
        />
        <text
          x={width - padRight}
          y={Number(targetY) - 6}
          textAnchor="end"
          className="goal-graph-label"
        >
          Target {compactCurrency(plan.inflationAdjustedTarget)}
        </text>
        <polyline
          fill="none"
          stroke="#94a3b8"
          strokeWidth={2}
          points={investedLine.join(' ')}
        />
        <polyline
          fill="none"
          stroke={goal.themeColor}
          strokeWidth={2.5}
          points={curve.join(' ')}
        />
        {marks.map((mark) => {
          const markValue = projectedValueAtMonth(goal, plan, mark.months)
          return (
            <g key={mark.months}>
              <circle
                cx={x(mark.months)}
                cy={y(markValue)}
                r={3.5}
                fill={goal.themeColor}
              />
              <text
                x={x(mark.months)}
                y={y(markValue) - 10}
                textAnchor={
                  mark.months === 0
                    ? 'start'
                    : mark.months === plan.months
                      ? 'end'
                      : 'middle'
                }
                className="goal-graph-label"
              >
                {compactCurrency(markValue)}
              </text>
              <text
                x={x(mark.months)}
                y={height - 10}
                textAnchor="middle"
                className="goal-graph-axis-label"
              >
                {mark.label}
              </text>
            </g>
          )
        })}
      </svg>
      <figcaption className="muted small">
        Solid line: the projected value growing to{' '}
        {formatCurrency(plan.projectedTotal)}; the grey line is what has been
        invested so far; the dashed line is the inflation-adjusted target of{' '}
        {formatCurrency(plan.inflationAdjustedTarget)} by {goal.targetDate}.
      </figcaption>
    </figure>
  )
}

// What the plan tells the user about this month's situation: a reached
// goal, a goal whose date is less than a calendar month away (fund the
// shortfall now), a goal already covered, or the monthly investment.
const planStatusText = (goal: Goal, plan: GoalPlan): string => {
  if (plan.expired) return 'Target date reached.'
  if (plan.months === 0) {
    return plan.shortfall > 0
      ? `Fund ${formatCurrency(plan.shortfall)} now — the target date is less than a month away.`
      : 'The savings already cover the target.'
  }
  if (plan.shortfall === 0) {
    return 'The savings already cover the adjusted target — no monthly investment needed.'
  }
  return `Invest ${formatCurrency(plan.monthlyInvestment)} per month to reach the adjusted target of ${formatCurrency(plan.inflationAdjustedTarget)} by ${goal.targetDate}.`
}

export const GoalCalculatorPage = ({ store }: { store: StoreApi }) => {
  const routePath = useRoutePath()
  const goals = store.tools.goals
  const [view, setView] = useState<'table' | 'graph'>('table')
  // The form is null when closed; editingId is null for a new goal.
  const [form, setForm] = useState<GoalForm | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deletingGoal, setDeletingGoal] = useState<Goal | null>(null)
  // The goal whose detail is open; null (or a stale id) falls back to the
  // first goal in the list.
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // The plans are derived from the calendar date as well as the goals, so
  // the date is tracked while the page stays mounted: a page left open
  // across a day or month boundary recalculates its plans.
  const [today, setToday] = useState(todayISO)

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = todayISO()
      setToday((prev) => (prev === now ? prev : now))
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [])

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
      const goal = store.addGoal(payload)
      setSelectedId(goal.id)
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
    () => new Map(goals.map((goal) => [goal.id, computeGoalPlan(goal, today)])),
    [goals, today],
  )

  const selected = goals.find((g) => g.id === selectedId) ?? goals[0] ?? null
  const selectedPlan = selected ? plans.get(selected.id)! : null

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
          Pick a popular goal — its form comes pre-filled, so you just edit
          the numbers — or a plain goal to fill in everything yourself.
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
            Plain goal
          </button>
        </div>
      </section>

      <section className="widget" aria-label="Goals">
        <h2 className="widget-title">Goals</h2>
        {goals.length === 0 ? (
          <p className="muted">
            No goals yet — start one from a template or a plain goal above.
          </p>
        ) : (
          <div className="goal-list">
            {goals.map((goal) => {
              const plan = plans.get(goal.id)!
              const isSelected = selected?.id === goal.id
              return (
                <div
                  key={goal.id}
                  className={`goal-card${isSelected ? ' selected' : ''}`}
                >
                  <button
                    className="goal-card-select"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedId(goal.id)}
                  >
                    <span
                      className="goal-swatch"
                      style={{ background: goal.themeColor }}
                      aria-hidden="true"
                    />{' '}
                    {goal.name}
                  </button>
                  <span className="goal-card-summary muted small">
                    Target {formatCurrency(goal.targetAmount)} by{' '}
                    {goal.targetDate}
                    {plan.expired
                      ? ' — target reached'
                      : ` — invest ${formatCurrency(plan.monthlyInvestment)}/month`}
                  </span>
                  <span className="goal-card-actions">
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
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {selected && selectedPlan && (
        <section className="widget" aria-label={`${selected.name} plan`}>
          <div className="goal-view-toggle">
            <h2 className="widget-title">{selected.name}</h2>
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

          <p className="goal-status">{planStatusText(selected, selectedPlan)}</p>

          <dl className="goal-summary">
            <div>
              <dt>Target amount</dt>
              <dd>{formatCurrency(selected.targetAmount)}</dd>
            </div>
            <div>
              <dt>Reach by</dt>
              <dd>{formatDate(selected.targetDate)}</dd>
            </div>
            <div>
              <dt>Inflation-adjusted target</dt>
              <dd>{formatCurrency(selectedPlan.inflationAdjustedTarget)}</dd>
            </div>
            <div>
              <dt>Already saved</dt>
              <dd>{formatCurrency(selected.currentSavings)}</dd>
            </div>
            <div>
              <dt>Value of savings at the target date</dt>
              <dd>{formatCurrency(selectedPlan.futureValueOfSavings)}</dd>
            </div>
            <div>
              <dt>Still missing</dt>
              <dd>{formatCurrency(selectedPlan.shortfall)}</dd>
            </div>
            <div>
              <dt>Monthly investment</dt>
              <dd>{formatCurrency(selectedPlan.monthlyInvestment)}</dd>
            </div>
            <div>
              <dt>Projected total at the target date</dt>
              <dd>{formatCurrency(selectedPlan.projectedTotal)}</dd>
            </div>
            {selected.riskLevel && (
              <div>
                <dt>Risk phase</dt>
                <dd>
                  <span className={`goal-risk goal-risk-${selected.riskLevel}`}>
                    {selected.riskLevel}
                  </span>
                </dd>
              </div>
            )}
          </dl>

          {view === 'table' ? (
            <table className="history-table goal-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Invested so far</th>
                  <th>Projected value</th>
                  <th>Monthly investment</th>
                  <th>Gap to target</th>
                </tr>
              </thead>
              <tbody>
                {yearRowsFor(selected, selectedPlan).map((row) => (
                  <tr key={row.months}>
                    <td>{row.label}</td>
                    <td>{formatCurrency(row.invested)}</td>
                    <td>{formatCurrency(row.value)}</td>
                    <td>{formatCurrency(selectedPlan.monthlyInvestment)}</td>
                    <td>
                      {row.gap === 0 ? (
                        <span className="muted">—</span>
                      ) : (
                        formatCurrency(row.gap)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <GoalGraph goal={selected} plan={selectedPlan} />
          )}
        </section>
      )}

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
            <label htmlFor="goal-risk">
              Current phase risk level (optional)
            </label>
            <select
              id="goal-risk"
              value={form.riskLevel}
              onChange={(e) => update({ riskLevel: e.target.value })}
            >
              <option value="">Not set</option>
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