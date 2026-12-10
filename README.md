# Moto Shop Manager

Windows desktop app for a motorcycle shop in Morocco: stock (motorcycles + parts/accessories), sales with PDF invoices,
per-bike costs and shop charges, TVA (HT/TTC, 20 % / 10 %, margin scheme for used bikes), dashboard
(motorcycles sold this morning / today / this month / this year), Excel backups. Arabic, French, English.

Design: `docs/superpowers/specs/2026-12-09-moto-shop-design.md`.

## Install (shop PC)

Run `Moto Shop Manager Setup 1.3.0.exe`. No admin rights needed (installs in `%LOCALAPPDATA%\Programs\MotoShopManager`).
The installer isn't code-signed yet, so Windows SmartScreen shows "Windows protected your PC" →
**More info → Run anyway**.

Where things live on the PC:

| What | Where |
|---|---|
| Database | `%APPDATA%\MotoShop\data.sqlite` |
| Excel backups (default) | `Documents\MotoShop\Backups` (change in Settings: USB key, OneDrive…) |
| PDF invoices | `Documents\MotoShop\Factures\<year>` |

Uninstalling keeps the database, backups and invoices.

## Develop

```bash
npm install
npm test           # calculations, sales/credit notes, numbering, Excel round-trip, invoice HTML
npm run typecheck
npm run dev        # Vite + Electron with hot reload
npm start          # production build, run locally
```

## Releasing an update (automatic updates)

Installed apps check GitHub Releases at start and every 4 hours, download a new version in the background and
install it when the app is closed (or right away with "Restart and install"). An Excel backup is made before installing.

To publish a new version:

```bash
npm run release          # 1.2.0 → 1.3.0 (npm run release:patch for 1.2.0 → 1.2.1)
```

This bumps the version, commits and pushes to `main`. Whenever the version in `package.json` changes on `main`, GitHub
Actions (`.github/workflows/release.yml`) builds the installer on Windows, runs the tests and publishes release `v<version>`.
The shop PC picks it up on its own. A run can also be started by hand from the Actions tab.

Build the installer locally on Windows: `npm run dist:win` → `release/Moto Shop Manager Setup <version>.exe`.

## Structure

```
src/core/       pure logic, shared by app + tests
  calc.ts       TVA, margin scheme, profit, periods, money formatting
  store.ts      SQLite schema and all operations (sales, credit notes, numbering, dashboard)
  excel.ts      Excel backup export / restore
  invoice.ts    invoice / credit note HTML (printed to PDF)
  words.ts      amount in words (fr / ar / en)
  i18n.ts       all texts in 3 languages
electron/       main process (file storage, backups, PDF, dialogs) + preload
src/renderer/   React interface (pages/)
.github/        release workflow (Windows build + GitHub Release)
tests/          vitest
```

## Changes in 1.5.0

- TVA removed from the app: prices, costs, charges and profit are plain amounts as entered (TVA is calculated outside the
  app). No TVA rates, no TTC/HT, no TVA lines on invoices or in the Excel summary. Invoices issued before keep their TVA.

## Changes in 1.4.1

- "Restart and install" now installs the update silently (no setup window) and reopens the app.

## Changes in 1.4.0

- Instalments: a sale "Credit / instalments" takes a deposit and a schedule (cheques, cash, transfers with due dates).
  New "Instalments" page: to collect, overdue, next 7 days, unpaid (rejected cheques), collected. Dashboard shows the amounts.
  The schedule is printed on the invoice. Cancelling a sale cancels what was still due.
- Registration (carte grise): every motorcycle sold gets a status (to do → papers given → file submitted → registered),
  a registration number and dates; printable sale certificate in Arabic, French or English.
- Best sellers: ranking of models for any period, with share, colours, revenue, average price and profit; sales by colour;
  best-selling parts.

## Changes in 1.3.0

- Automatic updates: the app updates itself from GitHub Releases (see "Releasing an update").
- Settings shows the installed version and a "Check for updates" button.

## Changes in 1.2.0

- Sales list, sale details and new-sale screen show sale price HT, purchase price HT (purchase + costs) and profit HT.

## Changes in 1.1.0

- Motorcycles are added by arrival with a quantity per colour (e.g. Honda C50: 100 black + 30 grey). The list shows one row per
  model + colour; each motorcycle is still tracked on its own (chassis number, reserved, sold).
- Colours are picked from a palette.
- New motorcycles only: condition and used-bike (margin) VAT options removed. Purchase price is entered TTC with the shop's
  default VAT rate.
- Arrival costs (transport, customs…) are split evenly over the motorcycles of the arrival.
- Chassis number can be typed at the sale; selling a model + colour takes the oldest unit first.
- Databases from 1.0.0 are upgraded automatically on first start.

## Rules worth knowing

- Validated sales/invoices are never edited or deleted. Cancel → credit note (`AV2026-0001`), stock goes back.
- Invoice numbers: `F<year>-0001`, sequential, no gaps.
- Restore from Excel only works into an empty installation (new PC).
