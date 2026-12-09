import { useState } from 'react';
import { formatDate, formatDateTime } from '../../core/calc';
import { tCat } from '../../core/i18n';
import { call } from '../api';
import { Empty, Field, Modal, Money, PeriodFilter, useApp, useLoad, usePeriod } from '../ui';
import { PrintInvoice } from './NewSale';

export function Sales() {
  const { t, lang, go, settings } = useApp();
  const p = usePeriod('month');
  const [status, setStatus] = useState('');
  const [rows, reload] = useLoad<any[]>(() => call('listSales', p.range, status || undefined), [JSON.stringify(p.range), status]);
  const [open, setOpen] = useState<number | null>(null);
  const valid = (rows || []).filter((r) => r.status === 'validated');

  return (
    <>
      <div className="page-head">
        <h1>{t('nav_sales')}</h1>
        <PeriodFilter p={p} />
        <select className="in" style={{ width: 150 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t('all')}</option><option value="validated">{t('st_validated')}</option><option value="cancelled">{t('st_cancelled')}</option>
        </select>
        <button className="btn primary" onClick={() => go('newSale')}>{t('nav_newSale')}</button>
      </div>
      <div className="panel t-wrap">
        {rows && rows.length === 0 ? <Empty>{t('none')}</Empty> : (
          <table className="t">
            <thead><tr>
              <th>{t('datetime')}</th><th>{t('invoice')}</th><th>{t('customer')}</th><th>{t('saleItems')}</th>
              <th className="num">{t('totalTtc')}</th><th className="num">{t('saleHt')}</th><th className="num">{t('purchaseCostHt')}</th><th className="num">{t('profitHt')}</th><th>{t('status')}</th>
            </tr></thead>
            <tbody>
              {rows?.map((s) => (
                <tr key={s.id} className={`click ${s.status === 'cancelled' ? 'dim' : ''}`} onClick={() => setOpen(s.id)}>
                  <td className="nw">{formatDateTime(s.datetime)}</td>
                  <td className="nw">{s.invoice_number}</td>
                  <td>{s.customer_name}</td>
                  <td className="small" style={{ maxWidth: 230, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.summary}>{s.summary}</td>
                  <td className="num"><Money c={s.total_ttc} /></td>
                  <td className="num"><Money c={s.total_ht} /></td>
                  <td className="num"><Money c={s.cost_ht} /></td>
                  <td className="num">{s.status === 'validated' ? <Money c={s.profit_ht} signed /> : '—'}</td>
                  <td><span className={`pill ${s.status}`}>{t(`st_${s.status}`)}</span>{s.credit_number && <span className="small muted"> {s.credit_number}</span>}
                    {s.status === 'validated' && s.remaining > 0 && <div className={`small ${s.bounced ? 'loss' : 'muted'}`}>{t('remaining')} <Money c={s.remaining} /></div>}</td>
                </tr>
              ))}
            </tbody>
            {valid.length > 0 && (
              <tfoot><tr>
                <td colSpan={4}>{t('total')} ({valid.length})</td>
                <td className="num"><Money c={valid.reduce((a, s) => a + s.total_ttc, 0)} /></td>
                <td className="num"><Money c={valid.reduce((a, s) => a + s.total_ht, 0)} /></td>
                <td className="num"><Money c={valid.reduce((a, s) => a + s.cost_ht, 0)} /></td>
                <td className="num"><Money c={valid.reduce((a, s) => a + s.profit_ht, 0)} signed /></td><td></td>
              </tr></tfoot>
            )}
          </table>
        )}
      </div>
      {settings.vatEnabled && <p className="small muted" style={{ margin: '10px 4px 0' }}>{t('priceHelp')}</p>}
      {open !== null && <SaleDetail id={open} onClose={() => { setOpen(null); reload(); }} />}
    </>
  );
}

function SaleDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const { t, lang, settings, fail, confirm, toast } = useApp();
  const [s, reload] = useLoad<any>(() => call('getSale', id), [id]);
  const [cancelling, setCancelling] = useState<string | null>(null);
  if (!s) return null;
  const hasDiscount = s.lines.some((l: any) => l.discount_ttc);
  const doCancel = async () => {
    if (!(await confirm(t('cancelConfirm'), { danger: true, ok: t('cancelSale') }))) return;
    try { const r = await call('cancelSale', id, cancelling); toast(`${t('creditNote')} ${r.number}`); setCancelling(null); reload(); } catch (e) { fail(e); }
  };
  return (
    <Modal wide title={<>{t('invoice')} {s.invoice_number} <span className={`pill ${s.status}`}>{t(`st_${s.status}`)}</span></>} onClose={onClose}
      footer={s.status === 'validated' ? <button className="btn danger" onClick={() => setCancelling('')}>{t('cancelSale')}</button> : undefined}>
      <div className="row" style={{ marginBottom: 12, gap: 24 }}>
        <div><div className="muted small">{t('datetime')}</div>{formatDateTime(s.datetime)}</div>
        <div><div className="muted small">{t('customer')}</div><b>{s.customer?.name}</b> {s.customer?.phone}</div>
        <div><div className="muted small">{t('paymentMethod')}</div>{tCat(lang, 'pm', s.payment_method)}</div>
        {s.customer?.ice && <div><div className="muted small">{t('ice')}</div>{s.customer.ice}</div>}
      </div>
      <table className="t">
        <thead><tr><th>{t('item')}</th><th className="num">{t('quantity')}</th><th className="num">{t('unitPriceTtc')}</th>
          {hasDiscount && <th className="num">{t('discountTtc')}</th>}<th className="num">{t('lineTotal')}</th>
          <th className="num">{t('saleHt')}</th><th className="num">{t('purchaseCostHt')}</th><th className="num">{t('profitHt')}</th></tr></thead>
        <tbody>{s.lines.map((l: any) => (
          <tr key={l.id}>
            <td>{l.description}</td>
            <td className="num">{l.qty}</td><td className="num"><Money c={l.unit_ttc} /></td>
            {hasDiscount && <td className="num">{l.discount_ttc ? <Money c={l.discount_ttc} /> : '—'}</td>}
            <td className="num"><Money c={l.total_ttc} /></td><td className="num"><Money c={l.total_ht} /></td><td className="num"><Money c={l.cost_ht} /></td>
            <td className="num"><Money c={l.profit_ht} signed /></td>
          </tr>
        ))}</tbody>
        <tfoot><tr><td colSpan={hasDiscount ? 4 : 3}>{t('total')}</td><td className="num"><Money c={s.total_ttc} /></td><td className="num"><Money c={s.total_ht} /></td>
          <td className="num"><Money c={s.cost_ht} /></td><td className="num"><Money c={s.profit_ht} signed /></td></tr></tfoot>
      </table>
      {s.payments?.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="row" style={{ marginBottom: 6 }}><b>{t('planTitle')}</b><span style={{ flex: 1 }} />
            {s.remaining > 0 && <span>{t('remaining')} : <b><Money c={s.remaining} /></b></span>}</div>
          <table className="t"><tbody>{s.payments.map((p: any) => (
            <tr key={p.id}>
              <td>{p.kind === 'deposit' ? t('deposit') : t('instalmentN', { n: p.seq, t: s.payments.filter((x: any) => x.kind === 'instalment').length })}</td>
              <td className="nw">{formatDate(p.due_date)}</td>
              <td>{tCat(lang, 'pm', p.method)} {p.cheque_no && <span className="small muted" dir="ltr">{p.cheque_no}</span>} {p.bank && <span className="small muted">{p.bank}</span>}</td>
              <td className="num"><Money c={p.amount} /></td>
              <td><span className={`pill ps-${p.status}`}>{t(`ps_${p.status}`)}</span>{p.paid_date && p.kind !== 'deposit' && <span className="small muted"> {formatDate(p.paid_date)}</span>}</td>
            </tr>
          ))}</tbody></table>
        </div>
      )}
      {s.status === 'cancelled' && <div className="banner loss" style={{ marginTop: 12 }}>{t('st_cancelled')} — {formatDateTime(s.cancelled_at)} — {s.cancel_reason} ({t('creditNote')} {s.credit_number})</div>}
      <div style={{ marginTop: 16, display: 'grid', gap: 10 }}>
        <div><div className="muted small" style={{ marginBottom: 4 }}>{t('invoice')} {s.invoice_number}</div><PrintInvoice invoiceId={s.invoice_id} /></div>
        {s.credit_note_id && <div><div className="muted small" style={{ marginBottom: 4 }}>{t('creditNote')} {s.credit_number}</div><PrintInvoice invoiceId={s.credit_note_id} /></div>}
      </div>
      {cancelling !== null && (
        <Modal title={t('cancelSale')} onClose={() => setCancelling(null)}
          footer={<><button className="btn" onClick={() => setCancelling(null)}>{t('cancel')}</button><button className="btn danger solid" onClick={doCancel} disabled={!cancelling.trim()}>{t('cancelSale')}</button></>}>
          <p className="muted" style={{ marginTop: 0 }}>{t('cancelConfirm')}</p>
          <Field label={`${t('cancelReason')} *`}><input className="in" autoFocus value={cancelling} onChange={(e) => setCancelling(e.target.value)} /></Field>
        </Modal>
      )}
    </Modal>
  );
}
