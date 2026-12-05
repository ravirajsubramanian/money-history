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
- Donate from **Bank Account 1**
- Transfer to **PPF account** for investment from **Bank Account 1**
- Pay rent from **Bank Account 2**
- Pay house maintenance fee from **Bank Account 2**

## Actions

- **mark salary received** — the main automated recurring action
- Every other action is **manual**, except:
  - **Donation** (automated)
  - **SIP deductions** (automated)
- Sometimes reinvest amount from **Fixed deposits** or **Mutual funds** into **stocks**, **bonds**, or **mutual funds**.

## Working Notes

- This is a personal, single-user tool. Keep it simple.
- Prefer small, incremental steps over large features.
