# UI Testing — Bugs Found

Findings from a browser-based UI test pass over the whole app (Vite dev
server, real Chrome, fresh browser context per scenario, on top of the
existing Playwright e2e suite). Severity: **high** = data loss / wrong
numbers, **medium** = a feature is unusable or fails with no feedback,
**low** = cosmetic or documentation.

## Bug 1 — Deleting a mutual fund that a SIP invests in fails silently (medium)

**Where**: Investments page (`/#/investments`), Debts/Investments section.

**Reproduction steps**

1. Add a bank account (e.g. opening balance ₹1,00,000).
2. Add Investment → Equity → Mutual funds, name it "Nifty Index", save.
3. Record Action → SIP: ₹5,000 from the bank into "Nifty Index", record.
4. Go back to the Investments page and click **Delete** on the "Nifty
   Index" holding.
5. In the "Delete Nifty Index?" confirmation, click **Delete investment**.

**Expected**: the deletion is refused with a visible explanation (the store
does refuse it — `removeInvestmentAction` in `src/core/useStore.ts` sets the
error "A SIP still invests in this holding — delete or edit those SIPs
first.").

**Actual**: the confirmation dialog closes and **nothing happens** — the fund
stays in the list, and no error message, toast or hint is shown anywhere. The
user gets zero feedback that the delete was refused and why.

**Root cause**: `InvestmentsPage` (`src/sections/investments/InvestmentsPage.tsx`)
never renders `store.error`. The same silent-failure mechanism applies to the
other store-error paths that are not rendered on their page — e.g. deleting a
recorded SIP action whose fund has later transactions ("… Delete the fund's
transactions first.", `src/core/useStore.ts`) and delete-undo refusals.

**Verified**: reproduced 3/3 runs; the holding remains listed after the
refused delete, with no error UI on the page.

---

## Bug 2 — README advertises features that do not exist: JSON import and CSV export (low)

**Where**: `README.md` (Features section and the Backup paragraph).

**Reproduction steps**

1. Open the Dashboard (`/`) and look at the **Backup** widget.
2. Read the README: "a **Your data** widget to export/import a JSON backup
   or export cash flow as CSV" and "Import is **JSON-only**; the CSV export
   is a one-way convenience for spreadsheets".

**Expected**: the README matches the app.

**Actual**: the app has only an **Export JSON** button (no import — the
widget itself says "Import is not supported") and there is no CSV export
anywhere in `src/`. The README is stale on both counts.

---

## Bug 3 — No favicon: every page load logs a 404 (low)

**Where**: `index.html` / shell.

**Reproduction steps**

1. Open the app in a browser.
2. Open the devtools console / network tab.

**Expected**: no failed requests.

**Actual**: `index.html` declares no favicon, so the browser requests
`/favicon.ico` and gets a **404** ("Failed to load resource: the server
responded with a status of 404 (Not Found)") on load. Cosmetic, but it makes
the console look broken.

---

## What was tested and found working

- The full existing Playwright e2e suite: **25/25 passing** (accounts,
  cash flow, credit cards, debts, diary, goals, investments, loan
  repayment, navigation, reports, tax, templates, tools).
- 43 additional exploratory scenarios (fresh context each), all passing
  except the findings above: account add/edit/reorder/delete-guards,
  salary/transfer/payment/donation/credit-bill/SIP recording, credit-bill
  negative-amount gate, self-transfer gate, action edit + undo, search and
  type filters, month navigation, month-summary subtotals, template
  create/pause/resume/edit/delete, automatic SIP-template sweep (fires
  once, no double on reload), pending-repeat mark-paid with adjusted
  amount and dismissal confirmation, debt add/pay/edit-guards/delete,
  loan-repayment template (records payment + transfer together; delete
  removes both; undo restores both), FD add/edit, legacy FD without a rate
  asks for one on edit, RD deposits with term-window checks and
  delete-undo cross-check, bond buy-below-face/coupon/redeem, gold item
  gating + valuation + sale, real estate value editing, foreign holdings in
  USD, fund-category options, SIP fund-deletion guard (refused, but see
  Bug 1), PPF derived maturity / EPF no maturity, dashboard net worth and
  Heads-up widget, JSON backup export, reports FY picker and widgets, tax
  manual gain entries, advance-tax calculator persistence, diary add /
  reminders / category flow, undo windows (add, edit, delete, notice
  interplay, stale delete-undo drop), and hash-route fallback.

## Not tested

- Browser notification firing was only exercised through the existing e2e
  test (which passes); the 10-second visual countdown bar was not
  measured.
- Past-date graph reconstruction (the app derives history on render; no
  dedicated past-date view exists yet).
- Very large datasets / performance.