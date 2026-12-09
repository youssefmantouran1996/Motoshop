import { useState } from 'react';
import { formatDate } from '../../core/calc';
import { LANGS, type Lang } from '../../core/i18n';
import { REG_STATUSES } from '../../core/store';
import { call } from '../api';
import { Empty, Field, Modal, Swatch, useApp, useLoad } from '../ui';

export function Registrations() {
  const { t, settings, fail, toast } = useApp();
  const [status, setStatus] = useState('open');
  const [q, setQ] = useState('');
  const [rows, reload] = useLoad<any[]>(() => call('listRegistrations', { status, q }), [status, q]);
  const [edit, setEdit] = useState<any | null>(null);
  const [lang, setLang] = useState<Lang>(settings.invoiceLanguage);

  const save = async (id: number, u: Record<string, unknown>) => { try { await call('updateRegistration', id, u); toast(t('saved')); reload(); } catch (e) { fail(e); } };
  const print = async (id: number) => { try { const f = await call('printCertificate', id, lang); toast(`${t('pdfSaved')} — ${f}`); } catch (e) { fail(e); } };

  return (
    <>
      <div className="page-head">
        <h1>{t('nav_registrations')}</h1>
        <input className="in search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          {['open', ...REG_STATUSES, ''].map((s) => <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>{s === '' ? t('all') : s === 'open' ? t('rs_open') : t(`rs_${s}`)}</button>)}
        </div>
      </div>
      <div className="row" style={{ marginBottom: 10 }}>
        <span className="muted small">{t('certLanguage')}</span>
        <div className="seg">{LANGS.map((l) => <button key={l.code} className={lang === l.code ? 'on' : ''} onClick={() => setLang(l.code)}>{l.name}</button>)}</div>
      </div>
      <div className="panel t-wrap">
        {rows && rows.length === 0 ? <Empty>{t('none')}</Empty> : (
          <table className="t">
            <thead><tr>
              <th>{t('date')}</th><th>{t('customer')}</th><th>{t('model')}</th><th>{t('vin')}</th><th>{t('status')}</th><th>{t('plateNo')}</th><th></th>
            </tr></thead>
            <tbody>{rows?.map((r) => (
              <tr key={r.id}>
                <td className="nw">{formatDate(r.sale_datetime)}<div className="small muted">{r.invoice_number}</div></td>
                <td><b>{r.customer_name}</b><div className="small muted">{r.customer_cin ? <span dir="ltr">{t('cin')} {r.customer_cin}</span> : <span className="loss">{t('regMissing')}</span>}</div></td>
                <td>{r.brand} {r.model} {r.year || ''}<div className="small"><Swatch colour={r.colour} size={12} /></div></td>
                <td className="small" dir="ltr" style={{ textAlign: 'start' }}>{r.vin || <span className="loss">—</span>}</td>
                <td>
                  <select className={`in reg-${r.reg_status}`} style={{ height: 30, minWidth: 170 }} value={r.reg_status} onChange={(e) => save(r.id, { reg_status: e.target.value })}>
                    {REG_STATUSES.map((s) => <option key={s} value={s}>{t(`rs_${s}`)}</option>)}
                  </select>
                  {(r.reg_submitted || r.reg_done) && <div className="small muted">
                    {[r.reg_submitted && `${t('submittedOn')} ${formatDate(r.reg_submitted)}`, r.reg_done && `${t('doneOn')} ${formatDate(r.reg_done)}`].filter(Boolean).join(' — ')}</div>}
                </td>
                <td dir="ltr" style={{ textAlign: 'start' }}>{r.plate || <span className="muted">—</span>}</td>
                <td className="num nw">
                  <button className="btn small ghost" onClick={() => setEdit({ ...r })}>{t('edit')}</button>
                  <button className="btn small" onClick={() => print(r.id)}>{t('printCertificate')}</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>

      {edit && (
        <Modal title={`${edit.brand} ${edit.model} — ${edit.customer_name}`} onClose={() => setEdit(null)}
          footer={<><button className="btn" onClick={() => setEdit(null)}>{t('cancel')}</button>
            <button className="btn primary" onClick={() => save(edit.id, { reg_status: edit.reg_status, plate: edit.plate || '', reg_submitted: edit.reg_submitted || null, reg_done: edit.reg_done || null, reg_notes: edit.reg_notes || '' }).then(() => setEdit(null))}>{t('save')}</button></>}>
          <div className="grid2">
            <Field label={t('status')} className="span2">
              <select className="in" value={edit.reg_status} onChange={(e) => setEdit({ ...edit, reg_status: e.target.value })}>
                {REG_STATUSES.map((s) => <option key={s} value={s}>{t(`rs_${s}`)}</option>)}
              </select>
            </Field>
            <Field label={t('plateNo')} className="span2"><input className="in" dir="ltr" value={edit.plate || ''} onChange={(e) => setEdit({ ...edit, plate: e.target.value.toUpperCase() })} /></Field>
            <Field label={t('submittedOn')}><input className="in" type="date" value={edit.reg_submitted || ''} onChange={(e) => setEdit({ ...edit, reg_submitted: e.target.value })} /></Field>
            <Field label={t('doneOn')}><input className="in" type="date" value={edit.reg_done || ''} onChange={(e) => setEdit({ ...edit, reg_done: e.target.value })} /></Field>
            <Field label={t('notes')} className="span2"><input className="in" value={edit.reg_notes || ''} onChange={(e) => setEdit({ ...edit, reg_notes: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}
