// Excel backup export / restore (design §6.5).
import ExcelJS from 'exceljs';
import { TABLES, type Store, type TableName, type Settings } from './store';
import { t, type Lang } from './i18n';

export const BACKUP_MARKER = 'moto-shop-manager-backup';
const META_SHEET = '_meta';

const MONEY_COLS = new Set(['purchase_ttc', 'amount_ttc', 'amount_ht', 'avg_cost_ht', 'sale_ttc', 'unit_cost_ht', 'total_ht', 'total_vat',
  'total_ttc', 'unit_ttc', 'discount_ttc', 'cost_ht', 'profit_ht']);
const DATE_COLS = new Set(['purchase_date', 'date']);
const DATETIME_COLS = new Set(['datetime', 'created_at', 'updated_at', 'issue_datetime', 'cancelled_at']);

const COL_LABEL: Record<string, string> = {
  brand: 'brand', model: 'model', year: 'year', colour: 'colour', cc: 'cc', vin: 'vin', plate: 'plate', km: 'km', condition: 'condition',
  tax_scheme: 'taxScheme', supplier: 'supplier', purchase_date: 'purchaseDate', purchase_ttc: 'purchasePrice', purchase_vat_rate: 'purchaseVatRate',
  status: 'status', notes: 'notes', date: 'date', datetime: 'datetime', category: 'category', label: 'label', amount_ttc: 'amountTtc',
  amount_ht: 'amountHt', vat_rate: 'vatRate', reference: 'reference', name: 'name', quantity: 'qtyOnHand', avg_cost_ht: 'avgCostHt',
  sale_ttc: 'salePriceTtc', min_qty: 'minQty', qty: 'quantity', unit_cost_ht: 'unitCostHt', reason: 'reason', phone: 'phone', address: 'address',
  cin: 'cin', ice: 'ice', payment_method: 'paymentMethod', total_ht: 'doc_totalHt', total_vat: 'doc_totalVat', total_ttc: 'totalTtc',
  description: 'doc_description', unit_ttc: 'unitPriceTtc', discount_ttc: 'discountTtc', cost_ht: 'costPrice', profit_ht: 'profitHt',
  number: 'number', cancel_reason: 'cancelReason',
};

// Dates are written as UTC-equivalent of the local wall-clock time so Excel shows exactly what was stored.
function isoToExcelDate(iso: string): Date {
  const [d, tm = '00:00:00'] = iso.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi, s] = tm.split(':').map(Number);
  return new Date(Date.UTC(y, mo - 1, da, h || 0, mi || 0, s || 0));
}
const p2 = (n: number) => String(n).padStart(2, '0');
function excelDateToIso(d: Date, withTime: boolean): string {
  const date = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
  return withTime ? `${date}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}` : date;
}

