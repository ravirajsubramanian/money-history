# UI-Based Testing Steps

Manual-style, browser-driven test steps covering every user-facing feature of
the Money History app. Each test starts from a **fresh browser context** (a
new incognito window or a clean Playwright context) so the app begins with an
empty `localStorage`.

**Setup**: run `npm run dev` and open the printed URL (default
`http://localhost:5173`). All routes use hash URLs (e.g. `/#/cash-flow`).
Amounts are INR unless stated otherwise.

---

## 1. Navigation & Shell

### 1.1 Nav bar renders and routes work
1. Open the app root.
2. **Expected**: the nav bar shows Dashboard, Cash Flow, Accounts,
   Investments, Reports, Tax, Tools, Diary links with icons.
3. Click each nav link.
   - **Expected**: each navigates to `/`, `/cash-flow`, `/accounts`,
     `/investments`, `/reports`, `/tax`, `/tools`, `/diary` respectively,
     and the page heading matches.
4. Navigate to a nonsense route (e.g. `/#/nowhere`).
   - **Expected**: the fallback renders the Dashboard (no crash, no blank page).

## 2. Accounts (`/accounts`)

### 2.1 Add a bank account
1. On `/accounts`, click **+ Add Account**.
2. In the dialog, choose **Bank account**, fill: name `Salary Bank`,
   bank `HDFC`, opening balance `100000`, click **Add account**.
   - **Expected**: dialog closes, a toast appears, the account appears in
     `ul.account-list` with balance ₹1,00,000.

### 2.2 Add a credit card
1. Repeat 2.1 with kind **Credit card**, name `HDFC Card`.
   - **Expected**: the card is saved but does **not** appear in the accounts
     list (credit cards live in the Debts section); the page says so.

### 2.3 Add a stock broker account
1. Repeat with **Stock broker** kind if offered, name `Broker`.
   - **Expected**: saved and listed.

### 2.4 Validation ("Still needed" hint)
1. Open **Add Account**, pick a kind, leave the name empty.
   - **Expected**: the **Add account** button is disabled *and* a "Still
     needed" hint lists the missing field(s) (e.g. account name).
2. Type a name; observe the hint update.
   - **Expected**: hint shrinks; with everything valid the button enables.

### 2.5 Reorder accounts
1. With ≥2 bank accounts, use the move-up / move-down controls.
   - **Expected**: order changes and persists after a page reload.

### 2.6 Delete an account
1. Delete an unused account.
   - **Expected**: a confirmation dialog appears first; confirming removes
     it and shows an undo toast.
2. Delete an account that is referenced by an action.
   - **Expected**: the delete is blocked with an explanatory message.

### 2.7 Correct a balance
1. On an account's card, click **Correct balance**.
   - **Expected**: the dialog shows the current derived balance, a
     **Correct balance** field prefilled with it, and an optional reason.
     With the figure unchanged the **Correct balance** button is disabled
     and the hint says the balance already matches.
2. Enter a different figure (e.g. `100500` for a `100000` account) and a
   reason `Untracked interest credit`, then click **Correct balance**.
   - **Expected**: the dialog closes, a "Balance corrected" toast appears,
     the card shows the new balance and a "1 balance correction" line.
3. Reload the page (the persistence check).
   - **Expected**: the corrected balance survives the reload; the toast
     does not — the undo window is session-only.
4. Reopen **Correct balance**.
   - **Expected**: the correction history lists the entry (date,
     old → new, reason).
5. Correct the balance again (a separate correction, e.g. `100600`), and
   click **Undo** on its toast within 10 seconds — before any reload.
   - **Expected**: the balance and the history line revert to the step 2
     figures.

### 2.8 Category-aware labels and the debts link
1. Open **Add Account** and switch between the kinds.
   - **Expected**: the name/bank labels and placeholders change with the
     kind (savings: `Account name`/`Bank`; credit card: `Card name`/`Issuer`;
     broker: `Broker name`/`Broker`); entered values survive the switch;
     the "Still needed" hint names the field as the kind labels it.
2. With a credit card or a tracked debt present, look at the hint under the
   page head on `/accounts`.
   - **Expected**: it ends with a **View the Debts section** link that
     routes to `/investments`; with neither present the link is absent and
     the original sentence is unchanged.

