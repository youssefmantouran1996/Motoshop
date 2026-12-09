// Amount in words for invoices — French, English, Arabic (Moroccan dirham / centimes).
import type { Lang } from './i18n';

// ---------------- French ----------------
const FR_UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix',
  'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const FR_TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];

function fr99(n: number): string {
  if (n < 20) return FR_UNITS[n];
  const t = Math.floor(n / 10), u = n % 10;
  if (t <= 6) {
    if (u === 0) return FR_TENS[t];
    if (u === 1) return `${FR_TENS[t]} et un`;
    return `${FR_TENS[t]}-${FR_UNITS[u]}`;
  }
  if (t === 7) return u === 1 ? 'soixante et onze' : `soixante-${FR_UNITS[10 + u]}`;
  if (t === 8) return u === 0 ? 'quatre-vingts' : `quatre-vingt-${FR_UNITS[u]}`;
  return `quatre-vingt-${FR_UNITS[10 + u]}`; // 90-99
}

function fr999(n: number, final: boolean): string {
  const h = Math.floor(n / 100), r = n % 100;
  let s = '';
  if (h > 0) {
    s = h === 1 ? 'cent' : `${FR_UNITS[h]} cent${r === 0 && final ? 's' : ''}`;
    if (r) s += ' ';
  }
  if (r) {
    let w = fr99(r);
    if (!final && w === 'quatre-vingts') w = 'quatre-vingt';
    s += w;
  }
  return s;
}

export function frenchNumber(n: number): string {
  if (n === 0) return 'zéro';
  const parts: string[] = [];
  const billions = Math.floor(n / 1e9), millions = Math.floor((n % 1e9) / 1e6), thousands = Math.floor((n % 1e6) / 1000), rest = n % 1000;
  if (billions) parts.push(`${fr999(billions, true)} milliard${billions > 1 ? 's' : ''}`);
  if (millions) parts.push(`${fr999(millions, true)} million${millions > 1 ? 's' : ''}`);
  if (thousands) parts.push(thousands === 1 ? 'mille' : `${fr999(thousands, false)} mille`);
  if (rest) parts.push(fr999(rest, true));
  return parts.join(' ');
}

// ---------------- English ----------------
const EN_UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function en999(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  const out: string[] = [];
  if (h) out.push(`${EN_UNITS[h]} hundred`);
  if (r) {
    const w = r < 20 ? EN_UNITS[r] : EN_TENS[Math.floor(r / 10)] + (r % 10 ? `-${EN_UNITS[r % 10]}` : '');
    out.push(h ? `and ${w}` : w);
  }
  return out.join(' ');
}

export function englishNumber(n: number): string {
  if (n === 0) return 'zero';
  const scales: [number, string][] = [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
  const out: string[] = [];
  let rest = n;
  for (const [v, name] of scales) {
    const q = Math.floor(rest / v);
    if (q) { out.push(`${en999(q)} ${name}`); rest %= v; }
  }
  if (rest) out.push(en999(rest));
  return out.join(' ');
}

// ---------------- Arabic ----------------
const AR_UNITS = ['صفر', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة',
  'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const AR_TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const AR_HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

function ar99(n: number): string {
  if (n < 20) return AR_UNITS[n];
  const u = n % 10, t = Math.floor(n / 10);
  return u ? `${AR_UNITS[u]} و${AR_TENS[t]}` : AR_TENS[t];
}

function ar999(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  const out: string[] = [];
  if (h) out.push(AR_HUNDREDS[h]);
  if (r) out.push(ar99(r));
  return out.join(' و');
}

function arScale(q: number, one: string, two: string, plural: string, accusative: string): string {
  if (q === 1) return one;
  if (q === 2) return two;
  if (q >= 3 && q <= 10) return `${ar999(q)} ${plural}`;
  return `${ar999(q)} ${accusative}`;
}

export function arabicNumber(n: number): string {
  if (n === 0) return 'صفر';
  const out: string[] = [];
  const millions = Math.floor(n / 1e6), thousands = Math.floor((n % 1e6) / 1000), rest = n % 1000;
  if (millions) out.push(arScale(millions, 'مليون', 'مليونان', 'ملايين', 'مليون'));
  if (thousands) out.push(arScale(thousands, 'ألف', 'ألفان', 'آلاف', 'ألف'));
  if (rest) out.push(ar999(rest));
  return out.join(' و');
}

/** "douze mille cinq cents dirhams et cinquante centimes" etc. */
export function amountInWords(centimes: number, lang: Lang): string {
  const abs = Math.abs(centimes);
  const dh = Math.floor(abs / 100), cts = abs % 100;
  if (lang === 'fr') {
    let s = `${frenchNumber(dh)} dirham${dh > 1 ? 's' : ''}`;
    if (cts) s += ` et ${frenchNumber(cts)} centime${cts > 1 ? 's' : ''}`;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  if (lang === 'en') {
    let s = `${englishNumber(dh)} dirham${dh === 1 ? '' : 's'}`;
    if (cts) s += ` and ${englishNumber(cts)} centime${cts === 1 ? '' : 's'}`;
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  let s = `${arabicNumber(dh)} درهم`;
  if (cts) s += ` و${arabicNumber(cts)} سنتيم`;
  return `${s} لا غير`;
}
