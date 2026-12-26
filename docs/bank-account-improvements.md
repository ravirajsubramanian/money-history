# Bank Account Improvements — requirements analysis

Elaborated by three parallel analysis passes (one per feature) and consolidated
for implementation on branch `feat/bank-account-improvements`. Facts below were
verified against the source on this branch.

Common ground for all three features:

- Account balances are **derived, never stored**:
  `accountBalance(account, actions, investments) = openingBalance + action
  inflows − action outflows − investmentFlow(...)`, with `accountBalanceAsOf`
  the date-cutoff variant. Net worth, the Dashboard, Reports and the
  credit-card clamping in `summaryTotals` all funnel through these two.
- Accounts have no edit operation today: `AccountsApi` is
  `addAccount / removeAccount / moveAccount` only.
- Save-style edits elsewhere call the store method then `store.notify(...)` —
  a 10-second snapshot-undo toast, no dedicated `DeletedRef`.
- The supported account categories are exactly `savings | credit_card |
  broker` (`AccountType` in `src/sections/accounts/types.ts`). There is no
  "current" or "loan" account kind in the app.
- `loadStore()` passes `accounts` through with only an `Array.isArray` check;
  forward-compatible optional fields are normalized where they matter
  (tax/tools/diary have normalizers). `STORAGE_KEY` stays
  `'money-history.v1'` — the project version-in-tolerantly.

---

## Feature 1 — Editable account balance with correction history

### User stories

1. **Correct a wrong balance.** When an account's balance disagrees with
   reality (a missed or mis-entered entry, an untracked fee/interest), the
   user can open the account and enter the correct balance with an optional
   reason, instead of hacking the opening balance or deleting the account.
2. **See the correction in history.** The correction is a visible entry in
   the account's history showing the old balance, the new balance and the
   reason (if given) — not a silent overwrite.
3. **Undo a mistake.** A wrong correction can be undone for 10 seconds via
   the toast, like every other save.
4. **Corrections survive everywhere.** Corrected balances feed net worth,
   the Dashboard, Reports month-end views automatically, because they are
   part of the derived balance.

### Design decision: corrections live on the Account record, not as cash-flow actions

A balance correction is not a money movement — there is no `accountIdFrom`,
no real counterparty, no amount that moved. Forcing it into `ActionType`
would pollute `validateAddAction`, Cash Flow month subtotals, the type
filter bar, `monthSummary`, template generation and every delete
cross-check with a type that means "nothing actually moved". Embedding
corrections on the account keeps the account owning its history and confines
the change to the accounts section plus storage normalization.

```ts
// src/sections/accounts/types.ts
export interface BalanceCorrection {
  id: string
  date: string        // ISO YYYY-MM-DD, the day the correction was recorded
  oldBalance: number  // derived balance before the correction
  newBalance: number  // derived balance after the correction
  delta: number       // newBalance - oldBalance; applied by the derivation
  reason?: string     // optional free-text explanation, trimmed
}

export interface Account {
  // ... existing fields ...
  corrections?: BalanceCorrection[] // optional for legacy records
}

export interface CorrectBalancePayload {
  newBalance: number
  reason?: string
}

export interface AccountsApi {
  // ... existing methods ...
  correctBalance: (id: string, payload: CorrectBalancePayload) => void
}
```

`delta` is computed once, at save time, and is the value the derivation
consumes; `oldBalance`/`newBalance` are the display snapshot so the history
entry stays readable as later records move the balance on.

### UX flow

- On the **Accounts page** (`/accounts`), each listed account item gains a
  **"Correct balance"** text-link button.
- A **Correct balance modal** (new `CorrectBalanceModal.tsx`) shows: the
  current derived balance (read-only, labelled), a **Correct balance \***
  number input prefilled with the current balance (no `min` — negatives
  allowed), an optional **Reason** text input, a live **Adjustment**
  preview line (`+₹500.00` / `−₹500.00`), and — when corrections already
  exist — the correction history list, newest first (date, old → new,
  reason).
- Validation ("Still needed" gate, single source of truth, shared with the
  store validator via `correctBalanceReasons`):
  - value is not a finite number, or the adjustment overflows to Infinity →
    *"Enter a valid corrected balance."*
  - adjustment is zero or sub-paise (< 0.005, which would display as
    "±₹0.00") → *"The balance already matches — enter a different amount
    to record a correction."* (a no-op correction is refused rather than
    stored as a zero-delta entry)
