# Project: Money History

Personal finance tracking application for tracking my own finances. Built in small steps.

## Cash Flow Model

Money moves through a set of accounts. The flow is:

- Salary comes into **Bank Account 1**
- Transfer money to **Bank Account 2** from **Account 1** for all transactions
- Pay credit card bills from **Bank Account 2**
- Create fixed deposits for emergency fund from **Bank Account 2**
- Pay mutual fund SIPs from **Bank Account 2**
- Add money to **stock broker account** for direct stock investments
- Send money to **wife** for expenses from **Bank Account 2**
- Send money to **parents** for expenses from **Bank Account 2**
- Repay loan EMIs from **Bank Account 2** (loan-repayment templates record
  the debt payment and the funding transfer together)
- Donate from **Bank Account 1**
- Transfer to **PPF account** for investment from **Bank Account 1**
- Pay rent from **Bank Account 2**
- Pay house maintenance fee from **Bank Account 2**
- Repay debts (mortgage loans, other loans) from **Bank Account 2**

## Accounts

- An account's balance is **derived** (opening balance + actions −
  investments funded from it), never stored. It can be **corrected at any
  time** from the Accounts page's "Correct balance" link: the modal shows
  the current derived balance, takes the corrected figure (prefilled) and an
  optional reason, and refuses a zero adjustment. Saving records a
  **balance correction** entry on the account (old balance, new balance,
  reason, dated the day it is made) — never a silent overwrite; the opening
  balance is never rewritten. Corrections feed the derived balance (and
  hence net worth and as-of views) by their delta, dated on or before a
  cutoff for historical views; earlier views are unchanged by a correction.
  The modal lists the account's correction history; a correction is undone
  for 10 seconds through the notification toast like any other save (no
  dedicated undo record). Records saved before corrections existed stay
  valid (the field is optional and normalized at load).
- The Add Account form's field labels and placeholders vary with the
  account kind (savings / credit card / stock broker) via
  `src/sections/accounts/formLabels.ts`; the savings copy is the original.
- When the app has at least one credit-card account **or** one tracked debt,
  the Accounts page's hint points at the Debts section with a "View the
  Debts section" link (`hasDebtAccounts` in the accounts logic).

## Debts

- Debts (mortgage loans, other loans and general "Others" debts) are tracked in
  their own section; their outstanding balance reduces net worth. Each debt
  may carry optional reference details: loan provider, loan account number,
  tenure and loan completion date — recorded and displayed only.
- A debt is editable from its card in the Debts section (name, category,
  amount, dates, EMI and the reference details); the id, currency and
  payment history never change, edits that would strand a recorded payment
  or drop the amount below what was repaid are refused. Like other edits,
  a debt edit can be undone for 10 seconds through the notification toast
  (no dedicated undo record).
- Credit cards are **accounts**, not debts: they are listed in the Debts
  section but keep their account properties (bills, payoffs via transfers).
  The same card is never modelled as both. The Accounts page and the add
  form both say so, because the add-card option lives on Accounts.
- Repaying a debt is **two manual steps** for one real-world event: record
  the payment under Debts (part or full), and record the funding transfer
  from **Bank Account 2** under Cash Flow. There is no automatic cross-check
  yet, so both steps must be done. A **loan-repayment template** is the
  exception: marking its pending repeat as paid records the debt payment and
  the funding transfer together (deleting the action removes the payment
  too, and undo restores both). A debt referenced by a loan-repayment
  template or a recorded action cannot be deleted — remove those first.
- Notes on a debt carry details like account numbers, mortgage details and
  location.

## Actions

- **mark salary received** — the main automated recurring action
- Every other action is **manual**, except:
  - **Donation** (automated)
  - **SIP deductions** (automated)
- A **SIP** (`sip` action) deducts money from a bank account into a named
  mutual-fund holding (`investmentId`). The units bought are unknown until the
  NAV is: each SIP shows as a to-do (Dashboard and Investments pages) until
  the user enters the NAV, which records a buy of units = amount ÷ NAV with no
  funding account — the SIP action already moved the money, so there is no
  double count. Net worth dips by the SIP amount until then. A mutual fund a
  SIP invests in cannot be deleted, and a SIP whose purchase is recorded is
  locked on amount and fund (delete the purchase first to change either);
  deleting a recorded SIP removes its purchase too, and undo restores both.
