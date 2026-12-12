# Architect Review: feat/ppf-ssy (PPF & SSY investment types)

## Summary

Solid, well-scoped feature that follows the codebase's existing FD-like investment
pattern closely: types, pure store logic, validation, useStore action, form, and
list UI are all touched consistently, and the derived maturity date is a nice
simplification that removes a user-entered error source. Tests are good (28 new
tests, including leap-year clamping and funding/net-worth invariants) and the full
suite plus `tsc --noEmit` pass. The findings below are all minor: one piece of dead
code, a few repetitions of the two-branch type check, and small test-coverage gaps.

## Findings

### 1. [low] Dead, misleading helper: `lockInDetail` is exported but never used

- **File:** `src/components/labels.ts:26`
- **Description:** `lockInDetail` is documented as being "for the scheme's holding
  card subline", but `InvestmentsPage.tsx` builds the subline by hand
  (`{LOCK_IN_YEARS[inv.type]}-year lock-in · funded from …`, line ~288) instead of
  calling it. The helper is unused anywhere in the repo — dead code whose comment
  points at a usage that does not exist.
- **Suggested fix:** Either delete `lockInDetail` (simplest for this tool), or have
  `InvestmentsPage` actually use it for the first subline segment so the label
  lives in one place. Do not keep an unused export with a comment describing
  imaginary usage.

### 2. [low] `inv.type === 'ppf' || inv.type === 'ssy'` is repeated in 7 places

- **File:** `src/storeLogic.ts` (`investmentFlow`, `investmentStartDate`,
  `investmentValue`, `investmentValueAsOf`, `hasLinkedRecords`),
  `src/pages/AccountsPage.tsx`, `src/pages/InvestmentsPage.tsx`
- **Description:** The two-scheme discriminant check is duplicated across logic and
  UI. It works and is readable, but every future lock-in-adjacent change must find
  and update all of these sites (a grep is the current safety net).
- **Suggested fix:** Optional, and reasonable to skip for a personal tool. If
  touched again, add an exported type guard `isLockInInvestment(inv: Investment):
  inv is LockInInvestment` in `storeLogic.ts` (next to `isSecurity`, which already
  exists as a pattern) and use it at each site.

### 3. [low] Split imports of `../config` in `InvestmentForm.tsx`

- **File:** `src/components/InvestmentForm.tsx:7,9`
- **Description:** Two separate import statements from `'../config'`
  (`CURRENCY` and `LOCK_IN_YEARS`), which is a small style break from the
  one-import-per-module convention used elsewhere.
- **Suggested fix:** Merge into a single `import { CURRENCY, LOCK_IN_YEARS } from
  '../config'`.

### 4. [low] Validation asymmetry between FD and lock-in payloads

- **File:** `src/storeLogic.ts` — `validateAddLockInInvestment` vs
  `validateAddInvestment`
- **Description:** `validateAddLockInInvestment` requires a non-empty name, while
  `validateAddInvestment` (the FD path) does not; the FD path only enforces the
  name in the form's `canSave`. The stricter check is the better behavior, but the
  two payloads now validate differently for the same class of input.
- **Suggested fix:** Fine to leave as is (the new code is the better of the two),
  but if you touch the FD path again, consider adding the name check to
  `validateAddInvestment` for consistency. No action required in this branch.

### 5. [low] Test coverage gaps

- **File:** `src/storeLogic.lockIn.test.ts`, `src/lockIn.integration.test.tsx`
- **Description:**
  - The `hasLinkedRecords` branch (`storeLogic.ts:1401`) and the matching
    `AccountsPage` count branch are untested: there is no test that a bank account
    funding a PPF/SSY is blocked from (or warns about) deletion the way an FD is.
  - The delete integration test checks the investment count after delete/undo but
    not that the bank balance is restored by the principal after deletion (the
    store-level unit tests cover balance arithmetic and restore separately, but
    the end-to-end "money goes back to the bank" claim in the delete-confirmation
    copy is not asserted anywhere).
  - `lockIn.integration.test.tsx` is missing a trailing newline.
- **Suggested fix:** Add (a) a unit test that `hasLinkedRecords` returns true for a
  bank account funding a lock-in, and (b) one integration assertion that the bank
  balance returns to its pre-purchase value after deleting the scheme. Add the
  newline. Both are small; the feature is still acceptable without them.

### 6. [low] Stored `maturityDate` is a snapshot of `LOCK_IN_YEARS` at creation time

- **File:** `src/storeLogic.ts` — `addLockInInvestment`
- **Description:** Deriving and storing the maturity date is the right call (the
  form never asks for it, and the store stays serializable). The only consequence:
  if `LOCK_IN_YEARS` is ever changed (e.g. a real scheme-rule change), existing
  investments keep their old maturity while new ones get the new term. That is
  consistent with how the app treats other constants (e.g. `GOLD_RATES_PER_GRAM`
  is applied at read time, but purchase data is stored as recorded).
- **Suggested fix:** No change needed; just be aware of the snapshot semantics if
  the constants ever move. A one-line comment near `LOCK_IN_YEARS` noting that
  stored maturities are not recomputed would make this explicit.

### Notes (no action)

- The type design (separate `PpfInvestment` / `SsyInvestment` interfaces over a
  shared `LockInScheme` base, plus the `LockInInvestment` union) is defensible and
  matches the "PPF and SSY are their own investment types" decision in AGENTS.md;
  the narrowing rationale in the comment is slightly weak (a single interface with
  `type: 'ppf' | 'ssy'` would work identically given the identical shape), but the
  cost of the current shape is negligible.
- `addYears` correctly clamps Feb 29 starts (verified by unit tests for both
  non-leap and leap target years).
- Modelling choice of valuing lock-ins at principal only, with no interest accrual
  or maturity action, matches the FD pattern and AGENTS.md's "keep it simple"
  guidance. Not a finding.
- Not reviewed per instructions: the real-estate investment code merged in from
  `origin/main` (commit 8e7d887).

## Verdict

**approve with minor changes** — the only items worth doing before merge are
removing or wiring up `lockInDetail` (finding 1) and the merged `../config` import
(finding 3); the rest are low-priority polish.