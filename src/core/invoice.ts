// Invoice / credit note HTML (printed to PDF by Electron). Mentions per CGI art. 145 (design §3, §6.4).
import { formatDate, formatDateTime, formatMoney } from './calc';
import { t, tCat, isRtl, type Lang } from './i18n';
import { amountInWords } from './words';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const m = (c: number) => `<bdi dir="ltr">${formatMoney(c)}</bdi>`;
const v = (x: unknown) => `<bdi>${esc(x)}</bdi>`; // user-entered values keep their own direction

export function renderInvoiceHtml(data: any, lang: Lang, fontCss = ''): string {
  const L = (k: string) => t(lang, k);
  const rtl = isRtl(lang);
  const credit = data.type === 'credit';
  const shop = data.shop || {};
  const vatOn = data.vatEnabled !== false;
  const hasMargin = vatOn && data.lines.some((l: any) => l.vat_hidden);
  const ids = [
    shop.ice && `<bdi dir="ltr">ICE : ${esc(shop.ice)}</bdi>`,
    shop.if_ && `<bdi dir="ltr">IF : ${esc(shop.if_)}</bdi>`,
    shop.rc && `<bdi dir="ltr">RC : ${esc(shop.rc)}</bdi>`,
    shop.tp && `<bdi dir="ltr">TP : ${esc(shop.tp)}</bdi>`,
    shop.cnss && `<bdi dir="ltr">CNSS : ${esc(shop.cnss)}</bdi>`,
  ].filter(Boolean);
  const c = data.customer || {};

  const rows = data.lines.map((l: any) => {
    const sub: string[] = [];
    if (l.vin) sub.push(`${L('doc_chassis')} : ${v(l.vin)}`);
    if (l.plate) sub.push(`${L('doc_plate')} : ${v(l.plate)}`);
    if (l.type === 'motorcycle' && l.condition === 'used') sub.push(L('doc_used'));
    if (l.reference) sub.push(`${L('reference')} : ${v(l.reference)}`);
    const sign = credit ? -1 : 1;
    return `<tr>
      <td class="desc"><b>${v(l.description)}${l.colour ? ` — ${esc(tCat(lang, 'col', l.colour))}` : ''}</b>${sub.length ? `<div class="sub">${sub.join(' · ')}</div>` : ''}</td>
      <td class="num">${l.qty}</td>
      <td class="num">${m(l.unit_ttc * sign)}</td>
      <td class="num">${l.discount_ttc ? m(l.discount_ttc * sign) : '—'}</td>
      ${vatOn ? `<td class="num">${l.vat_hidden ? '*' : `<bdi dir="ltr">${l.vat_rate} %</bdi>`}</td>` : ''}
      <td class="num">${m(l.total_ttc)}</td>
    </tr>`;
  }).join('');

  const vatRows = vatOn
    ? (data.totals.byRate || []).map((r: any) => `<tr><td>${L('doc_tva')} <bdi dir="ltr">${r.rate} %</bdi> (${L('doc_baseHt')} ${m(r.ht)})</td><td class="num">${m(r.vat)}</td></tr>`).join('')
    : '';
  // Margin-scheme goods: TVA is never shown to the customer, so they are totalled apart from the normal HT/TVA lines.
  const normal = data.lines.filter((l: any) => !(vatOn && l.vat_hidden));
  const marginTtc = data.lines.filter((l: any) => vatOn && l.vat_hidden).reduce((s: number, l: any) => s + l.total_ttc, 0);
  const normalHt = normal.reduce((s: number, l: any) => s + l.total_ht, 0);
  const normalVat = normal.reduce((s: number, l: any) => s + l.total_vat, 0);

  return `<!DOCTYPE html><html lang="${lang}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(data.number)}</title>
<style>
${fontCss}
@page { size: A4; margin: 14mm 14mm 22mm; }
* { box-sizing: border-box; }
body { font-family: ${rtl ? "'IBM Plex Sans Arabic', 'IBM Plex Sans'" : "'IBM Plex Sans', 'IBM Plex Sans Arabic'"}, 'Segoe UI', Tahoma, Arial, sans-serif; font-size: 10.5pt; color: #1b1f24; margin: 0; }
.top { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; }
.shop h1 { font-size: 16pt; margin: 0 0 4px; }
.shop div { line-height: 1.45; color: #3a4048; }
.logo { max-height: 70px; max-width: 180px; margin-bottom: 6px; display: block; }
.doc { text-align: end; }
.doc .title { font-size: 22pt; font-weight: 700; letter-spacing: ${rtl ? '0' : '1px'}; color: ${credit ? '#b42318' : '#24357a'}; }
.doc table td { padding: 1px 0 1px 10px; }
.boxes { display: flex; gap: 16px; margin: 18px 0 14px; }
.box { flex: 1; border: 1px solid #d5d9df; border-radius: 6px; padding: 8px 10px; line-height: 1.45; }
.box .h { font-size: 8.5pt; color: #6b7280; margin-bottom: 2px; }
table.lines { width: 100%; border-collapse: collapse; }
table.lines th { background: #f1f4f8; font-size: 9pt; text-align: start; padding: 6px; border-bottom: 1px solid #c9ced6; }
table.lines td { padding: 6px; border-bottom: 1px solid #eceff3; vertical-align: top; }
.num { text-align: end; white-space: nowrap; font-variant-numeric: tabular-nums; }
th.num { text-align: end; }
.sub { font-size: 8.5pt; color: #5b6270; margin-top: 2px; }
.totals { display: flex; justify-content: flex-end; margin-top: 12px; }
.totals table { min-width: 300px; border-collapse: collapse; }
.totals td { padding: 4px 6px; }
.totals .grand td { font-weight: 700; font-size: 12pt; border-top: 2px solid #1b1f24; }
.words { margin-top: 14px; }
.words b { display: block; }
.note { margin-top: 10px; font-size: 9pt; color: #3a4048; }
.nw { white-space: nowrap; }
.sched { margin-top: 14px; max-width: 520px; }
.sched td { padding: 4px 6px; }
bdi { unicode-bidi: isolate; }
</style></head><body>
<div class="top">
  <div class="shop">
    ${shop.logo ? `<img class="logo" src="${shop.logo}">` : ''}
    <h1>${v(shop.name)}</h1>
    <div>${v(shop.address)}${shop.city ? `, ${v(shop.city)}` : ''}</div>
    ${shop.phone ? `<div>${L('doc_tel')} <bdi dir="ltr">${esc(shop.phone)}</bdi>${shop.email ? ` · ${v(shop.email)}` : ''}</div>` : ''}
    <div>${ids.join(' · ')}</div>
  </div>
  <div class="doc">
    <div class="title">${credit ? L('doc_credit') : L('doc_invoice')}</div>
    <table><tr><td>${L('doc_no')}</td><td class="nw"><b>${v(data.number)}</b></td></tr>
    <tr><td>${L('doc_date')}</td><td class="nw"><bdi dir="ltr">${formatDate(data.date)}</bdi></td></tr>
    ${credit ? `<tr><td>${L('doc_refInvoice')}</td><td class="nw"><b>${v(data.refInvoice)}</b></td></tr>` : ''}</table>
  </div>
</div>
<div class="boxes">
  <div class="box"><div class="h">${L('doc_billedTo')}</div>
    <b>${v(c.name)}</b>
    ${c.address ? `<div>${v(c.address)}</div>` : ''}
    ${c.phone ? `<div>${L('doc_tel')} <bdi dir="ltr">${esc(c.phone)}</bdi></div>` : ''}
    ${c.ice ? `<div>ICE : ${v(c.ice)}</div>` : ''}
    ${c.cin ? `<div>${L('cin')} : ${v(c.cin)}</div>` : ''}
  </div>
  <div class="box"><div class="h">${L('doc_payment')}</div>${esc(tCat(lang, 'pm', data.payment_method))}
    ${credit && data.reason ? `<div class="h" style="margin-top:6px">${L('reason')}</div>${v(data.reason)}` : ''}
  </div>
</div>
<table class="lines"><thead><tr>
  <th>${L('doc_description')}</th><th class="num">${L('doc_qty')}</th><th class="num">${L('doc_unit')}</th>
  <th class="num">${L('doc_discount')}</th>${vatOn ? `<th class="num">${L('doc_tva')}</th>` : ''}<th class="num">${L('doc_total')}</th>
</tr></thead><tbody>${rows}</tbody></table>
<div class="totals"><table>
  ${vatOn && normal.length ? `<tr><td>${L('doc_totalHt')}</td><td class="num">${m(normalHt)}</td></tr>${vatRows}
  <tr><td>${L('doc_totalVat')}</td><td class="num">${m(normalVat)}</td></tr>` : ''}
  ${hasMargin ? `<tr><td>${L('doc_marginGoods')} *</td><td class="num">${m(marginTtc)}</td></tr>` : ''}
  <tr class="grand"><td>${credit ? L('doc_totalCredit') : L('doc_totalTtc')}</td><td class="num">${m(data.totals.ttc)}</td></tr>
</table></div>
<div class="words">${credit ? L('doc_wordsCredit') : L('doc_words')}<b>${esc(amountInWords(data.totals.ttc, lang))}</b></div>
${data.schedule && !credit ? renderSchedule(data.schedule, lang) : ''}
${hasMargin ? `<div class="note">* ${esc((data.marginMention || {})[lang] || '')}</div>` : ''}
${!vatOn ? `<div class="note">${L('doc_notVat')}</div>` : ''}
${data.paymentTerms ? `<div class="note">${v(data.paymentTerms)}</div>` : ''}
</body></html>`;
}

