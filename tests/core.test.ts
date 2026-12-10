import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { htFromTtc, motorcycleLine, partLine, periodRange, parseMoney, formatMoney, weightedAverage } from '../src/core/calc';
import { Store, AppError } from '../src/core/store';
import { amountInWords, frenchNumber, arabicNumber, englishNumber } from '../src/core/words';

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });

describe('calc', () => {
  it('HT from TTC', () => {
    expect(htFromTtc(1_200_000, 20)).toBe(1_000_000);
    expect(htFromTtc(1100, 10)).toBe(1000);
    expect(htFromTtc(999, 0)).toBe(999);
  });

  it('normal scheme bike profit', () => {
    // bought 12 000 TTC (10 000 HT), cost 600 TTC transport (500 HT), sold 18 000 TTC (15 000 HT)
    const r = motorcycleLine({ purchase_ttc: 1_200_000, purchase_vat_rate: 20, tax_scheme: 'normal', costs: [{ amount_ttc: 60_000, vat_rate: 20 }] }, 1_800_000, 20, true);
    expect(r.total_ht).toBe(1_500_000);
    expect(r.total_vat).toBe(300_000);
    expect(r.cost_ht).toBe(1_050_000);
    expect(r.profit_ht).toBe(450_000);
    expect(r.vat_hidden).toBe(false);
  });

  it('margin scheme bike: TVA on margin only', () => {
    // used bike bought 10 000 from a private person, sold 13 600 → margin 3 600, TVA = 600, profit = 3 000 − costs
    const r = motorcycleLine({ purchase_ttc: 1_000_000, purchase_vat_rate: 0, tax_scheme: 'margin', costs: [{ amount_ttc: 120_000, vat_rate: 20 }] }, 1_360_000, 20, true);
    expect(r.total_vat).toBe(60_000);
    expect(r.total_ttc).toBe(1_360_000);
    expect(r.profit_ht).toBe(300_000 - 100_000);
    expect(r.vat_hidden).toBe(true);
  });

  it('margin scheme negative margin: no TVA, loss', () => {
    const r = motorcycleLine({ purchase_ttc: 1_000_000, purchase_vat_rate: 0, tax_scheme: 'margin', costs: [] }, 900_000, 20, true);
    expect(r.total_vat).toBe(0);
    expect(r.profit_ht).toBe(-100_000);
  });

  it('shop not subject to TVA: amounts as entered', () => {
    const r = motorcycleLine({ purchase_ttc: 1_200_000, purchase_vat_rate: 20, tax_scheme: 'normal', costs: [{ amount_ttc: 60_000, vat_rate: 20 }] }, 1_800_000, 20, false);
    expect(r.total_vat).toBe(0);
    expect(r.profit_ht).toBe(1_800_000 - 1_200_000 - 60_000);
  });

  it('part line profit', () => {
    const r = partLine(2 * 60_000 - 10_000, 20, 2, 30_000, true); // 2 helmets 600 TTC, 100 discount, avg cost 300 HT
    expect(r.total_ht).toBe(Math.round(110_000 / 1.2));
    expect(r.profit_ht).toBe(r.total_ht - 60_000);
  });

  it('weighted average cost', () => {
    expect(weightedAverage(10, 1000, 10, 2000)).toBe(1500);
    expect(weightedAverage(0, 0, 5, 700)).toBe(700);
    expect(weightedAverage(-2, 1000, 4, 800)).toBe(800);
  });

  it('period boundaries: noon, midnight, new year', () => {
    const now = new Date(2026, 11, 31, 15, 30);
    expect(periodRange('morning', now)).toEqual(['2026-12-31T00:00:00', '2026-12-31T12:00:00']);
    expect(periodRange('today', now)).toEqual(['2026-12-31T00:00:00', '2027-01-01T00:00:00']);
    expect(periodRange('month', now)).toEqual(['2026-12-01T00:00:00', '2027-01-01T00:00:00']);
    expect(periodRange('year', now)).toEqual(['2026-01-01T00:00:00', '2027-01-01T00:00:00']);
  });

  it('money parse/format', () => {
    expect(parseMoney('12 500,50')).toBe(1_250_050);
    expect(parseMoney('12500.5 DH')).toBe(1_250_050);
    expect(Number.isNaN(parseMoney('abc'))).toBe(true);
    expect(formatMoney(1_250_050)).toBe('12 500,50 DH');
    expect(formatMoney(-500)).toBe('-5,00 DH');
  });
});

