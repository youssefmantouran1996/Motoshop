import { useState } from 'react';
import { formatDate, toLocalDate } from '../../core/calc';
import { tCat } from '../../core/i18n';
import { call } from '../api';
import { Empty, Field, Modal, Money, MoneyInput, PeriodFilter, RateSelect, useApp, useLoad, usePeriod } from '../ui';

export function Charges() {
  const { t, lang, settings, fail, confirm, toast } = useApp();
  const p = usePeriod('month');
  const [cat, setCat] = useState('');
  const [rows, reload] = useLoad<any[]>(() => call('listCharges', p.range, cat || undefined), [JSON.stringify(p.range), cat]);
  const [form, setForm] = useState<any | null>(null);

  const newCharge = () => setForm({ date: toLocalDate(new Date()), category: settings.chargeCategories[0], label: '', amount_ttc: null, vat_rate: settings.defaultVatRate, notes: '' });
  const save = async () => {
    try { await call('saveCharge', { ...form, amount_ttc: form.amount_ttc ?? NaN }); setForm(null); toast(t('saved')); reload(); } catch (e) { fail(e); }
  };
  const del = async (id: number) => {
    if (!(await confirm(t('deleteConfirm'), { danger: true, ok: t('delete') }))) return;
    try { await call('deleteCharge', id); reload(); } catch (e) { fail(e); }
  };

  return (
    <>
      <div className="page-head">
        <h1>{t('nav_charges')}</h1>
        <PeriodFilter p={p} />
        <select className="in" style={{ width: 180 }} value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">{t('all')}</option>
          {settings.chargeCategories.map((c) => <option key={c} value={c}>{tCat(lang, 'ch', c)}</option>)}
        </select>
        <button className="btn primary" onClick={newCharge}>{t('newCharge')}</button>
      </div>
      <div className="panel t-wrap">
        {rows && rows.length === 0 ? <Empty>{t('none')}<br /><button className="btn primary" onClick={newCharge}>{t('newCharge')}</button></Empty> : (
          <table className="t">
            <thead><tr><th>{t('date')}</th><th>{t('category')}</th><th>{t('label')}</th><th className="num">{t('amountTtc')}</th>
              {settings.vatEnabled && <><th className="num">{t('vatRate')}</th><th className="num">{t('amountHt')}</th></>}<th>{t('notes')}</th><th></th></tr></thead>
            <tbody>{rows?.map((c) => (
              <tr key={c.id}>
                <td>{formatDate(c.date)}</td><td>{tCat(lang, 'ch', c.category)}</td><td>{c.label}</td>
                <td className="num"><Money c={c.amount_ttc} /></td>
                {settings.vatEnabled && <><td className="num">{c.vat_rate}%</td><td className="num"><Money c={c.amount_ht} /></td></>}
                <td className="small muted">{c.notes}</td>
                <td className="num">
                  <button className="btn small ghost" onClick={() => setForm({ ...c })}>{t('edit')}</button>
                  <button className="btn small ghost danger" onClick={() => del(c.id)}>{t('delete')}</button>
                </td>
              </tr>
            ))}</tbody>
            {rows && rows.length > 0 && (
              <tfoot><tr><td colSpan={3}>{t('totalPeriod')}</td><td className="num"><Money c={rows.reduce((a, c) => a + c.amount_ttc, 0)} /></td>
                {settings.vatEnabled && <><td></td><td className="num"><Money c={rows.reduce((a, c) => a + c.amount_ht, 0)} /></td></>}<td colSpan={2}></td></tr></tfoot>
            )}
          </table>
        )}
      </div>
      {form && (
        <Modal title={form.id ? t('editCharge') : t('newCharge')} onClose={() => setForm(null)}
          footer={<><button className="btn" onClick={() => setForm(null)}>{t('cancel')}</button><button className="btn primary" onClick={save}>{t('save')}</button></>}>
          <div className="grid2">
            <Field label={t('date')}><input className="in" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label={t('category')}>
              <select className="in" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {settings.chargeCategories.map((c) => <option key={c} value={c}>{tCat(lang, 'ch', c)}</option>)}
              </select>
            </Field>
            <Field label={t('label')} className="span2"><input className="in" autoFocus value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></Field>
            <Field label={t('amountTtc')}><MoneyInput value={form.amount_ttc} onChange={(v) => setForm({ ...form, amount_ttc: v })} /></Field>
            {settings.vatEnabled && <Field label={t('vatRate')}><RateSelect value={form.vat_rate} onChange={(v) => setForm({ ...form, vat_rate: v })} /></Field>}
            <Field label={t('notes')} className="span2"><input className="in" value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}
