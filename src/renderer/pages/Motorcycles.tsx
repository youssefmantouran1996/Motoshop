import { useState } from 'react';
import { formatDate, toLocalDate } from '../../core/calc';
import { tCat } from '../../core/i18n';
import { call } from '../api';
import { Empty, Field, Modal, Money, MoneyInput, RateSelect, useApp, useLoad } from '../ui';

const STATUSES = ['', 'in_stock', 'reserved', 'sold'] as const;

export function Motorcycles() {
  const { t, lang, go } = useApp();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string>('in_stock');
  const [rows, reload] = useLoad<any[]>(() => call('listMotorcycles', { q, status: status || undefined }), [q, status]);
  const [editing, setEditing] = useState<any | null>(null);
  const [detail, setDetail] = useState<number | null>(null);

  return (
    <>
      <div className="page-head">
        <h1>{t('nav_motorcycles')}</h1>
        <input className="in search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          {STATUSES.map((s) => <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>{s ? t(`st_${s}`) : t('all')}</button>)}
        </div>
        <button className="btn primary" onClick={() => setEditing({})}>{t('newMotorcycle')}</button>
      </div>
      <div className="panel t-wrap">
        {rows && rows.length === 0 ? (
          <Empty>{t('none')}<br /><button className="btn primary" onClick={() => setEditing({})}>{t('newMotorcycle')}</button></Empty>
        ) : (
          <table className="t">
            <thead><tr>
              <th>{t('model')}</th><th>{t('year')}</th><th>{t('colour')}</th><th>{t('vin')}</th><th>{t('condition')}</th>
              <th className="num">{t('purchasePrice')}</th><th className="num">{t('costPrice')}</th><th>{t('status')}</th><th></th>
            </tr></thead>
            <tbody>
              {rows?.map((b) => (
                <tr key={b.id} className="click" onClick={() => setDetail(b.id)}>
                  <td><b>{b.brand} {b.model}</b>{b.tax_scheme === 'margin' && <span className="pill" style={{ marginInlineStart: 6 }}>{t('scheme_margin_short')}</span>}</td>
                  <td>{b.year || ''}</td>
                  <td>{b.colour}</td>
                  <td className="small">{b.vin}</td>
                  <td>{tCat(lang, 'cond', b.condition)}</td>
                  <td className="num"><Money c={b.purchase_ttc} /></td>
                  <td className="num"><Money c={b.cost_price_ht} /></td>
                  <td><span className={`pill ${b.status}`}>{t(`st_${b.status}`)}</span></td>
                  <td className="num">
                    {b.status !== 'sold' && <button className="btn small primary" onClick={(e) => { e.stopPropagation(); go('newSale', { bikeId: b.id }); }}>{t('sell')}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {editing && <MotoForm initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {detail !== null && <MotoDetail id={detail} onClose={() => { setDetail(null); reload(); }} onEdit={(b) => { setDetail(null); setEditing(b); }} />}
    </>
  );
}

function MotoForm({ initial, onClose, onSaved }: { initial: any; onClose: () => void; onSaved: () => void }) {
  const { t, settings, fail, toast } = useApp();
  const [m, setM] = useState<any>({
    brand: '', model: '', year: new Date().getFullYear(), colour: '', cc: '', vin: '', plate: '', km: '', condition: 'new', tax_scheme: 'normal',
    supplier: '', purchase_date: toLocalDate(new Date()), purchase_ttc: null, purchase_vat_rate: settings.defaultVatRate, status: 'in_stock', notes: '',
    ...initial,
  });
  const set = (k: string, v: unknown) => setM((x: any) => ({ ...x, [k]: v }));
  const num = (v: string) => (v === '' ? null : Number(v));
  const save = async () => {
    try {
      await call('saveMotorcycle', {
        ...m, year: num(String(m.year ?? '')), cc: num(String(m.cc ?? '')), km: num(String(m.km ?? '')),
        purchase_ttc: m.purchase_ttc ?? NaN, purchase_vat_rate: m.tax_scheme === 'margin' ? 0 : m.purchase_vat_rate,
      });
      toast(t('saved'));
      onSaved();
    } catch (e) { fail(e); }
  };
  return (
    <Modal wide title={m.id ? t('editMotorcycle') : t('newMotorcycle')} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>{t('cancel')}</button><button className="btn primary" onClick={save}>{t('save')}</button></>}>
      <div className="grid3">
        <Field label={t('brand')}><input className="in" value={m.brand} onChange={(e) => set('brand', e.target.value)} autoFocus /></Field>
        <Field label={`${t('model')} *`}><input className="in" value={m.model} onChange={(e) => set('model', e.target.value)} /></Field>
        <Field label={t('year')}><input className="in" type="number" value={m.year ?? ''} onChange={(e) => set('year', e.target.value)} /></Field>
        <Field label={t('colour')}><input className="in" value={m.colour ?? ''} onChange={(e) => set('colour', e.target.value)} /></Field>
        <Field label={t('cc')}><input className="in" type="number" value={m.cc ?? ''} onChange={(e) => set('cc', e.target.value)} /></Field>
        <Field label={t('km')}><input className="in" type="number" value={m.km ?? ''} onChange={(e) => set('km', e.target.value)} /></Field>
        <Field label={t('vin')} className="span2"><input className="in" value={m.vin ?? ''} onChange={(e) => set('vin', e.target.value.toUpperCase())} /></Field>
        <Field label={t('plate')}><input className="in" value={m.plate ?? ''} onChange={(e) => set('plate', e.target.value)} /></Field>
        <Field label={t('condition')}>
          <select className="in" value={m.condition} onChange={(e) => { set('condition', e.target.value); if (e.target.value === 'new') set('tax_scheme', 'normal'); }}>
            <option value="new">{t('cond_new')}</option><option value="used">{t('cond_used')}</option>
          </select>
        </Field>
        {settings.vatEnabled && (
          <Field label={t('taxScheme')} className="span2">
            <select className="in" value={m.tax_scheme} onChange={(e) => set('tax_scheme', e.target.value)} disabled={m.condition === 'new'}>
              <option value="normal">{t('scheme_normal')}</option><option value="margin">{t('scheme_margin')}</option>
            </select>
          </Field>
        )}
        <Field label={t('supplier')}><input className="in" value={m.supplier ?? ''} onChange={(e) => set('supplier', e.target.value)} /></Field>
        <Field label={t('purchaseDate')}><input className="in" type="date" value={m.purchase_date ?? ''} onChange={(e) => set('purchase_date', e.target.value)} /></Field>
        <Field label={`${t('purchasePrice')} *`}><MoneyInput value={m.purchase_ttc} onChange={(v) => set('purchase_ttc', v)} /></Field>
        {settings.vatEnabled && m.tax_scheme === 'normal' && (
          <Field label={t('purchaseVatRate')}><RateSelect value={m.purchase_vat_rate} onChange={(v) => set('purchase_vat_rate', v)} /></Field>
        )}
        {m.status !== 'sold' && (
          <Field label={t('status')}>
            <select className="in" value={m.status} onChange={(e) => set('status', e.target.value)}>
              <option value="in_stock">{t('st_in_stock')}</option><option value="reserved">{t('st_reserved')}</option>
            </select>
          </Field>
        )}
        <Field label={t('notes')} className="span3"><textarea className="in" rows={2} value={m.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function MotoDetail({ id, onClose, onEdit }: { id: number; onClose: () => void; onEdit: (b: any) => void }) {
  const { t, lang, settings, go, fail, confirm, toast } = useApp();
  const [b, reload] = useLoad<any>(() => call('getMotorcycle', id), [id]);
  const [cost, setCost] = useState<any | null>(null);
  if (!b) return null;
  const rate = settings.defaultVatRate;
  const breakEven = !settings.vatEnabled
    ? b.purchase_ttc + b.costs_ttc
    : b.tax_scheme === 'margin'
      ? b.purchase_ttc + Math.ceil((b.costs_ht * (100 + rate)) / 100)
      : Math.ceil((b.cost_price_ht * (100 + rate)) / 100);

  const del = async () => {
    if (!(await confirm(t('deleteConfirm'), { danger: true, ok: t('delete') }))) return;
    try { await call('deleteMotorcycle', id); toast(t('saved')); onClose(); } catch (e) { fail(e); }
  };
  const saveCost = async () => {
    try { await call('saveBikeCost', { ...cost, motorcycle_id: id, amount_ttc: cost.amount_ttc ?? NaN }); setCost(null); reload(); } catch (e) { fail(e); }
  };

  return (
    <Modal wide title={<>{b.brand} {b.model} {b.year || ''} <span className={`pill ${b.status}`}>{t(`st_${b.status}`)}</span></>} onClose={onClose}
      footer={<>
        {b.status !== 'sold' && <button className="btn danger" onClick={del}>{t('delete')}</button>}
        <span style={{ flex: 1 }} />
        <button className="btn" onClick={() => onEdit(b)}>{t('edit')}</button>
        {b.status !== 'sold' && <button className="btn primary" onClick={() => go('newSale', { bikeId: id })}>{t('sell')}</button>}
      </>}>
      <div className="grid3" style={{ marginBottom: 16 }}>
        <Info l={t('vin')} v={b.vin} /><Info l={t('plate')} v={b.plate} /><Info l={t('colour')} v={b.colour} />
        <Info l={t('cc')} v={b.cc} /><Info l={t('km')} v={b.km} /><Info l={t('condition')} v={tCat(lang, 'cond', b.condition)} />
        {settings.vatEnabled && <Info l={t('taxScheme')} v={t(`scheme_${b.tax_scheme}`)} />}
        <Info l={t('supplier')} v={b.supplier} /><Info l={t('purchaseDate')} v={formatDate(b.purchase_date)} />
        {b.notes && <div className="span3"><Info l={t('notes')} v={b.notes} /></div>}
      </div>

      <div className="panel" style={{ marginBottom: 14 }}>
        <div className="panel-h">{t('bikeCosts')}<span style={{ flex: 1 }} />
          <button className="btn small" onClick={() => setCost({ date: toLocalDate(new Date()), category: settings.bikeCostCategories[0], label: '', amount_ttc: null, vat_rate: settings.defaultVatRate })}>{t('addCost')}</button>
        </div>
        {b.costs.length ? (
          <table className="t">
            <thead><tr><th>{t('date')}</th><th>{t('category')}</th><th>{t('label')}</th><th className="num">{t('amountTtc')}</th>{settings.vatEnabled && <th className="num">{t('vatRate')}</th>}<th></th></tr></thead>
            <tbody>
              {b.costs.map((c: any) => (
                <tr key={c.id}>
                  <td>{formatDate(c.date)}</td><td>{tCat(lang, 'bc', c.category)}</td><td>{c.label}</td>
                  <td className="num"><Money c={c.amount_ttc} /></td>{settings.vatEnabled && <td className="num">{c.vat_rate}%</td>}
                  <td className="num">
                    <button className="btn small ghost" onClick={() => setCost(c)}>{t('edit')}</button>
                    <button className="btn small ghost danger" onClick={async () => { if (await confirm(t('deleteConfirm'), { danger: true })) { await call('deleteBikeCost', c.id); reload(); } }}>{t('delete')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="panel-b muted">{t('none')}</div>}
      </div>

      <div className="kv" style={{ padding: 0, maxWidth: 520, marginInlineStart: 'auto' }}>
        <span>{t('purchasePrice')}</span><span><Money c={b.purchase_ttc} /></span>
        {settings.vatEnabled && <><span>{t('purchasePriceHt')}</span><span><Money c={b.purchase_ht} /></span></>}
        <span>{t('bikeCosts')} ({t('ht')})</span><span><Money c={b.costs_ht} /></span>
        <span>{t('costPrice')}</span><span><Money c={b.cost_price_ht} /></span>
        {b.status !== 'sold' && <><span>{t('breakEvenTtc')}</span><span><Money c={breakEven} /></span></>}
        {b.sale && <><span>{t('soldOn')} {formatDate(b.sale.datetime)}</span><span><Money c={b.sale.total_ttc} /></span>
          <span>{t('profitHt')}</span><span><Money c={b.sale.profit_ht} signed /></span></>}
      </div>

      {cost && (
        <Modal title={cost.id ? t('edit') : t('addCost')} onClose={() => setCost(null)}
          footer={<><button className="btn" onClick={() => setCost(null)}>{t('cancel')}</button><button className="btn primary" onClick={saveCost}>{t('save')}</button></>}>
          <div className="grid2">
            <Field label={t('date')}><input className="in" type="date" value={cost.date} onChange={(e) => setCost({ ...cost, date: e.target.value })} /></Field>
            <Field label={t('category')}>
              <select className="in" value={cost.category} onChange={(e) => setCost({ ...cost, category: e.target.value })}>
                {settings.bikeCostCategories.map((c) => <option key={c} value={c}>{tCat(lang, 'bc', c)}</option>)}
              </select>
            </Field>
            <Field label={t('label')} className="span2"><input className="in" value={cost.label} onChange={(e) => setCost({ ...cost, label: e.target.value })} autoFocus /></Field>
            <Field label={t('amountTtc')}><MoneyInput value={cost.amount_ttc} onChange={(v) => setCost({ ...cost, amount_ttc: v })} /></Field>
            {settings.vatEnabled && <Field label={t('vatRate')}><RateSelect value={cost.vat_rate} onChange={(v) => setCost({ ...cost, vat_rate: v })} /></Field>}
          </div>
        </Modal>
      )}
    </Modal>
  );
}

function Info({ l, v }: { l: string; v: unknown }) {
  return <div><div className="muted small">{l}</div><div>{v === null || v === undefined || v === '' ? '—' : String(v)}</div></div>;
}
