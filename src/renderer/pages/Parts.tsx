import { useState } from 'react';
import { formatDateTime } from '../../core/calc';
import { tCat } from '../../core/i18n';
import { call } from '../api';
import { Empty, Field, Modal, Money, MoneyInput, RateSelect, useApp, useLoad } from '../ui';

export function Parts() {
  const { t, lang, settings, fail, confirm, toast } = useApp();
  const [q, setQ] = useState('');
  const [low, setLow] = useState(false);
  const [rows, reload] = useLoad<any[]>(() => call('listParts', { q, low }), [q, low]);
  const [form, setForm] = useState<any | null>(null);
  const [receive, setReceive] = useState<any | null>(null);
  const [adjust, setAdjust] = useState<any | null>(null);
  const [moves, setMoves] = useState<any | null>(null);

  const newPart = () => setForm({ reference: '', name: '', category: settings.partCategories[0], sale_ttc: null, vat_rate: settings.defaultVatRate, min_qty: 1, initial_qty: '', initial_cost_ht: null });

  const save = async () => {
    try {
      await call('savePart', { ...form, sale_ttc: form.sale_ttc ?? NaN, min_qty: Number(form.min_qty) || 0, initial_qty: Number(form.initial_qty) || 0, initial_cost_ht: form.initial_cost_ht ?? 0 });
      setForm(null); toast(t('saved')); reload();
    } catch (e) { fail(e); }
  };
  const doReceive = async () => {
    try { await call('receivePart', receive.id, Number(receive.qty), receive.cost ?? NaN, receive.reason || ''); setReceive(null); toast(t('saved')); reload(); } catch (e) { fail(e); }
  };
  const doAdjust = async () => {
    try { await call('adjustPart', adjust.id, Number(adjust.qty), adjust.reason || ''); setAdjust(null); toast(t('saved')); reload(); } catch (e) { fail(e); }
  };
  const del = async (p: any) => {
    if (!(await confirm(t('deleteConfirm'), { danger: true, ok: t('delete') }))) return;
    try { await call('deletePart', p.id); reload(); } catch (e) { fail(e); }
  };

  return (
    <>
      <div className="page-head">
        <h1>{t('nav_parts')}</h1>
        <input className="in search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="check"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} />{t('low')}</label>
        <button className="btn primary" onClick={newPart}>{t('newPart')}</button>
      </div>
      <div className="panel t-wrap">
        {rows && rows.length === 0 ? <Empty>{t('none')}<br /><button className="btn primary" onClick={newPart}>{t('newPart')}</button></Empty> : (
          <table className="t">
            <thead><tr>
              <th>{t('reference')}</th><th>{t('name')}</th><th>{t('category')}</th><th className="num">{t('qtyOnHand')}</th>
              <th className="num">{t('avgCostHt')}</th><th className="num">{t('salePriceTtc')}</th>{settings.vatEnabled && <th className="num">{t('vatRate')}</th>}<th></th>
            </tr></thead>
            <tbody>
              {rows?.map((p) => (
                <tr key={p.id} className="click" onClick={async () => setMoves({ part: p, list: await call('partMovements', p.id) })}>
                  <td className="small">{p.reference}</td>
                  <td><b>{p.name}</b></td>
                  <td>{tCat(lang, 'pc', p.category)}</td>
                  <td className="num">{p.quantity <= p.min_qty ? <span className="pill low">{p.quantity}</span> : p.quantity}</td>
                  <td className="num"><Money c={p.avg_cost_ht} /></td>
                  <td className="num"><Money c={p.sale_ttc} /></td>
                  {settings.vatEnabled && <td className="num">{p.vat_rate}%</td>}
                  <td className="num" onClick={(e) => e.stopPropagation()}>
                    <button className="btn small" onClick={() => setReceive({ ...p, qty: '', cost: p.avg_cost_ht || null, reason: '' })}>{t('receive')}</button>{' '}
                    <button className="btn small ghost" onClick={() => setAdjust({ ...p, qty: String(p.quantity), reason: '' })}>{t('adjust')}</button>
                    <button className="btn small ghost" onClick={() => setForm({ ...p })}>{t('edit')}</button>
                    <button className="btn small ghost danger" onClick={() => del(p)}>{t('delete')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {form && (
        <Modal title={form.id ? t('editPart') : t('newPart')} onClose={() => setForm(null)}
          footer={<><button className="btn" onClick={() => setForm(null)}>{t('cancel')}</button><button className="btn primary" onClick={save}>{t('save')}</button></>}>
          <div className="grid2">
            <Field label={t('reference')}><input className="in" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} autoFocus /></Field>
            <Field label={t('category')}>
              <select className="in" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {settings.partCategories.map((c) => <option key={c} value={c}>{tCat(lang, 'pc', c)}</option>)}
              </select>
            </Field>
            <Field label={`${t('name')} *`} className="span2"><input className="in" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label={t('salePriceTtc')}><MoneyInput value={form.sale_ttc} onChange={(v) => setForm({ ...form, sale_ttc: v })} /></Field>
            {settings.vatEnabled ? <Field label={t('vatRate')}><RateSelect value={form.vat_rate} onChange={(v) => setForm({ ...form, vat_rate: v })} /></Field> : <span />}
            <Field label={t('minQty')}><input className="in" type="number" min={0} value={form.min_qty} onChange={(e) => setForm({ ...form, min_qty: e.target.value })} /></Field>
            {!form.id && <>
              <span />
              <Field label={t('initialQty')}><input className="in" type="number" min={0} value={form.initial_qty} onChange={(e) => setForm({ ...form, initial_qty: e.target.value })} /></Field>
              <Field label={t('unitCostHt')}><MoneyInput value={form.initial_cost_ht} onChange={(v) => setForm({ ...form, initial_cost_ht: v })} /></Field>
            </>}
          </div>
        </Modal>
      )}

      {receive && (
        <Modal title={`${t('receiveStock')} — ${receive.name}`} onClose={() => setReceive(null)}
          footer={<><button className="btn" onClick={() => setReceive(null)}>{t('cancel')}</button><button className="btn primary" onClick={doReceive}>{t('save')}</button></>}>
          <div className="grid2">
            <Field label={t('quantity')}><input className="in" type="number" min={1} value={receive.qty} onChange={(e) => setReceive({ ...receive, qty: e.target.value })} autoFocus /></Field>
            <Field label={t('unitCostHt')}><MoneyInput value={receive.cost} onChange={(v) => setReceive({ ...receive, cost: v })} /></Field>
            <Field label={`${t('supplier')} / ${t('notes')}`} className="span2"><input className="in" value={receive.reason} onChange={(e) => setReceive({ ...receive, reason: e.target.value })} /></Field>
          </div>
        </Modal>
      )}

      {adjust && (
        <Modal title={`${t('adjustStock')} — ${adjust.name}`} onClose={() => setAdjust(null)}
          footer={<><button className="btn" onClick={() => setAdjust(null)}>{t('cancel')}</button><button className="btn primary" onClick={doAdjust}>{t('save')}</button></>}>
          <div className="grid2">
            <Field label={t('qtyOnHand')}><input className="in" disabled value={adjust.quantity} /></Field>
            <Field label={t('newQty')}><input className="in" type="number" min={0} value={adjust.qty} onChange={(e) => setAdjust({ ...adjust, qty: e.target.value })} autoFocus /></Field>
            <Field label={`${t('reason')} *`} className="span2"><input className="in" value={adjust.reason} onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} /></Field>
          </div>
        </Modal>
      )}

      {moves && (
        <Modal wide title={`${t('movements')} — ${moves.part.name}`} onClose={() => setMoves(null)}>
          {moves.list.length ? (
            <table className="t">
              <thead><tr><th>{t('datetime')}</th><th>{t('status')}</th><th className="num">{t('quantity')}</th><th className="num">{t('unitCostHt')}</th><th>{t('reason')}</th></tr></thead>
              <tbody>{moves.list.map((m: any) => (
                <tr key={m.id}>
                  <td>{formatDateTime(m.datetime)}</td><td>{t(`mv_${m.type}`)}</td>
                  <td className={`num ${m.qty < 0 ? 'loss' : 'gain'}`}>{m.qty > 0 ? '+' : ''}{m.qty}</td>
                  <td className="num"><Money c={m.unit_cost_ht} /></td><td>{m.reason === 'initial' ? t('initialQty') : m.reason}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <Empty>{t('none')}</Empty>}
        </Modal>
      )}
    </>
  );
}