export { formatDateTime };

/** Footer printed in the bottom margin of every page (Chromium footerTemplate: inline styles, no web fonts). */
export function renderInvoiceFooter(data: any, lang: Lang): string {
  const shop = data.shop || {};
  const ids = [shop.ice && `ICE ${esc(shop.ice)}`, shop.if_ && `IF ${esc(shop.if_)}`, shop.rc && `RC ${esc(shop.rc)}`, shop.tp && `TP ${esc(shop.tp)}`, shop.cnss && `CNSS ${esc(shop.cnss)}`].filter(Boolean).join(' — ');
  const line1 = [esc(shop.name), [esc(shop.address), esc(shop.city)].filter(Boolean).join(', '), ids].filter(Boolean).join(' — ');
  return `<div dir="${isRtl(lang) ? 'rtl' : 'ltr'}" style="width:100%;margin:0 14mm;font-family:'Segoe UI',Tahoma,Arial,sans-serif;font-size:7.5px;color:#5b6270;border-top:1px solid #d5d9df;padding-top:4px;display:flex;gap:10px;">
<div style="flex:1;text-align:center;unicode-bidi:plaintext">${line1}${data.footer ? `<br>${esc(data.footer)}` : ''}</div>
<div style="white-space:nowrap" dir="ltr"><span class="pageNumber"></span>/<span class="totalPages"></span></div></div>`;
}