describe('amount in words', () => {
  it('french', () => {
    expect(frenchNumber(80)).toBe('quatre-vingts');
    expect(frenchNumber(71)).toBe('soixante et onze');
    expect(frenchNumber(200)).toBe('deux cents');
    expect(frenchNumber(280000)).toBe('deux cent quatre-vingt mille');
    expect(frenchNumber(12500)).toBe('douze mille cinq cents');
    expect(frenchNumber(1001)).toBe('mille un');
    expect(amountInWords(1_250_050, 'fr')).toBe('Douze mille cinq cents dirhams et cinquante centimes');
  });
  it('english', () => {
    expect(englishNumber(12500)).toBe('twelve thousand five hundred');
    expect(englishNumber(101)).toBe('one hundred and one');
    expect(amountInWords(100, 'en')).toBe('One dirham');
  });
  it('arabic', () => {
    expect(arabicNumber(12500)).toBe('اثنا عشر ألف وخمسمائة');
    expect(arabicNumber(3000)).toBe('ثلاثة آلاف');
    expect(arabicNumber(2000)).toBe('ألفان');
    expect(arabicNumber(25)).toBe('خمسة وعشرون');
    expect(amountInWords(1_800_000, 'ar')).toBe('ثمانية عشر ألف درهم لا غير');
  });
});

