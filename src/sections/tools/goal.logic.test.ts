// Unit tests for the goal calculator logic (issue #57): templates, the
// monthly-investment computation (inflation-adjusted target, savings'
// future value, shortfall, SIP solve), the projection curve, validation
// and persistence normalisation.
import { describe, it, expect } from 'vitest'
import {
  addGoal,
  computeGoalPlan,
  dateYearsFromNow,
  GOAL_MAX_HORIZON_YEARS,
  GOAL_RISK_LEVELS,
  GOAL_TEMPLATES,
  GOAL_THEME_COLORS,
  normalizeGoals,
  projectedValueAtMonth,
  removeGoal,
  restoreGoal,
  updateGoal,
  validateGoal,
} from './logic'
import type { AddGoalPayload, Goal } from './types'

const TODAY = '2026-01-01'

const goal = (over: Partial<Goal> = {}): Goal => ({
  id: 'g-1',
  name: 'Retirement',
  themeColor: GOAL_THEME_COLORS[0],
  riskLevel: 'high',
  targetAmount: 10_000_000,
  targetDate: '2036-01-01',
  currentSavings: 0,
  expectedReturnPct: 12,
  inflationPct: 6,
  ...over,
})

const payload = (over: Partial<AddGoalPayload> = {}): AddGoalPayload => ({
  name: 'Retirement',
  themeColor: GOAL_THEME_COLORS[0],
  riskLevel: 'high',
  targetAmount: 10_000_000,
  targetDate: '2036-01-01',
  currentSavings: 0,
  expectedReturnPct: 12,
  inflationPct: 6,
  ...over,
})

