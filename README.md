# Money History

A personal finance tracker for tracking how your money moves through a set of
accounts. It's built for a single user, runs entirely in your browser, and stores
everything in `localStorage` — no backend, no database, no network.

This is Step 1 of a larger cash-flow model. It currently supports **savings
bank accounts**, **credit-card accounts** and **stock broker accounts**, plus
**salary** income, **inter-account transfers**, **credit-card bills** and
**payments to external payees**. On the investment side it tracks **fixed
deposits**, **stocks** and **mutual funds** as unit-based holdings. More asset
classes (PPF, bonds) and more action types (donations, SIPs) are planned down
the road — see [`AGENTS.md`](./AGENTS.md).

## Features

- **Home (`/`)** — total net worth with month-over-month change, a this-month
  activity strip, every account with its current balance (plus a total), and a
  **Backup** widget to export all data as a JSON file (import is not supported
  yet).
- **Cash Flow (`/cash-flow`)** — records money movements (salary income,
  transfers, credit-card bills, payments to external payees), grouped by month
  with subtotals; filter by
  type, search, or a
  single account; edit or delete any recorded action (deletes are undoable).
  Pending repeats from recurring templates can be marked paid, adjusted for the
  month, or dismissed, with month navigation and a jump-to-this-month control.
- **External payees** — rent, house-maintenance fees and money sent to family
  members are **payments** to a payee named right on the transaction. Payees
  aren't tracked as entities: there's nothing to keep in sync, and the payment
  still leaves the account and reduces net worth.
- **Accounts (`/accounts`)** — add and delete bank accounts and
  credit cards; reorder
  them; see linked-action counts and jump to an account's activity. Deleting an
  account that's referenced by an action is blocked.
- **Debts** — track mortgage loans and other loans (with or without EMIs)
  with free-form notes; make part or full payments at any time, with dates,
  so historical net worth can be reconstructed. Outstanding balances reduce
  net worth. Credit cards are listed in the Debts section too. Repaying a
  debt is two manual steps — record the payment under Debts, and the funding
  transfer from Bank Account 2 under Cash Flow.
- **Undo** — every delete (action, account, template, dismissed payment) shows
  an undo toast for a few seconds; deleting accounts/templates also asks for
  confirmation first.
- **Contextual tips** — small dismissible nudges when something is empty.
- **Balances are never stored.** They're recomputed from your actions on every render, so they can never drift out of sync.
- **Persists across reloads** via a versioned `localStorage` key (`money-history.v1`).

## Tech Stack

- **React 19** + **Vite**
- **React Router v7** for page navigation
- **TypeScript**
- **PWA** — installable on iPhone and Android, works offline once loaded
- Currency/date formatting via `Intl.NumberFormat` (INR, `en-IN`)
- Testing: **Vitest** + **React Testing Library**

## Installing as an app (PWA)

The app is a progressive web app, so it can be installed on your phone and
opened like a native app — the UI adapts automatically (bottom tab bar and
bottom-sheet dialogs on narrow screens, full navigation on the web):

- **iPhone (Safari):** open the app, tap **Share → Add to Home Screen**.
- **Android (Chrome):** open the app, tap **menu → Install app** (or the
  install prompt in the address bar).

A service worker (`public/sw.js`, registered in production builds only)
caches the app shell, so the installed app keeps opening **offline** — all
your data already lives in `localStorage`. Icons are generated from source
with `node scripts/generate-icons.mjs` (no image tools needed).

## Getting Started

### Prerequisites

- Node.js 18 or newer (developed against Node 24).

### Install

```bash
npm install
```

### Run the dev server

```bash
npm run dev
```