- A **donation** (`donation` action) pays an external cause (named in the
  payee field), like a payment, and reduces the paying account's balance.
- A **loan repayment** (`loanRepayment` action) is produced by templates
  only: it repays a tracked debt (named by `debtId`) from a bank account and
  records the matching debt payment in one step. Every delete operation in
  the app asks for a confirmation dialog first.
- **Automatic templates**: SIP and donation templates record themselves when
  their scheduled day of the current month arrives (swept when the store
  loads — months not opened are not chased, and a template whose fund is gone
  never fires); they never appear in the pending
  list. All other templates still wait for **Mark as paid**.
- Sometimes reinvest amount from **Fixed deposits** or **Mutual funds** into **stocks**, **bonds**, or **mutual funds**.

## Investments

- **PPF** and **SSY** are tracked as their own investment types, like FDs:
  funded from a bank account and valued at the deposited principal. Their
  lock-in is fixed by the scheme (15 years for PPF, 21 for SSY — see
  `LOCK_IN_YEARS` in `src/config.ts`), so the maturity date is derived from
  the start date, never entered. The interest rate is mandatory for FDs, RDs,
  PPF, SSY, EPF and NPS (name, amount, funding account and dates were always
  required too); a fixed deposit is editable from its holding card. An
  older deposit saved without a rate asks for one when it is next edited.
- **EPF** and **NPS** are retirement schemes tracked like PPF and SSY — funded
  from a bank account and valued at the deposited principal — but with **no
  derived maturity date**: EPF has no fixed statutory term, and NPS locks in
  until age 60, which is not tracked.
- A **recurring deposit (RD)** is like an FD whose principal is paid in
  monthly instalments over a term: same funding, interest and maturity
  properties, with the maturity date derived from the start date plus the
  term in months. Its value is the sum of the deposits recorded so far — each
  monthly deposit is recorded explicitly (it draws from the funding account),
  so the value never grows on schedule assumptions. Each deposit's date must
  fall within the RD's term window, and at most `termMonths` deposits can be
  recorded. Undoing a deleted deposit is checked against the *current* term
  window too — an edit since the delete can refuse the undo, which keeps its
  undo record. Likewise, undoing a deleted loan repayment re-checks its debt
  payment against the (possibly edited) debt's amount and start date.
- Bonds are held at **face value** (units × face value per unit). Buying a
  bond below (or above) face value therefore moves net worth instantly by
  the discount (or premium) — amortization and cost-basis tracking are not
  modelled. At maturity, record the redemption explicitly; cost basis is a
  planned follow-up.
- Bonds are always funded from, and pay coupons/redeems into, a tracked
  bank account (like FDs) — there are no off-books cash entries.
- Physical gold is a holding of items (coins / jewellery), each with a weight
  in grams and a purity in karats. Value is weight × the rate constant for
  the karat (`GOLD_RATES_PER_GRAM` in `src/config.ts` — update by hand when
  rates move). The item form requires weight, karat and gold colour;
  item identity (name), stock broker / dealer, storage, photo links,
  purchase date/price and notes are optional reference details that never
  affect the value (records saved before these fields existed stay valid;
  an older item saved without a colour is asked for one when it is next
  edited, like the FD interest rate).
  Selling an item pays its proceeds into a tracked bank account and stops it
  counting towards net worth.
- RSUs and foreign investments in stocks/ETFs are holdings whose value is
  entered manually and stored in the holding's own currency (USD, GBP, EUR,
  AED, JPY, … — see `SUPPORTED_CURRENCIES` in `src/config.ts`). There is no
  funding account and no transaction history; the value only changes through
  an explicit edit, and amounts are **not** converted to INR anywhere yet.
