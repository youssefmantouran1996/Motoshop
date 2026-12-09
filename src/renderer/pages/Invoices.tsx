import { useState } from 'react';
import { formatDate } from '../../core/calc';
import { LANGS, type Lang } from '../../core/i18n';
import { call } from '../api';
import { Empty, Money, useApp, useLoad } from '../ui';

export function Invoices() {
  const { t, settings, fail, toast } = useApp();
  const [year, setYear] = useState(new Date().getFullYear());
  const [lang, setLang] = useState<Lang>(settings.invoiceLanguage);
  const [rows, reload] = useLoad<any[]>(() => call('listInvoices', year), [year]);
  const [busy, setBusy] = useState<number | null>(null);
  const years = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i);

  const print = async (id: number) => {
    setBusy(id);
    try { const f = await call('printInvoice', id, lang); toast(`${t('pdfSaved')} — ${f}`); reload(); } catch (e) { fail(e); } finally { setBusy(null); }
  };

  return (
    <>
      <div className="page-head">
        <h1>{t('nav_invoices')}</h1>
        <select className="in" style={{ width: 110 }} value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <span className="muted">{t('printIn')}</span>
        <div className="seg">{LANGS.map((l) => <button key={l.code} className={lang === l.code ? 'on' : ''} onClick={() => setLang(l.code)}>{l.name}</button>)}</div>
        <button className="btn" onClick={async () => call('openPath', (await call('paths')).invoices)}>{t('openFolder')}</button>
      </div>
      <div className="panel t-wrap">
        {rows && rows.length === 0 ? <Empty>{t('none')}</Empty> : (
          <table className="t">
            <thead><tr><th>{t('number')}</th><th>{t('status')}</th><th>{t('date')}</th><th>{t('customer')}</th><th className="num">{t('totalTtc')}</th><th></th></tr></thead>
            <tbody>{rows?.map((i) => (
              <tr key={i.id}>
                <td><b>{i.number}</b></td>
                <td><span className={`pill ${i.type === 'credit' ? 'credit' : 'validated'}`}>{i.type === 'credit' ? t('creditNote') : t('invoice')}</span></td>
                <td>{formatDate(i.issue_datetime)}</td>
                <td>{i.customer_name}</td>
                <td className="num"><Money c={i.total_ttc} /></td>
                <td className="num">
                  {i.pdf_path && <button className="btn small ghost" onClick={() => call('openPath', i.pdf_path)}>{t('open')}</button>}
                  <button className="btn small" disabled={busy === i.id} onClick={() => print(i.id)}>{t('print')}</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </>
  );
}