## 3. Cash Flow (`/cash-flow`)

### 3.1 Record salary income
1. Click **+ Record Action** → type **Income (salary)**.
2. Amount `50000`, From (external source) `Acme Corp`, Deposit into
   `Salary Bank`; click **Record**.
   - **Expected**: dialog closes; history shows the salary entry;
     `Salary Bank` balance rises by 50,000; a toast appears.

### 3.2 Record a transfer
1. Record Action → **Transfer**, amount `10000`, From `Salary Bank`,
   To `Second Bank` (add that account first if needed).
   - **Expected**: history shows "Transfer from Salary Bank to Second
     Bank"; balances move accordingly; net worth is unchanged.

### 3.3 Pay an external payee
1. Record Action → **Pay external payee**, amount `15000`, Paid from
   `Second Bank`, Payee `Landlord`.
   - **Expected**: history shows "Paid Landlord"; account balance drops;
     net worth drops by the amount.

### 3.4 Record a credit-card bill
1. Record Action → **Credit card bill**, card `HDFC Card`.
2. Enter a **positive** amount first.
   - **Expected**: form refuses — a bill needs a negative amount; the
     "Still needed" hint says so and the Record button stays disabled.
3. Enter `-8000`.
   - **Expected**: the bill records; the card shows a billed amount.

### 3.5 Pay off a credit card (transfer)
1. Record a **Transfer** from `Second Bank` to `HDFC Card` of `8000`.
   - **Expected**: the payoff appears as a transfer; the card balance goes
     to zero.

### 3.6 Record a donation
1. Record Action → **Donation**, amount `500`, payee/cause `Trust`, from
   `Salary Bank`.
   - **Expected**: the donation is recorded and the paying account's balance
     drops.

### 3.7 Record a SIP
1. Add a mutual fund holding first (Investments → Add Investment → Equity →
   Mutual funds, name `Nifty Index`).
2. Record Action → **SIP**, amount `5000`, Paid from `Second Bank`,
   Mutual fund `Nifty Index`.
   - **Expected**: the SIP is recorded as a **to-do** (units unknown), the
     account is debited, net worth dips by the amount until the NAV is
     entered; the SIP appears on the Dashboard and Investments pages as
     awaiting purchase.

### 3.8 Filter, search and month navigation
1. Use **Filter by type**, **Search actions** and the account filter.
   - **Expected**: the history list narrows live; "Clear account filter"
     resets it.
2. Use **Previous month / Next month / Jump to month**; navigate to this
   month.
   - **Expected**: history groups by month with subtotals (Income, Net
     Movement, Outflows / Transfers); month navigation works and the
     jump-to-this-month control returns to the current month.

### 3.9 Edit an action
1. Open the edit control on a recorded action; change the amount and notes.
   - **Expected**: the edit saves, balances re-derive, and a toast with a
     10-second undo window appears; undo restores the original.

### 3.10 Delete an action
1. Delete an action.
   - **Expected**: the item disappears, an undo toast is shown; deleting
     via the confirmation path confirms first. Undo within the window
     restores the action.

## 4. Recurring templates (Cash Flow page)

### 4.1 Create templates
1. In **Recurring templates**, create one of each kind: salary, transfer,
   payment, credit bill, SIP, donation, loan repayment (needs a debt), rent
   / generic manual template as offered.
   - **Expected**: each appears in the recurring templates list with its
     schedule day.

### 4.2 Automatic templates self-record
1. Create a **SIP** or **donation** template whose scheduled day of the
   current month is **today or earlier** and save.
   - **Expected**: on store load the template records itself (swept at
     load), never appears in the pending list, and the money moves.
2. Reload the page.
   - **Expected**: it does not record twice for the same month.

### 4.3 Mark manual repeats paid
1. With a manual template due this month, open its **Pending** repeat and
   click **Mark as paid**.
   - **Expected**: the action records, the repeat leaves the pending list;
     deleting the recorded action removes the payment for a loan-repayment
     template (undo restores both).

### 4.4 Adjust / dismiss a pending repeat
1. On a pending repeat, adjust the amount for this month.
   - **Expected**: the pending entry reflects the adjusted amount.
