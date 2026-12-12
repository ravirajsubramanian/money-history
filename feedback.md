# Architect Review: issue-27-rsu-foreign-investments (RSUs & foreign investments)

## Summary

Well-scoped, honest implementation of issue #27. The data model follows the
established union-plus-shared-base pattern exactly (`ForeignHolding` base with
`RsuzInvestment`/`ForeignInvestment` discriminants, mirroring
`LockInScheme` and `RetirementScheme` in `src/types.ts`), and every seam —
pure store logic, validation, useStore actions, form, list card, edit modal,
delete copy — is touched consistently. The deliberate limitation (value stored
as entered in the holding's own currency, **not** converted to INR) is stated
in the issue and is communicated clearly in the add form
(`src/components/InvestmentForm.tsx`), the edit modal
(`src/components/ForeignValueModal.tsx`), the list card subline
("Manually valued · USD", `src/pages/InvestmentsPage.tsx:364`), the config
comment (`src/config.ts:24-28`), the type comments (`src/types.ts`), AGENTS.md,
and the tests. `updateForeignHoldingValue` refusing wrong-kind ids instead of
silent no-ops is better than the minimum, and tests cover add/edit/delete/undo,
persistence, validation, net-worth impact, and historical snapshots.

Findings below are minor. The one worth deciding on before merge is that the
headline Net Worth widget silently sums foreign-currency amounts into an
INR-labelled total; that is the single place the no-conversion limitation is
*not* visible to the user.

## Findings

### 1. [medium] Net Worth widget mixes currencies into an INR total without disclosure

- **File:** `src/components/NetWorth.tsx:32-52` (reached by this diff via
  `netWorth` → `investmentValue`, `src/storeLogic.ts:352-353`)
- **Description:** After this change, adding a USD 12,500 RSU increases
  "Total Net Worth" — rendered with `formatCurrency(nw)` at the default INR
  locale — by ₹12,500 of unconverted dollars. The limitation is disclosed on
  the investment form, the edit modal, and the holding card, but the one place
  a user actually reads a number (the headline net-worth widget, also on the
  home page via `src/pages/HomePage.tsx:101`) shows a currency symbol that
  silently lies. The issue asks for no conversion, and none is required here —
  the finding is about honesty of the total, not conversion.
- **Suggested fix:** Smallest honest fix: in `NetWorth.tsx`, when
  `investments.some(isForeignHolding)` is true, render a one-line muted note
  under the value (e.g. "Includes foreign-currency holdings counted as
  entered — no conversion") or drop the ₹ symbol from the total when such
  holdings exist. No FX code needed.

### 2. [low] `SUPPORTED_CURRENCIES` comment says "in addition to the app currency" but includes INR

- **File:** `src/config.ts:24-33`
- **Description:** The comment describes the list as foreign-currency options
  "in addition to the app currency", yet `'INR'` is the first entry and the
  form's currency select (`src/components/InvestmentForm.tsx:296-306`) offers
  it, so a "foreign investment" can be recorded in INR. Allowing that is
  defensible (some RSUs are India-listed), but the comment misstates the list.
- **Suggested fix:** Either amend the comment to "currencies a foreign holding
  may be recorded in (the app currency included)", or exclude `'INR'` from the
  list if INR-denominated foreign holdings should not be modelled this way.
  Comment fix is the smaller change.

### 3. [low] `AccountsPage` re-spells the discriminant instead of using the exported guard

- **File:** `src/pages/AccountsPage.tsx:55-58`
- **Description:** `storeLogic` exports `isForeignHolding`
  (`src/storeLogic.ts:1018-1021`) and `InvestmentsPage` uses it
  (`src/pages/InvestmentsPage.tsx:358,935,967`), but `AccountsPage`
  duplicates `inv.type === 'rsu' || inv.type === 'foreign_investment'`. The
  guard is the better pattern (same rationale as the `isSecurity` precedent),
  and one duplicated site is exactly how a future rename misses a spot.
- **Suggested fix:** Replace the literal check with `isForeignHolding(inv)`
  in `investmentRefCount`. Optional polish; behaviour is correct as is.

### 4. [low] Historical snapshots and the MoM delta treat the new kind as always-ancient

- **File:** `src/storeLogic.ts:272-276` (`investmentStartDate` returns `''`),
  `src/storeLogic.ts:352-353`, `src/storeLogic.ts:415-422` (`netWorthAsOf`
  filter), tested in `src/storeLogic.foreign.test.ts:132-136`
- **Description:** An undated holding is included in *every* past snapshot at
  its current value. Consequence: a holding added today retroactively appears
  in last month's snapshot, so the NetWorth widget's month-over-month delta
  does not move when the user adds one. This is the accepted real-estate
  precedent (`src/storeLogic.ts:349-351`) and is explicitly tested, so it is
  consistent — but the delta quirk is new surface and worth knowing.
- **Suggested fix:** No change required. If it ever matters, the honest small
  step is a `startDate` entered at creation (then the existing cutoff filter
  gates it); for now just be aware of the delta semantics.

### 5. [low] Test coverage gaps around the new branches in UI code

- **File:** `src/storeLogic.foreign.test.ts`, `src/foreign.integration.test.tsx`
- **Description:** Good coverage overall (unit + integration: add, edit,
  delete/undo, persistence, validation, net-worth, snapshots, wrong-kind id).
  Two new branches are untested: (a) `AccountsPage.investmentRefCount`'s
  foreign branch (`src/pages/AccountsPage.tsx:56`) — no test that an account
  is not blocked from deletion because of a foreign holding (only the
  `hasLinkedRecords` twin in `storeLogic` is covered); (b) the foreign branch
  of the delete-confirmation copy ("The holding and its manually entered value
  will be removed.", `src/pages/InvestmentsPage.tsx:967-968`) is never
  asserted.
- **Suggested fix:** Add one Accounts-page integration test that an account
  with a foreign holding still shows the delete button, and one assertion on
  the delete-modal copy. Both small; the feature is acceptable without them.

### 6. [low] Stale/omitted doc comments on the functions this diff extends

- **File:** `src/storeLogic.ts:296-304` (`investmentValue` doc),
  `src/storeLogic.ts:327-331` (`investmentValueAsOf` doc),
  `src/components/InvestmentForm.tsx:1-3` (file header)
- **Description:** The `investmentValue` doc comment enumerates each kind's
  valuation rule but omits foreign holdings (the branch itself carries a fine
  inline comment). `InvestmentForm`'s header still describes the form as
  "a fixed deposit, or a stocks / mutual-funds holding" — stale before this
  PR, but this PR adds two more kinds to the same form without updating it.
- **Suggested fix:** One clause each: "An RSU or foreign holding is worth its
  manually entered value" in the two docs; refresh the form header to name all
  kinds (or drop the enumeration).

## Notes (no action)

- Type design (`ForeignHolding` base + `RsuInvestment` / `ForeignInvestment`
  discriminants + `ForeignHoldingInvestment` union alias) matches the
  lock-in/retirement precedent exactly and narrows cleanly; not a finding.
- `validateAddForeignHolding` (name, currency whitelist, value > 0) and the
  `updateForeignHoldingValue` guard (finite, ≥ 0, wrong-kind ids refused)
  are correct and consistent with the real-estate pair; the add-requires->0 /
  edit-allows->0 asymmetry is the same accepted pattern as real estate and is
  documented in `src/types.ts`.
- `investmentFlow`, `hasLinkedRecords` and `AccountsPage` all explicitly skip
  foreign holdings — correct, since the kind has no funding account; the
  "foreign holdings never name an account" comments make the intent auditable.
- Undo/restore reuses the generic `removeInvestment` /
  `restoreInvestment` path (`src/useStore.ts:316-317,513-528`); the
  integration test covers delete + undo end to end.
- `formatCurrency` (`src/format.ts`) already accepts a currency parameter and
  `Intl.NumberFormat` renders USD/GBP/EUR/AED/JPY correctly under `en-IN`;
  the holding card formats with the holding's own currency.
- **Not verified by execution:** this review runtime has no shell, so
  `npm run typecheck` and `npm test` were not run. Both should pass based on
  the code as read (no exhaustiveness hazards found), but the supervisor
  should run them before merge.

## Verdict

**approve with notes** — nothing blocks merge; finding 1 (net-worth widget
disclosure) is the one worth addressing before release, the rest are polish.
