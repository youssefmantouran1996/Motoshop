# Moto Shop Manager

Windows desktop app for a motorcycle shop in Morocco: stock (motorcycles + parts/accessories), sales with PDF invoices,
per-bike costs and shop charges, TVA (HT/TTC, 20 % / 10 %, margin scheme for used bikes), dashboard
(motorcycles sold this morning / today / this month / this year), Excel backups. Arabic, French, English.

Design: `docs/superpowers/specs/2026-12-09-moto-shop-design.md`.

## Install (shop PC)

Run `MotoShopManager-Setup-1.2.0.exe`. No admin rights needed (installs in `%LOCALAPPDATA%\Programs\MotoShopManager`).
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

## Build the Windows installer

```bash
npm run dist:win
```

Builds `release/win-unpacked` with electron-builder, then compiles the installer with NSIS
(`installer/installer.nsi`) → `release/MotoShopManager-Setup-<version>.exe`.
Needs `makensis` on the PATH (`brew install makensis` on macOS). On a Windows machine you can also use
`npm run dist:win:eb` (electron-builder's own NSIS installer; on macOS/Linux that one requires Wine).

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
installer/      NSIS installer script
tests/          vitest
```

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
- Margin scheme (CGI art. 125 bis): TVA = margin × 20/120; invoice shows no TVA for that line, plus a mention
  (editable in Settings). **Have the shop's accountant confirm the formula and the mention.**
- Restore from Excel only works into an empty installation (new PC).