- Save: `store.correctBalance(account.id, { newBalance, reason })`, close,
  then `store.notify('Balance corrected')` — snapshot undo, no
  `DeletedRef`, matching the debt/FD edit pattern.
- The correction is dated **the day it is made** (no back-dating): earlier
  as-of views are unchanged; the modal states this.

### Edge cases

| Case | Behaviour |
|---|---|
| Account with linked records | Corrections are additive; no link check or delete-blocking change. |
| Derived balance vs stored fields | `openingBalance` is never rewritten — it stays the historical truth. |
| Negative balances | Allowed; existing `.negative` styling handles display. |
| Credit-card accounts | Same mechanism (a card is an `Account`); the entry point is only wired on the Accounts page, which lists bank/broker accounts. Data model and logic cover cards from day one; a Debts-section entry point is a possible follow-up. |
| Legacy records | `corrections` optional; `loadStore` normalizes so the field is a well-formed array. |
| Storage versioning | No `STORAGE_KEY` bump; backup export rides along inside `store.accounts`. |
| Undo within the 10 s window | The snapshot restore removes the entry entirely and reverts the balance. |
| As-of views | `accountBalanceAsOf` includes corrections dated on or before the cutoff (same inclusive convention as actions). |
| Zero-delta correction | Refused by validation (zero or sub-paise). |
| Stale modal | The store/logic layer recomputes the current balance at save time; the recorded delta is against the balance as of the save. |
| Multiple corrections | Independent entries; deltas accumulate. No cap. |
| Deleting the account | Corrections vanish with it; corrections are not a delete-blocking link. |

### Data-model impact

As above. `accountBalance` / `accountBalanceAsOf` each gain one summation
over `account.corrections ?? []` (the as-of variant skipping corrections
dated after the cutoff). `correctBalanceAction` in `useStore.ts` follows the
`updateDebtAction` shape: validate → pure mutate → `commit`. Storage gains a
small account/correction normalizer.

### Decisions on open questions

- Credit-card entry point in the Debts section: **out of scope** for this
  iteration (logic covers it; wiring is a follow-up).
- Corrections in Cash Flow history: **no** — corrections are not actions
  and must not appear in action subtotals/filters.
- Back-dating: **no** — corrections are dated the day they are made.
- Reason field length: **uncapped**, like notes fields elsewhere.

---

## Feature 2 — Category-aware field labels

### User stories

1. Picking **Credit card** in the add-account form makes the fields read
   like card fields ("Card name", "Issuer").