describe('static content', () => {
  it('offers the three risk levels with the conservative end first', () => {
    expect(GOAL_RISK_LEVELS).toEqual(['low', 'medium', 'high'])
  })

  it('offers a palette of hex theme colours', () => {
    expect(GOAL_THEME_COLORS.length).toBeGreaterThan(0)
    for (const color of GOAL_THEME_COLORS) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('offers the five popular goals as templates with pre-filled inputs', () => {
    const labels = GOAL_TEMPLATES.map((t) => t.label)
    expect(labels).toEqual([
      'Retirement',
      'Child education',
      'Wedding',
      'House purchase',
      'Vacation',
    ])
    for (const template of GOAL_TEMPLATES) {
      expect(GOAL_RISK_LEVELS).toContain(template.riskLevel)
      expect(GOAL_THEME_COLORS).toContain(template.themeColor)
      // The template pre-fills the whole form so the user only edits it.
      expect(template.targetAmount).toBeGreaterThan(0)
      expect(template.currentSavings).toBeGreaterThanOrEqual(0)
      expect(template.expectedReturnPct).toBeGreaterThanOrEqual(0)
      expect(template.inflationPct).toBeGreaterThanOrEqual(0)
      expect(template.yearsFromNow).toBeGreaterThan(0)
    }
  })
})

describe('dateYearsFromNow', () => {
  it('adds whole years to a date', () => {
    expect(dateYearsFromNow(5, TODAY)).toBe('2031-01-01')
    // A leap day rolls past a common year's end of February.
    expect(dateYearsFromNow(1, '2024-02-29')).toBe('2025-03-01')
    expect(dateYearsFromNow(4, '2024-02-29')).toBe('2028-02-29')
  })
})

describe('computeGoalPlan', () => {
  it('grows the target by inflation and solves the monthly investment', () => {
    const plan = computeGoalPlan(goal(), TODAY)
    expect(plan.months).toBe(120)
    // 1,00,00,000 grown at 6% for 10 years ≈ 1,79,08,477.
    expect(plan.inflationAdjustedTarget).toBeCloseTo(
      10_000_000 * Math.pow(1.06, 10),
      6,
    )
    // No savings yet, so the shortfall is the whole adjusted target and
    // the projection ends exactly on it.
    expect(plan.futureValueOfSavings).toBe(0)
    expect(plan.shortfall).toBeCloseTo(plan.inflationAdjustedTarget, 6)
    expect(plan.monthlyInvestment).toBeGreaterThan(0)
    expect(plan.projectedTotal).toBeCloseTo(plan.inflationAdjustedTarget, 2)
    expect(plan.monthlyInvestmentTotal).toBeCloseTo(
      plan.monthlyInvestment * 120,
      6,
    )
    expect(plan.expectedReturns).toBeCloseTo(
      plan.inflationAdjustedTarget - plan.monthlyInvestmentTotal,
      2,
    )
  })

  it('needs no monthly investment when savings already cover the target', () => {
    const plan = computeGoalPlan(
      goal({ targetAmount: 100_000, currentSavings: 10_000_000 }),
      TODAY,
    )
    expect(plan.shortfall).toBe(0)
    expect(plan.monthlyInvestment).toBe(0)
    expect(plan.projectedTotal).toBeCloseTo(plan.futureValueOfSavings, 6)
    expect(plan.expectedReturns).toBe(0)
  })

  it('grows the current savings by the expected return', () => {
    const plan = computeGoalPlan(
      goal({ currentSavings: 500_000 }),
      TODAY,
    )
    expect(plan.futureValueOfSavings).toBeCloseTo(
      500_000 * Math.pow(1.12, 10),
      6,
    )
  })

  it('at a zero return the plan sums the instalments without growth', () => {
    const plan = computeGoalPlan(
      goal({
        expectedReturnPct: 0,
        inflationPct: 0,
        targetAmount: 120_000,
        currentSavings: 0,
      }),
      TODAY,
    )
    expect(plan.months).toBe(120)
    expect(plan.monthlyInvestment).toBeCloseTo(1_000, 6)
    expect(plan.projectedTotal).toBeCloseTo(120_000, 6)
    expect(plan.expectedReturns).toBe(0)
  })

  it('marks a past target date as reached with zero months', () => {
    const plan = computeGoalPlan(goal({ targetDate: '2025-01-01' }), TODAY)
    expect(plan.months).toBe(0)
    expect(plan.expired).toBe(true)
    expect(plan.monthlyInvestment).toBe(0)
  })

  it('funds the shortfall immediately for a date less than a month away', () => {
    // A future date inside the current calendar month: months is 0 but the
    // goal is not expired — the shortfall must be funded now, not
    // reported as "target reached" with a zero investment.
    const plan = computeGoalPlan(
      goal({ targetDate: '2026-01-20', targetAmount: 120_000, inflationPct: 0, currentSavings: 0 }),
      TODAY,
    )
    expect(plan.months).toBe(0)
    expect(plan.expired).toBe(false)
    expect(plan.shortfall).toBeCloseTo(120_000, 6)
    expect(plan.monthlyInvestment).toBeCloseTo(120_000, 6)
    expect(plan.monthlyInvestmentTotal).toBeCloseTo(120_000, 6)
  })

  it('never produces a NaN plan for extreme inputs', () => {
    // A hand-edited record can carry an astronomic savings amount (or a
    // very far date); the growth overflows to Infinity but the plan
    // stays finite — the shortfall is never divided into a NaN SIP.
    const plan = computeGoalPlan(
      goal({ currentSavings: 1e308 }),
      TODAY,
    )
    expect(plan.futureValueOfSavings).toBe(Number.MAX_VALUE)
    for (const value of [
      plan.inflationAdjustedTarget,
      plan.shortfall,
      plan.monthlyInvestment,
      plan.monthlyInvestmentTotal,
      plan.expectedReturns,
      plan.projectedTotal,
    ]) {
      expect(Number.isFinite(value)).toBe(true)
    }
    expect(plan.monthlyInvestment).not.toBeNaN()
    // A very far target date overflows the SIP factor the same way.
    const far = computeGoalPlan(goal({ targetDate: '99999-12-31' }), TODAY)
    expect(Number.isFinite(far.monthlyInvestment)).toBe(true)
    expect(Number.isFinite(far.projectedTotal)).toBe(true)
  })
})

describe('monthly investment solve', () => {
  it('solves the annuity-due closed form for a known rate', () => {
    // With a 12% annual return the monthly rate is (1.12)^(1/12) − 1.
    // For a ₹1,20,00,000 adjusted target over 120 months the monthly
    // investment is target ÷ SIP factor, so factor × monthly = target.
    const rate = Math.pow(1.12, 1 / 12) - 1
    const factor = ((Math.pow(1 + rate, 120) - 1) / rate) * (1 + rate)
    const plan = computeGoalPlan(
      goal({ targetAmount: 120_000, inflationPct: 0, currentSavings: 0 }),
      TODAY,
    )
    expect(plan.monthlyInvestment * factor).toBeCloseTo(120_000, 4)
  })

  it('invests less when the savings already cover part of the target', () => {
    const base = {
      targetAmount: 120_000,
      inflationPct: 0,
      expectedReturnPct: 0,
    }
    const without = computeGoalPlan(goal({ ...base }), TODAY)
    const withHalf = computeGoalPlan(
      goal({ ...base, currentSavings: 60_000 }),
      TODAY,
    )
    expect(withHalf.monthlyInvestment).toBeCloseTo(
      without.monthlyInvestment / 2,
      6,
    )
  })
})

describe('projectedValueAtMonth', () => {
  it('starts at the current savings and ends on the plan projection', () => {
    const g = goal()
    const plan = computeGoalPlan(g, TODAY)
    expect(projectedValueAtMonth(g, plan, 0)).toBeCloseTo(
      g.currentSavings,
      6,
    )
    expect(projectedValueAtMonth(g, plan, plan.months)).toBeCloseTo(
      plan.projectedTotal,
      2,
    )
  })

  it('never dips below the starting savings', () => {
    const g = goal()
    const plan = computeGoalPlan(g, TODAY)
    for (let m = 1; m <= 12; m++) {
      expect(projectedValueAtMonth(g, plan, m)).toBeGreaterThanOrEqual(
        projectedValueAtMonth(g, plan, m - 1),
      )
    }
  })
})

describe('add / update / remove', () => {
  it('adds a goal with a fresh id and a trimmed name', () => {
    const goals = addGoal([], payload({ name: '  Wedding ' }))
    expect(goals).toHaveLength(1)
    expect(goals[0].name).toBe('Wedding')
    expect(goals[0].id).toBeTruthy()
    expect(goals[0].id).not.toBe(addGoal([], payload())[0].id)
  })

  it('updates a goal in place, keeping the id', () => {
    const added = addGoal([], payload())
    const id = added[0].id
    const goals = updateGoal(added, id, payload({ name: 'New name', riskLevel: 'low' }))
    expect(goals).toHaveLength(1)
    expect(goals[0].id).toBe(id)
    expect(goals[0].name).toBe('New name')
    expect(goals[0].riskLevel).toBe('low')
  })

  it('removes a goal by id', () => {
    const added = addGoal([], payload())
    expect(removeGoal(added, added[0].id)).toEqual([])
    expect(removeGoal(added, 'nope')).toHaveLength(1)
  })

  it('restores a removed goal at its original slot', () => {
    const a = addGoal([], payload({ name: 'A' }))[0]
    const b = addGoal([], payload({ name: 'B' }))[0]
    const goals = restoreGoal([b], a, 0)
    expect(goals.map((g) => g.name)).toEqual(['A', 'B'])
    // An out-of-range or missing index appends.
    expect(restoreGoal([b], a, 99).map((g) => g.name)).toEqual(['B', 'A'])
    expect(restoreGoal([b], a).map((g) => g.name)).toEqual(['B', 'A'])
  })
})

describe('validateGoal', () => {
  it('accepts a well-formed payload', () => {
    expect(() => validateGoal(payload())).not.toThrow()
  })

  it('requires a name', () => {
    expect(() => validateGoal(payload({ name: '   ' }))).toThrow(/name/)
  })

  it('refuses a colour outside the palette', () => {
    expect(() =>
      validateGoal(payload({ themeColor: '#notacolour' })),
    ).toThrow(/colour/)
  })

  it('refuses an unknown risk level but accepts none at all', () => {
    expect(() =>
      validateGoal(payload({ riskLevel: 'extreme' as Goal['riskLevel'] })),
    ).toThrow(/risk level/)
    // The risk level is optional: leaving it unset is valid.
    const without = payload()
    delete without.riskLevel
    expect(() => validateGoal(without)).not.toThrow()
  })

  it('refuses a target date beyond the supported horizon', () => {
    expect(() =>
      validateGoal(
        payload({ targetDate: dateYearsFromNow(GOAL_MAX_HORIZON_YEARS + 1) }),
      ),
    ).toThrow(/too far away/)
    expect(() =>
      validateGoal(payload({ targetDate: dateYearsFromNow(GOAL_MAX_HORIZON_YEARS) })),
    ).not.toThrow()
  })

  it('requires a target amount above zero', () => {
    expect(() => validateGoal(payload({ targetAmount: 0 }))).toThrow(
      /target amount/,
    )
    expect(() => validateGoal(payload({ targetAmount: NaN }))).toThrow(
      /target amount/,
    )
  })

  it('requires a well-formed future target date', () => {
    expect(() => validateGoal(payload({ targetDate: '' }))).toThrow(
      /date/,
    )
    expect(() => validateGoal(payload({ targetDate: TODAY }))).toThrow(
      /future/,
    )
    expect(() =>
      validateGoal(payload({ targetDate: '2025-12-31' })),
    ).toThrow(/future/)
    // An impossible calendar day is refused, not just the shape.
    expect(() => validateGoal(payload({ targetDate: '2036-02-30' }))).toThrow(
      /date/,
    )
    expect(() => validateGoal(payload({ targetDate: '2036-13-45' }))).toThrow(
      /date/,
    )
  })

  it('requires non-negative savings', () => {
    expect(() => validateGoal(payload({ currentSavings: -1 }))).toThrow(
      /savings/,
    )
  })

  it('bounds the expected return at 0–30%', () => {
    expect(() => validateGoal(payload({ expectedReturnPct: 31 }))).toThrow(
      /return/,
    )
    expect(() =>
      validateGoal(payload({ expectedReturnPct: -1 })),
    ).toThrow(/return/)
  })

  it('bounds the expected inflation at 0–20%', () => {
    expect(() => validateGoal(payload({ inflationPct: 21 }))).toThrow(
      /inflation/,
    )
  })
})

describe('normalizeGoals', () => {
  it('keeps only well-formed goals', () => {
    const good = goal()
    const normalized = normalizeGoals([
      good,
      { ...good, id: 'g-2', themeColor: '#nope' },
      { ...good, id: 'g-3', targetAmount: -5 },
      { ...good, id: 'g-4', riskLevel: 'extreme' },
      { ...good, id: 'g-5', targetDate: 'tomorrow' },
      { ...good, id: 'g-6', targetDate: '2036-02-30' },
      'garbage',
      null,
    ])
    expect(normalized).toEqual([good])
  })

  it('keeps a goal saved without a risk level', () => {
    const { riskLevel, ...withoutRisk } = goal()
    expect(normalizeGoals([withoutRisk])).toEqual([withoutRisk])
  })

  it('falls back to an empty list for a non-array', () => {
    expect(normalizeGoals(undefined)).toEqual([])
    expect(normalizeGoals({ goals: [] })).toEqual([])
  })
})