import { tCat } from '../../core/i18n';
import { call } from '../api';
import { Empty, Money, PeriodFilter, Swatch, useApp, useLoad, usePeriod } from '../ui';
import { colourHex } from '../../core/i18n';

export function BestSellers() {
  const { t, lang } = useApp();
  const p = usePeriod('year');
  const [d] = useLoad<any>(() => call('bestSellers', p.range), [JSON.stringify(p.range)]);
  const top = d?.ranking?.[0];
  const max = top?.n || 1;

  return (
    <>
      <div className="page-head">
        <h1>{t('nav_bestSellers')}</h1>
        <PeriodFilter p={p} />
      </div>
      {d && d.totalBikes === 0 ? <div className="panel"><Empty>{t('none')}</Empty></div> : d && (
        <>
          <div className="dash2" style={{ marginBottom: 14 }}>
            <section className="panel champion">
              <div className="champ-l">{t('bs_top')}</div>
              <div className="champ-model">{top.model}</div>
              <div className="champ-n">{t('bs_units', { n: top.n })} · {Math.round(top.share * 100)}%</div>
              <div className="champ-colours">{top.colours.map((c: any) => <span key={c.colour}><Swatch colour={c.colour} /> <b>{c.n}</b></span>)}</div>
              <div className="kv" style={{ padding: '14px 0 0', maxWidth: 420 }}>
                <span>{t('revenueTtc')}</span><span><Money c={top.revenue_ttc} /></span>
                <span>{t('profitHt')}</span><span><Money c={top.profit_ht} signed /></span>
                <span>{t('bs_avg')}</span><span><Money c={top.avg_ttc} /></span>
              </div>
            </section>
            <section className="panel">
              <h2>{t('bs_byColour')}</h2>
              <ul className="list">
                {d.colours.map((c: any) => (
                  <li key={c.colour}>
                    <Swatch colour={c.colour} />
                    <span className="bar-wrap"><span className="bar" style={{ width: `${(c.n / d.colours[0].n) * 100}%`, background: colourHex(c.colour) || 'var(--majorelle)' }} /></span>
                    <b className="num">{c.n}</b>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className="panel t-wrap" style={{ marginBottom: 14 }}>
            <table className="t">
              <thead><tr>
                <th style={{ width: 40 }}>#</th><th>{t('model')}</th><th style={{ width: '28%' }}>{t('bikesSold')}</th><th className="num">{t('bs_share')}</th>
                <th>{t('bs_colours')}</th><th className="num">{t('revenueTtc')}</th><th className="num">{t('bs_avg')}</th><th className="num">{t('profitHt')}</th>
              </tr></thead>
              <tbody>{d.ranking.map((r: any, i: number) => (
                <tr key={r.model}>
                  <td><span className={`rank r${i + 1}`}>{i + 1}</span></td>
                  <td><b>{r.model}</b></td>
                  <td><div className="row" style={{ flexWrap: 'nowrap', gap: 8 }}><span className="bar-wrap"><span className="bar" style={{ width: `${(r.n / max) * 100}%` }} /></span><b className="num">{r.n}</b></div></td>
                  <td className="num">{Math.round(r.share * 100)}%</td>
                  <td><span className="row" style={{ gap: 10 }}>{r.colours.map((c: any) => <span key={c.colour} title={tCat(lang, 'col', c.colour)}><Swatch colour={c.colour} withName={false} /> {c.n}</span>)}</span></td>
                  <td className="num"><Money c={r.revenue_ttc} /></td>
                  <td className="num"><Money c={r.avg_ttc} /></td>
                  <td className="num"><Money c={r.profit_ht} signed /></td>
                </tr>
              ))}</tbody>
            </table>
          </section>

          {d.parts.length > 0 && (
            <section className="panel t-wrap">
              <h2>{t('bs_parts')}</h2>
              <table className="t">
                <thead><tr><th style={{ width: 40 }}>#</th><th>{t('name')}</th><th className="num">{t('quantity')}</th><th className="num">{t('revenueTtc')}</th><th className="num">{t('profitHt')}</th></tr></thead>
                <tbody>{d.parts.map((r: any, i: number) => (
                  <tr key={r.name}><td className="muted">{i + 1}</td><td>{r.name}</td><td className="num"><b>{r.qty}</b></td><td className="num"><Money c={r.revenue_ttc} /></td><td className="num"><Money c={r.profit_ht} signed /></td></tr>
                ))}</tbody>
              </table>
            </section>
          )}
        </>
      )}
    </>
  );
}