describe('store', () => {
  let s: Store;
  const now = new Date(2026, 11, 9, 10, 15); // 09/12/2026 10:15 — morning
  beforeEach(() => {
    s = new Store(SQL);
    s.now = () => now;
  });

  const addBike = (over: any = {}) => s.saveMotorcycle({
    brand: 'Yamaha', model: 'NMAX 125', year: 2026, condition: 'new', tax_scheme: 'normal', purchase_ttc: 3_000_000, purchase_vat_rate: 20, ...over,
  });

  it('sale of a bike + part, numbering, stock, dashboard', () => {
    const b = addBike();
    s.saveBikeCost({ motorcycle_id: b, date: '2026-12-01', category: 'transport', label: 'Casablanca → shop', amount_ttc: 60_000, vat_rate: 20 });
    const p = s.savePart({ name: 'Casque', reference: 'H-01', sale_ttc: 60_000, vat_rate: 20, min_qty: 2, initial_qty: 5, initial_cost_ht: 30_000 });

    const r = s.createSale({
      customer: { name: 'Ahmed B.' }, payment_method: 'cash',
      lines: [{ type: 'motorcycle', item_id: b, qty: 1, unit_ttc: 3_600_000 }, { type: 'part', item_id: p, qty: 2, unit_ttc: 60_000 }],
    });
    expect(r.number).toBe('F2026-0001');
    expect(s.getMotorcycle(b).status).toBe('sold');
    expect(s.listParts()[0].quantity).toBe(3);

    const r2 = s.createSale({ customer: { name: 'Client 2' }, payment_method: 'card', lines: [{ type: 'part', item_id: p, qty: 1, unit_ttc: 60_000 }] });
    expect(r2.number).toBe('F2026-0002');

    const d = s.dashboard(now);
    expect(d.periods.morning.bikes).toBe(1);
    expect(d.periods.today.bikes).toBe(1);
    expect(d.periods.year.bikes).toBe(1);
    // no TVA in the app: bike 3 600 000 − 3 000 000 − 60 000 = 540 000 ; parts: 3 × (60 000 − 30 000) = 90 000
    expect(d.periods.today.profit_ht).toBe(540_000 + 90_000);
    expect(d.periods.today.revenue_ttc).toBe(3_600_000 + 180_000);
  });

  it('cannot sell a sold bike twice, nor the same bike in one sale', () => {
    const b = addBike();
    s.createSale({ customer: { name: 'A' }, payment_method: 'cash', lines: [{ type: 'motorcycle', item_id: b, qty: 1, unit_ttc: 3_500_000 }] });
    expect(() => s.createSale({ customer: { name: 'B' }, payment_method: 'cash', lines: [{ type: 'motorcycle', item_id: b, qty: 1, unit_ttc: 3_500_000 }] }))
      .toThrowError(AppError);
    const b2 = addBike({ vin: 'X1' });
    expect(() => s.createSale({ customer: { name: 'B' }, payment_method: 'cash', lines: [
      { type: 'motorcycle', item_id: b2, qty: 1, unit_ttc: 1 }, { type: 'motorcycle', item_id: b2, qty: 1, unit_ttc: 1 }] })).toThrowError(/bike_twice/);
  });

  it('insufficient stock is refused unless confirmed', () => {
    const p = s.savePart({ name: 'Huile', sale_ttc: 10_000, vat_rate: 20, min_qty: 0, initial_qty: 1, initial_cost_ht: 5_000 });
    expect(() => s.createSale({ customer: { name: 'A' }, payment_method: 'cash', lines: [{ type: 'part', item_id: p, qty: 2, unit_ttc: 10_000 }] }))
      .toThrowError(/insufficient_stock/);
    s.createSale({ customer: { name: 'A' }, payment_method: 'cash', allowNegativeStock: true, lines: [{ type: 'part', item_id: p, qty: 2, unit_ttc: 10_000 }] });
    expect(s.listParts()[0].quantity).toBe(-1);
  });

  it('cancellation creates a credit note, restores stock, excluded from totals; no failed-sale gaps', () => {
    const b = addBike();
    const p = s.savePart({ name: 'Casque', sale_ttc: 60_000, vat_rate: 20, min_qty: 0, initial_qty: 1, initial_cost_ht: 30_000 });
    // a refused sale must not consume a number
    expect(() => s.createSale({ customer: { name: 'A' }, payment_method: 'cash', lines: [{ type: 'part', item_id: p, qty: 5, unit_ttc: 60_000 }] })).toThrow();
    const r = s.createSale({ customer: { name: 'A' }, payment_method: 'cash', lines: [{ type: 'motorcycle', item_id: b, qty: 1, unit_ttc: 3_600_000 }, { type: 'part', item_id: p, qty: 1, unit_ttc: 60_000 }] });
    expect(r.number).toBe('F2026-0001');
    const c = s.cancelSale(r.saleId, 'Erreur de prix');
    expect(c.number).toBe('AV2026-0001');
    expect(s.getMotorcycle(b).status).toBe('in_stock');
    expect(s.listParts()[0].quantity).toBe(1);
    expect(s.dashboard(now).periods.today.bikes).toBe(0);
    const cn = s.getInvoice(c.creditNoteId).data;
    expect(cn.totals.ttc).toBe(-3_660_000);
    expect(cn.refInvoice).toBe('F2026-0001');
    expect(() => s.cancelSale(r.saleId, 'again')).toThrowError(/already_cancelled/);
    // bike can be sold again, next number continues
    const r2 = s.createSale({ customer: { name: 'B' }, payment_method: 'cash', lines: [{ type: 'motorcycle', item_id: b, qty: 1, unit_ttc: 3_500_000 }] });
    expect(r2.number).toBe('F2026-0002');
  });

  it('sold bike cannot be deleted; VIN must be unique', () => {
    const b = addBike({ vin: 'VIN123' });
    expect(() => addBike({ vin: 'VIN123' })).toThrowError(/duplicate_vin/);
    s.createSale({ customer: { name: 'A' }, payment_method: 'cash', lines: [{ type: 'motorcycle', item_id: b, qty: 1, unit_ttc: 1 }] });
    expect(() => s.deleteMotorcycle(b)).toThrowError(/bike_has_sale/);
  });

  it('charges reduce net profit for the period', () => {
    const b = addBike();
    s.createSale({ customer: { name: 'A' }, payment_method: 'cash', lines: [{ type: 'motorcycle', item_id: b, qty: 1, unit_ttc: 3_600_000 }] });
    s.saveCharge({ date: '2026-12-05', category: 'rent', label: 'Loyer', amount_ttc: 500_000, vat_rate: 0 });
    s.saveCharge({ date: '2026-11-05', category: 'rent', label: 'Loyer', amount_ttc: 500_000, vat_rate: 0 });
    const d = s.dashboard(now);
    expect(d.periods.month.charges_ht).toBe(500_000);
    expect(d.periods.month.net_ht).toBe(600_000 - 500_000);
    expect(d.periods.year.charges_ht).toBe(1_000_000);
    expect(d.months[11].bikes).toBe(1);
  });

  it('afternoon sale is not counted in the morning', () => {
    const b = addBike();
    s.createSale({ customer: { name: 'A' }, payment_method: 'cash', datetime: '2026-12-09T12:00:00', lines: [{ type: 'motorcycle', item_id: b, qty: 1, unit_ttc: 1 }] });
    const d = s.dashboard(now);
    expect(d.periods.morning.bikes).toBe(0);
    expect(d.periods.today.bikes).toBe(1);
  });

  it('restore only into an empty store', () => {
    addBike();
    const dump = s.dumpAll();
    expect(() => s.restoreAll(dump)).toThrowError(/restore_not_empty/);
    const fresh = new Store(SQL);
    fresh.restoreAll(dump);
    expect(fresh.listMotorcycles().length).toBe(1);
  });
});

