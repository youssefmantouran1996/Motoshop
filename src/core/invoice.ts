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
    shop.ice && `ICE : ${v(shop.ice)}`,
    shop.if_ && `IF : ${v(shop.if_)}`,
    shop.rc && `RC : ${v(shop.rc)}`,
    shop.tp && `TP : ${v(shop.tp)}`,
    shop.cnss && `CNSS : ${v(shop.cnss)}`,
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