function styleHeader(ws: ExcelJS.Worksheet) {
  const row = ws.getRow(1);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B5394' } };
  row.alignment = { vertical: 'middle' };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

export async function exportWorkbook(store: Store, lang: Lang): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Moto Shop Manager';
  wb.created = new Date();
  const rtl = lang === 'ar';
  const dump = store.dumpAll();

  // ---- Summary: per month for every year with activity
  const sum = wb.addWorksheet(t(lang, 'xl_summary'), { views: [{ rightToLeft: rtl }] });
  sum.columns = [
    { header: t(lang, 'year'), key: 'year', width: 8 },
    { header: t(lang, 'xl_month'), key: 'month', width: 10 },
    { header: t(lang, 'bikesSold'), key: 'bikes', width: 16 },
    { header: t(lang, 'revenueTtc'), key: 'rev', width: 20, style: { numFmt: '#,##0.00' } },
    { header: t(lang, 'xl_tvaCollected'), key: 'vat', width: 16, style: { numFmt: '#,##0.00' } },
    { header: t(lang, 'grossProfitHt'), key: 'profit', width: 20, style: { numFmt: '#,##0.00' } },
    { header: t(lang, 'chargesHt'), key: 'charges', width: 16, style: { numFmt: '#,##0.00' } },
    { header: t(lang, 'netProfitHt'), key: 'net', width: 18, style: { numFmt: '#,##0.00' } },
  ];
  const years = new Set<number>();
  for (const s of dump.sales) years.add(Number(String(s.datetime).slice(0, 4)));
  for (const c of dump.charges) years.add(Number(String(c.date).slice(0, 4)));
  if (!years.size) years.add(new Date().getFullYear());
  const monthNames = t(lang, 'months').split(',');
  for (const y of [...years].sort()) {
    const tot = { bikes: 0, rev: 0, vat: 0, profit: 0, charges: 0, net: 0 };
    for (let m = 0; m < 12; m++) {
      const start = `${y}-${p2(m + 1)}-01T00:00:00`;
      const end = m === 11 ? `${y + 1}-01-01T00:00:00` : `${y}-${p2(m + 2)}-01T00:00:00`;
      const s = store.periodStats([start, end]);
      const row = { year: y, month: monthNames[m], bikes: s.bikes, rev: s.revenue_ttc / 100, vat: s.vat / 100, profit: s.profit_ht / 100, charges: s.charges_ht / 100, net: s.net_ht / 100 };
      sum.addRow(row);
      tot.bikes += s.bikes; tot.rev += row.rev; tot.vat += row.vat; tot.profit += row.profit; tot.charges += row.charges; tot.net += row.net;
    }
    const r = sum.addRow({ year: y, month: t(lang, 'total'), ...tot });
    r.font = { bold: true };
  }
  styleHeader(sum);

  // ---- One sheet per table
  const meta: { table: TableName; sheet: string; cols: string[] }[] = [];
  for (const table of TABLES) {
    const sheetName = t(lang, `xl_${table}`).slice(0, 31);
    const ws = wb.addWorksheet(sheetName, { views: [{ rightToLeft: rtl }] });
    const cols = store.columns(table);
    ws.columns = cols.map((c) => {
      const label = c === 'id' ? 'ID' : COL_LABEL[c] ? t(lang, COL_LABEL[c]) : c;
      const style: Partial<ExcelJS.Style> = MONEY_COLS.has(c) ? { numFmt: '#,##0.00' } : DATE_COLS.has(c) ? { numFmt: 'dd/mm/yyyy' } : DATETIME_COLS.has(c) ? { numFmt: 'dd/mm/yyyy hh:mm' } : {};
      return { header: label, key: c, width: Math.min(Math.max(label.length + 2, c === 'data_json' || c === 'details' ? 40 : 12), 60), style };
    });
    for (const row of dump[table]) {
      const out: Record<string, unknown> = {};
      for (const c of cols) {
        const v = row[c];
        if (v === null || v === undefined || v === '') out[c] = null;
        else if (MONEY_COLS.has(c)) out[c] = (v as number) / 100;
        else if ((DATE_COLS.has(c) || DATETIME_COLS.has(c)) && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) out[c] = isoToExcelDate(v);
        else out[c] = v;
      }
      ws.addRow(out);
    }
    styleHeader(ws);
    meta.push({ table, sheet: sheetName, cols });
  }

  // ---- hidden meta sheet: marker, table/column map, settings (chunked: Excel cells hold 32 767 chars max)
  const ms = wb.addWorksheet(META_SHEET, { state: 'veryHidden' });
  ms.addRow(['marker', BACKUP_MARKER]);
  ms.addRow(['version', 1]);
  for (const m of meta) ms.addRow(['table', m.table, m.sheet, JSON.stringify(m.cols)]);
  const settingsJson = JSON.stringify(store.getSettings());
  const chunks = settingsJson.match(/[\s\S]{1,30000}/g) || [];
  ms.addRow(['settings', ...chunks]);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export interface BackupContent {
  data: Partial<Record<TableName, Record<string, unknown>[]>>;
  settings?: Partial<Settings>;
  counts: Record<string, number>;
}

export async function readBackup(buf: Buffer | ArrayBuffer): Promise<BackupContent> {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buf as any); } catch { throw new Error('bad_backup'); }
  const ms = wb.getWorksheet(META_SHEET);
  if (!ms || ms.getRow(1).getCell(2).value !== BACKUP_MARKER) throw new Error('bad_backup');
  const data: BackupContent['data'] = {};
  const counts: Record<string, number> = {};
  let settings: Partial<Settings> | undefined;
  ms.eachRow((row) => {
    const kind = row.getCell(1).value;
    if (kind === 'table') {
      const table = String(row.getCell(2).value) as TableName;
      const sheetName = String(row.getCell(3).value);
      const cols = JSON.parse(String(row.getCell(4).value)) as string[];
      if (!TABLES.includes(table)) return;
      const ws = wb.getWorksheet(sheetName);
      if (!ws) throw new Error('bad_backup');
      const rows: Record<string, unknown>[] = [];
      ws.eachRow((r, idx) => {
        if (idx === 1) return;
        const obj: Record<string, unknown> = {};
        cols.forEach((c, i) => {
          let v: any = r.getCell(i + 1).value;
          if (v && typeof v === 'object' && !(v instanceof Date)) v = v.result ?? v.text ?? (v.richText ? v.richText.map((x: any) => x.text).join('') : null);
          if (v === undefined || v === '') v = null;
          if (v !== null) {
            if (MONEY_COLS.has(c)) v = Math.round(Number(v) * 100);
            else if (v instanceof Date) v = excelDateToIso(v, DATETIME_COLS.has(c));
          }
          obj[c] = v;
        });
        rows.push(obj);
      });
      data[table] = rows;
      counts[table] = rows.length;
    } else if (kind === 'settings') {
      const parts: string[] = [];
      for (let i = 2; i <= row.cellCount; i++) parts.push(String(row.getCell(i).value ?? ''));
      try { settings = JSON.parse(parts.join('')); } catch { /* ignore */ }
    }
  });
  if (!Object.keys(data).length) throw new Error('bad_backup');
  return { data, settings, counts };
}