- Every investment record is editable and deletable. Balances and past-dated
  views are derived on render, so editing a funded record's funding account,
  principal or dates retroactively re-derives what history shows. Edits and
  adds are undoable for 10 seconds through the notification toast (see
  Notifications & Undo); deletes keep their dedicated undo record.
- Real-estate properties are investments whose net-worth value is their
  **buying value** only. The value never grows on assumptions without a
  transaction; it changes only when the user edits it explicitly. A purchase
  may optionally draw from a bank account; a property with no tracked funding
  (e.g. owned before tracking started) records the purchase with no
  transaction. Rent income is not tracked yet — the "gives rent" flag is
  informational.

- The **Add Investment** button on the Investments page first asks for the
  **asset class** — fixed income, gold, real estate or equity — and then
  shows the form for the chosen kind (fixed income: FD, RD, bond, PPF, SSY,
  EPF, NPS; equity: stocks, mutual funds, RSUs, foreign investments). The
  per-kind field modules still live in each kind's folder.

## Notifications & Undo

- Every completed operation (add, record or save) shows a small toast with a
  **10-second undo window** drawn as a shrinking bar. Several notices can be
  on screen at once, each keeping its own pinned undo snapshot for its full
  window — a newer notice never replaces an earlier operation's undo.
  Undo rolls the store back to the snapshot pinned when the notice was
  shown; for adds it also reactivates the originating route and reopens the
  form with the submitted draft restored (the store holds the draft, so it
  survives route changes), so a corrected submission is one click away.
  Delete operations keep their dedicated undo record (with its
  cross-checks); a delete toast and notice toasts can be on screen at the
  same time — and when a notice undo rolls back a delete made inside its
  window, the now-stale delete-undo record is dropped so the record can
  never be restored twice (a delete made before the notice is independent
  and kept). The undo is a plain snapshot restore, so it also reverts
  anything else committed inside the window — acceptable for a single-user
  tool.

## History

- Historical data is **derived on render** from the existing records (net
  worth, totals) — there is no manual snapshot feature. Manually valued
  holdings (real estate, RSUs, foreign investments) only carry their current
  value, so past-date reconstruction is limited; a graph view may be built
  later.

## Backup