function renderSchedule(sc: any, lang: Lang): string {
  const L = (k: string, p?: Record<string, unknown>) => t(lang, k, p);
  const n = sc.instalments.length;
  const rows = sc.instalments.map((i: any) => `<tr><td>${L('instalmentN', { n: i.n, t: n })}</td><td class="num"><bdi dir="ltr">${formatDate(i.due_date)}</bdi></td>
    <td>${esc(tCat(lang, 'pm', i.method))}${i.cheque_no ? ` <bdi dir="ltr">${esc(i.cheque_no)}</bdi>` : ''}${i.bank ? ` — <bdi>${esc(i.bank)}</bdi>` : ''}</td><td class="num">${m(i.amount)}</td></tr>`).join('');
  const rest = sc.instalments.reduce((a: number, i: any) => a + i.amount, 0);
  return `<div class="sched"><b>${L('planTitle')}</b>
  <table class="lines" style="margin-top:4px">
    ${sc.deposit ? `<tr><td>${L('deposit')}</td><td></td><td>${esc(tCat(lang, 'pm', sc.deposit.method))}</td><td class="num">${m(sc.deposit.amount)}</td></tr>` : ''}
    ${rows}
    <tr><td colspan="3"><b>${L('remaining')}</b></td><td class="num"><b>${m(rest)}</b></td></tr>
  </table></div>`;
}

