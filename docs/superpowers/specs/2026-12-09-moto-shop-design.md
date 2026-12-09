# Moto Shop Manager — Design

*Date: 2026-12-09 · Status: draft, awaiting approval*
*"Moto Shop Manager" is a working name; the owner can rename it.*

## 1. Intent — what and why

A desktop application for **one motorcycle shop in Morocco, running on one Windows PC**, that replaces notebooks and ad-hoc spreadsheets with one place to:

- keep the **stock**: motorcycles (one item each) and **parts/accessories** (quantities),
- record **sales** (one or more lines: a bike, a helmet, oil…) and print a **PDF invoice**,
- know the **real profit** of every bike: buying price + costs spent on that bike (transport, repairs, registration…) vs. selling price, **HT**,
- record the shop's **running charges** (rent, electricity, salaries…),
- see at a glance **how many motorcycles were sold this morning, today and this year**, revenue and net profit,
- keep **Excel backups** that anyone (owner, accountant) can open without the app.

Success = the owner records a sale and prints the invoice in about a minute, and answers "how are we doing today / this year?" from the dashboard without any manual calculation.

## 2. Goals, non-goals, anti-goals

**Goals**
- Fast entry of stock, purchases, sales, bike costs and charges.
- Correct TVA: prices entered TTC, app derives HT and TVA; profits are HT.
- Dashboard: this morning / today / this month / this year.
- PDF invoices with the Moroccan mandatory mentions; credit notes (avoirs) for cancellations.
- Excel (.xlsx) backups, automatic and on demand.
- Fully offline; installs like a normal Windows program.

**Non-goals (v1)**
- Several PCs, network, online sync, mobile or web version.
- Full accounting / TVA declarations (the Excel export goes to the accountant).
- Connection to the DGI e-invoicing platform (see §3 — prepared for, not built).
- Workshop/repair orders, supplier ordering, barcode scanner (later).

**Anti-goals (failure even if it "works")**
- Losing data (crash, power cut, dead PC).
- Wrong numbers: a cancelled sale still counted, TVA computed wrongly, sales counted on the wrong day.
- Entry so slow staff go back to paper.
- Invoices the tax administration would reject (missing ICE, gaps in numbering).

## 3. Constraints

