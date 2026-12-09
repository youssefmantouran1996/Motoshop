// Pure calculation rules (design §6.3). All money is integer centimes; rates are percentages (20, 10, 0).

export type TaxScheme = 'normal' | 'margin';

/** HT from TTC for a given rate, rounded to the centime. */
export function htFromTtc(ttc: number, rate: number): number {
  if (!rate) return ttc;
  return Math.round((ttc * 100) / (100 + rate));
}

export function vatFromTtc(ttc: number, rate: number): number {
  return ttc - htFromTtc(ttc, rate);
}

export interface BikeCostInput { amount_ttc: number; vat_rate: number }

export interface BikeInput {
  purchase_ttc: number;
  purchase_vat_rate: number;
  tax_scheme: TaxScheme;
  costs: BikeCostInput[];
}

/** Effective rate: 0 when the shop is not subject to TVA. */
export function effRate(rate: number, vatEnabled: boolean): number {
  return vatEnabled ? rate : 0;
}

/** Cost price HT of a bike: purchase (HT if deductible) + costs HT. */
export function bikeCostHt(bike: BikeInput, vatEnabled: boolean): { purchaseHt: number; costsHt: number; totalHt: number } {
  const purchaseHt =
    bike.tax_scheme === 'margin' || !vatEnabled
      ? bike.purchase_ttc // margin scheme: no TVA deduction on the purchase
      : htFromTtc(bike.purchase_ttc, bike.purchase_vat_rate);
  const costsHt = bike.costs.reduce((s, c) => s + htFromTtc(c.amount_ttc, effRate(c.vat_rate, vatEnabled)), 0);
  return { purchaseHt, costsHt, totalHt: purchaseHt + costsHt };
}

export interface LineResult {
  total_ttc: number;
  total_ht: number;
  total_vat: number;
  cost_ht: number;
  profit_ht: number;
  /** margin-scheme lines show no separate TVA on the invoice */
  vat_hidden: boolean;
}

/** Motorcycle sale line. saleTtc already net of discount. */
export function motorcycleLine(bike: BikeInput, saleTtc: number, saleRate: number, vatEnabled: boolean): LineResult {
  const { purchaseHt, costsHt, totalHt } = bikeCostHt(bike, vatEnabled);
  const rate = effRate(saleRate, vatEnabled);
  if (bike.tax_scheme === 'margin' && vatEnabled) {
    // CGI art. 125 bis: TVA on the margin (selling price − purchase price), TTC basis.
    const margin = saleTtc - bike.purchase_ttc;
    const vat = margin > 0 ? vatFromTtc(margin, rate) : 0;
    const totalHtLine = saleTtc - vat;
    return {
      total_ttc: saleTtc,
      total_ht: totalHtLine,
      total_vat: vat,
      cost_ht: totalHt,
      profit_ht: margin - vat - costsHt,
      vat_hidden: true,
    };
  }
  const ht = htFromTtc(saleTtc, rate);
  return {
    total_ttc: saleTtc,
    total_ht: ht,
    total_vat: saleTtc - ht,
    cost_ht: purchaseHt + costsHt,
    profit_ht: ht - totalHt,
    vat_hidden: false,
  };
}

/** Part sale line. lineTtc = unit × qty − discount. */
export function partLine(lineTtc: number, rate: number, qty: number, avgCostHt: number, vatEnabled: boolean): LineResult {
  const r = effRate(rate, vatEnabled);
  const ht = htFromTtc(lineTtc, r);
  const cost = avgCostHt * qty;
  return { total_ttc: lineTtc, total_ht: ht, total_vat: lineTtc - ht, cost_ht: cost, profit_ht: ht - cost, vat_hidden: false };
}

/** Weighted average purchase cost after a receipt. */
export function weightedAverage(qtyOnHand: number, avgCost: number, inQty: number, unitCost: number): number {
  const base = Math.max(qtyOnHand, 0);
  if (base + inQty <= 0) return unitCost;
  return Math.round((base * avgCost + inQty * unitCost) / (base + inQty));
}

// ---------- dates (local time, stored as 'YYYY-MM-DDTHH:mm:ss') ----------

const pad = (n: number) => String(n).padStart(2, '0');

export function toLocalIso(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function toLocalDate(d: Date): string {
  return toLocalIso(d).slice(0, 10);
}

export type PeriodKey = 'morning' | 'today' | 'month' | 'year';

/** [start, end) as local ISO strings. */
export function periodRange(key: PeriodKey, now: Date): [string, string] {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  switch (key) {
    case 'morning':
      return [toLocalIso(new Date(y, m, d, 0, 0, 0)), toLocalIso(new Date(y, m, d, 12, 0, 0))];
    case 'today':
      return [toLocalIso(new Date(y, m, d)), toLocalIso(new Date(y, m, d + 1))];
    case 'month':
      return [toLocalIso(new Date(y, m, 1)), toLocalIso(new Date(y, m + 1, 1))];
    case 'year':
      return [toLocalIso(new Date(y, 0, 1)), toLocalIso(new Date(y + 1, 0, 1))];
  }
}

/** Parse amount typed by a user ("12 500,50", "12500.5") into centimes. NaN if invalid. */
export function parseMoney(input: string | number): number {
  if (typeof input === 'number') return Math.round(input * 100);
  const s = input.replace(/[\s  ]/g, '').replace(/DH|MAD|د\.م\.?|درهم/gi, '').replace(',', '.');
  if (s === '' || !/^-?\d+(\.\d{0,2})?$/.test(s)) return NaN;
  return Math.round(parseFloat(s) * 100);
}

/** Format centimes as "12 500,00 DH" (Western digits in every language). */
export function formatMoney(c: number, withCurrency = true): string {
  const neg = c < 0;
  const abs = Math.abs(c);
  const int = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const dec = pad(abs % 100);
  return `${neg ? '-' : ''}${int},${dec}${withCurrency ? ' DH' : ''}`;
}

export function formatDate(iso: string): string {
  if (!iso) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

export function formatDateTime(iso: string): string {
  if (!iso) return '';
  return `${formatDate(iso)} ${iso.slice(11, 16)}`;
}