This starts the Vite dev server and prints a local URL (usually <http://localhost:5173>).
Open that URL in your browser.

### Build for production

```bash
npm run build     # typecheck + build the optimized bundle to dist/
npm run preview   # serve the built bundle locally to preview it
```

### Run the tests

```bash
npm test              # run all tests once
npm run test:watch    # run tests in watch mode
npm run typecheck     # type-check without emitting
npm run test:e2e      # Playwright E2E tests in a live browser
```

> Note: `npm run test:e2e` drives the **system-installed Google Chrome**
> (`channel: 'chrome'` in `playwright.config.ts`) because the bundled
> Playwright Chromium download can fail in restricted networks. Make sure
> Chrome is installed and `npm install` has run; the Vite dev server is
> started automatically.

### Git hooks

A pre-commit hook (`githooks/pre-commit`) blocks any commit unless typecheck,
unit/integration tests and e2e tests all pass. Git hooks are not cloned, so
register them once per checkout:

```bash
npm run hooks:install   # git config core.hooksPath githooks
```

Bypass in an emergency with `git commit --no-verify`.

## How to Use It

1. **Add your first account.** Go to **Accounts** (or click **Add Account**
   on Home). Enter a name (e.g. "HDFC Savings"), the bank, the currency, and an
   opening balance (the money the account starts with — this makes your net worth
   meaningful from the start).

2. **Record a salary.** Go to **Cash Flow** → **Add Action**. Choose **Salary
   (income)**, set the amount, date, and the destination account, and add any
   notes. This money increases that account's balance.

3. **Move money between accounts.** On the same form, choose **Transfer**, then
   pick two **different** accounts as "From" and "To". This neither creates nor
   destroys money — it just moves it.

4. **Record a credit-card bill.** Add a **credit card** account, then on the
   Record Action form choose **Credit card bill** and enter the bill as a
   **negative** amount (e.g. `-2500`). The card's balance goes into debt and
   net worth drops. When you pay the bill, record a **transfer** from your bank
   account into the card for the full amount — that pays it off at once and
   clears the card's balance.

5. **Pay an external payee.** On the Record Action form choose **Pay external
   payee**, pick the bank account (or credit card) to pay from, and type the
   payee's name (e.g. "Landlord", "Society association", a family member).
   The amount leaves that account and net worth drops by it. For something that
   repeats (monthly rent), create a **recurring template** of the same kind and
   hit **Mark as paid** each month.

6. **Watch your net worth** update instantly on the Home page. Net worth is the sum
   of every account's current balance (card debt counts against it).

7. **Delete / manage** anything from the Accounts page. Actions can be deleted from
   the Cash Flow page.

### Validation rules

- Amount must be greater than zero — except credit-card bills, which must be a
  **negative** amount and must target a credit-card account.
- A payment to an external payee needs a **payee name** and a **source account**
  (bank account or credit card), a positive amount, and no destination account.
  Paying from a credit card *adds to that card's debt* — use a transfer to pay a
  card bill off.
- A transfer requires two **different** accounts.
- At least one account must exist before you can record an action (the page will
  prompt you to add one first).
- Deleting an account that's linked to a recorded action is blocked.

## Data & Storage

- All data lives in `localStorage` under the key `money-history.v1`.
- Import is **not supported** — the JSON export is a copy-keeping convenience;
  data is re-entered manually for now.
- There's no login or account. This is your single, personal tool on this browser.
- To start fresh, clear the `money-history.v1` key (or clear site data for this
  origin in browser DevTools).

## Project Layout

Modularised by section: each section owns its types, pure logic, UI and
 tests; changing one section should never require reading another.

```
src/
  main.tsx          # React entrypoint (sets up Router + styles)
  App.tsx           # Route definitions (Home / Cash Flow / Accounts / Investments & Debts)
  config.ts         # App-level config (CURRENCY, lock-in years, gold rates, currencies)
  shared/           # Common code: dates, ids, ValidationError, formatting, labels
  ui/               # Generic UI: Layout, Modal, Tip, UndoToast
  core/             # Store composition: types (Store/StoreApi), storage,
                    # netWorth, link checks, useStore (wires sections to React)
  sections/
    accounts/       # Accounts: types, logic (balances), page, form
    cash-flow/      # Actions (salary/transfer/bill/payment): types, logic, page, forms
    templates/      # Recurring templates + pending repeats: types, logic, UI
    debts/          # Debts (loans) + credit cards listing: types, logic, section UI
    dashboard/      # Home page + NetWorth widget
    investments/    # Investment union + valuation; per-kind folders:
      fixed-deposit/  recurring-deposit/  bonds/  securities/  gold/
      lock-in/  retirement/  real-estate/  foreign/
  tests/            # Cross-section behaviour tests (undo, credit cards, …)
```

Each investment kind folder holds `types.ts`, `logic.ts`, its form fields,
its list item and its tests. Store methods are grouped per section as
`<Section>Api` interfaces, composed into `StoreApi` in `core/types.ts`.

## Design Notes

- **Balances are derived, not stored.** Each account's balance is
  `openingBalance + Σ(incoming) − Σ(outgoing)` computed from the actions array on
  every render.
- Amounts are stored as numbers and formatted for display. Later steps may move to
  integer paise/cents to avoid floating-point drift.
- **Security transactions are not cash-flow actions.** Buying stocks or mutual
  funds (and redeeming them) affects account balances and net worth, but is
  deliberately kept out of the monthly spend/income summaries — portfolio moves
  are not income or expenses.
- Future steps will add recurring/automated actions (salary schedule, SIPs,
  donations) and additional asset classes.