describe('stock by quantity and colour', () => {
  let s: Store;
  beforeEach(() => { s = new Store(SQL); s.now = () => new Date(2026, 11, 9, 10, 0); });

  it('creates units per colour, groups them, splits arrival costs, sells first-in first-out', () => {
    const lot = s.addStock({ brand: 'Honda', model: 'C50', year: 2026, purchase_ttc: 1_200_000, sale_ttc: 1_500_000, purchase_date: '2026-12-01',
      colours: [{ colour: 'black', qty: 100 }, { colour: 'grey', qty: 30 }] });
    const groups = s.stockGroups();
    expect(groups.map((g) => [g.colour, g.in_stock])).toEqual([['black', 100], ['grey', 30]]);
    expect(groups[0].sale_ttc).toBe(1_500_000);
    // no TVA in the app: cost = purchase price as entered
    expect(groups[0].cost_avg_ht).toBe(1_200_000);
    // transport for the whole arrival: 15 600 over 130 bikes → 120 per bike
    s.saveLotCost({ lot_id: lot, date: '2026-12-02', category: 'transport', label: 'Camion', amount_ttc: 1_560_000, vat_rate: 20 });
    expect(s.stockGroups()[0].cost_avg_ht).toBe(1_200_000 + 12_000);

    const black = s.stockGroups()[0];
    const first = black.available[0].id;
    const r = s.createSale({ customer: { name: 'A' }, payment_method: 'cash', lines: [{ type: 'motorcycle', item_id: first, qty: 1, unit_ttc: 1_500_000, vin: 'lc50abc123' }] });
    const inv = s.getInvoice(r.invoiceId).data;
    expect(inv.lines[0].vin).toBe('LC50ABC123');
    expect(inv.lines[0].colour).toBe('black');
    expect(inv.lines[0].description).toBe('Honda C50 2026');
    // profit = 15 000 − 12 000 − 120 = 2 880 ; no TVA on the invoice
    expect(inv.lines[0].profit_ht).toBe(288_000);
    expect(inv.lines[0].total_vat).toBe(0);
    expect(inv.vatEnabled).toBe(false);
    const after = s.stockGroups().find((g) => g.colour === 'black')!;
    expect(after.in_stock).toBe(99);
    expect(after.sold).toBe(1);
    expect(after.available[0].id).not.toBe(first);
    // same chassis number cannot be used twice
    expect(() => s.createSale({ customer: { name: 'B' }, payment_method: 'cash', lines: [{ type: 'motorcycle', item_id: after.available[0].id, qty: 1, unit_ttc: 1, vin: 'LC50ABC123' }] }))
      .toThrowError(/duplicate_vin/);
    expect(s.stockGroups().find((g) => g.colour === 'black')!.in_stock).toBe(99);
    // arrival with sales cannot be deleted
    expect(() => s.deleteLot(lot)).toThrowError(/lot_has_sales/);
    const d = s.groupDetail(after.key);
    expect(d.lots[0].total).toBe(130);
    expect(d.units.length).toBe(100);
  });

  it('editing the arrival price updates its unsold motorcycles; add more units later', () => {
    const lot = s.addStock({ brand: 'SYM', model: 'Orbit', purchase_ttc: 1_000_000, colours: [{ colour: 'red', qty: 2 }] });
    s.updateLot(lot, { brand: 'SYM', model: 'Orbit II', purchase_ttc: 1_100_000 });
    s.addUnits(lot, [{ colour: 'blue', qty: 3 }]);
    const g = s.stockGroups();
    expect(g.find((x) => x.colour === 'blue')!.in_stock).toBe(3);
    expect(g.every((x) => x.model === 'Orbit II')).toBe(true);
    expect(g.find((x) => x.colour === 'red')!.purchase_min).toBe(1_100_000);
    expect(() => s.addStock({ model: 'X', purchase_ttc: 1, colours: [] })).toThrowError(/no_colours/);
  });

  it('opens a v1 database and migrates it', () => {
    const v1 = new Store(SQL);
    v1.saveMotorcycle({ brand: 'Old', model: 'Bike', colour: 'Noir', condition: 'new', tax_scheme: 'normal', purchase_ttc: 100, purchase_vat_rate: 20 });
    const reopened = new Store(SQL, v1.export());
    expect(reopened.stockGroups()[0].in_stock).toBe(1);
  });
});