2. Picking **Stock broker** makes them read like broker fields ("Broker
   name", "Broker").
3. Picking **Bank account** (the default) keeps the form byte-identical to
   today — zero learning curve, every existing selector intact.
4. Switching category mid-typing loses nothing already typed.
5. The "Still needed" hint names the field the way it is actually labelled
   in the currently selected category.
6. All per-category copy lives in one small pure module a unit test pins.

### Scope

The **Add Account** form only — there is no account edit flow today (the
only edit modals are for actions, templates and debts). If an edit form is
ever added it should reuse the same copy module.

### Per-category copy

| Field | `savings` (default, unchanged) | `credit_card` | `broker` |
|---|---|---|---|
| Name label | `Account name *` | `Card name *` | `Broker name *` |
| Name placeholder | `e.g. HDFC Savings` | `e.g. Amazon Pay ICICI Card` | `e.g. Zerodha` |
| Bank label | `Bank` | `Issuer` | `Broker` |
| Bank placeholder | `e.g. HDFC Bank` | `e.g. ICICI Bank` | `e.g. Zerodha, Groww` |
| Currency label / placeholder | unchanged | unchanged | unchanged |
| Balance label | `Opening balance` | `Opening balance` | `Opening balance` |
| Required reason | `Account name is required.` | `Card name is required.` | `Broker name is required.` |

Currency and Opening balance stay constant for all kinds (same concept, and
it keeps the e2e helper simple). The segmented-control captions and the
credit-card "listed under Debts" hint stay unchanged. `accountTypeLabel` in
`src/shared/labels.ts` (display labels for cards/list rows) is untouched.

### Data-model impact

**None.** Pure UI. New module `src/sections/accounts/formLabels.ts`
(section-local, like `src/sections/investments/labels.ts`, not
`shared/labels.ts` — exactly one consumer), exporting a typed
`Record<AccountType, AccountFormCopy>` and an accessor. `AccountForm.tsx`
replaces hardcoded strings with lookups; the `missing` reason string becomes
category-derived in both the hint and the `save()` guard.

### Edge cases

- Existing selectors: only the credit-card e2e path (`addCreditCard` via
  `e2e/helpers.ts`) queries labels after clicking the `Credit card`
  segment — the helper is parameterised per kind. No `getByPlaceholderText`
  exists anywhere, so placeholder copy is free to change.
- Undo draft restore: labels derive from the restored `accountType`, so an
  undo-reopened form shows the correct category's copy with values intact.
- Category switch keeps entered values (independent `useState` calls).
- No i18n — plain string maps match every existing label map.

---

## Feature 3 — Link to the debts section

### What "debt accounts" means

The Debts section lists two kinds of things: tracked debts (`store.debts`)
and credit-card accounts (`accountType === 'credit_card'`). The section is
rendered on the Investments & Debts page (`/investments`) as a
`<section className="widget">` with an `Debts` heading; it has no anchor.
So a "debt account" = at least one credit-card account **or** at least one
tracked debt — exactly the condition the section's own empty state uses.

### User stories

1. A user with a credit card sees a short note on the Accounts page telling
   where the card went, with a clickable link straight to the Debts section.
2. A user who tracks a loan (but no card) gets the same link.
3. A user with neither sees a clean Accounts page — no dead link.
4. The link appears/disappears reactively with the data (derived on
   render, never persisted); undo of a delete brings it back.

### UX flow

Extend the existing `<p className="muted small page-hint">` on
`AccountsPage` (byte-identical first sentence, protecting text-matching
tests), appending when `hasDebtAccounts(accounts, debts)`:

> You have credit cards and/or debts listed there.
> **[View the Debts section](#/investments)**

Plain `<Link to="/investments">`, **no anchor**: the app uses `HashRouter`,
so a nested `#debts` fragment would not scroll, and adding scroll-on-mount
logic is scope-widening. The link label `View the Debts section` is distinct
from the nav label "Investments & Debts".

### Data-model impact

None. One tiny pure helper in `src/sections/accounts/logic.ts`:

```ts
export const hasDebtAccounts = (
  accounts: Account[],
  debts: { id: string }[],
): boolean => creditCardAccounts(accounts).length > 0 || debts.length > 0
```

The `debts` parameter is typed structurally to avoid a debts→accounts
import weight. `AccountsPage` passes the **full** `allAccounts`, not the
bank-filtered list.

### Edge cases

- No cards and no debts → link hidden, hint sentence unchanged.
- Only debts / only cards → link shown; wording covers "and/or".
- Legacy records count identically; no migration.
- Card or debt deleted → condition re-derives; link disappears.
- Zero bank accounts but a card exists → hint + link still render (they are
  outside the empty-state branch).
- E2E safety: no existing test asserts on the hint text; the link is not a
  `.account-item` and lives in page content, not the nav.

---

## Implementation plan (consolidated)

- `src/sections/accounts/types.ts` — `BalanceCorrection`, `Account.corrections?`,
  `CorrectBalancePayload`, `AccountsApi.correctBalance`.
- `src/sections/accounts/logic.ts` — correction derivation in
  `accountBalance`/`accountBalanceAsOf`, `validateCorrectBalance`,
  `createBalanceCorrection`, `correctBalance`, `hasDebtAccounts`.
- `src/sections/accounts/formLabels.ts` (new) + `formLabels.test.ts` (new).
- `src/sections/accounts/CorrectBalanceModal.tsx` (new) — entry point,
  history list, gated save.
- `src/sections/accounts/AccountsPage.tsx` — "Correct balance" link,
  correction-count line, debts link in the page hint.
- `src/sections/accounts/AccountForm.tsx` — category-aware copy.
- `src/core/useStore.ts` — `correctBalanceAction`.
- `src/core/storage.ts` — account/correction normalization at load.
- Tests: new `src/sections/accounts/logic.test.ts`; extended
  `integration.test.tsx` (label swap, value preservation, correction flow,
  undo, debts link); `e2e/helpers.ts` parameterised per kind; new
  `e2e/account-corrections.spec.ts` (correct + reload persistence + debts
  link).
- `AGENTS.md` — short bullets for the new behaviours.