2. Dismiss a pending repeat.
   - **Expected**: it disappears from Pending; the dismissal is undoable
     (undo toast / restore path).

### 4.5 Edit and delete templates
1. Edit a template's amount/day; delete one.
   - **Expected**: delete asks for confirmation and is undoable; edits save
     with an undo toast.

## 5. Debts (`/investments` → Debts section)

### 5.1 Add a debt
1. Click **+ Add Debt**; fill name `Home Loan`, category
   `Mortgage loan`, original amount `3000000`, EMI `25000`, provider
   `SBI`, start date; add loan account number, tenure, completion date if
   offered; save.
   - **Expected**: the debt appears in the Debts section; its balance
     reduces net worth.

### 5.2 Record a debt payment
1. Open the debt's **Record payment** flow; pay `5000` dated today with a
   note.
   - **Expected**: the outstanding balance drops by 5,000; history/payment
     list shows the payment.

### 5.3 Edit a debt
1. Edit the debt (name, EMI, reference details).
   - **Expected**: saves with an undo toast; edits that would strand a
     recorded payment or drop the amount below what was repaid are
     refused with a message.

### 5.4 Delete a debt
1. Delete an unpaid, unreferenced debt → confirm.
   - **Expected**: confirmation dialog, removal, undo record kept.
2. Delete a debt referenced by a loan-repayment template or a recorded
   action.
   - **Expected**: refused — remove those first.

### 5.5 Credit cards are listed here
1. Observe the Debts section with a credit card added.
   - **Expected**: the card is listed but keeps account properties (bills,
     payoff via transfers); it is not modelled as a debt.

### 5.6 Loan-repayment template records both steps
1. With a debt, create a loan-repayment template, mark its pending repeat
   paid.
   - **Expected**: the debt payment and the funding transfer from Bank
     Account 2 are recorded together; deleting the action removes the
     payment too; undo restores both.

## 6. Investments (`/investments`)

### 6.1 Asset-class chooser
1. Click **+ Add Investment**.
   - **Expected**: a chooser appears first: **Fixed income**, **Gold**,
     **Real estate**, **Equity**, each with a short description.

### 6.2 Fixed income kinds
For each of **FD, RD, Bond, PPF, SSY, EPF, NPS**:
1. Add Investment → Fixed income → pick the kind.
2. Fill the required fields (name, amount, funding account, dates; interest
   rate % for FD/RD/PPF/SSY/EPF/NPS) and save.
   - **Expected**: the holding appears valued at its deposited principal;
     the funding account balance drops.
3. Kind-specific checks:
   - **FD**: maturity date entered; editable from its card.
   - **RD**: maturity derived from start date + term months; **Record
     deposit** adds monthly deposits (within the term window, at most
     `termMonths`); value is the sum of deposits.
   - **PPF/SSY**: maturity is derived (start + 15 / 21 years) and **not**
     editable.
   - **EPF/NPS**: **no** maturity date shown.
   - **Bond**: units × face value; buy price below face value moves net
     worth instantly by the discount; coupon record and redemption record
     both funded into / paid out of a tracked bank account.
4. Try saving a kind that requires a rate with an empty rate field.
   - **Expected**: the button is disabled and the "Still needed" hint names
     the missing rate.
5. Edit an older deposit saved without a rate (pre-seeded store) when the
   form opens.
   - **Expected**: it asks for the rate.

### 6.3 Equity kinds
For each of **Stocks, Mutual funds, RSUs, Foreign investments**:
1. Add Investment → Equity → pick the kind; fill minimal fields; save.
   - **Expected**: the holding appears; mutual funds carry a **fund
     category** (equity / debt / gold) chosen in the form and shown on the
     card.
2. **Stocks/mutual funds**: record a buy transaction (date, units, price,
   optional funding account) and a redeem (redeems at average cost, matched
   FIFO vs buy lots).
3. **RSU / foreign**: enter a value and currency (USD/GBP/EUR/AED/JPY…);
   no funding account; value changes only via explicit edit.
4. Record a SIP NAV for a pending SIP (see 3.7): enter the NAV.
   - **Expected**: a buy of units = amount ÷ NAV is recorded with no
     funding account (no double count); net worth recovers; the SIP
     purchase is locked on amount/fund; a mutual fund a SIP invests in
     cannot be deleted; deleting a recorded SIP removes its purchase and
     undo restores both.