/** Sale certificate for one sold motorcycle (given to the customer for the registration file). */
export function renderSaleCertificate(d: any, lang: Lang, fontCss = ''): string {
  const L = (k: string, p?: Record<string, unknown>) => t(lang, k, p);
  const rtl = isRtl(lang);
  const shop = d.shop || {}, c = d.customer || {}, b = d.bike || {};
  const row = (label: string, value: unknown, ltr = false) => `<tr><th>${label}</th><td>${value === null || value === undefined || value === '' ? '—' : ltr ? `<bdi dir="ltr">${esc(value)}</bdi>` : v(value)}</td></tr>`;
  const ids = [shop.ice && `ICE : ${esc(shop.ice)}`, shop.if_ && `IF : ${esc(shop.if_)}`, shop.rc && `RC : ${esc(shop.rc)}`, shop.tp && `TP : ${esc(shop.tp)}`]
    .filter(Boolean).map((x) => `<bdi dir="ltr">${x}</bdi>`).join(' &nbsp; ');
  return `<!DOCTYPE html><html lang="${lang}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${esc(L('cert_title'))}</title><style>
${fontCss}
@page { size: A4; margin: 12mm 15mm; }
body { font-family: ${rtl ? "'IBM Plex Sans Arabic', 'IBM Plex Sans'" : "'IBM Plex Sans', 'IBM Plex Sans Arabic'"}, 'Segoe UI', Tahoma, Arial, sans-serif; font-size: 10.5pt; color: #1b1f24; margin: 0; }
bdi { unicode-bidi: isolate; }
.head { display: flex; justify-content: space-between; gap: 20px; border-bottom: 2px solid #24357a; padding-bottom: 10px; }
.head h1 { font-size: 15pt; margin: 0 0 4px; }
.logo { max-height: 60px; max-width: 160px; }
h2 { text-align: center; font-size: 17pt; letter-spacing: ${rtl ? 0 : '1px'}; margin: 18px 0 10px; color: #24357a; }
h3 { font-size: 10.5pt; margin: 12px 0 4px; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: start; padding: 4px 8px; border: 1px solid #d5d9df; vertical-align: top; }
th { width: 38%; background: #f3f5f9; font-weight: 600; }
.sign { display: flex; gap: 30px; margin-top: 16px; page-break-inside: avoid; }
.sign div { flex: 1; border: 1px dashed #9aa1ad; height: 95px; padding: 8px; font-size: 9.5pt; color: #4a5468; }
</style></head><body>
<div class="head"><div>${shop.logo ? `<img class="logo" src="${shop.logo}"><br>` : ''}<h1>${v(shop.name)}</h1>
<div>${v(shop.address)}${shop.city ? `, ${v(shop.city)}` : ''}</div>${shop.phone ? `<div>${L('doc_tel')} <bdi dir="ltr">${esc(shop.phone)}</bdi></div>` : ''}<div>${ids}</div></div></div>
<h2>${L('cert_title')}</h2>
<p>${esc(L('cert_intro', { shop: shop.name || '' }))}</p>
<h3>${L('cert_buyer')}</h3>
<table>${row(L('customerName'), c.name)}${row(L('cin'), c.cin, true)}${row(L('address'), c.address)}${row(L('phone'), c.phone, true)}${c.ice ? row('ICE', c.ice, true) : ''}</table>
<h3>${L('cert_vehicle')}</h3>
<table>${row(L('cert_kind'), L('cert_motorcycle'))}${row(L('brand'), b.brand)}${row(L('model'), b.model)}${row(L('year'), b.year, true)}
${row(L('colour'), b.colour ? tCat(lang, 'col', b.colour) : '')}${row(L('cc'), b.cc, true)}${row(L('vin'), b.vin, true)}${b.plate ? row(L('plateNo'), b.plate, true) : ''}</table>
<h3>${L('cert_sale')}</h3>
<table>${row(L('date'), formatDate(d.sale_date), true)}${row(L('invoice'), d.invoice_number, true)}<tr><th>${L('totalTtc')}</th><td>${m(d.price_ttc)}</td></tr></table>
<p style="margin-top:14px">${L('cert_madeAt', { city: `<bdi>${esc(shop.city || '……')}</bdi>`, date: `<bdi dir="ltr">${formatDate(d.sale_date)}</bdi>` })}</p>
<div class="sign"><div>${L('cert_sellerSign')}</div><div>${L('cert_buyerSign')}</div></div>
</body></html>`;
}
