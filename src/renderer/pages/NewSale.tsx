import { useEffect, useState } from 'react';
import { formatMoney, toLocalDate } from '../../core/calc';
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
  const [plan, setPlan] = useState<PlanState>(() => emptyPlan());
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
        customer: cust, payment_method: payment, notes, allowNegativeStock, plan: payment === 'credit' ? planPayload(plan) : undefined,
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

  const total = preview?.total_ttc ?? 0;
  const planValid = payment !== 'credit' || (plan.rows.length > 0 && planTotal(plan) === total && plan.rows.every((r) => r.amount && r.due_date));
  const needsRegInfo = resolved.some((l) => l.type === 'motorcycle' && l.item_id) && (!cust.cin?.trim() || resolved.some((l) => l.type === 'motorcycle' && l.item_id && !l.vin));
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
              <button className="btn primary" style={{ width: '100%', height: 42, justifyContent: 'center' }} disabled={busy || !ready.length || !cust.name?.trim() || (payment === 'credit' && !planValid)} onClick={() => submit()}>{t('validateSale')}</button>
              {needsRegInfo && <p className="small" style={{ color: 'var(--amber)', margin: '8px 0 0' }}>{t('regHint')}</p>}
            </div>
          </section>
          {payment === 'credit' && <PlanEditor total={total} plan={plan} setPlan={setPlan} />}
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

// ---------------- payment schedule (sale with instalments) ----------------
interface PlanRow { due_date: string; amount: number | null; cheque_no: string; bank: string }
interface PlanState { deposit: number | null; depositMethod: string; n: string; first: string; method: string; rows: PlanRow[]; edited: boolean }

const addMonths = (iso: string, k: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(y, m - 1 + k + 1, 0).getDate();
  return toLocalDate(new Date(y, m - 1 + k, Math.min(d, last)));
};
const emptyPlan = (): PlanState => ({ deposit: null, depositMethod: 'cash', n: '3', first: addMonths(toLocalDate(new Date()), 1), method: 'cheque', rows: [], edited: false });
const planTotal = (p: PlanState) => (p.deposit || 0) + p.rows.reduce((a, r) => a + (r.amount || 0), 0);
const planPayload = (p: PlanState) => ({
  deposit: { amount: p.deposit || 0, method: p.depositMethod },
  instalments: p.rows.map((r) => ({ due_date: r.due_date, amount: r.amount ?? 0, method: p.method, cheque_no: r.cheque_no, bank: r.bank })),
});
function splitRows(p: PlanState, total: number): PlanRow[] {
  const n = Math.max(1, Math.min(60, Number(p.n) || 1));
  const rest = total - (p.deposit || 0);
  if (rest <= 0 || !p.first) return [];
  const each = Math.floor(rest / n / 100) * 100; // whole dirhams; the last instalment takes the remainder
  return Array.from({ length: n }, (_, k) => ({
    due_date: addMonths(p.first, k), amount: k === n - 1 ? rest - each * (n - 1) : each,
    cheque_no: p.rows[k]?.cheque_no || '', bank: p.rows[k]?.bank || p.rows[0]?.bank || '',
  }));
}

function PlanEditor({ total, plan, setPlan }: { total: number; plan: PlanState; setPlan: (p: PlanState) => void }) {
  const { t, lang } = useApp();
  // recalculate automatically until the user edits a row by hand
  useEffect(() => {
    if (!plan.edited) setPlan({ ...plan, rows: splitRows(plan, total) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, plan.deposit, plan.n, plan.first, plan.edited]);
  const sum = planTotal(plan);
  const ok = plan.rows.length > 0 && sum === total;
  const setRow = (k: number, patch: Partial<PlanRow>) => setPlan({ ...plan, edited: true, rows: plan.rows.map((r, j) => (j === k ? { ...r, ...patch } : r)) });
  const methods = ['cheque', 'cash', 'transfer', 'card'];
  return (
    <section className="panel" style={{ gridColumn: '1 / -1' }}>
      <h2>{t('planTitle')}</h2>
      <div className="panel-b">
        <p className="small muted" style={{ marginTop: 0 }}>{t('creditHint')}</p>
        <div className="grid3" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
          <Field label={t('deposit')}><MoneyInput value={plan.deposit} onChange={(v) => setPlan({ ...plan, deposit: v })} /></Field>
          <Field label={t('depositMethod')}>
            <select className="in" value={plan.depositMethod} onChange={(e) => setPlan({ ...plan, depositMethod: e.target.value })}>
              {['cash', 'card', 'transfer', 'cheque'].map((m) => <option key={m} value={m}>{tCat(lang, 'pm', m)}</option>)}
            </select>
          </Field>
          <Field label={t('nInstalments')} hint={t('monthly')}><input className="in" type="number" min={1} max={60} value={plan.n} onChange={(e) => setPlan({ ...plan, n: e.target.value })} /></Field>
          <Field label={t('firstDue')}><input className="in" type="date" value={plan.first} onChange={(e) => setPlan({ ...plan, first: e.target.value })} /></Field>
          <Field label={t('instalmentMethod')}>
            <select className="in" value={plan.method} onChange={(e) => setPlan({ ...plan, method: e.target.value })}>
              {methods.map((m) => <option key={m} value={m}>{tCat(lang, 'pm', m)}</option>)}
            </select>
          </Field>
        </div>
        {plan.rows.length > 0 && (
          <table className="t" style={{ marginTop: 12 }}>
            <thead><tr><th>#</th><th>{t('dueDate')}</th><th className="num">{t('amountTtc')}</th>{plan.method === 'cheque' && <><th>{t('chequeNo')}</th><th>{t('bank')}</th></>}</tr></thead>
            <tbody>{plan.rows.map((r, k) => (
              <tr key={k}>
                <td className="muted">{k + 1}</td>
                <td><input className="in" type="date" style={{ height: 30 }} value={r.due_date} onChange={(e) => setRow(k, { due_date: e.target.value })} /></td>
                <td style={{ width: 150 }}><MoneyInput value={r.amount} onChange={(v) => setRow(k, { amount: v })} /></td>
                {plan.method === 'cheque' && <>
                  <td><input className="in" dir="ltr" style={{ height: 30 }} value={r.cheque_no} onChange={(e) => setRow(k, { cheque_no: e.target.value })} /></td>
                  <td><input className="in" style={{ height: 30 }} value={r.bank} onChange={(e) => setRow(k, { bank: e.target.value })} /></td>
                </>}
              </tr>
            ))}</tbody>
          </table>
        )}
        <div className="row" style={{ marginTop: 10 }}>
          <span className={ok ? 'gain' : 'loss'}>{t('planSum', { plan: formatMoney(sum), total: formatMoney(total) })}</span>
          <span style={{ flex: 1 }} />
          {plan.edited && <button className="btn small" onClick={() => setPlan({ ...plan, edited: false })}>{t('calcInstalments')}</button>}
        </div>
      </div>
    </section>
  );
}
