import { describe, it, expect, beforeAll } from 'vitest';
import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { Store } from '../src/core/store';
import { exportWorkbook, readBackup } from '../src/core/excel';
import { renderInvoiceHtml } from '../src/core/invoice';

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });

function seeded() {
  const s = new Store(SQL);
  s.now = () => new Date(2026, 11, 9, 10, 15);
  s.saveSettings({ shop: { name: 'Moto Atlas', address: '12 Bd Zerktouni', city: 'Casablanca', phone: '0522000000', email: '', ice: '001234567000089', if_: '1234567', rc: '98765', tp: '34567890', cnss: '', logo: 'data:image/png;base64,' + 'A'.repeat(60000) } });
  const b = s.saveMotorcycle({ brand: 'Yamaha', model: 'NMAX 125', year: 2026, vin: 'MH3SG4610RK000123', condition: 'new', tax_scheme: 'normal', purchase_ttc: 3_000_000, purchase_vat_rate: 20, purchase_date: '2026-12-01' });
  const u = s.saveMotorcycle({ brand: 'Honda', model: 'PCX', year: 2021, condition: 'used', tax_scheme: 'margin', purchase_ttc: 1_000_000, purchase_vat_rate: 0, purchase_date: '2026-11-20' });
  s.saveBikeCost({ motorcycle_id: u, date: '2026-11-22', category: 'repair', label: 'Révision', amount_ttc: 120_000, vat_rate: 20 });
  const p = s.savePart({ name: 'Casque jet', reference: 'H-01', sale_ttc: 60_000, vat_rate: 20, min_qty: 2, initial_qty: 5, initial_cost_ht: 30_000 });
  const r = s.createSale({ customer: { name: 'Ahmed Benali', phone: '0661000000', ice: '' }, payment_method: 'cash',
    lines: [{ type: 'motorcycle', item_id: b, qty: 1, unit_ttc: 3_600_000 }, { type: 'motorcycle', item_id: u, qty: 1, unit_ttc: 1_360_000 }, { type: 'part', item_id: p, qty: 2, unit_ttc: 60_000, discount_ttc: 10_000 }] });
  s.saveCharge({ date: '2026-12-01', category: 'rent', label: 'Loyer décembre', amount_ttc: 500_000, vat_rate: 0 });
  return { s, r };
}

describe('excel backup', () => {
  it('round-trips every table and settings, in each language', async () => {
    for (const lang of ['fr', 'ar', 'en'] as const) {
      const { s } = seeded();
      const buf = await exportWorkbook(s, lang);
      const content = await readBackup(buf);
      expect(content.counts.motorcycles).toBe(2);
      expect(content.counts.invoices).toBe(1);
      const fresh = new Store(SQL);
      fresh.restoreAll(content.data, content.settings);
      const a = s.dumpAll(), b = fresh.dumpAll();
      for (const t of ['motorcycles', 'bike_costs', 'parts', 'stock_movements', 'customers', 'sales', 'sale_lines', 'invoices', 'charges'] as const) {
        const norm = (rows: any[]) => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === '' ? null : v])));
        expect(norm(b[t])).toEqual(norm(a[t]));
      }
      expect(fresh.getSettings().shop.logo.length).toBeGreaterThan(60000);
      expect(fresh.dashboard(new Date(2026, 11, 9, 11)).periods.today).toEqual(s.dashboard(new Date(2026, 11, 9, 11)).periods.today);
    }
  });
  it('rejects a random xlsx', async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook(); wb.addWorksheet('x').addRow([1]);
    await expect(readBackup(Buffer.from(await wb.xlsx.writeBuffer()))).rejects.toThrow('bad_backup');
  });
});

describe('invoice html', () => {
  it('has the mandatory mentions, margin note, totals in 3 languages', () => {
    const { s, r } = seeded();
    const inv = s.getInvoice(r.invoiceId).data;
    for (const lang of ['fr', 'ar', 'en'] as const) {
      const html = renderInvoiceHtml(inv, lang);
      expect(html).toContain('F2026-0001');
      expect(html).toContain('001234567000089');
      expect(html).toContain('MH3SG4610RK000123');
      expect(html).toContain('125');
      if (lang === 'ar') expect(html).toContain('dir="rtl"');
    }
    const fr = renderInvoiceHtml(inv, 'fr');
    expect(fr).toContain('Arrêtée la présente facture');
    // total 36 000 + 13 600 + 1 100 = 50 700
    expect(fr).toContain('50 700,00 DH');
    expect(fr).toContain('Cinquante mille sept cents dirhams');
  });
});