- The Dashboard has an **Export JSON** option that downloads all entered data
  as a JSON file (`src/core/backup.ts`) so it is not lost outside the app.
  Import is deliberately not supported — data is entered manually for now.
  The old manual snapshot feature was removed (issue #42).

## Reports

- The **Reports** page (`/reports`) shows India-financial-year (April →
  March) views of cash flow, investment outflows and month-end net worth.
  Everything is **derived on render** from the existing records — no report
  state is persisted. The FY boundaries live in `src/shared/dates.ts`
  (`financialYearOf`, `financialYearMonths`, `endOfMonthISO`); the page is
  read-only. Outflow buckets mirror how money is recorded: a credit-bill
  month shows the billed amount under *credit bills* and its payoff under
  *transfers* (payoffs are transfers), and internal account transfers count
  under *transfers* too. Loan repayments count under *payments*.

## Project Structure

The app is modularised by section under `src/sections/<name>/`. Each
section owns its `types.ts` (data types + its `<Section>Api` store
interface), `logic.ts` (pure logic + validation), its UI components and
its tests. Investment kinds live under
`src/sections/investments/<kind>/`. Common code is in `src/shared/`
(dates, ids, errors, formatting, labels) and `src/ui/` (Layout, Modal,
Tip, UndoToast); `src/core/` composes the sections (Store/StoreApi
types, localStorage, net worth, `useStore`). Cross-section behaviour
tests live in `src/tests/`. When changing a section, you should only
need that section's folder plus `shared/` and `core/types.ts`.

## PWA & Mobile

The app is installable as a PWA (iPhone "Add to Home Screen" / Android
"Install app") and its UI adapts to narrow screens from the same markup:

- `public/manifest.webmanifest` + `public/icons/*.png` make the app
  installable; the icons are generated from source by
  `node scripts/generate-icons.mjs` (dependency-free — regenerate after any
  design change, never hand-edit the PNGs).
- `public/sw.js` caches only the app shell (all data is localStorage), so
  the installed app opens offline. It is registered in `src/main.tsx`
  **only in production builds** (`import.meta.env.PROD`) — e2e runs against
  the dev server and must never see a service worker.
- Narrow screens (≤720px) turn the header nav into a fixed bottom tab bar
  with short labels (`nav-label-short`; every `NavLink` keeps an
  `aria-label` with the full label so tests and screen readers are stable),
  and ≤560px renders modals as bottom sheets. New page CSS should stay
  inside these breakpoints so the desktop layout never changes.

## Git Hooks

- A pre-commit hook (`githooks/pre-commit`) blocks commits unless typecheck,
  unit/integration tests and e2e tests all pass. For e2e it uses a
  hook-specific Playwright config (`playwright.hook.config.ts`) that starts a
  dedicated dev server on its own port and never reuses an existing process;
  `playwright.config.ts` stays for explicit `npm run test:e2e` runs. Register
  it per checkout with
  `npm run hooks:install` (`git config core.hooksPath githooks`); bypass with
  `git commit --no-verify`.

## Tools

- The **Tools** section (`/tools`) is a landing page for standalone tools
  that are deliberately **not connected** to the app's other records: it
  shows the advance-tax instalment due dates and links to the tax portal.
- The **Advance Tax Calculator** (`/tools/advance-tax`, issue #55) takes
  hand-entered inputs — a slab rate (0–30% in 5% steps), bank interest,
  dividends, equity short-term (20%) and long-term (12.5% over the
  ₹1,25,000 exemption) gains, gold-ETF short-term (slab) and long-term
  (12.5% with no exemption — the exemption is equity-only) gains,
  debt-fund gains (slab), and the
  advance tax already paid — each addable as multiple named entries.
  The results breakdown updates live and the whole input set is saved in
  the store (`tools.advanceTaxCalc`) and reopened on the next visit. It is
  a simplified estimate: no cess, surcharge or full slabs computation.
  The calculator is deliberately disconnected from the Tax section too —
  it does not seed its slab rate from the saved tax settings. **Clear
  inputs** resets the whole saved set behind a confirmation dialog (the
  save toast's undo window also restores it — the reopen request carries
  the pre-clear form and slab rate, so undo refills the controls —
  including any unsaved edits — and the estimate too); removing an individual
  form row needs no confirmation because form rows are drafts, not
  records. A financial-year dimension for the saved set is a possible
  follow-up.
- The **Goal calculator** (`/tools/goals`, issue #57) is a standalone
  goal-based investing planner: any number of goals, each with a name,
  a theme colour from a fixed palette, an **optional** current-phase
  risk level (low / medium / high) and the inputs the plan is computed
  from — target amount and date, current savings, expected annual
  return and inflation. Popular goals (Retirement, Child education,
  Wedding, House purchase, Vacation) are quick-start templates that
  **pre-fill the whole form** so the user only edits the numbers; the
  **Plain goal** template is the only one that starts blank. The page
  lists all goals; choosing one opens its detailed plan — a
  year-by-year table (invested so far, projected value, monthly
  investment, gap to target) or the enlarged projection graph (SVG,
  per-year value labels, invested line and target line), switched
  between with the view toggle. The plan — inflation-adjusted target,
  the savings' future value, the shortfall and the monthly investment
  that closes it — is **derived on render** and never persisted, and it
  tracks the calendar date while the page is mounted. A goal whose date
  has passed is reached; one less than a calendar month from its date
  must fund its whole shortfall immediately. Target dates are bounded
  at 50 years ahead so the computation can never produce a NaN. Goals
  save in the store (`tools.goals`), edit in place, and delete behind
  a confirmation dialog with the dedicated undo record; an add's undo
  reopens the form with the submitted draft. Like the other tools it is
  disconnected from the app's investments and accounts entirely.

## Diary

- The **Diary** page (`/diary`, issue #59) notes down the financial information the app's records do
  not model — bank account details, life and health insurance policies, demat account identifiers,
  real estate papers, gold jewellery info and papers, online subscriptions, home appliance AMCs —
  grouped under **template categories**: eight fixed templates plus an **Others** catch-all. Items
  are stored in the store like every other record; every item is editable and deletable (deletes
  confirm first and keep their dedicated undo record; an add's undo reopens the form with the
  submitted draft). Adding asks for the category first and the form then comes pre-filled with the
  fields usually gathered for it; any category also accepts custom fields, and an edit can move an
  item between categories (entered values carry over as custom fields).
- **Reminders**: an item may carry one optional reminder — a renewal, a maturity or any custom
  action — with a due date, an optional HH:MM time and a label. A reminder nearing its date
  (within 45 days ahead, and up to 7 days overdue) heads up the Dashboard's "Heads up" widget, and
  the app fires a **browser notification** on its date and time while it is open — each reminder
  occurrence fires at most once per date (marked in the store, so a reload never re-fires it).
  The diary stores information and never computes with it: there are no derived values or
  aggregates, and nothing in the diary feeds net worth.

## Taxes

- The **Tax** page reports capital gains and tax per financial year
  (April–March), broken down by section: **Stocks** (domestic, foreign
  stocks and intraday), **Mutual funds** by category (equity / debt / gold)
  and **Gold (physical)** — each split into short-term (STCG) and
  long-term (LTCG). Gains come from recorded transactions (security
  redeems at average cost, with the short/long-term holding period matched
  FIFO against the buy lots; gold sales with a known purchase price) plus
  the manual gain entries below. Bonds are excluded — their cost basis is
  not modelled yet.
- Holding-period cut-offs: 12 months for stocks and equity funds, 36
  months for debt and gold funds and physical gold; a gain realised on or
  before the cut-off date is short term. Records saved before the fund
  category existed are treated as equity funds.
- **Losses are never taxed** and are set off within the year: a
  short-term loss reduces both short- and long-term gains, a long-term
  loss only long-term gains. Losses are not carried across years.
- Manual gain entries (the "Foreign stocks, intraday & other interest /
  gains" widget) cover gains the app cannot derive: **foreign stocks**
  (₹ amounts only — no conversion yet; under 2 years is short term at the
  slab rate, 2 years or more is long term at a flat 20%), **intraday**
  gains (slab rate) and **other interest/gains** (any number of entries,
  each with its own label and user-entered tax %). Entries may be negative
  (a loss). Set-off and clamping happen per group: the foreign-long-term
  group and the intraday group are each summed and clamped at zero before
  their rate is applied, and every "other" entry is clamped individually
  (each carries its own rate, so a loss on one never reduces another's
  base). Intraday gains are taxed at the slab rate but form their own
  group — a net intraday loss does not set off against the slab-taxed
  capital gains (speculative business income, not capital gains).
- Income tax on salary is **assumed already paid**; only the gains are
  taxed, at the user's chosen regime and current slab rate as a simple
  marginal estimate (foreign long-term gains at 20%, other entries at
  their own rates).
- Advance tax paid per financial year can be recorded and is deducted from
  the tax on gains; a negative balance means overpaid. Manual gain entries
  are added and deleted like advance-tax payments (delete confirms first;
  deletes keep their undo record).
- Mutual funds carry a **fund category** (equity / debt / gold), chosen in
  the add-investment form and shown on the holding card; it decides where
  the fund's gains are reported on the Tax page and how they are
  classified — equity funds use the 12-month short-term cut-off, debt and
  gold funds the 36-month one.

## Form Validation

- Every form's primary button is gated off until the form is valid, and a
  disabled button alone reads as broken. A gated button is therefore paired
  with a **"Still needed" hint** (`src/ui/FormIncomplete.tsx`) rendered just
  above the actions: a live list of exactly which fields are missing or wrong
  (e.g. a credit-card bill needs a negative amount). The reasons list is the
  single source of truth — the button's `disabled` state is derived from it.
  Disabled buttons are also styled distinctly (`opacity`, `not-allowed`
  cursor) in `src/styles.css`.

## Working Notes

- This is a personal, single-user tool. Keep it simple.
- Prefer small, incremental steps over large features.
