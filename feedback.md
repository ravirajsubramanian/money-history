# Architect Review: `feature/26-historical-data` (issue #26 — stored history for debts, investments, net worth)

**Review basis:** working tree at HEAD `7b89f69` (branch tip). No shell available, so `git diff origin/main..HEAD` was not executed; scope was established from the new `src/sections/history/` section and every integration seam found by exhaustive search (`core/types.ts`, `core/storage.ts`, `core/useStore.ts`, `ui/UndoToast.tsx`, `dashboard/HomePage.tsx`, `investments/InvestmentsPage.tsx`, `debts/DebtsSection.tsx`, `styles.css`, `shared/labels.ts`, and all `Store` literals in tests). All seams read as one coherent change.

## Correct (verified)

- **Section conventions followed exactly.** `src/sections/history/` owns `types.ts` (data type + `HistoryApi` store interface), `logic.ts` (pure logic), UI components, and both `logic.test.ts` and `integration.test.tsx` — matching the AGENTS.md module contract. `StoreApi` extends `HistoryApi` (`src/core/types.ts`), logic reuses existing pure seams (`netWorth`, `investmentValue`, `debtBalance`, `newId`, `todayISO`) instead of duplicating valuation rules.
- **Store composition is complete and consistent.** `Store.snapshots` added (`core/types.ts`), `WorthSnapshot` deliberately untouched (snapshots are not a net-worth input — right call), `DeletedRef` gains a `'snapshot'` variant with `index` (`core/types.ts`), undo restores at the original slot (`core/useStore.ts` `undoDeleteAction`, `restoreSnapshot` in `logic.ts`), `UndoToast` has a `'Snapshot'` label, and the `objRef` mutation branch updates `o.snapshots`.
- **Storage is backward compatible.** `loadStore` defaults `snapshots` to `[]` for pre-existing persisted stores (`src/core/storage.ts:27`), and the empty-store shape test was updated (`src/tests/store.test.ts:26`).
- **The stored-vs-derived design decision is honest and documented.** `src/sections/history/types.ts:1-6` explains why snapshots are stored rather than derived (manually valued kinds can't be reconstructed), which is consistent with how `investmentValueAsOf` retroactively reads *current* values for real estate / RSUs (`src/sections/investments/valuation.ts:184-189`).
- **Ordering logic is correct and non-mutating.** `snapshotsNewestFirst` (`logic.ts`) sorts a mapped copy, breaks same-day ties by insertion order (latest first), and is tested including the no-mutation property (`logic.test.ts:146-160`). Dashboard deltas compare each row to its chronological neighbour (`HistorySection.tsx:19-26`), which stays correct after a mid-list deletion.
- **Undo edge cases check out.** `restoreSnapshot` clamps out-of-range indices by appending (`logic.ts`, tested); since new snapshots are only appended, restoring at the captured index after an intervening add still preserves chronological order.
- **Test coverage is good for the feature's size.** Capture arithmetic (incl. same-kind summation, empty store), ordering, removal, restore, column derivation, dashboard record/delete/undo, both section tables, empty-state hiding, and localStorage round-trip are all covered (`logic.test.ts`, `integration.test.tsx`).

## Findings

### 1. [minor] New history surfaces show mixed-currency / foreign-currency amounts as ₹ with no disclosure
- **Files:** `src/sections/history/DebtHistory.tsx:29`, `src/sections/history/InvestmentHistory.tsx:46`, `src/sections/history/HistorySection.tsx:61`
- **Evidence:** `HistorySnapshot.debts` sums `debtBalance` across debts of any currency (`logic.ts:26`), and per-kind investment totals include `rsu` / `foreign_investment` values stored in the holding's own currency (AGENTS.md: "amounts are **not** converted to INR anywhere yet"). All three tables render these sums via `formatCurrency` with its default INR currency. `NetWorth.tsx:60-66` sets the precedent for a disclosure line when foreign holdings exist; the new tables lack it.
- **Suggested fix:** smallest fix — replicate the muted note from `NetWorth.tsx` (e.g. when `isForeignHolding` is present in the store or snapshot) under the History/Debt-history/Investment-history tables. Per-currency subtotals inside snapshots would be more correct but is a larger step; deferring it is fine if the disclosure ships.

### 2. [minor] Persisted snapshots are trusted without shape validation; one malformed record crashes the whole app
- **Files:** `src/core/storage.ts:27`, `src/sections/history/logic.ts:76`
- **Evidence:** `loadStore` only checks `Array.isArray(parsed.snapshots)`. `snapshotInvestmentTypes` does `Object.keys(s.investments)` unguarded; a hand-edited, legacy, or truncated snapshot lacking `investments` throws a `TypeError` during `InvestmentHistory`'s render, which blanks every page (the tables render on the Investments page). The trust model matches the rest of the store (pre-existing), but the new surface is the first to *render* on every route rather than only being summed arithmetically.
- **Suggested fix:** in `loadStore`, filter snapshots to well-formed ones (string `id`/`date`, finite `netWorth`/`debts`, object `investments`); or guard `logic.ts:76` with `s.investments && typeof s.investments === 'object'`. The `loadStore` filter is the better single choke point.

### 3. [minor] The dashboard now carries two overlapping "history" numbers with different semantics and nothing explains the difference
- **Files:** `src/sections/dashboard/NetWorth.tsx:42-52` vs `src/sections/history/HistorySection.tsx`
- **Evidence:** the NetWorth widget's "since end of \<month\>" delta is *derived* (`netWorthAsOf`) and retroactively re-values manually-entered kinds at their **current** values; the History table holds *recorded* point-in-time values. Editing a real-estate value today silently rewrites the derived delta for past months while leaving recorded history untouched, so the same historical date can show two different numbers on one page. The rationale is documented in `history/types.ts:1-6` but is invisible to the user.
- **Suggested fix:** copy-only — a one-line muted footnote (or existing `Tip`) on the History widget, e.g. "Recorded snapshots keep true point-in-time values; the delta above re-values edited holdings at today's value." No code change.

### 4. [nit] "Record snapshot" is offered on a completely empty store, producing an all-zero row
- **File:** `src/sections/history/HistorySection.tsx:31-38`
- **Evidence:** with no accounts/investments/debts, clicking records a snapshot of `0 / 0 / {}` (behaviour is explicitly tested at `logic.test.ts` "captures an empty store as zeros"), so the first rows of the history can be meaningless zeros.
- **Suggested fix:** optionally disable the button (or swap the empty-state copy) until `store.accounts.length + store.investments.length + store.debts > 0`. Harmless as-is; acceptable to defer.

### 5. [nit] Snapshots grow unbounded in localStorage with no pruning or export
- **Files:** `src/sections/history/types.ts:9-19`, `src/core/storage.ts`
- **Evidence:** `Store.snapshots` is append-only; records are small, so at manual cadence this is fine for a single-user tool, but there's no cap or export path if it's ever recorded daily for years.
- **Suggested fix:** none now; note for a later small step (cap oldest, or an export button) if usage grows.

### 6. [nit] Misleading integration-test name
- **File:** `src/sections/history/integration.test.tsx:166` — "shows the debt history at the top of the Debts section" mounts `InvestmentsPage`. The behaviour is actually correct (`DebtsSection` is embedded in that page and renders `DebtHistory` first, `DebtsSection.tsx:39`), but renaming to "…at the top of the Debts section of the Investments page" would avoid implying a standalone Debts route exists.

## Verified, not a finding

- Same-day ordering, undo-at-index restore (incl. after an intervening add), storage migration default, `UndoToast` label, `StoreApi` composition and mutation branch, and the `WorthSnapshot`-vs-`Store` distinction were each checked against source and tests and are correct.
- All `Store` literals across the test suite include `snapshots` (exhaustive grep); `netWorth`/`netWorthAsOf` call sites correctly keep taking `WorthSnapshot`.
- **Not verified by execution:** no shell in this runtime, so `npm run typecheck` and `npm test` were not run. The supervisor should run `npm run typecheck && npm test` before merge; both should pass based on the code as read.

## Overall verdict

**OK with notes** — nothing blocks merge. The feature is a well-contained, convention-respecting increment that reuses existing pure seams and ships honest tests; the stored-snapshot design is the right call given manually valued holdings. Finding 1 (currency disclosure) is the one worth addressing before release; findings 2 and 3 are cheap hardening/clarity fixes that fit the same small-step style; the rest are nits.

*(Artifact note: this content is the `feedback.md` the task requested; I have no write tool, so please persist it over the stale issue-#27 review currently at `feedback.md`.)*