- **Windows 10/11, 64-bit**, one PC, no internet needed.
- The Windows installer must be buildable without a local Windows machine (release builds run on GitHub Actions).
- Currency **MAD (dirham)**, formats `09/12/2026`, `12 500,00 DH`. Time = the PC's local time (Morocco).
- Interface and invoices in **Arabic, French and English** (see §9).
- **Moroccan tax rules (owner to confirm with the shop's accountant):**
  - **TVA rates (CGI 2026, art. 99): 20 % and 10 %**. Default 20 %; rate is configurable per item/charge. A setting "shop subject to TVA: yes / no" covers shops not registered for TVA (then no TVA lines on invoices, profit = TTC amounts).
  - **Used goods — margin scheme (CGI art. 125 bis):** used bikes bought from non-taxable sellers (private individuals) are taxed on the **margin** = selling price − purchase price, and the dealer cannot deduct TVA on those purchases. Each bike carries a tax scheme `normal` | `margin`.
  - **Invoice mentions (CGI art. 145):** seller name/address, **ICE** (15 digits), **IF**, **RC**, **TP (taxe professionnelle)**, client name and **client ICE for business clients**, sequential invoice number with no gaps, date, description, quantity, unit price, **TVA by rate**, totals HT/TVA/TTC, payment method.
  - **Retention 10 years (CGI art. 211):** invoices and records are never deleted.
  - **E-invoicing (CGI art. 145-IX):** the DGI is rolling out mandatory e-invoicing (structured UBL, validated by a DGI platform) starting 2026, large companies first, smaller ones later per a decree. → v1 stores invoice data in structured form so a UBL export / platform link can be added later; no connection in v1.

## 4. Approaches considered

| Option | Trade-off | Verdict |
|---|---|---|
| **1. Electron** (web UI + Node, Windows installer) | ~100 MB install; mature tooling; Windows installer buildable in CI; easy Excel + PDF | **Chosen by the owner** |
| 2. Tauri | ~10 MB, lighter; cross-platform Windows builds are awkward | Rejected |
| 3. C# / .NET | Most Windows-native; can only be built and tested on Windows | Rejected |

## 5. Decided by the owner

- Windows desktop app, **single PC**, **Electron**, used in **Morocco**.
- **Excel** backups.
- Stock = **motorcycles + parts/accessories**.
- Charges = **both** shop running costs **and** costs attached to a specific bike.
- TVA: **track HT and TTC**.
- Sales produce a **printable PDF invoice**.
- Analytics: motorcycles sold **this morning, today, this year**.
- Languages: **Arabic, French, English**.

## 6. Functional design

### 6.1 Screens

1. **Dashboard** — period cards (*This morning*, *Today*, *This month*, *This year*): motorcycles sold (count), parts revenue, total revenue TTC, gross profit HT. Net profit HT for month and year. Chart of bikes sold + profit per month. Top 5 models. Stock: bikes in stock and their value (cost HT), parts below minimum quantity.
2. **Motorcycles** — list, search (brand, model, chassis number), filter (in stock / reserved / sold). Bike detail: identity, purchase, **costs on this bike**, computed cost price and expected margin. "Sell" button.
3. **Parts & accessories** — catalogue: reference, name, category, quantity, prices, minimum quantity (low-stock alert). Actions: receive stock (purchase), adjust (loss/inventory count, with reason).
4. **New sale / Sales** — customer (name, phone, address, CIN optional, ICE if business), lines (a bike from stock and/or parts with quantity), discount per line, payment method (cash, card, transfer, cheque, credit/instalments, other). Validate → stock updated, invoice number assigned, PDF generated. Sales list filterable by period.
5. **Invoices** — invoices and credit notes; reopen / print / save PDF.
6. **Charges** — shop running costs: date, category, label, amount TTC, TVA rate → HT; filter and totals.
7. **Backups & Settings** — shop identity for invoices (name, address, phone, ICE, IF, RC, TP, CNSS optional, logo, footer text), TVA on/off and rates, backup folder, export/restore, language, charge and bike-cost categories.

### 6.2 Data model

**Motorcycle**: id, brand, model, year, colour, cc, chassis number / VIN (unique if filled), registration plate (optional), km, condition (new/used), **tax scheme** (`normal` | `margin`), supplier/seller, purchase date, purchase price (TTC entered; HT/TVA derived for `normal`; for `margin` the amount paid), status (`in_stock` | `reserved` | `sold`), notes.

**Bike cost**: id, motorcycle_id, date, category (transport, repair/preparation, parts fitted, registration/carte grise, other), label, amount TTC, TVA rate → HT. Adds to the bike's cost price.

**Part**: id, reference, name, category, quantity on hand, **average purchase cost HT** (weighted average, updated on each receipt), selling price TTC, TVA rate, min quantity.

**Stock movement** (parts): id, part_id, date-time, type (`receipt` | `sale` | `adjustment` | `return`), quantity (±), unit cost HT, reference, reason.

**Customer**: id, name, phone, address, CIN (optional), ICE (optional; required on invoice if business client).

**Sale**: id, date-time, customer_id, payment method, status (`validated` | `cancelled`), invoice_id, totals HT/TVA/TTC.
**Sale line**: id, sale_id, type (`motorcycle` | `part`), item id, description snapshot, quantity, unit price TTC, discount, TVA rate, tax scheme, totals, **cost HT snapshot** (bike: purchase HT + bike costs HT; part: average cost at sale time), **profit HT**.

**Invoice / Credit note**: id, number (sequential per year, no gaps: `F2026-0001`, credit notes `AV2026-0001`), type, sale_id, issue date, frozen copy of all printed data (structured, for future e-invoicing export), PDF path.

**Charge**: id, date, category, label, amount TTC, TVA rate, amount HT.

**Audit log**: date-time, action (sale validated, sale cancelled, restore, backup, settings changed), details.

All money stored as integer centimes.

### 6.3 Calculation rules

- **This morning** = today 00:00–12:00 local PC time; **today** = 00:00–23:59:59; **this year** = calendar year.
- **TVA, normal scheme**: HT = TTC / (1 + rate); TVA = TTC − HT.
- **TVA, margin scheme (used bike from a private seller)**: margin = selling price − purchase price; if margin > 0, TVA = margin × rate / (1 + rate); profit HT = margin − TVA − bike costs HT. Negative margin → no TVA, loss shown. On the invoice the line shows its TTC price with no separate TVA, and a configurable mention (default: *"TVA sur la marge – biens d'occasion, art. 125 bis CGI"*). *(exact formula and mention to be confirmed by the accountant; builder keeps them in one place so they are easy to change)*
- **Profit per bike (normal)** = selling HT − purchase HT − Σ bike costs HT.
- **Profit per part line** = (selling HT − average cost HT) × quantity.
- **Net profit (period)** = Σ profit HT of validated sale lines in the period − Σ charges HT in the period.
- If "shop subject to TVA" = no: all amounts are taken as entered, no TVA computed or printed.
- A sold bike cannot be sold again; parts cannot go below 0 without a confirmation.
- Selling below cost is allowed, with a red warning.
- **Validated sales and invoices are never edited or deleted.** A mistake is corrected by **cancelling** (generates a credit note, puts stock back) and re-entering. Cancelled sales are excluded from totals. Invoice numbers never have gaps.

### 6.4 Invoices (PDF)

HTML template printed to PDF by Electron. Contents per §3 (art. 145 mentions), lines with chassis number for bikes, TVA broken down by rate (or margin-scheme mention), totals, amount in words (French), payment method, footer. Saved automatically to `Documents\MotoShop\Factures\2026\`. Invoice language: Arabic, French or English (see §9). Credit notes use the same template.

### 6.5 Excel backups

- **Automatic** on closing the app (and hourly while open if data changed); **manual** "Export to Excel now".
- `MotoShop_backup_YYYY-MM-DD_HHMM.xlsx` in a chosen folder (default `Documents\MotoShop\Backups`; USB key or OneDrive possible; falls back to default with a warning if unavailable). Keep last 30 (configurable).
- Sheets: Motorcycles, Bike costs, Parts, Stock movements, Customers, Sales, Sale lines, Invoices, Charges, **Summary** (per month: bikes sold, revenue TTC, TVA collected, profit HT, charges HT, net profit HT). Real Excel number/date formats, frozen header, sized columns.
- **Restore** from a backup only into an **empty** installation (new/replaced PC), with a preview and file validation — restore can never overwrite existing invoices.

### 6.6 Data storage & integrity

- SQLite database in `%APPDATA%\MotoShop\data.sqlite`; every change written immediately with atomic file writes (temp file → rename).
- Integrity check at startup; audit log of sensitive actions; nothing older than 10 years is purged automatically (no purge at all in v1).

## 7. Technical choices (builder's calls, marked as such)

- Electron + TypeScript, React + Vite UI. *(my call)*
- SQLite via **sql.js** (WebAssembly) — no native module, so the Windows build works cleanly from any OS. *(my call)*
- **ExcelJS** for .xlsx, **Chart.js** for charts, Electron `printToPDF` for invoices. *(my call)*
- **electron-builder**, NSIS installer for Windows x64. *(my call)*
- No code signing in v1: Windows SmartScreen shows "unknown publisher" on first install. *(my call)*
- GitHub repository; Windows releases built and published by GitHub Actions, installed apps update themselves. *(my call)*

## 8. Left to the builder

Visual design (clean, large readable numbers, usable at 1366×768), form layouts, keyboard shortcuts, icon, empty states. Required tests: TVA and margin-scheme calculations, period boundaries (noon, midnight, 31 Dec), cancellation / credit-note flow, invoice numbering without gaps, Excel export → restore round-trip.

## 9. Languages (decided by the owner: Arabic, French, English)

- **Interface** in Arabic, French and English, switchable at any time in Settings; the language is chosen at first launch. Arabic switches the whole layout to **right-to-left** (menus, tables, forms, charts' legends). Numbers use Western digits (0-9) in all languages. *(my call — standard in Moroccan business documents)*
- **Invoices and credit notes** can be printed in Arabic, French or English: a default invoice language in Settings, changeable per invoice when printing. Arabic invoices are right-to-left. Amount in words in the invoice's language.
- **Excel backups**: sheet and column names in the interface language at export time; restore recognises all three. *(my call)*
- All texts live in translation files (one per language) so wording can be fixed without touching code. Fonts embedded in the app so Arabic renders correctly on any Windows PC (e.g. Noto Sans Arabic + Inter). *(my call)*

## 10. Open questions

None blocking. To confirm with the shop's accountant before real use: margin-scheme formula and invoice mention (§6.3), complete list of invoice mentions (§3).