describe('instalments, registration, best sellers', () => {
  let s: Store;
  const now = new Date(2026, 11, 9, 10, 0);
  beforeEach(() => { s = new Store(SQL); s.now = () => now; });
  const stock = () => s.addStock({ brand: 'Honda', model: 'C50', purchase_ttc: 1_200_000, colours: [{ colour: 'black', qty: 3 }, { colour: 'grey', qty: 2 }] });

  it('sale on credit: deposit + cheques, must add up, overdue / week / bounced / paid', () => {
    stock();
    const unit = s.stockGroups()[0].available[0].id;
    const line = [{ type: 'motorcycle' as const, item_id: unit, qty: 1, unit_ttc: 1_500_000 }];
    expect(() => s.createSale({ customer: { name: 'A' }, payment_method: 'credit', lines: line })).toThrowError(/plan_required/);
    expect(() => s.createSale({ customer: { name: 'A' }, payment_method: 'credit', lines: line,
      plan: { deposit: { amount: 500_000, method: 'cash' }, instalments: [{ due_date: '2027-01-05', amount: 400_000, method: 'cheque' }] } })).toThrowError(/plan_mismatch/);
    // nothing was written by the refused sale
    expect(s.stockGroups()[0].in_stock).toBe(3);
    const r = s.createSale({ customer: { name: 'Karim', phone: '0661' }, payment_method: 'credit', lines: line, plan: {
      deposit: { amount: 500_000, method: 'cash' },
      instalments: [
        { due_date: '2026-12-05', amount: 250_000, method: 'cheque', cheque_no: '1001', bank: 'CIH' },  // overdue
        { due_date: '2026-12-12', amount: 250_000, method: 'cheque', cheque_no: '1002', bank: 'CIH' },  // this week
        { due_date: '2027-01-05', amount: 500_000, method: 'cheque', cheque_no: '1003', bank: 'CIH' },
      ] } });
    let rec = s.receivables(now);
    expect(rec.open).toEqual({ n: 3, amount: 1_000_000 });
    expect(rec.overdue).toEqual({ n: 1, amount: 250_000 });
    expect(rec.week).toEqual({ n: 1, amount: 250_000 });
    expect(s.listSales()[0].remaining).toBe(1_000_000);
    const inv = s.getInvoice(r.invoiceId).data;
    expect(inv.schedule.deposit.amount).toBe(500_000);
    expect(inv.schedule.instalments.length).toBe(3);

    const [p1, p2] = s.listPayments({ view: 'open' }, now);
    s.updatePayment(p1.id, { status: 'bounced' });
    expect(s.receivables(now).bounced.n).toBe(1);
    s.updatePayment(p1.id, { status: 'paid', paid_method: 'cash' });
    s.updatePayment(p2.id, { status: 'paid' });
    rec = s.receivables(now);
    expect(rec.open.amount).toBe(500_000);
    expect(rec.overdue.n).toBe(0);
    expect(s.listPayments({ view: 'paid' }, now).length).toBe(2);
    // cancelling the sale cancels what was still due
    s.cancelSale(r.saleId, 'retour');
    expect(s.receivables(now).open.n).toBe(0);
  });

  it('registration follow-up for sold motorcycles', () => {
    stock();
    const unit = s.stockGroups()[0].available[0].id;
    s.createSale({ customer: { name: 'A', cin: 'BE123' }, payment_method: 'cash', lines: [{ type: 'motorcycle', item_id: unit, qty: 1, unit_ttc: 1_500_000, vin: 'CH1' }] });
    let regs = s.listRegistrations({ status: 'open' });
    expect(regs.length).toBe(1);
    expect(regs[0].reg_status).toBe('to_do');
    s.updateRegistration(unit, { reg_status: 'submitted' });
    expect(s.listRegistrations()[0].reg_submitted).toBe('2026-12-09');
    s.updateRegistration(unit, { reg_status: 'done', plate: '12345-A-6' });
    regs = s.listRegistrations({ status: 'open' });
    expect(regs.length).toBe(0);
    const cert = s.saleCertificate(unit);
    expect(cert.bike.plate).toBe('12345-A-6');
    expect(cert.customer!.cin).toBe('BE123');
    expect(() => s.updateRegistration(s.stockGroups()[0].available[0].id, { reg_status: 'done' })).toThrowError(/not_found/);
  });

  it('best sellers ranking by model and colour, cancelled sales excluded', () => {
    stock();
    s.addStock({ brand: 'SYM', model: 'Jet', purchase_ttc: 1_000_000, colours: [{ colour: 'red', qty: 2 }] });
    const sell = (key: string) => {
      const g = s.stockGroups().find((x) => x.key === key)!;
      return s.createSale({ customer: { name: 'X' }, payment_method: 'cash', lines: [{ type: 'motorcycle', item_id: g.available[0].id, qty: 1, unit_ttc: 1_500_000 }] });
    };
    sell('honda|c50|black'); sell('honda|c50|black'); sell('honda|c50|grey'); const c = sell('sym|jet|red');
    s.cancelSale(c.saleId, 'x');
    const b = s.bestSellers();
    expect(b.totalBikes).toBe(3);
    expect(b.ranking.map((r) => [r.model, r.n])).toEqual([['Honda C50', 3]]);
    expect(b.ranking[0].colours).toEqual([{ colour: 'black', n: 2 }, { colour: 'grey', n: 1 }]);
    expect(b.ranking[0].share).toBe(1);
  });
});
