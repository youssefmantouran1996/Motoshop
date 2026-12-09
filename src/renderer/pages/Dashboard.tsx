import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, LineElement, PointElement, Tooltip, Legend, BarController, LineController } from 'chart.js';
import { Chart } from 'react-chartjs-2';
import { formatDate, formatMoney, toLocalDate } from '../../core/calc';
import { call } from '../api';
import { Money, Odometer, useApp, useLoad } from '../ui';

ChartJS.register(BarElement, CategoryScale, LinearScale, LineElement, PointElement, Tooltip, Legend, BarController, LineController);

type P = { bikes: number; parts_ttc: number; revenue_ttc: number; profit_ht: number; charges_ht: number; net_ht: number };

export function Dashboard() {
  const { t, go, lang } = useApp();
  const [d] = useLoad<any>(() => call('dashboard'), []);
  if (!d) return null;
  const periods: [string, string][] = [['morning', 'p_morning'], ['today', 'p_today'], ['month', 'p_month'], ['year', 'p_year']];
  const months = t('months').split(',');
  const empty = d.periods.year.bikes === 0 && d.periods.year.revenue_ttc === 0;

  return (
    <>
      <div className="page-head">
        <h1>{t('nav_dashboard')}</h1>
        <span className="muted">{formatDate(toLocalDate(new Date()))}</span>
        <button className="btn primary" onClick={() => go('newSale')}>{t('nav_newSale')}</button>
      </div>

      <div className="dash">
        {periods.map(([k, label]) => {
          const p: P = d.periods[k];
          return (
            <section className="meter" key={k}>
              <div className="lbl">{t(label)}</div>
              <Odometer value={p.bikes} />
              <div className="unit">{t('bikesSold')}</div>
              <dl>
                <dt>{t('revenueTtc')}</dt><dd><Money c={p.revenue_ttc} /></dd>
                <dt>{t('partsRevenue')}</dt><dd><Money c={p.parts_ttc} /></dd>
                <dt>{t('grossProfitHt')}</dt><dd><Money c={p.profit_ht} className={p.profit_ht < 0 ? 'loss' : ''} /></dd>
              </dl>
            </section>
          );
        })}
      </div>

      <div className="dash" style={{ gridTemplateColumns: '1fr 1fr' }}>
        {(['month', 'year'] as const).map((k) => {
          const p: P = d.periods[k];
          return (
            <section className="panel" key={k}>
              <h2>{t('netProfitHt')} — {t(`p_${k}`)}</h2>
              <div className="netline">
                <span><span className="muted small">{t('grossProfitHt')}</span><br /><b><Money c={p.profit_ht} /></b></span>
                <span className="op">−</span>
                <span><span className="muted small">{t('chargesHt')}</span><br /><b><Money c={p.charges_ht} /></b></span>
                <span className="op">=</span>
                <span><span className="muted small">{t('netProfitHt')}</span><br /><b><Money c={p.net_ht} className={p.net_ht < 0 ? 'loss' : 'gain'} /></b></span>
              </div>
            </section>
          );
        })}
      </div>

      <div className="dash2">
        <section className="panel">
          <h2>{t('byMonth')} — {new Date().getFullYear()}</h2>
          <div className="chart-box">
            <Chart
              type="bar"
              data={{
                labels: months,
                datasets: [
                  { type: 'bar' as const, label: t('bikesSold'), data: d.months.map((m: any) => m.bikes), backgroundColor: '#2e46c8', borderRadius: 4, yAxisID: 'y' },
                  { type: 'line' as const, label: t('grossProfitHt'), data: d.months.map((m: any) => m.profit_ht / 100), borderColor: '#1e7a4c', backgroundColor: '#1e7a4c', cubicInterpolationMode: 'monotone' as const, yAxisID: 'y1', pointRadius: 3 },
                ],
              }}
              options={{
                maintainAspectRatio: false,
                locale: lang === 'en' ? 'en-GB' : 'fr-FR',
                interaction: { mode: 'index', intersect: false },
                plugins: { legend: { position: 'bottom', rtl: lang === 'ar', labels: { font: { family: 'IBM Plex Sans, IBM Plex Sans Arabic' } } },
                  tooltip: { rtl: lang === 'ar', callbacks: { label: (c) => c.dataset.yAxisID === 'y1' ? `${c.dataset.label}: ${formatMoney(Math.round((c.raw as number) * 100))}` : `${c.dataset.label}: ${c.raw}` } } },
                scales: {
                  x: { reverse: lang === 'ar', grid: { display: false } },
                  y: { beginAtZero: true, ticks: { precision: 0 }, position: lang === 'ar' ? 'right' : 'left', title: { display: true, text: t('bikesSold') } },
                  y1: { beginAtZero: true, position: lang === 'ar' ? 'left' : 'right', grid: { display: false }, title: { display: true, text: `${t('grossProfitHt')} (DH)` } },
                },
              }}
            />
          </div>
        </section>

        <div style={{ display: 'grid', gap: 14, alignContent: 'start' }}>
          {d.receivables.open.n > 0 && (
            <section className="panel">
              <h2>{t('toCollect')}<span style={{ flex: 1 }} /><button className="btn small ghost" onClick={() => go('payments')}>{t('seeAll')}</button></h2>
              <div className="kv">
                <span>{t('toCollect')}</span><span><Money c={d.receivables.open.amount} /></span>
                <button className="linkish" onClick={() => go('payments', { view: 'overdue' })}>{t('overdueLabel')} ({d.receivables.overdue.n})</button>
                <span className={d.receivables.overdue.n ? 'loss' : ''}><Money c={d.receivables.overdue.amount} /></span>
                <button className="linkish" onClick={() => go('payments', { view: 'due_week' })}>{t('next7')} ({d.receivables.week.n})</button>
                <span><Money c={d.receivables.week.amount} /></span>
                {d.receivables.bounced.n > 0 && <><button className="linkish" onClick={() => go('payments', { view: 'bounced' })}>{t('bouncedLabel')} ({d.receivables.bounced.n})</button>
                  <span className="loss"><Money c={d.receivables.bounced.amount} /></span></>}
              </div>
            </section>
          )}
          <section className="panel">
            <h2>{t('topModels')}<span style={{ flex: 1 }} /><button className="btn small ghost" onClick={() => go('bestSellers')}>{t('nav_bestSellers')}</button></h2>
            {d.topModels.length ? (
              <ul className="list">
                {d.topModels.map((m: any) => <li key={m.model}><span>{m.model}</span><b className="num">{m.n}</b></li>)}
              </ul>
            ) : <div className="empty" style={{ padding: 16 }}>{empty ? <button className="btn" onClick={() => go('newSale')}>{t('nav_newSale')}</button> : t('none')}</div>}
          </section>
          <section className="panel">
            <h2>{t('stockTitle')}</h2>
            <div className="kv">
              <span>{t('bikesInStock')}</span><span>{d.stock.bikes}</span>
              <span>{t('bikesValue')}</span><span><Money c={d.stock.bikesValueHt} /></span>
              <span>{t('partsValue')}</span><span><Money c={d.stock.partsValueHt} /></span>
            </div>
          </section>
          {d.lowParts.length > 0 && (
            <section className="panel">
              <h2>{t('lowStock')}</h2>
              <ul className="list">
                {d.lowParts.map((p: any) => (
                  <li key={p.id}><span>{p.name}</span><span className="pill low">{p.quantity} / {p.min_qty}</span></li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
