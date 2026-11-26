# Park View City — Property Management App

A single-file web app (`index.html`). Double-click it to open it in Chrome or Edge. It needs no install and no internet connection.
It starts with **demo data** so you can try every feature. Use **Settings → Start empty** when you want to enter real data.

## Modules
| Area | What it does |
|---|---|
| Dashboard | Inventory, sales booked, collected, receivable, overdue, fines, this month's collections vs dues, rental income, alerts |
| Inventory | Block-wise colour map of every plot, house and shop (available / booked / sold / leased / hold), corner, park and boulevard premiums, bulk add |
| Installment calculator | Down payment %, tenure, monthly/quarterly/half-yearly payments, allocation and possession balloons, discounts, presets, printable quotation, one-click booking |
| Registered members | CNIC, phone, overseas flag, nominee, KYC status, all files per member |
| Files & bookings | Auto file numbers, payment schedule, paid / balance / overdue / fines, statement, NDC, transfer, cancellation with refund deduction |
| Leasing | Commercial leases with yearly escalation, security deposit and rent tracking |
| Payments & receipts | Numbered receipts, payment applied to the oldest dues first, fines and fees kept separate, reversal with a logged reason |
| Defaulters & fines | Grace period, % or flat fine with a cap, missed-installment count, WhatsApp reminder, printable reminder or final notice |
| Dealers | Commission on **cleared collections**, payouts, amount payable |
| Reports | 12-month collections, 12-month scheduled-inflow forecast, aging, inventory by block, CSV exports |
| Compliance register | LDA/PRERA, FBR, AML/KYC, banking and board deadlines, with recurring items that create the next one when marked done; dos & don'ts list |
| Leads / CRM | Enquiry pipeline; convert a lead to a member and then a booking |
| Audit log | Every booking, payment, waiver, transfer and cancellation is recorded |
| Settings | Fine policy, premiums, fees, default plan, backup export/import |

## Important limits (prototype)
- Data is saved **only in the browser it is used in**. Export a backup often (Settings → Export backup).
- It has no logins or user roles, so it is suitable for one person or one office PC.
- Before rolling it out across the company, it needs a server version with a central database, staff logins and permissions, bank/1Bill integration and SMS alerts.
- Tax rates, fine rules and policies are configurable. Confirm them with your tax advisor and the regulator.