### 6.4 Gold
1. Add Investment → Gold; add an item: weight `10`, karat `22`, colour
   required; optional identity fields (name, dealer, storage, photos,
   purchase date/price, notes).
   - **Expected**: value = weight × rate for the karat
     (`GOLD_RATES_PER_GRAM`); item saves.
2. Sell the item into a bank account.
   - **Expected**: proceeds land in the account; the item stops counting
     towards net worth.
3. Open an older item saved without a colour when editing.
   - **Expected**: it asks for one.

### 6.5 Real estate
1. Add Investment → Real estate: name, purchase price, purchase date,
   optional funding account, location, notes, "gives rent" flag.
   - **Expected**: value = buying value only; with a funding account the
     account balance drops; without one, no transaction is recorded.
2. Update the current value explicitly.
   - **Expected**: net worth changes only by that explicit edit; value never
     grows on assumptions.

### 6.6 Edit, undo and delete any investment
1. Edit a funded holding's funding account / principal / dates.
   - **Expected**: history re-derives; toast with 10-second undo restores.
2. Delete an investment.
   - **Expected**: confirmation first, dedicated undo record; undo
     restores.

## 7. Dashboard (`/`)

### 7.1 Net worth & summary
1. With data entered, open `/`.
   - **Expected**: total net worth with month-over-month change, a
     this-month activity strip (income, moved between accounts, paid to
     external payees, card billed, donated, SIP invested), and every
     account with its current balance plus a total.

### 7.2 Heads up
1. Add a diary item with a reminder due within 45 days ahead.
   - **Expected**: the **Heads up** widget shows it.

### 7.3 Backup export
1. In the **Backup** widget click **Export JSON**.
   - **Expected**: a JSON file downloads containing all entered data; the
     widget states import is not supported.

### 7.4 Pending SIP to-do
1. With a SIP awaiting NAV, open `/`.
   - **Expected**: the SIP shows as a to-do awaiting the purchase entry.

## 8. Reports (`/reports`)

1. Open `/reports`.
   - **Expected**: India-FY (April→March) selector with previous/next FY
     buttons; read-only page.
2. Check **financial year totals**, **monthly outflows chart**, **net worth
   chart** and **monthly table**.
   - **Expected**: buckets mirror recording: credit-bill months show billed
     amounts under *credit bills* and payoffs under *transfers*; internal
     transfers count under *transfers*; loan repayments under *payments*;
     everything is derived on render (no persisted report state).

## 9. Tax (`/tax`)

### 9.1 Tax settings
1. Set **Tax regime** (old/new) and **Income tax slab rate**; save.
   - **Expected**: settings persist across reload; results update live.

### 9.2 Gains breakdown
1. With stock buys/redeems, fund SIPs (NAV entered), gold sales and manual
   gain entries, check the per-section breakdown (Stocks, Mutual funds by
   category, Gold physical), split STCG/LTCG.
   - **Expected**: cut-offs are 12 months (stocks, equity funds) and
     36 months (debt/gold funds, physical gold); bonds are excluded;
     records saved before the fund category existed are treated as equity.
2. Enter a loss scenario.
   - **Expected**: losses are never taxed and are set off within the year
     (ST loss reduces both; LT loss only LT; no cross-year carry).

