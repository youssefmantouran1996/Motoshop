// Data layer: SQLite (sql.js) schema + all business operations (design §6.2–6.3).
import type { Database, SqlJsStatic } from 'sql.js';
import {
  bikeCostHt, effRate, htFromTtc, motorcycleLine, partLine, periodRange, toLocalDate, toLocalIso, weightedAverage,
  type PeriodKey, type TaxScheme,
} from './calc';

export const SCHEMA_VERSION = 3;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS motorcycles (
  id INTEGER PRIMARY KEY AUTOINCREMENT, brand TEXT NOT NULL DEFAULT '', model TEXT NOT NULL, year INTEGER, colour TEXT,
  cc INTEGER, vin TEXT, plate TEXT, km INTEGER, condition TEXT NOT NULL DEFAULT 'new', tax_scheme TEXT NOT NULL DEFAULT 'normal',
  supplier TEXT, purchase_date TEXT, purchase_ttc INTEGER NOT NULL, purchase_vat_rate REAL NOT NULL DEFAULT 20,
  status TEXT NOT NULL DEFAULT 'in_stock', notes TEXT, created_at TEXT, updated_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS ux_moto_vin ON motorcycles(vin) WHERE vin IS NOT NULL AND vin <> '';
CREATE TABLE IF NOT EXISTS bike_costs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, motorcycle_id INTEGER NOT NULL, date TEXT, category TEXT, label TEXT,
  amount_ttc INTEGER NOT NULL, vat_rate REAL NOT NULL DEFAULT 20);
CREATE TABLE IF NOT EXISTS parts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, reference TEXT, name TEXT NOT NULL, category TEXT, quantity INTEGER NOT NULL DEFAULT 0,
  avg_cost_ht INTEGER NOT NULL DEFAULT 0, sale_ttc INTEGER NOT NULL DEFAULT 0, vat_rate REAL NOT NULL DEFAULT 20,
  min_qty INTEGER NOT NULL DEFAULT 0, created_at TEXT);
CREATE TABLE IF NOT EXISTS stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT, part_id INTEGER NOT NULL, datetime TEXT, type TEXT, qty INTEGER, unit_cost_ht INTEGER,
  ref TEXT, reason TEXT);
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT, address TEXT, cin TEXT, ice TEXT);
CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT, datetime TEXT NOT NULL, customer_id INTEGER, payment_method TEXT, status TEXT NOT NULL DEFAULT 'validated',
  invoice_id INTEGER, credit_note_id INTEGER, total_ht INTEGER, total_vat INTEGER, total_ttc INTEGER, notes TEXT,
  cancelled_at TEXT, cancel_reason TEXT);
CREATE TABLE IF NOT EXISTS sale_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER NOT NULL, type TEXT NOT NULL, item_id INTEGER, description TEXT, qty INTEGER NOT NULL,
  unit_ttc INTEGER NOT NULL, discount_ttc INTEGER NOT NULL DEFAULT 0, vat_rate REAL, tax_scheme TEXT, total_ttc INTEGER, total_ht INTEGER,
  total_vat INTEGER, cost_ht INTEGER, profit_ht INTEGER);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT, number TEXT NOT NULL UNIQUE, type TEXT NOT NULL, year INTEGER NOT NULL, seq INTEGER NOT NULL,
  sale_id INTEGER NOT NULL, issue_datetime TEXT NOT NULL, data_json TEXT NOT NULL, pdf_path TEXT);
CREATE TABLE IF NOT EXISTS charges (
  id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, category TEXT, label TEXT, amount_ttc INTEGER NOT NULL,
  vat_rate REAL NOT NULL DEFAULT 20, amount_ht INTEGER NOT NULL, notes TEXT);
CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, datetime TEXT, action TEXT, details TEXT);
`;

/** Tables in dependency order — used by Excel export/restore. */
export const TABLES = ['lots', 'motorcycles', 'bike_costs', 'parts', 'stock_movements', 'customers', 'sales', 'sale_lines', 'payments', 'invoices', 'charges', 'audit_log'] as const;
export type TableName = (typeof TABLES)[number];

export interface Settings {
  language: 'fr' | 'ar' | 'en' | '';
  invoiceLanguage: 'fr' | 'ar' | 'en';
  vatEnabled: boolean;
  defaultVatRate: number;
  shop: {
    name: string; address: string; city: string; phone: string; email: string;
    ice: string; if_: string; rc: string; tp: string; cnss: string; logo: string;
  };
  invoiceFooter: string;
  paymentTerms: string;
  marginMention: { fr: string; ar: string; en: string };
  chargeCategories: string[];
  bikeCostCategories: string[];
  partCategories: string[];
  backupFolder: string;
  backupsToKeep: number;
  lastBackup: string;
}

export const DEFAULT_SETTINGS: Settings = {
  language: '',
  invoiceLanguage: 'fr',
  vatEnabled: false,
  defaultVatRate: 20,
  shop: { name: '', address: '', city: '', phone: '', email: '', ice: '', if_: '', rc: '', tp: '', cnss: '', logo: '' },
  invoiceFooter: '',
  paymentTerms: '',
  marginMention: {
    fr: 'TVA sur la marge – biens d’occasion (art. 125 bis du CGI)',
    ar: 'الضريبة على القيمة المضافة على الهامش – سلع مستعملة (المادة 125 مكرر من المدونة العامة للضرائب)',
    en: 'VAT on the margin – second-hand goods (art. 125 bis CGI)',
  },
  chargeCategories: ['rent', 'electricity', 'water', 'salaries', 'insurance', 'repairs', 'marketing', 'transport', 'taxes', 'other'],
  bikeCostCategories: ['transport', 'repair', 'parts_fitted', 'registration', 'other'],
  partCategories: ['helmets', 'clothing', 'oil', 'tyres', 'spare_parts', 'accessories', 'other'],
  backupFolder: '',
  backupsToKeep: 30,
  lastBackup: '',
};

export class AppError extends Error {
  constructor(public code: string, public params: Record<string, unknown> = {}) { super(code); }
}

export interface MotorcycleIn {
  brand: string; model: string; year?: number | null; colour?: string; cc?: number | null; vin?: string; plate?: string;
  km?: number | null; condition: 'new' | 'used'; tax_scheme: TaxScheme; supplier?: string; purchase_date?: string;
  purchase_ttc: number; purchase_vat_rate: number; status?: 'in_stock' | 'reserved'; notes?: string;
}

export interface SaleLineIn {
  type: 'motorcycle' | 'part';
  item_id: number;
  qty: number;
  unit_ttc: number;
  discount_ttc?: number;
  vat_rate?: number;
  /** chassis number typed at the sale (motorcycles) */
  vin?: string;
}

export interface SaleIn {
  customer: { id?: number; name: string; phone?: string; address?: string; cin?: string; ice?: string };
  lines: SaleLineIn[];
  payment_method: string;
  notes?: string;
  datetime?: string;
  allowNegativeStock?: boolean;
  /** required when payment_method = 'credit': deposit paid now + instalments with due dates; must add up to the total */
  plan?: PaymentPlanIn;
}

export interface InstalmentIn { due_date: string; amount: number; method: string; cheque_no?: string; bank?: string }
export interface PaymentPlanIn {
  deposit: { amount: number; method: string; cheque_no?: string; bank?: string };
  instalments: InstalmentIn[];
}
export const PAYMENT_STATUSES = ['pending', 'paid', 'bounced', 'cancelled'] as const;
export const REG_STATUSES = ['to_do', 'papers_given', 'submitted', 'done'] as const;

type Row = Record<string, any>;

export class Store {
  db: Database;
  private inTx = 0;
  onChange: () => void = () => {};
  now: () => Date = () => new Date();

  constructor(SQL: SqlJsStatic, data?: Uint8Array | null) {
    this.db = data ? new SQL.Database(data) : new SQL.Database();
    this.db.exec('PRAGMA foreign_keys = OFF;');
    this.db.exec(SCHEMA);
    this.migrate();
    if (!this.getRaw('schema_version')) this.setRaw('schema_version', SCHEMA_VERSION);
  }

  /** v1 → v2: stock arrivals (lots) with quantities per colour; costs can belong to a whole lot. */
  private migrate() {
    this.db.exec(`CREATE TABLE IF NOT EXISTS lots (
      id INTEGER PRIMARY KEY AUTOINCREMENT, brand TEXT NOT NULL DEFAULT '', model TEXT NOT NULL, year INTEGER, cc INTEGER, supplier TEXT,
      purchase_date TEXT, purchase_ttc INTEGER NOT NULL, sale_ttc INTEGER, notes TEXT, created_at TEXT)`);
    const has = (t: string, c: string) => this.all(`PRAGMA table_info(${t})`).some((r) => r.name === c);
    if (!has('motorcycles', 'lot_id')) this.db.exec('ALTER TABLE motorcycles ADD COLUMN lot_id INTEGER');
    if (!has('bike_costs', 'lot_id')) this.db.exec('ALTER TABLE bike_costs ADD COLUMN lot_id INTEGER');
    // v3: instalments (deposit + cheques / cash with due dates) and registration (carte grise) follow-up
    this.db.exec(`CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER NOT NULL, kind TEXT NOT NULL, seq INTEGER NOT NULL DEFAULT 0, due_date TEXT,
      amount INTEGER NOT NULL, method TEXT, cheque_no TEXT, bank TEXT, status TEXT NOT NULL DEFAULT 'pending', paid_date TEXT, paid_method TEXT,
      notes TEXT, updated_at TEXT)`);
    for (const c of ['reg_status', 'reg_submitted', 'reg_done', 'reg_notes']) if (!has('motorcycles', c)) this.db.exec(`ALTER TABLE motorcycles ADD COLUMN ${c} TEXT`);
  }

  // ---------------- low level ----------------
  all(sql: string, params: any[] = []): Row[] {
    const st = this.db.prepare(sql);
    try {
      st.bind(params);
      const out: Row[] = [];
      while (st.step()) out.push(st.getAsObject());
      return out;
    } finally { st.free(); }
  }
  one(sql: string, params: any[] = []): Row | undefined { return this.all(sql, params)[0]; }
  run(sql: string, params: any[] = []): number {
    this.db.run(sql, params);
    return (this.one('SELECT last_insert_rowid() AS id')!.id as number);
  }
  tx<T>(fn: () => T): T {
    if (this.inTx) return fn();
    this.db.exec('BEGIN');
    this.inTx++;
    try {
      const r = fn();
      this.db.exec('COMMIT');
      this.inTx--;
      this.onChange();
      return r;
    } catch (e) {
      this.db.exec('ROLLBACK');
      this.inTx--;
      throw e;
    }
  }
  export(): Uint8Array { return this.db.export(); }
  private nowIso() { return toLocalIso(this.now()); }
  audit(action: string, details: unknown) {
    this.run('INSERT INTO audit_log (datetime, action, details) VALUES (?,?,?)', [this.nowIso(), action, JSON.stringify(details)]);
  }

  // ---------------- settings ----------------
  private getRaw(key: string): any {
    const r = this.one('SELECT value FROM settings WHERE key=?', [key]);
    return r ? JSON.parse(r.value as string) : undefined;
  }
  private setRaw(key: string, value: any) {
    this.db.run('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [key, JSON.stringify(value)]);
  }
  getSettings(): Settings {
    const s = this.getRaw('app') || {};
    return {
      ...DEFAULT_SETTINGS, ...s,
      vatEnabled: false, // TVA is not handled by the app (calculated manually outside it)
      shop: { ...DEFAULT_SETTINGS.shop, ...(s.shop || {}) },
      marginMention: { ...DEFAULT_SETTINGS.marginMention, ...(s.marginMention || {}) },
    };
  }
  saveSettings(patch: Partial<Settings>, auditIt = true): Settings {
    return this.tx(() => {
      const next = { ...this.getSettings(), ...patch };
      this.setRaw('app', next);
      if (auditIt && !('lastBackup' in patch && Object.keys(patch).length === 1)) this.audit('settings_changed', Object.keys(patch));
      return next;
    });
  }
  get vat(): boolean { return this.getSettings().vatEnabled; }

  /** True when there are no business records (allowed target for a restore). */
  isEmpty(): boolean {
    return ['motorcycles', 'parts', 'sales', 'charges', 'invoices'].every((t) => (this.one(`SELECT COUNT(*) AS n FROM ${t}`)!.n as number) === 0);
  }

  // ---------------- motorcycles ----------------
  listMotorcycles(filter: { status?: string; q?: string } = {}): Row[] {
    const where: string[] = [];
    const p: any[] = [];
    if (filter.status) { where.push('status = ?'); p.push(filter.status); }
    if (filter.q) {
      where.push("(brand || ' ' || model || ' ' || IFNULL(vin,'') || ' ' || IFNULL(plate,'') || ' ' || IFNULL(colour,'')) LIKE ?");
      p.push(`%${filter.q}%`);
    }
    const rows = this.all(`SELECT * FROM motorcycles ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC`, p);
    return rows.map((r) => this.withBikeCost(r));
  }
  /** Costs that apply to one unit: its own costs + an equal share of its lot's costs (as HT, rate 0). */
  private unitCosts(r: Row): { amount_ttc: number; vat_rate: number }[] {
    const own = this.all('SELECT amount_ttc, vat_rate FROM bike_costs WHERE motorcycle_id=? AND motorcycle_id<>0', [r.id]) as any[];
    if (!r.lot_id) return own;
    const lotCosts = this.all('SELECT amount_ttc, vat_rate FROM bike_costs WHERE lot_id=? AND motorcycle_id=0', [r.lot_id]) as any[];
    if (!lotCosts.length) return own;
    const n = (this.one('SELECT COUNT(*) AS n FROM motorcycles WHERE lot_id=?', [r.lot_id])!.n as number) || 1;
    const totalHt = lotCosts.reduce((s, c) => s + htFromTtc(c.amount_ttc, effRate(c.vat_rate, this.vat)), 0);
    return [...own, { amount_ttc: Math.round(totalHt / n), vat_rate: 0 }];
  }
  private withBikeCost(r: Row): Row {
    const costs = this.unitCosts(r);
    const c = bikeCostHt({ purchase_ttc: r.purchase_ttc, purchase_vat_rate: r.purchase_vat_rate, tax_scheme: r.tax_scheme, costs }, this.vat);
    return { ...r, purchase_ht: c.purchaseHt, costs_ht: c.costsHt, cost_price_ht: c.totalHt, costs_ttc: costs.reduce((s, x) => s + x.amount_ttc, 0) };
  }

  // ---------------- stock by arrival (lot) & colour ----------------
  addStock(a: { brand?: string; model: string; year?: number | null; cc?: number | null; supplier?: string; purchase_date?: string;
    purchase_ttc: number; sale_ttc?: number | null; notes?: string; colours: { colour: string; qty: number }[] }): number {
    if (!a.model?.trim()) throw new AppError('required', { field: 'model' });
    if (!Number.isFinite(a.purchase_ttc) || a.purchase_ttc < 0) throw new AppError('invalid_amount', { field: 'purchase_ttc' });
    if (a.sale_ttc !== null && a.sale_ttc !== undefined && (!Number.isFinite(a.sale_ttc) || a.sale_ttc < 0)) throw new AppError('invalid_amount');
    this.validateColours(a.colours);
    return this.tx(() => {
      const lotId = this.run(`INSERT INTO lots (brand, model, year, cc, supplier, purchase_date, purchase_ttc, sale_ttc, notes, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`, [a.brand?.trim() || '', a.model.trim(), a.year || null, a.cc || null, a.supplier || '',
        a.purchase_date || toLocalDate(this.now()), a.purchase_ttc, a.sale_ttc ?? null, a.notes || '', this.nowIso()]);
      this.insertUnits(lotId, a.colours);
      this.audit('stock_added', { lotId, model: a.model, qty: a.colours.reduce((s, c) => s + c.qty, 0) });
      return lotId;
    });
  }
  private validateColours(colours: { colour: string; qty: number }[]) {
    if (!colours?.length) throw new AppError('no_colours');
    for (const c of colours) {
      if (!c.colour) throw new AppError('no_colours');
      if (!Number.isInteger(c.qty) || c.qty <= 0 || c.qty > 2000) throw new AppError('invalid_qty');
    }
  }
  private insertUnits(lotId: number, colours: { colour: string; qty: number }[]) {
    const lot = this.one('SELECT * FROM lots WHERE id=?', [lotId]);
    if (!lot) throw new AppError('not_found');
    const now = this.nowIso();
    const rate = this.getSettings().defaultVatRate;
    for (const c of colours) {
      for (let i = 0; i < c.qty; i++) {
        this.db.run(`INSERT INTO motorcycles (lot_id, brand, model, year, colour, cc, vin, plate, km, condition, tax_scheme, supplier, purchase_date,
          purchase_ttc, purchase_vat_rate, notes, status, created_at, updated_at) VALUES (?,?,?,?,?,?,NULL,'',0,'new','normal',?,?,?,?,'','in_stock',?,?)`,
          [lotId, lot.brand, lot.model, lot.year, c.colour, lot.cc, lot.supplier, lot.purchase_date, lot.purchase_ttc, rate, now, now]);
      }
    }
  }
  addUnits(lotId: number, colours: { colour: string; qty: number }[]) {
    this.validateColours(colours);
    this.tx(() => { this.insertUnits(lotId, colours); this.audit('stock_added', { lotId, qty: colours.reduce((s, c) => s + c.qty, 0) }); });
  }
  updateLot(id: number, a: { brand?: string; model: string; year?: number | null; cc?: number | null; supplier?: string; purchase_date?: string;
    purchase_ttc: number; sale_ttc?: number | null; notes?: string }) {
    if (!a.model?.trim()) throw new AppError('required', { field: 'model' });
    if (!Number.isFinite(a.purchase_ttc) || a.purchase_ttc < 0) throw new AppError('invalid_amount', { field: 'purchase_ttc' });
    this.tx(() => {
      this.db.run('UPDATE lots SET brand=?, model=?, year=?, cc=?, supplier=?, purchase_date=?, purchase_ttc=?, sale_ttc=?, notes=? WHERE id=?',
        [a.brand?.trim() || '', a.model.trim(), a.year || null, a.cc || null, a.supplier || '', a.purchase_date || '', a.purchase_ttc, a.sale_ttc ?? null, a.notes || '', id]);
      // sold units keep their frozen sale figures; their identity follows the lot
      this.db.run(`UPDATE motorcycles SET brand=?, model=?, year=?, cc=?, supplier=?, purchase_date=?, purchase_ttc=?, updated_at=? WHERE lot_id=?`,
        [a.brand?.trim() || '', a.model.trim(), a.year || null, a.cc || null, a.supplier || '', a.purchase_date || '', a.purchase_ttc, this.nowIso(), id]);
    });
  }
  deleteLot(id: number) {
    const sold = this.one("SELECT COUNT(*) AS n FROM sale_lines l JOIN motorcycles m ON m.id=l.item_id WHERE l.type='motorcycle' AND m.lot_id=?", [id])!.n as number;
    if (sold) throw new AppError('lot_has_sales');
    this.tx(() => {
      this.db.run('DELETE FROM bike_costs WHERE lot_id=? OR motorcycle_id IN (SELECT id FROM motorcycles WHERE lot_id=?)', [id, id]);
      this.db.run('DELETE FROM motorcycles WHERE lot_id=?', [id]);
      this.db.run('DELETE FROM lots WHERE id=?', [id]);
    });
  }
  saveLotCost(c: { id?: number; lot_id: number; date: string; category: string; label: string; amount_ttc: number; vat_rate: number }): number {
    if (!Number.isFinite(c.amount_ttc) || c.amount_ttc < 0) throw new AppError('invalid_amount');
    return this.tx(() => {
      if (c.id) {
        this.db.run('UPDATE bike_costs SET date=?, category=?, label=?, amount_ttc=?, vat_rate=? WHERE id=?', [c.date, c.category, c.label, c.amount_ttc, c.vat_rate, c.id]);
        return c.id;
      }
      return this.run('INSERT INTO bike_costs (motorcycle_id, lot_id, date, category, label, amount_ttc, vat_rate) VALUES (0,?,?,?,?,?,?)',
        [c.lot_id, c.date, c.category, c.label, c.amount_ttc, c.vat_rate]);
    });
  }
  /** Chassis number and reserved / in-stock flag of one unit. */
  updateUnit(id: number, u: { vin?: string; status?: 'in_stock' | 'reserved' }) {
    this.tx(() => {
      const cur = this.one('SELECT * FROM motorcycles WHERE id=?', [id]);
      if (!cur) throw new AppError('not_found');
      if (u.vin !== undefined) this.setVin(id, u.vin);
      if (u.status && cur.status !== 'sold') this.db.run('UPDATE motorcycles SET status=?, updated_at=? WHERE id=?', [u.status, this.nowIso(), id]);
    });
  }
  private setVin(id: number, vin: string) {
    const v = vin.trim().toUpperCase();
    if (v) {
      const dup = this.one('SELECT id FROM motorcycles WHERE vin=? AND id<>?', [v, id]);
      if (dup) throw new AppError('duplicate_vin');
    }
    this.db.run('UPDATE motorcycles SET vin=?, updated_at=? WHERE id=?', [v || null, this.nowIso(), id]);
  }

  static groupKey(r: { brand?: string; model?: string; colour?: string }) {
    return [r.brand || '', r.model || '', r.colour || ''].map((x) => String(x).trim().toLowerCase()).join('|');
  }

  /** Stock grouped by brand + model + colour, units ordered oldest first (first in, first sold). */
  stockGroups(filter: { q?: string } = {}): Row[] {
    const units = this.listMotorcycles({ q: filter.q }).sort((a, b) => String(a.purchase_date || '').localeCompare(String(b.purchase_date || '')) || a.id - b.id);
    const lots = new Map(this.all('SELECT id, sale_ttc FROM lots').map((l) => [l.id, l.sale_ttc]));
    const groups = new Map<string, Row>();
    for (const u of units) {
      const k = Store.groupKey(u);
      let g = groups.get(k);
      if (!g) {
        g = { key: k, brand: u.brand, model: u.model, colour: u.colour, years: new Set(), in_stock: 0, reserved: 0, sold: 0,
          available: [] as Row[], prices: new Set<number>(), costSum: 0, costN: 0, sale_ttc: null };
        groups.set(k, g);
      }
      g[u.status] = (g[u.status] || 0) + 1;
      if (u.year) g.years.add(u.year);
      if (u.status !== 'sold') {
        g.prices.add(u.purchase_ttc);
        g.costSum += u.cost_price_ht; g.costN++;
        if (u.status === 'in_stock') {
          g.available.push({ id: u.id, vin: u.vin || '', year: u.year, sale_ttc: lots.get(u.lot_id) ?? null });
          if (g.sale_ttc === null) g.sale_ttc = lots.get(u.lot_id) ?? null;
        }
      }
    }
    return [...groups.values()].map((g) => ({
      key: g.key, brand: g.brand, model: g.model, colour: g.colour, years: [...g.years].sort(), in_stock: g.in_stock, reserved: g.reserved, sold: g.sold,
      available: g.available, sale_ttc: g.sale_ttc,
      purchase_min: g.prices.size ? Math.min(...g.prices) : null, purchase_max: g.prices.size ? Math.max(...g.prices) : null,
      cost_avg_ht: g.costN ? Math.round(g.costSum / g.costN) : null,
    })).sort((a, b) => `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`) || (b.in_stock - a.in_stock));
  }

  /** Everything about one model+colour: its units and the arrivals (lots) they came from, with lot costs. */
  groupDetail(key: string): Row {
    const units = this.listMotorcycles().filter((u) => Store.groupKey(u) === key)
      .sort((a, b) => String(a.purchase_date || '').localeCompare(String(b.purchase_date || '')) || a.id - b.id);
    if (!units.length) throw new AppError('not_found');
    const soldInfo = new Map(this.all(`SELECT l.item_id, s.datetime, l.total_ttc, l.profit_ht, i.number FROM sale_lines l JOIN sales s ON s.id=l.sale_id
      LEFT JOIN invoices i ON i.id=s.invoice_id WHERE l.type='motorcycle' AND s.status='validated'`).map((r) => [r.item_id, r]));
    const lotIds = [...new Set(units.map((u) => u.lot_id).filter(Boolean))];
    const lots = lotIds.map((id) => {
      const lot = this.one('SELECT * FROM lots WHERE id=?', [id])!;
      const colours = this.all('SELECT colour, COUNT(*) AS n FROM motorcycles WHERE lot_id=? GROUP BY colour ORDER BY n DESC', [id]);
      const costs = this.all('SELECT * FROM bike_costs WHERE lot_id=? AND motorcycle_id=0 ORDER BY date, id', [id]);
      const total = colours.reduce((s, c) => s + (c.n as number), 0);
      const hasSales = (this.one("SELECT COUNT(*) AS n FROM sale_lines l JOIN motorcycles m ON m.id=l.item_id WHERE l.type='motorcycle' AND m.lot_id=?", [id])!.n as number) > 0;
      return { ...lot, colours, costs, total, hasSales };
    });
    const u0 = units[0];
    return {
      key, brand: u0.brand, model: u0.model, colour: u0.colour, lots,
      units: units.map((u) => ({ id: u.id, lot_id: u.lot_id, vin: u.vin || '', year: u.year, status: u.status, purchase_ttc: u.purchase_ttc,
        cost_price_ht: u.cost_price_ht, purchase_date: u.purchase_date, sale: soldInfo.get(u.id) || null })),
    };
  }
  getMotorcycle(id: number): Row {
    const r = this.one('SELECT * FROM motorcycles WHERE id=?', [id]);
    if (!r) throw new AppError('not_found');
    const out = this.withBikeCost(r);
    out.costs = this.all('SELECT * FROM bike_costs WHERE motorcycle_id=? ORDER BY date, id', [id]);
    out.sale = this.one(
      `SELECT s.id, s.datetime, l.total_ttc, l.profit_ht FROM sale_lines l JOIN sales s ON s.id=l.sale_id
       WHERE l.type='motorcycle' AND l.item_id=? AND s.status='validated'`, [id]) || null;
    return out;
  }
  private validateMoto(m: MotorcycleIn) {
    if (!m.model?.trim()) throw new AppError('required', { field: 'model' });
    if (!Number.isFinite(m.purchase_ttc) || m.purchase_ttc < 0) throw new AppError('invalid_amount', { field: 'purchase_ttc' });
    if (m.vin?.trim()) {
      const dup = this.one('SELECT id FROM motorcycles WHERE vin=?', [m.vin.trim()]);
      if (dup && dup.id !== (m as any).id) throw new AppError('duplicate_vin');
    }
  }
  saveMotorcycle(m: MotorcycleIn & { id?: number }): number {
    this.validateMoto(m);
    return this.tx(() => {
      const now = this.nowIso();
      const vals = [m.brand?.trim() || '', m.model.trim(), m.year || null, m.colour || '', m.cc || null, m.vin?.trim() || null, m.plate || '',
        m.km ?? null, m.condition, m.tax_scheme, m.supplier || '', m.purchase_date || toLocalDate(this.now()), m.purchase_ttc,
        m.purchase_vat_rate, m.notes || ''];
      if (m.id) {
        const cur = this.one('SELECT status FROM motorcycles WHERE id=?', [m.id]);
        if (!cur) throw new AppError('not_found');
        const status = cur.status === 'sold' ? 'sold' : (m.status || cur.status);
        this.db.run(`UPDATE motorcycles SET brand=?, model=?, year=?, colour=?, cc=?, vin=?, plate=?, km=?, condition=?, tax_scheme=?,
          supplier=?, purchase_date=?, purchase_ttc=?, purchase_vat_rate=?, notes=?, status=?, updated_at=? WHERE id=?`, [...vals, status, now, m.id]);
        return m.id;
      }
      return this.run(`INSERT INTO motorcycles (brand, model, year, colour, cc, vin, plate, km, condition, tax_scheme, supplier, purchase_date,
        purchase_ttc, purchase_vat_rate, notes, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [...vals, m.status || 'in_stock', now, now]);
    });
  }
  deleteMotorcycle(id: number) {
    const used = this.one("SELECT COUNT(*) AS n FROM sale_lines WHERE type='motorcycle' AND item_id=?", [id])!.n as number;
    if (used) throw new AppError('bike_has_sale');
    this.tx(() => {
      this.db.run('DELETE FROM bike_costs WHERE motorcycle_id=?', [id]);
      this.db.run('DELETE FROM motorcycles WHERE id=?', [id]);
    });
  }
  saveBikeCost(c: { id?: number; motorcycle_id: number; date: string; category: string; label: string; amount_ttc: number; vat_rate: number }): number {
    if (!Number.isFinite(c.amount_ttc) || c.amount_ttc < 0) throw new AppError('invalid_amount');
    return this.tx(() => {
      if (c.id) {
        this.db.run('UPDATE bike_costs SET date=?, category=?, label=?, amount_ttc=?, vat_rate=? WHERE id=?', [c.date, c.category, c.label, c.amount_ttc, c.vat_rate, c.id]);
        return c.id;
      }
      return this.run('INSERT INTO bike_costs (motorcycle_id, date, category, label, amount_ttc, vat_rate) VALUES (?,?,?,?,?,?)',
        [c.motorcycle_id, c.date, c.category, c.label, c.amount_ttc, c.vat_rate]);
    });
  }
  deleteBikeCost(id: number) { this.tx(() => this.db.run('DELETE FROM bike_costs WHERE id=?', [id])); }

  // ---------------- parts ----------------
  listParts(filter: { q?: string; low?: boolean } = {}): Row[] {
    const where: string[] = [];
    const p: any[] = [];
    if (filter.q) { where.push("(IFNULL(reference,'') || ' ' || name || ' ' || IFNULL(category,'')) LIKE ?"); p.push(`%${filter.q}%`); }
    if (filter.low) where.push('quantity <= min_qty');
    return this.all(`SELECT * FROM parts ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY name`, p);
  }
  savePart(p: { id?: number; reference?: string; name: string; category?: string; sale_ttc: number; vat_rate: number; min_qty: number;
    initial_qty?: number; initial_cost_ht?: number }): number {
    if (!p.name?.trim()) throw new AppError('required', { field: 'name' });
    if (p.reference?.trim()) {
      const dup = this.one('SELECT id FROM parts WHERE reference=?', [p.reference.trim()]);
      if (dup && dup.id !== p.id) throw new AppError('duplicate_reference');
    }
    return this.tx(() => {
      if (p.id) {
        this.db.run('UPDATE parts SET reference=?, name=?, category=?, sale_ttc=?, vat_rate=?, min_qty=? WHERE id=?',
          [p.reference?.trim() || '', p.name.trim(), p.category || '', p.sale_ttc, p.vat_rate, p.min_qty || 0, p.id]);
        return p.id;
      }
      const id = this.run('INSERT INTO parts (reference, name, category, quantity, avg_cost_ht, sale_ttc, vat_rate, min_qty, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        [p.reference?.trim() || '', p.name.trim(), p.category || '', 0, 0, p.sale_ttc, p.vat_rate, p.min_qty || 0, this.nowIso()]);
      if (p.initial_qty && p.initial_qty > 0) this.receivePart(id, p.initial_qty, p.initial_cost_ht || 0, 'initial');
      return id;
    });
  }
  receivePart(partId: number, qty: number, unitCostHt: number, reason = ''): void {
    if (!Number.isInteger(qty) || qty <= 0) throw new AppError('invalid_qty');
    if (!Number.isFinite(unitCostHt) || unitCostHt < 0) throw new AppError('invalid_amount');
    this.tx(() => {
      const p = this.one('SELECT * FROM parts WHERE id=?', [partId]);
      if (!p) throw new AppError('not_found');
      const avg = weightedAverage(p.quantity, p.avg_cost_ht, qty, unitCostHt);
      this.db.run('UPDATE parts SET quantity=quantity+?, avg_cost_ht=? WHERE id=?', [qty, avg, partId]);
      this.run('INSERT INTO stock_movements (part_id, datetime, type, qty, unit_cost_ht, ref, reason) VALUES (?,?,?,?,?,?,?)',
        [partId, this.nowIso(), 'receipt', qty, unitCostHt, '', reason]);
    });
  }
  adjustPart(partId: number, newQty: number, reason: string): void {
    if (!Number.isInteger(newQty) || newQty < 0) throw new AppError('invalid_qty');
    if (!reason?.trim()) throw new AppError('required', { field: 'reason' });
    this.tx(() => {
      const p = this.one('SELECT * FROM parts WHERE id=?', [partId]);
      if (!p) throw new AppError('not_found');
      const delta = newQty - (p.quantity as number);
      if (delta === 0) return;
      this.db.run('UPDATE parts SET quantity=? WHERE id=?', [newQty, partId]);
      this.run('INSERT INTO stock_movements (part_id, datetime, type, qty, unit_cost_ht, ref, reason) VALUES (?,?,?,?,?,?,?)',
        [partId, this.nowIso(), 'adjustment', delta, p.avg_cost_ht, '', reason]);
    });
  }
  partMovements(partId: number): Row[] {
    return this.all('SELECT * FROM stock_movements WHERE part_id=? ORDER BY datetime DESC, id DESC', [partId]);
  }
  deletePart(id: number) {
    const used = this.one("SELECT COUNT(*) AS n FROM sale_lines WHERE type='part' AND item_id=?", [id])!.n as number;
    if (used) throw new AppError('part_has_sale');
    this.tx(() => {
      this.db.run('DELETE FROM stock_movements WHERE part_id=?', [id]);
      this.db.run('DELETE FROM parts WHERE id=?', [id]);
    });
  }

  // ---------------- customers ----------------
  listCustomers(q = ''): Row[] {
    return this.all("SELECT * FROM customers WHERE (name || ' ' || IFNULL(phone,'') || ' ' || IFNULL(ice,'')) LIKE ? ORDER BY name LIMIT 50", [`%${q}%`]);
  }

  // ---------------- sales ----------------
  /** Compute lines without saving (used for the live preview and by createSale). */
  previewSale(lines: SaleLineIn[]): { lines: Row[]; total_ttc: number; total_ht: number; total_vat: number; profit_ht: number } {
    const vat = this.vat;
    const out: Row[] = [];
    for (const l of lines) {
      const qty = l.type === 'motorcycle' ? 1 : l.qty;
      if (!Number.isInteger(qty) || qty <= 0) throw new AppError('invalid_qty');
      if (!Number.isFinite(l.unit_ttc) || l.unit_ttc < 0) throw new AppError('invalid_amount');
      const discount = l.discount_ttc || 0;
      const lineTtc = l.unit_ttc * qty - discount;
      if (lineTtc < 0) throw new AppError('invalid_discount');
      if (l.type === 'motorcycle') {
        const b = this.one('SELECT * FROM motorcycles WHERE id=?', [l.item_id]);
        if (!b) throw new AppError('not_found');
        const costs = this.unitCosts(b);
        const rate = l.vat_rate ?? this.getSettings().defaultVatRate;
        const r = motorcycleLine({ purchase_ttc: b.purchase_ttc, purchase_vat_rate: b.purchase_vat_rate, tax_scheme: b.tax_scheme, costs }, lineTtc, rate, vat);
        out.push({
          type: 'motorcycle', item_id: b.id, qty: 1, unit_ttc: l.unit_ttc, discount_ttc: discount, vat_rate: effRate(rate, vat),
          tax_scheme: b.tax_scheme,
          description: [b.brand, b.model, b.year].filter(Boolean).join(' '), colour: b.colour || '',
          vin: (l.vin !== undefined ? l.vin.trim().toUpperCase() : b.vin) || '', plate: b.plate || '', condition: b.condition, ...r, item_status: b.status,
        });
      } else {
        const p = this.one('SELECT * FROM parts WHERE id=?', [l.item_id]);
        if (!p) throw new AppError('not_found');
        const rate = l.vat_rate ?? p.vat_rate;
        const r = partLine(lineTtc, rate, qty, p.avg_cost_ht, vat);
        out.push({
          type: 'part', item_id: p.id, qty, unit_ttc: l.unit_ttc, discount_ttc: discount, vat_rate: effRate(rate, vat), tax_scheme: 'normal',
          description: p.name, reference: p.reference || '', ...r, stock: p.quantity,
        });
      }
    }
    const sum = (k: string) => out.reduce((s, x) => s + (x[k] as number), 0);
    return { lines: out, total_ttc: sum('total_ttc'), total_ht: sum('total_ht'), total_vat: sum('total_vat'), profit_ht: sum('profit_ht') };
  }

  private nextNumber(type: 'invoice' | 'credit', year: number): { number: string; seq: number } {
    const r = this.one('SELECT MAX(seq) AS m FROM invoices WHERE type=? AND year=?', [type, year]);
    const seq = ((r?.m as number) || 0) + 1;
    const prefix = type === 'invoice' ? 'F' : 'AV';
    return { number: `${prefix}${year}-${String(seq).padStart(4, '0')}`, seq };
  }

  private snapshotShop() {
    const s = this.getSettings();
    const { logo, ...shop } = s.shop; // logo is applied at print time (kept out of the frozen record)
    return { shop, vatEnabled: s.vatEnabled, footer: s.invoiceFooter, paymentTerms: s.paymentTerms, marginMention: s.marginMention };
  }

  createSale(input: SaleIn): { saleId: number; invoiceId: number; number: string } {
    if (!input.lines?.length) throw new AppError('no_lines');
    if (!input.customer?.name?.trim()) throw new AppError('required', { field: 'customer' });
    const bikeIds = input.lines.filter((l) => l.type === 'motorcycle').map((l) => l.item_id);
    if (new Set(bikeIds).size !== bikeIds.length) throw new AppError('bike_twice');
    return this.tx(() => {
      for (const l of input.lines) if (l.type === 'motorcycle' && l.vin !== undefined) this.setVin(l.item_id, l.vin);
      const pv = this.previewSale(input.lines);
      for (const l of pv.lines) {
        if (l.type === 'motorcycle' && l.item_status === 'sold') throw new AppError('bike_already_sold');
        if (l.type === 'part' && (l.stock as number) - (l.qty as number) < 0 && !input.allowNegativeStock) {
          throw new AppError('insufficient_stock', { name: l.description, stock: l.stock });
        }
      }
      // customer
      const c = input.customer;
      let customerId = c.id;
      if (customerId) {
        this.db.run('UPDATE customers SET name=?, phone=?, address=?, cin=?, ice=? WHERE id=?', [c.name.trim(), c.phone || '', c.address || '', c.cin || '', c.ice || '', customerId]);
      } else {
        customerId = this.run('INSERT INTO customers (name, phone, address, cin, ice) VALUES (?,?,?,?,?)', [c.name.trim(), c.phone || '', c.address || '', c.cin || '', c.ice || '']);
      }
      const dt = input.datetime || this.nowIso();
      const saleId = this.run(`INSERT INTO sales (datetime, customer_id, payment_method, status, total_ht, total_vat, total_ttc, notes)
        VALUES (?,?,?,?,?,?,?,?)`, [dt, customerId, input.payment_method, 'validated', pv.total_ht, pv.total_vat, pv.total_ttc, input.notes || '']);
      for (const l of pv.lines) {
        this.run(`INSERT INTO sale_lines (sale_id, type, item_id, description, qty, unit_ttc, discount_ttc, vat_rate, tax_scheme, total_ttc,
          total_ht, total_vat, cost_ht, profit_ht) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [saleId, l.type, l.item_id, l.description, l.qty, l.unit_ttc, l.discount_ttc, l.vat_rate, l.tax_scheme, l.total_ttc, l.total_ht, l.total_vat, l.cost_ht, l.profit_ht]);
        if (l.type === 'motorcycle') {
          this.db.run("UPDATE motorcycles SET status='sold', reg_status='to_do', reg_submitted=NULL, reg_done=NULL, updated_at=? WHERE id=?", [this.nowIso(), l.item_id]);
        } else {
          this.db.run('UPDATE parts SET quantity=quantity-? WHERE id=?', [l.qty, l.item_id]);
          this.run('INSERT INTO stock_movements (part_id, datetime, type, qty, unit_cost_ht, ref, reason) VALUES (?,?,?,?,?,?,?)',
            [l.item_id, dt, 'sale', -(l.qty as number), Math.round((l.cost_ht as number) / (l.qty as number)), `sale:${saleId}`, '']);
        }
      }
      const schedule = input.payment_method === 'credit' ? this.insertPlan(saleId, dt, pv.total_ttc, input.plan) : null;
      const year = Number(dt.slice(0, 4));
      const { number, seq } = this.nextNumber('invoice', year);
      const customer = this.one('SELECT * FROM customers WHERE id=?', [customerId]);
      const data = {
        ...this.snapshotShop(), number, type: 'invoice', date: dt, customer, payment_method: input.payment_method, schedule,
        lines: pv.lines.map(({ item_status, stock, ...rest }) => rest),
        totals: { ht: pv.total_ht, vat: pv.total_vat, ttc: pv.total_ttc, byRate: this.vatByRate(pv.lines) },
      };
      const invoiceId = this.run('INSERT INTO invoices (number, type, year, seq, sale_id, issue_datetime, data_json) VALUES (?,?,?,?,?,?,?)',
        [number, 'invoice', year, seq, saleId, dt, JSON.stringify(data)]);
      this.db.run('UPDATE sales SET invoice_id=? WHERE id=?', [invoiceId, saleId]);
      this.audit('sale_validated', { saleId, number, total_ttc: pv.total_ttc });
      return { saleId, invoiceId, number };
    });
  }

  private vatByRate(lines: Row[]): { rate: number; ht: number; vat: number }[] {
    const m = new Map<number, { rate: number; ht: number; vat: number }>();
    for (const l of lines) {
      if (l.vat_hidden || !l.vat_rate) continue;
      const e = m.get(l.vat_rate) || { rate: l.vat_rate, ht: 0, vat: 0 };
      e.ht += l.total_ht; e.vat += l.total_vat;
      m.set(l.vat_rate, e);
    }
    return [...m.values()].sort((a, b) => b.rate - a.rate);
  }

  cancelSale(saleId: number, reason: string): { creditNoteId: number; number: string } {
    if (!reason?.trim()) throw new AppError('required', { field: 'reason' });
    return this.tx(() => {
      const s = this.one('SELECT * FROM sales WHERE id=?', [saleId]);
      if (!s) throw new AppError('not_found');
      if (s.status === 'cancelled') throw new AppError('already_cancelled');
      const lines = this.all('SELECT * FROM sale_lines WHERE sale_id=?', [saleId]);
      const dt = this.nowIso();
      for (const l of lines) {
        if (l.type === 'motorcycle') this.db.run("UPDATE motorcycles SET status='in_stock', reg_status=NULL, reg_submitted=NULL, reg_done=NULL, updated_at=? WHERE id=?", [dt, l.item_id]);
        else {
          this.db.run('UPDATE parts SET quantity=quantity+? WHERE id=?', [l.qty, l.item_id]);
          this.run('INSERT INTO stock_movements (part_id, datetime, type, qty, unit_cost_ht, ref, reason) VALUES (?,?,?,?,?,?,?)',
            [l.item_id, dt, 'return', l.qty, Math.round(l.cost_ht / l.qty), `sale:${saleId}`, reason]);
        }
      }
      const inv = this.one('SELECT * FROM invoices WHERE id=?', [s.invoice_id]);
      const orig = JSON.parse(inv!.data_json as string);
      const year = Number(dt.slice(0, 4));
      const { number, seq } = this.nextNumber('credit', year);
      const neg = (n: number) => -n;
      const data = {
        ...orig, ...this.snapshotShop(), number, type: 'credit', date: dt, refInvoice: orig.number, reason,
        lines: orig.lines.map((l: Row) => ({ ...l, total_ttc: neg(l.total_ttc), total_ht: neg(l.total_ht), total_vat: neg(l.total_vat) })),
        totals: {
          ht: neg(orig.totals.ht), vat: neg(orig.totals.vat), ttc: neg(orig.totals.ttc),
          byRate: orig.totals.byRate.map((r: Row) => ({ rate: r.rate, ht: neg(r.ht), vat: neg(r.vat) })),
        },
      };
      const creditNoteId = this.run('INSERT INTO invoices (number, type, year, seq, sale_id, issue_datetime, data_json) VALUES (?,?,?,?,?,?,?)',
        [number, 'credit', year, seq, saleId, dt, JSON.stringify(data)]);
      this.db.run("UPDATE payments SET status='cancelled', updated_at=? WHERE sale_id=? AND status IN ('pending','bounced')", [dt, saleId]);
      this.db.run("UPDATE sales SET status='cancelled', credit_note_id=?, cancelled_at=?, cancel_reason=? WHERE id=?", [creditNoteId, dt, reason, saleId]);
      this.audit('sale_cancelled', { saleId, invoice: orig.number, creditNote: number, reason });
      return { creditNoteId, number };
    });
  }

  listSales(range?: [string, string], status?: string): Row[] {
    const where: string[] = [];
    const p: any[] = [];
    if (range) { where.push('s.datetime >= ? AND s.datetime < ?'); p.push(...range); }
    if (status) { where.push('s.status = ?'); p.push(status); }
    return this.all(`SELECT s.*, c.name AS customer_name, i.number AS invoice_number, cn.number AS credit_number,
      (SELECT SUM(profit_ht) FROM sale_lines WHERE sale_id=s.id) AS profit_ht,
      (SELECT SUM(cost_ht) FROM sale_lines WHERE sale_id=s.id) AS cost_ht,
      (SELECT IFNULL(SUM(amount),0) FROM payments WHERE sale_id=s.id AND status IN ('pending','bounced')) AS remaining,
      (SELECT COUNT(*) FROM payments WHERE sale_id=s.id AND status='bounced') AS bounced,
      (SELECT group_concat(description, ' + ') FROM sale_lines WHERE sale_id=s.id) AS summary
      FROM sales s LEFT JOIN customers c ON c.id=s.customer_id LEFT JOIN invoices i ON i.id=s.invoice_id LEFT JOIN invoices cn ON cn.id=s.credit_note_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY s.datetime DESC, s.id DESC`, p);
  }
  getSale(id: number): Row {
    const s = this.listSales().find((x) => x.id === id);
    if (!s) throw new AppError('not_found');
    s.lines = this.all('SELECT * FROM sale_lines WHERE sale_id=?', [id]);
    s.payments = this.all('SELECT * FROM payments WHERE sale_id=? ORDER BY seq, id', [id]);
    s.customer = this.one('SELECT * FROM customers WHERE id=?', [s.customer_id]);
    return s;
  }

  // ---------------- invoices ----------------
  listInvoices(year?: number): Row[] {
    return this.all(`SELECT i.id, i.number, i.type, i.year, i.sale_id, i.issue_datetime, i.pdf_path,
      json_extract(i.data_json, '$.customer.name') AS customer_name, json_extract(i.data_json, '$.totals.ttc') AS total_ttc
      FROM invoices i ${year ? 'WHERE i.year=?' : ''} ORDER BY i.issue_datetime DESC, i.id DESC`, year ? [year] : []);
  }
  getInvoice(id: number): Row {
    const i = this.one('SELECT * FROM invoices WHERE id=?', [id]);
    if (!i) throw new AppError('not_found');
    return { ...i, data: JSON.parse(i.data_json as string) };
  }
  setInvoicePdf(id: number, path: string) { this.tx(() => this.db.run('UPDATE invoices SET pdf_path=? WHERE id=?', [path, id])); }

  // ---------------- charges ----------------
  saveCharge(c: { id?: number; date: string; category: string; label: string; amount_ttc: number; vat_rate: number; notes?: string }): number {
    if (!c.date) throw new AppError('required', { field: 'date' });
    if (!Number.isFinite(c.amount_ttc) || c.amount_ttc < 0) throw new AppError('invalid_amount');
    const ht = htFromTtc(c.amount_ttc, effRate(c.vat_rate, this.vat));
    return this.tx(() => {
      if (c.id) {
        this.db.run('UPDATE charges SET date=?, category=?, label=?, amount_ttc=?, vat_rate=?, amount_ht=?, notes=? WHERE id=?',
          [c.date, c.category, c.label, c.amount_ttc, c.vat_rate, ht, c.notes || '', c.id]);
        return c.id;
      }
      return this.run('INSERT INTO charges (date, category, label, amount_ttc, vat_rate, amount_ht, notes) VALUES (?,?,?,?,?,?,?)',
        [c.date, c.category, c.label, c.amount_ttc, c.vat_rate, ht, c.notes || '']);
    });
  }
  deleteCharge(id: number) { this.tx(() => this.db.run('DELETE FROM charges WHERE id=?', [id])); }
  listCharges(range?: [string, string], category?: string): Row[] {
    const where: string[] = [];
    const p: any[] = [];
    if (range) { where.push('date >= ? AND date < ?'); p.push(range[0].slice(0, 10), range[1].slice(0, 10)); }
    if (category) { where.push('category = ?'); p.push(category); }
    return this.all(`SELECT * FROM charges ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY date DESC, id DESC`, p);
  }

  // ---------------- dashboard ----------------
  periodStats(range: [string, string]) {
    const r = this.one(`SELECT
        IFNULL(SUM(CASE WHEN l.type='motorcycle' THEN l.qty END),0) AS bikes,
        IFNULL(SUM(CASE WHEN l.type='part' THEN l.total_ttc END),0) AS parts_ttc,
        IFNULL(SUM(l.total_ttc),0) AS revenue_ttc,
        IFNULL(SUM(l.total_vat),0) AS vat,
        IFNULL(SUM(l.profit_ht),0) AS profit_ht
      FROM sale_lines l JOIN sales s ON s.id=l.sale_id WHERE s.status='validated' AND s.datetime >= ? AND s.datetime < ?`, range)!;
    const ch = this.one('SELECT IFNULL(SUM(amount_ht),0) AS ht FROM charges WHERE date >= ? AND date < ?', [range[0].slice(0, 10), range[1].slice(0, 10)])!;
    return { ...r, charges_ht: ch.ht as number, net_ht: (r.profit_ht as number) - (ch.ht as number) } as {
      bikes: number; parts_ttc: number; revenue_ttc: number; vat: number; profit_ht: number; charges_ht: number; net_ht: number;
    };
  }
  dashboard(now = this.now()) {
    const periods = Object.fromEntries((['morning', 'today', 'month', 'year'] as PeriodKey[]).map((k) => [k, this.periodStats(periodRange(k, now))]));
    const y = now.getFullYear();
    const months = Array.from({ length: 12 }, (_, m) => {
      const start = toLocalIso(new Date(y, m, 1)), end = toLocalIso(new Date(y, m + 1, 1));
      const s = this.periodStats([start, end]);
      return { month: m + 1, bikes: s.bikes, revenue_ttc: s.revenue_ttc, profit_ht: s.profit_ht, net_ht: s.net_ht };
    });
    const yr = periodRange('year', now);
    const topModels = this.all(`SELECT TRIM(IFNULL(m.brand,'') || ' ' || IFNULL(m.model, l.description)) AS model, COUNT(*) AS n, SUM(l.profit_ht) AS profit_ht
      FROM sale_lines l JOIN sales s ON s.id=l.sale_id LEFT JOIN motorcycles m ON m.id=l.item_id
      WHERE s.status='validated' AND l.type='motorcycle' AND s.datetime >= ? AND s.datetime < ? GROUP BY 1 ORDER BY n DESC, profit_ht DESC LIMIT 5`, yr);
    const stockBikes = this.listMotorcycles().filter((b) => b.status !== 'sold');
    const lowParts = this.all('SELECT id, name, reference, quantity, min_qty FROM parts WHERE quantity <= min_qty ORDER BY quantity LIMIT 10');
    const partsValue = this.one('SELECT IFNULL(SUM(MAX(quantity,0) * avg_cost_ht),0) AS v FROM parts')!.v as number;
    return {
      periods, months, topModels, lowParts, receivables: this.receivables(now),
      stock: { bikes: stockBikes.length, bikesValueHt: stockBikes.reduce((s, b) => s + b.cost_price_ht, 0), partsValueHt: partsValue },
    };
  }

  // ---------------- instalments ----------------
  private insertPlan(saleId: number, dt: string, total: number, plan?: PaymentPlanIn) {
    if (!plan) throw new AppError('plan_required');
    const dep = plan.deposit || { amount: 0, method: 'cash' };
    if (!Number.isInteger(dep.amount) || dep.amount < 0) throw new AppError('invalid_amount');
    if (!plan.instalments?.length) throw new AppError('plan_required');
    for (const i of plan.instalments) {
      if (!i.due_date || !/^\d{4}-\d{2}-\d{2}$/.test(i.due_date)) throw new AppError('required', { field: 'date' });
      if (!Number.isInteger(i.amount) || i.amount <= 0) throw new AppError('invalid_amount');
    }
    const sum = dep.amount + plan.instalments.reduce((a, i) => a + i.amount, 0);
    if (sum !== total) throw new AppError('plan_mismatch', { plan: sum, total });
    const now = this.nowIso();
    const date = dt.slice(0, 10);
    if (dep.amount > 0) {
      this.run(`INSERT INTO payments (sale_id, kind, seq, due_date, amount, method, cheque_no, bank, status, paid_date, paid_method, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [saleId, 'deposit', 0, date, dep.amount, dep.method, dep.cheque_no || '', dep.bank || '', 'paid', date, dep.method, now]);
    }
    plan.instalments.forEach((i, k) => this.run(`INSERT INTO payments (sale_id, kind, seq, due_date, amount, method, cheque_no, bank, status, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [saleId, 'instalment', k + 1, i.due_date, i.amount, i.method, i.cheque_no || '', i.bank || '', 'pending', now]));
    return {
      deposit: dep.amount > 0 ? { amount: dep.amount, method: dep.method } : null,
      instalments: plan.instalments.map((i, k) => ({ n: k + 1, due_date: i.due_date, amount: i.amount, method: i.method, cheque_no: i.cheque_no || '', bank: i.bank || '' })),
    };
  }

  /** filter: open = pending + bounced, overdue = open and due before today, due_week = open and due in the next 7 days */
  listPayments(filter: { view?: 'open' | 'overdue' | 'due_week' | 'paid' | 'bounced' | 'all'; q?: string } = {}, now = this.now()): Row[] {
    const today = toLocalDate(now);
    const in7 = toLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
    const where = ["p.kind='instalment'", "s.status='validated'"];
    const params: any[] = [];
    switch (filter.view || 'open') {
      case 'open': where.push("p.status IN ('pending','bounced')"); break;
      case 'overdue': where.push("p.status IN ('pending','bounced') AND p.due_date < ?"); params.push(today); break;
      case 'due_week': where.push("p.status='pending' AND p.due_date >= ? AND p.due_date <= ?"); params.push(today, in7); break;
      case 'paid': where.push("p.status='paid'"); break;
      case 'bounced': where.push("p.status='bounced'"); break;
      case 'all': break;
    }
    if (filter.q) { where.push("(c.name || ' ' || IFNULL(c.phone,'') || ' ' || IFNULL(p.cheque_no,'') || ' ' || IFNULL(i.number,'')) LIKE ?"); params.push(`%${filter.q}%`); }
    return this.all(`SELECT p.*, c.name AS customer_name, c.phone AS customer_phone, i.number AS invoice_number, s.datetime AS sale_datetime,
        (SELECT COUNT(*) FROM payments x WHERE x.sale_id=p.sale_id AND x.kind='instalment') AS n_total
      FROM payments p JOIN sales s ON s.id=p.sale_id LEFT JOIN customers c ON c.id=s.customer_id LEFT JOIN invoices i ON i.id=s.invoice_id
      WHERE ${where.join(' AND ')} ORDER BY ${filter.view === 'paid' ? 'p.paid_date DESC' : 'p.due_date ASC'}, p.id`, params)
      .map((r) => ({ ...r, overdue: (r.status === 'pending' || r.status === 'bounced') && r.due_date < today }));
  }

  updatePayment(id: number, u: { status?: 'pending' | 'paid' | 'bounced'; paid_date?: string; paid_method?: string; due_date?: string;
    cheque_no?: string; bank?: string; method?: string; notes?: string }) {
    this.tx(() => {
      const p = this.one('SELECT p.*, s.status AS sale_status FROM payments p JOIN sales s ON s.id=p.sale_id WHERE p.id=?', [id]);
      if (!p) throw new AppError('not_found');
      if (p.sale_status !== 'validated' || p.status === 'cancelled') throw new AppError('already_cancelled');
      const next = { ...p, ...Object.fromEntries(Object.entries(u).filter(([, v]) => v !== undefined)) };
      if (u.status === 'paid') {
        next.paid_date = u.paid_date || toLocalDate(this.now());
        next.paid_method = u.paid_method || p.method;
      } else if (u.status) { next.paid_date = null; next.paid_method = null; }
      this.db.run('UPDATE payments SET status=?, paid_date=?, paid_method=?, due_date=?, cheque_no=?, bank=?, method=?, notes=?, updated_at=? WHERE id=?',
        [next.status, next.paid_date, next.paid_method, next.due_date, next.cheque_no || '', next.bank || '', next.method, next.notes || '', this.nowIso(), id]);
      if (u.status && u.status !== p.status) this.audit(`payment_${u.status}`, { id, sale_id: p.sale_id, amount: p.amount });
    });
  }

  receivables(now = this.now()) {
    const today = toLocalDate(now);
    const in7 = toLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
    const q = (cond: string, params: any[]) => this.one(`SELECT COUNT(*) AS n, IFNULL(SUM(p.amount),0) AS amount FROM payments p JOIN sales s ON s.id=p.sale_id
      WHERE s.status='validated' AND p.kind='instalment' AND ${cond}`, params)!;
    return {
      open: q("p.status IN ('pending','bounced')", []),
      overdue: q("p.status IN ('pending','bounced') AND p.due_date < ?", [today]),
      week: q("p.status='pending' AND p.due_date >= ? AND p.due_date <= ?", [today, in7]),
      bounced: q("p.status='bounced'", []),
    } as Record<'open' | 'overdue' | 'week' | 'bounced', { n: number; amount: number }>;
  }

  // ---------------- registration (carte grise) ----------------
  listRegistrations(filter: { status?: string; q?: string } = {}): Row[] {
    const where = ["l.type='motorcycle'", "s.status='validated'"];
    const params: any[] = [];
    if (filter.status === 'open') where.push("IFNULL(m.reg_status,'to_do') <> 'done'");
    else if (filter.status) { where.push("IFNULL(m.reg_status,'to_do') = ?"); params.push(filter.status); }
    if (filter.q) { where.push("(c.name || ' ' || IFNULL(c.cin,'') || ' ' || IFNULL(m.vin,'') || ' ' || IFNULL(m.plate,'') || ' ' || m.model) LIKE ?"); params.push(`%${filter.q}%`); }
    return this.all(`SELECT m.id, m.brand, m.model, m.year, m.colour, m.cc, m.vin, m.plate, IFNULL(m.reg_status,'to_do') AS reg_status, m.reg_submitted, m.reg_done, m.reg_notes,
        s.id AS sale_id, s.datetime AS sale_datetime, c.name AS customer_name, c.cin AS customer_cin, c.phone AS customer_phone, i.number AS invoice_number, l.total_ttc
      FROM sale_lines l JOIN sales s ON s.id=l.sale_id JOIN motorcycles m ON m.id=l.item_id LEFT JOIN customers c ON c.id=s.customer_id LEFT JOIN invoices i ON i.id=s.invoice_id
      WHERE ${where.join(' AND ')} ORDER BY s.datetime DESC, m.id`, params);
  }
  updateRegistration(motoId: number, u: { reg_status?: string; plate?: string; reg_submitted?: string | null; reg_done?: string | null; reg_notes?: string }) {
    if (u.reg_status && !(REG_STATUSES as readonly string[]).includes(u.reg_status)) throw new AppError('invalid_status');
    this.tx(() => {
      const m = this.one('SELECT * FROM motorcycles WHERE id=?', [motoId]);
      if (!m || m.status !== 'sold') throw new AppError('not_found');
      const next = { ...m, ...Object.fromEntries(Object.entries(u).filter(([, v]) => v !== undefined)) };
      const today = toLocalDate(this.now());
      if (u.reg_status === 'submitted' && !next.reg_submitted) next.reg_submitted = today;
      if (u.reg_status === 'done' && !next.reg_done) next.reg_done = today;
      if (u.reg_status && u.reg_status !== 'done' && u.reg_done === undefined) next.reg_done = null;
      this.db.run('UPDATE motorcycles SET reg_status=?, plate=?, reg_submitted=?, reg_done=?, reg_notes=?, updated_at=? WHERE id=?',
        [next.reg_status || 'to_do', next.plate || '', next.reg_submitted || null, next.reg_done || null, next.reg_notes || '', this.nowIso(), motoId]);
    });
  }
  /** Everything printed on the sale certificate of one sold motorcycle. */
  saleCertificate(motoId: number) {
    const r = this.listRegistrations().find((x) => x.id === motoId);
    if (!r) throw new AppError('not_found');
    const sale = this.one('SELECT * FROM sales WHERE id=?', [r.sale_id])!;
    const customer = this.one('SELECT * FROM customers WHERE id=?', [sale.customer_id]);
    return { shop: this.getSettings().shop, customer, bike: r, sale_date: sale.datetime, invoice_number: r.invoice_number, price_ttc: r.total_ttc };
  }

  // ---------------- best sellers ----------------
  bestSellers(range?: [string, string]) {
    const where = ["s.status='validated'"];
    const params: any[] = [];
    if (range) { where.push('s.datetime >= ? AND s.datetime < ?'); params.push(...range); }
    const bikeRows = this.all(`SELECT TRIM(IFNULL(m.brand,'') || ' ' || IFNULL(m.model, l.description)) AS model, IFNULL(m.colour,'') AS colour,
        COUNT(*) AS n, SUM(l.total_ttc) AS revenue_ttc, SUM(l.profit_ht) AS profit_ht
      FROM sale_lines l JOIN sales s ON s.id=l.sale_id LEFT JOIN motorcycles m ON m.id=l.item_id
      WHERE l.type='motorcycle' AND ${where.join(' AND ')} GROUP BY 1, 2`, params);
    const models = new Map<string, Row>();
    for (const r of bikeRows) {
      const g = models.get(r.model) || { model: r.model, n: 0, revenue_ttc: 0, profit_ht: 0, colours: [] as Row[] };
      g.n += r.n; g.revenue_ttc += r.revenue_ttc; g.profit_ht += r.profit_ht;
      g.colours.push({ colour: r.colour, n: r.n });
      models.set(r.model, g);
    }
    const totalBikes = bikeRows.reduce((a, r) => a + r.n, 0);
    const ranking = [...models.values()]
      .map((g): Row => ({ ...g, avg_ttc: Math.round(g.revenue_ttc / g.n), share: totalBikes ? g.n / totalBikes : 0, colours: g.colours.sort((a: Row, b: Row) => b.n - a.n) }))
      .sort((a, b) => b.n - a.n || b.profit_ht - a.profit_ht);
    const colours = Object.entries(bikeRows.reduce((acc: Record<string, number>, r) => { acc[r.colour] = (acc[r.colour] || 0) + r.n; return acc; }, {}))
      .map(([colour, n]) => ({ colour, n })).sort((a, b) => b.n - a.n);
    const parts = this.all(`SELECT l.description AS name, SUM(l.qty) AS qty, SUM(l.total_ttc) AS revenue_ttc, SUM(l.profit_ht) AS profit_ht
      FROM sale_lines l JOIN sales s ON s.id=l.sale_id WHERE l.type='part' AND ${where.join(' AND ')} GROUP BY l.description ORDER BY qty DESC, profit_ht DESC LIMIT 20`, params);
    return { totalBikes, ranking, colours, parts };
  }

  // ---------------- restore support ----------------
  dumpAll(): Record<TableName, Row[]> {
    return Object.fromEntries(TABLES.map((t) => [t, this.all(`SELECT * FROM ${t} ORDER BY id`)])) as Record<TableName, Row[]>;
  }
  columns(table: TableName): string[] {
    return this.all(`PRAGMA table_info(${table})`).map((r) => r.name as string);
  }
  restoreAll(data: Partial<Record<TableName, Row[]>>, settings?: Partial<Settings>) {
    if (!this.isEmpty()) throw new AppError('restore_not_empty');
    this.tx(() => {
      for (const t of TABLES) {
        this.db.run(`DELETE FROM ${t}`);
        const cols = this.columns(t);
        for (const row of data[t] || []) {
          const keys = cols.filter((c) => c in row);
          this.db.run(`INSERT INTO ${t} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, keys.map((k) => row[k] ?? null));
        }
      }
      if (settings) this.setRaw('app', { ...this.getSettings(), ...settings });
      this.audit('restore', Object.fromEntries(TABLES.map((t) => [t, (data[t] || []).length])));
    });
  }
}
