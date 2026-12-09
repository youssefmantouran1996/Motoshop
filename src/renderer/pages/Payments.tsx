import { useState } from 'react';
import { formatDate, toLocalDate } from '../../core/calc';
import { tCat } from '../../core/i18n';
import { call } from '../api';
import { Empty, Field, Modal, Money, useApp, useLoad } from '../ui';

const VIEWS = ['open', 'overdue', 'due_week', 'bounced', 'paid', 'all'] as const;

export function Payments() {
  const { t, lang, params, fail, confirm, toast } = useApp();
  const [view, setView] = useState<string>((params.view as string) || 'open');
  const [q, setQ] = useState('');
  const [rows, reload] = useLoad<any[]>(() => call('listPayments', { view, q }), [view, q]);
  const [rec, reloadRec] = useLoad<any>(() => call('receivables'), [rows]);
  const [collect, setCollect] = useState<any | null>(null);
  const [edit, setEdit] = useState<any | null>(null);
  const today = toLocalDate(new Date());
  const daysLate = (d: string) => Math.round((new Date(today).getTime() - new Date(d).getTime()) / 86_400_000);

  const act = async (fn: () => Promise<unknown>) => { try { await fn(); toast(t('saved')); reload(); reloadRec(); } catch (e) { fail(e); } };

  return (
    <>
      <div className="page-head">
        <h1>{t('nav_payments')}</h1>
        <input className="in search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">{VIEWS.map((v) => <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{t(`pv_${v}`)}</button>)}</div>
      </div>

      {rec && (
        <div className="dash" style={{ marginBottom: 14 }}>
          {([['open', 'toCollect', ''], ['overdue', 'overdueLabel', 'loss'], ['week', 'next7', ''], ['bounced', 'bouncedLabel', 'loss']] as const).map(([k, label, cls]) => (
            <button key={k} className="meter kpi" onClick={() => setView(k === 'week' ? 'due_week' : k)}>
              <div className="lbl">{t(label)}</div>
              <div className={`kpi-n ${rec[k].n && cls ? cls : ''}`}><Money c={rec[k].amount} /></div>
              <div className="unit">{rec[k].n} × {t('dueDate').toLowerCase()}</div>
            </button>
          ))}
        </div>
      )}

      <div className="panel t-wrap">
        {rows && rows.length === 0 ? <Empty>{t('none')}</Empty> : (
          <table className="t">
            <thead><tr>
              <th>{t('dueDate')}</th><th>{t('customer')}</th><th>{t('invoice')}</th><th>#</th><th>{t('paymentMethod')}</th>
              <th>{t('chequeNo')} / {t('bank')}</th><th className="num">{t('amountTtc')}</th><th>{t('status')}</th><th></th>
            </tr></thead>
            <tbody>{rows?.map((p) => (
              <tr key={p.id} className={p.status === 'paid' ? 'dim' : ''}>
                <td className="nw"><b>{formatDate(p.due_date)}</b>{p.overdue && <div className="small loss">{t('daysLate', { n: daysLate(p.due_date) })}</div>}</td>
                <td><b>{p.customer_name}</b>{p.customer_phone && <div className="small muted nw"><bdi dir="ltr">{p.customer_phone}</bdi></div>}</td>
                <td className="nw">{p.invoice_number}</td>
                <td className="muted nw">{p.seq}/{p.n_total}</td>
                <td>{tCat(lang, 'pm', p.method)}</td>
                <td className="small">{p.cheque_no && <span dir="ltr">{p.cheque_no}</span>}{p.bank ? ` — ${p.bank}` : ''}</td>
                <td className="num"><b><Money c={p.amount} /></b></td>
                <td><span className={`pill ps-${p.status}`}>{t(`ps_${p.status}`)}</span>
                  {p.status === 'paid' && <div className="small muted">{formatDate(p.paid_date)} · {tCat(lang, 'pm', p.paid_method)}</div>}</td>
                <td className="num nw">
                  {(p.status === 'pending' || p.status === 'bounced') && <button className="btn small primary" onClick={() => setCollect({ ...p, paid_date: today, paid_method: p.status === 'bounced' ? 'cash' : p.method })}>{t('markPaid')}</button>}
                  {p.status === 'pending' && <button className="btn small ghost danger" onClick={async () => { if (await confirm(t('bouncedConfirm'), { danger: true, ok: t('markBounced') })) act(() => call('updatePayment', p.id, { status: 'bounced' })); }}>{t('markBounced')}</button>}
                  {(p.status === 'paid' || p.status === 'bounced') && <button className="btn small ghost" onClick={() => act(() => call('updatePayment', p.id, { status: 'pending' }))}>{t('markPending')}</button>}
                  {p.status !== 'paid' && <button className="btn small ghost" onClick={() => setEdit({ ...p })}>{t('edit')}</button>}
                </td>
              </tr>
            ))}</tbody>
            {rows && rows.length > 0 && (
              <tfoot><tr><td colSpan={6}>{t('total')} ({rows.length})</td><td className="num"><Money c={rows.reduce((a, p) => a + p.amount, 0)} /></td><td colSpan={2}></td></tr></tfoot>
            )}
          </table>
        )}
      </div>

      {collect && (
        <Modal title={<>{t('markPaid')} — <Money c={collect.amount} /></>} onClose={() => setCollect(null)}
          footer={<><button className="btn" onClick={() => setCollect(null)}>{t('cancel')}</button>
            <button className="btn primary" onClick={() => act(() => call('updatePayment', collect.id, { status: 'paid', paid_date: collect.paid_date, paid_method: collect.paid_method })).then(() => setCollect(null))}>{t('markPaid')}</button></>}>
          <p className="muted" style={{ marginTop: 0 }}>{collect.customer_name} · {collect.invoice_number} · {t('dueDate')} {formatDate(collect.due_date)}</p>
          <div className="grid2">
            <Field label={t('paidOn')}><input className="in" type="date" value={collect.paid_date} onChange={(e) => setCollect({ ...collect, paid_date: e.target.value })} /></Field>
            <Field label={t('paymentMethod')}>
              <select className="in" value={collect.paid_method} onChange={(e) => setCollect({ ...collect, paid_method: e.target.value })}>
                {['cheque', 'cash', 'transfer', 'card'].map((m) => <option key={m} value={m}>{tCat(lang, 'pm', m)}</option>)}
              </select>
            </Field>
          </div>
        </Modal>
      )}

      {edit && (
        <Modal title={t('edit')} onClose={() => setEdit(null)}
          footer={<><button className="btn" onClick={() => setEdit(null)}>{t('cancel')}</button>
            <button className="btn primary" onClick={() => act(() => call('updatePayment', edit.id, { due_date: edit.due_date, method: edit.method, cheque_no: edit.cheque_no, bank: edit.bank, notes: edit.notes })).then(() => setEdit(null))}>{t('save')}</button></>}>
          <div className="grid2">
            <Field label={t('dueDate')}><input className="in" type="date" value={edit.due_date} onChange={(e) => setEdit({ ...edit, due_date: e.target.value })} /></Field>
            <Field label={t('paymentMethod')}>
              <select className="in" value={edit.method} onChange={(e) => setEdit({ ...edit, method: e.target.value })}>
                {['cheque', 'cash', 'transfer', 'card'].map((m) => <option key={m} value={m}>{tCat(lang, 'pm', m)}</option>)}
              </select>
            </Field>
            <Field label={t('chequeNo')}><input className="in" dir="ltr" value={edit.cheque_no || ''} onChange={(e) => setEdit({ ...edit, cheque_no: e.target.value })} /></Field>
            <Field label={t('bank')}><input className="in" value={edit.bank || ''} onChange={(e) => setEdit({ ...edit, bank: e.target.value })} /></Field>
            <Field label={t('notes')} className="span2"><input className="in" value={edit.notes || ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}
