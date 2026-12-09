import { useEffect, useState } from 'react';
import { LANGS, tCat, type Lang } from '../../core/i18n';
import { ApiError, call } from '../api';
import { Field, Modal, Money, MoneyInput, RateSelect, Swatch, useApp, useLoad } from '../ui';

interface Line { key: number; type: 'motorcycle' | 'part'; item_id: number | null; group?: string | null; vin?: string; qty: number; unit_ttc: number | null; discount_ttc: number | null; vat_rate: number }
const PAYMENTS = ['cash', 'card', 'transfer', 'cheque', 'credit', 'other'];
let keySeq = 1;

export function NewSale() {
  const { t, lang, settings, params, go, fail, confirm } = useApp();
  const [groups] = useLoad<any[]>(() => call('stockGroups', {}), []);
  const [parts] = useLoad<any[]>(() => call('listParts', {}), []);
  const [customers] = useLoad<any[]>(() => call('listCustomers', ''), []);
  const [lines, setLines] = useState<Line[]>(() =>
    params.group ? [{ key: keySeq++, type: 'motorcycle', item_id: null, group: String(params.group), qty: 1, unit_ttc: null, discount_ttc: null, vat_rate: settings.defaultVatRate }] : []);
  // prefill the selling price of a line opened from the stock page once groups are loaded
  useEffect(() => {
    if (!groups) return;
    setLines((ls) => ls.map((l) => (l.type === 'motorcycle' && l.group && l.unit_ttc === null ? { ...l, unit_ttc: groups.find((g) => g.key === l.group)?.sale_ttc ?? null } : l)));
  }, [groups]);
  const [cust, setCust] = useState<any>({ name: '', phone: '', address: '', cin: '', ice: '' });
  const [payment, setPayment] = useState('cash');
  const [notes, setNotes] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<any>(null);

  // each motorcycle line takes the next unit of its model+colour (oldest first)
  const used: Record<string, number> = {};
  const resolved: Line[] = lines.map((l) => {
    if (l.type !== 'motorcycle') return l;
    const g = groups?.find((x) => x.key === l.group);
    if (!g) return { ...l, item_id: null };
    const k = used[g.key] || 0;
    used[g.key] = k + 1;
    const unit = g.available[k];
    return { ...l, item_id: unit ? unit.id : null, vin: l.vin ?? unit?.vin ?? '' };
  });
  const ready = resolved.filter((l) => l.item_id && l.unit_ttc !== null && l.qty > 0);
  const linePayload = (l: Line) => ({ type: l.type, item_id: l.item_id, qty: l.qty, unit_ttc: l.unit_ttc ?? NaN, discount_ttc: l.discount_ttc || 0, vat_rate: l.vat_rate,
    ...(l.type === 'motorcycle' ? { vin: l.vin || '' } : {}) });

  useEffect(() => {
    if (!ready.length) { setPreview(null); return; }
    const h = setTimeout(() => {
      call('previewSale', ready.map(linePayload))
        .then(setPreview).catch(() => setPreview(null));
    }, 150);
    return () => clearTimeout(h);
  }, [JSON.stringify(ready)]);

  const upd = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const addLine = (type: 'motorcycle' | 'part') => setLines((ls) => [...ls, { key: keySeq++, type, item_id: null, qty: 1, unit_ttc: null, discount_ttc: null, vat_rate: settings.defaultVatRate }]);
  const pickCustomer = (name: string) => {
    const c = customers?.find((x) => x.name === name);
    setCust(c ? { ...c } : { ...cust, name });
  };

  const submit = async (allowNegativeStock = false) => {
    if (!allowNegativeStock && !(await confirm(t('validateConfirm')))) return;
    setBusy(true);
    try {
      const r = await call('createSale', {
        customer: cust, payment_method: payment, notes, allowNegativeStock,
        lines: resolved.filter((l) => l.item_id).map(linePayload),
      });
      setDone(r);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'insufficient_stock') {
        setBusy(false);
        if (await confirm(t('negativeStockConfirm', e.params))) return submit(true);
        return;
      }
      fail(e);
    } finally { setBusy(false); }
  };

  const pv = (i: number) => { const j = ready.findIndex((r) => r.key === lines[i].key); return j < 0 ? undefined : preview?.lines?.[j]; };

  return (
    <>
      <div className="page-head"><h1>{t('nav_newSale')}</h1></div>
      <div className="sale">
        <section className="panel">
          <div className="panel-h">{t('saleItems')}<span style={{ flex: 1 }} />
            <button className="btn small" onClick={() => addLine('motorcycle')}>{t('addBike')}</button>
            <button className="btn small" onClick={() => addLine('part')}>{t('addPart')}</button>
          </div>
          {lines.length === 0 ? <div className="empty">{t('newSaleHint')}<br />
            <div className="row" style={{ justifyContent: 'center', marginTop: 10 }}>
              <button className="btn primary" onClick={() => addLine('motorcycle')}>{t('addBike')}</button>
              <button className="btn" onClick={() => addLine('part')}>{t('addPart')}</button>
            </div></div> : (
            <table className="t lines">
              <thead><tr>
                <th>{t('item')}</th><th style={{ width: 70 }}>{t('quantity')}</th><th style={{ width: 128 }}>{t('unitPriceTtc')}</th><th style={{ width: 108 }}>{t('discountTtc')}</th>
                {settings.vatEnabled && <th style={{ width: 96 }}>{t('vatRate')}</th>}<th className="num" style={{ width: 200 }}>{t('lineTotal')}</th><th style={{ width: 36 }}></th>
              </tr></thead>
              <tbody>
                {lines.map((l, i) => {
                  const p = pv(i);
                  return (
                    <tr key={l.key}>
                      <td>
                        {l.type === 'motorcycle' ? (
                          <>
                            <select className="in" value={l.group ?? ''} onChange={(e) => {
                              const g = groups?.find((x) => x.key === e.target.value);
                              upd(l.key, { group: g?.key ?? null, vin: undefined, unit_ttc: l.unit_ttc ?? g?.sale_ttc ?? null });
                            }}>
                              <option value="">{t('chooseModel')}</option>
                              {groups?.filter((g) => g.in_stock > 0 || g.key === l.group).map((g) => (
                                <option key={g.key} value={g.key}>{g.brand} {g.model} — {tCat(lang, 'col', g.colour)} ({g.in_stock})</option>
                              ))}
                            </select>
                            {l.group && (resolved[i].item_id ? (
                              <div className="row" style={{ marginTop: 6, flexWrap: 'nowrap' }}>
                                {groups?.find((g) => g.key === l.group) && <Swatch colour={groups.find((g) => g.key === l.group).colour} withName={false} />}
                                <input className="in" dir="ltr" style={{ height: 30, fontSize: 13 }} placeholder={t('vinAtSale')} value={resolved[i].vin || ''}
                                  onChange={(e) => upd(l.key, { vin: e.target.value.toUpperCase() })} />
                              </div>
                            ) : <div className="small loss">{t('noneInStock')}</div>)}
                          </>
                        ) : (
                          <select className="in" value={l.item_id ?? ''} onChange={(e) => {
                            const part = parts?.find((x) => x.id === Number(e.target.value));
                            upd(l.key, { item_id: part?.id ?? null, unit_ttc: part ? part.sale_ttc : null, vat_rate: part ? part.vat_rate : l.vat_rate });
                          }}>
                            <option value="">{t('choosePart')}</option>
                            {parts?.map((x) => <option key={x.id} value={x.id}>{x.name}{x.reference ? ` (${x.reference})` : ''} — {x.quantity}</option>)}
                          </select>
                        )}
                      </td>
                      <td>{l.type === 'part' ? <input className="in" type="number" min={1} value={l.qty} onChange={(e) => upd(l.key, { qty: Math.max(1, Number(e.target.value) || 1) })} /> : <span className="muted">1</span>}</td>
                      <td><MoneyInput value={l.unit_ttc} onChange={(v) => upd(l.key, { unit_ttc: v })} /></td>
                      <td><MoneyInput value={l.discount_ttc} onChange={(v) => upd(l.key, { discount_ttc: v })} placeholder="—" /></td>
                      {settings.vatEnabled && <td><RateSelect value={l.vat_rate} onChange={(v) => upd(l.key, { vat_rate: v })} /></td>}
                      <td className="num">{p ? <><Money c={p.total_ttc} />
                        <div className="small muted">{t('purchaseCostHt')} <Money c={p.cost_ht} /></div>
                        <div className="small muted">{t('profitHt')} <Money c={p.profit_ht} signed /></div></> : '—'}</td>
                      <td><button className="btn small ghost danger" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={t('delete')}>✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {preview && preview.lines.some((x: any) => x.profit_ht < 0) && <div className="banner loss" style={{ margin: '12px 16px' }}>{t('belowCost')}</div>}
        </section>

        <div className="sale-side">
          <section className="panel">
            <h2>{t('customer')}</h2>
            <div className="panel-b grid2">
              <Field label={`${t('customerName')} *`} className="span2">
                <input className="in" list="customers" value={cust.name} onChange={(e) => pickCustomer(e.target.value)} />
                <datalist id="customers">{customers?.map((c) => <option key={c.id} value={c.name}>{c.phone}</option>)}</datalist>
              </Field>
              <Field label={t('phone')}><input className="in" value={cust.phone || ''} onChange={(e) => setCust({ ...cust, phone: e.target.value })} /></Field>
              <Field label={t('cin')}><input className="in" value={cust.cin || ''} onChange={(e) => setCust({ ...cust, cin: e.target.value.toUpperCase() })} /></Field>
              <Field label={t('address')} className="span2"><input className="in" value={cust.address || ''} onChange={(e) => setCust({ ...cust, address: e.target.value })} /></Field>
              <Field label={t('ice')} hint={t('iceHelp')} className="span2"><input className="in" value={cust.ice || ''} onChange={(e) => setCust({ ...cust, ice: e.target.value.replace(/\D/g, '').slice(0, 15) })} /></Field>
              <Field label={t('paymentMethod')} className="span2">
                <select className="in" value={payment} onChange={(e) => setPayment(e.target.value)}>
                  {PAYMENTS.map((p) => <option key={p} value={p}>{tCat(lang, 'pm', p)}</option>)}
                </select>
              </Field>
              <Field label={t('notes')} className="span2"><input className="in" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            </div>
          </section>
          <section className="panel">
            <h2>{t('total')}</h2>
            <div className="totals">
              {settings.vatEnabled && <><span>{t('doc_totalHt')}</span><span><Money c={preview?.total_ht ?? 0} /></span>
                <span>{t('vat')}</span><span><Money c={preview?.total_vat ?? 0} /></span></>}
              <span className="grand">{t('totalTtc')}</span><span className="grand"><Money c={preview?.total_ttc ?? 0} /></span>
              <span className="muted">{t('purchaseCostHt')}</span><span><Money c={preview ? preview.lines.reduce((a: number, l: any) => a + l.cost_ht, 0) : 0} /></span>
              <span className="muted">{t('profitPreview')}</span><span><Money c={preview?.profit_ht ?? 0} signed /></span>
            </div>
            <div className="panel-b">
              <button className="btn primary" style={{ width: '100%', height: 42, justifyContent: 'center' }} disabled={busy || !ready.length || !cust.name?.trim()} onClick={() => submit()}>{t('validateSale')}</button>
            </div>
          </section>
        </div>
      </div>
      {done && <SaleDone number={done.number} invoiceId={done.invoiceId} onNew={() => go('newSale', { n: Date.now() })} onClose={() => go('sales')} />}
    </>
  );
}

export function SaleDone({ number, invoiceId, onNew, onClose }: { number: string; invoiceId: number; onNew: () => void; onClose: () => void }) {
  const { t } = useApp();
  return (
    <Modal title={`${t('saleDone')} ${number}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>{t('nav_sales')}</button><button className="btn" onClick={onNew}>{t('nav_newSale')}</button></>}>
      <PrintInvoice invoiceId={invoiceId} />
    </Modal>
  );
}

export function PrintInvoice({ invoiceId }: { invoiceId: number }) {
  const { t, settings, fail, toast } = useApp();
  const [lang, setLang] = useState<Lang>(settings.invoiceLanguage);
  const [busy, setBusy] = useState(false);
  return (
    <div className="row">
      <span className="muted">{t('printIn')}</span>
      <div className="seg">{LANGS.map((l) => <button key={l.code} className={lang === l.code ? 'on' : ''} onClick={() => setLang(l.code)}>{l.name}</button>)}</div>
      <button className="btn primary" disabled={busy} onClick={async () => {
        setBusy(true);
        try { const f = await call('printInvoice', invoiceId, lang); toast(`${t('pdfSaved')} — ${f}`); } catch (e) { fail(e); } finally { setBusy(false); }
      }}>{t('print')}</button>
    </div>
  );
}