### 9.3 Manual gain entries
1. In "Foreign stocks, intraday & other interest / gains", add: a foreign
   stock gain (under 2 years → slab; ≥2 years → flat 20%), an intraday
   gain (slab), and an "other" entry with a user-entered tax %.
   - **Expected**: per-group set-off and clamping (a loss on one "other"
     entry never reduces another's base); entries may be negative.
2. Delete a manual gain entry.
   - **Expected**: confirmation first; delete keeps an undo record.

### 9.4 Advance tax
1. Record advance tax paid per FY (including a negative balance for
   overpayment).
   - **Expected**: it is deducted from the tax on gains.

## 10. Tools (`/tools`)

### 10.1 Landing page
1. Open `/tools`.
   - **Expected**: links to the Advance Tax Calculator and the Goal
     calculator, plus **Advance Tax Due Dates** and the Tax portal link;
     the tools are disconnected from the app's records.

### 10.2 Advance Tax Calculator (`/tools/advance-tax`)
1. Open the calculator; set a slab rate (0–30% in 5% steps) and add
   multiple named entries for bank interest, dividends, equity STCG
   (20%), equity LTCG (12.5% over ₹1,25,000), gold-ETF ST (slab) and LT
   (12.5%, no exemption), debt-fund gains (slab), and advance tax paid.
   - **Expected**: the results breakdown updates live; the whole input set
     is saved in the store and reopened on the next visit.
2. Reload the page.
   - **Expected**: inputs are restored.
3. Click **Clear inputs**.
   - **Expected**: a confirmation dialog appears; clearing wipes the set;
     undo from the save toast refills the controls and the estimate.
4. Remove an individual form row.
   - **Expected**: no confirmation (rows are drafts, not records).

### 10.3 Goal calculator (`/tools/goals`)
1. Open the calculator; note the quick-start templates (Retirement, Child
   education, Wedding, House purchase, Vacation, Plain goal).
2. Pick **Retirement**.
   - **Expected**: the whole form is pre-filled; only numbers need editing.
3. Pick **Plain goal**.
   - **Expected**: the form starts blank.
4. Fill a goal (name, theme colour from the fixed palette, optional risk
   level, target amount/date, current savings, expected return,
   inflation); save.
   - **Expected**: the goal appears in the Goals list; choosing it opens
     the plan — year-by-year table or projection graph (SVG with per-year
     labels, invested line, target line), switched with the view toggle.
5. Create a goal whose date has passed, and one less than a calendar month
   out.
   - **Expected**: the first is reached; the second must fund its whole
     shortfall immediately. Target dates are bounded at 50 years ahead.
6. Edit a goal in place; delete a goal.
   - **Expected**: edit saves; delete confirms first with a dedicated undo
     record; an add's undo reopens the form with the submitted draft.
7. Check the plan updates as the calendar date moves while the page is
   mounted (plan is derived on render, never persisted).

## 11. Diary (`/diary`)

### 11.1 Add items per category
1. Click the add button; choose each of the 8 fixed template categories
   plus **Others**.
   - **Expected**: the form comes pre-filled with the usual fields for the
     category; any category accepts custom fields (**Add field**).
2. Save an item.
   - **Expected**: it is stored, editable and deletable.

### 11.2 Edit and move between categories
1. Edit an item and change its category.
   - **Expected**: entered values carry over as custom fields.

### 11.3 Reminders
1. Add an item with a reminder: due date, optional HH:MM time, label.
   - **Expected**: it appears in the item and heads up the Dashboard's
     "Heads up" widget within 45 days ahead / up to 7 days overdue.
2. With the app open, wait for a reminder's due date/time.
   - **Expected**: a browser notification fires at most once per date
     (marked in the store; a reload never re-fires it).

### 11.4 Delete
1. Delete an item.
   - **Expected**: confirmation dialog first; dedicated undo record; an
     add's undo reopens the form with the submitted draft.
2. Check the diary computes nothing.
   - **Expected**: no derived values or aggregates; nothing feeds net
     worth.

## 12. Undo & notifications (cross-cutting)

### 12.1 Undo window
1. Perform any add / record / save; observe the toast with a shrinking
   bar.
   - **Expected**: a 10-second undo window; clicking undo rolls the store
     back to the snapshot pinned when the toast was shown; for adds it also
     reactivates the originating route and reopens the form with the
     submitted draft restored.
2. Show two notices in quick succession.
   - **Expected**: both stay on screen, each with its own pinned snapshot;
     a newer notice never replaces an earlier operation's undo.

### 12.2 Delete + notice interplay
1. Make a delete inside a notice's undo window.
   - **Expected**: the stale delete-undo record is dropped (it can never
     be restored twice); a delete made before the notice is kept.

### 12.3 Contextual tips
1. Open a section with no data.
   - **Expected**: a dismissible tip appears; dismissing persists.

## 13. Persistence

1. Enter data, reload the page, navigate around.
   - **Expected**: everything persists via the versioned `localStorage`
     key (`money-history.v1`); balances are recomputed on every render and
     never stored.