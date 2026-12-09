import { useState } from 'react';
import { formatDate, toLocalDate } from '../../core/calc';
import { tCat } from '../../core/i18n';
import { call } from '../api';
import { ColourPicker, Empty, Field, Modal, Money, MoneyInput, RateSelect, Swatch, useApp, useLoad } from '../ui';

export function Motorcycles() {
  const { t, go } = useApp();
  const [q, setQ] = useState('');
  const [showSold, setShowSold] = useState(false);
  const [groups, reload] = useLoad<any[]>(() => call('stockGroups', { q }), [q]);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const rows = (groups || []).filter((g) => showSold || g.in_stock + g.reserved > 0);
  const total = rows.reduce((s, g) => s + g.in_stock, 0);

  return (
    <>
      <div className="page-head">
        <h1>{t('nav_motorcycles')} {groups && <span className="muted" style={{ fontWeight: 400, fontSize: 16 }}>({total} {t('inStockShort').toLowerCase()})</span>}</h1>
        <input className="in search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="check"><input type="checkbox" checked={showSold} onChange={(e) => setShowSold(e.target.checked)} />{t('showSold')}</label>
        <button className="btn primary" onClick={() => setAdding(true)}>{t('addStock')}</button>
      </div>
      <div className="panel t-wrap">
        {groups && rows.length === 0 ? (
          <Empty>{t('noneInStock')}<br /><button className="btn primary" onClick={() => setAdding(true)}>{t('addStock')}</button></Empty>
        ) : (
          <table className="t">
            <thead><tr>
              <th>{t('model')}</th><th>{t('colour')}</th><th>{t('year')}</th>
              <th className="num">{t('inStockShort')}</th><th className="num">{t('reservedShort')}</th><th className="num">{t('soldShort')}</th>
              <th className="num">{t('purchasePrice')}</th><th className="num">{t('avgCostPriceHt')}</th><th className="num">{t('salePriceTtc')}</th><th></th>
            </tr></thead>
            <tbody>
              {rows.map((g) => (
                <tr key={g.key} className={`click ${g.in_stock + g.reserved === 0 ? 'dim' : ''}`} onClick={() => setOpen(g.key)}>
                  <td><b>{g.brand} {g.model}</b></td>
                  <td><Swatch colour={g.colour} /></td>
                  <td>{g.years.join(', ')}</td>
                  <td className="num"><span className="big-n">{g.in_stock}</span></td>
                  <td className="num">{g.reserved || '—'}</td>
                  <td className="num muted">{g.sold || '—'}</td>
                  <td className="num">{g.purchase_min === null ? '—' : g.purchase_min === g.purchase_max ? <Money c={g.purchase_min} /> : <><Money c={g.purchase_min} /> – <Money c={g.purchase_max} /></>}</td>
                  <td className="num"><Money c={g.cost_avg_ht} /></td>
                  <td className="num"><Money c={g.sale_ttc} /></td>
                  <td className="num">
                    {g.in_stock > 0 && <button className="btn small primary" onClick={(e) => { e.stopPropagation(); go('newSale', { group: g.key }); }}>{t('sell')}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {adding && <AddStock onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />}
      {open && <GroupDetail groupKey={open} onClose={() => { setOpen(null); reload(); }} />}
    </>
  );
}

// ---------------- colours + quantities editor ----------------
type ColourQty = { colour: string; qty: string };

function ColoursEditor({ rows, setRows }: { rows: ColourQty[]; setRows: (r: ColourQty[]) => void }) {
  const { t, lang } = useApp();
  const taken = rows.map((r) => r.colour).filter(Boolean);
  return (
    <div>
      {rows.map((r, i) => (
        <div className="colour-row" key={i}>
          <div>
            <ColourPicker value={r.colour} taken={taken} onChange={(c) => setRows(rows.map((x, j) => (j === i ? { ...x, colour: c } : x)))} />
            <div className="small muted" style={{ marginTop: 4 }}>{r.colour ? tCat(lang, 'col', r.colour) : t('chooseColour')}</div>
          </div>
          <input className="in" type="number" min={1} placeholder={t('quantity')} value={r.qty} aria-label={t('quantity')}
            onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} />
          {rows.length > 1 ? <button className="btn small ghost danger" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={t('delete')}>✕</button> : <span />}
        </div>
      ))}
      <button className="btn small" style={{ marginTop: 8 }} onClick={() => setRows([...rows, { colour: '', qty: '' }])}>{t('addColour')}</button>
    </div>
  );
}

const toColours = (rows: ColourQty[]) => rows.filter((r) => r.colour || r.qty).map((r) => ({ colour: r.colour, qty: Number(r.qty) }));

function AddStock({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t, settings, fail, toast } = useApp();
  const [a, setA] = useState<any>({ brand: '', model: '', year: new Date().getFullYear(), cc: '', supplier: '', purchase_date: toLocalDate(new Date()), purchase_ttc: null, sale_ttc: null, notes: '' });
  const [rows, setRows] = useState<ColourQty[]>([{ colour: '', qty: '' }]);
  const set = (k: string, v: unknown) => setA((x: any) => ({ ...x, [k]: v }));
  const n = rows.reduce((s, r) => s + (Number(r.qty) || 0), 0);
  const save = async () => {
    try {
      await call('addStock', { ...a, year: Number(a.year) || null, cc: Number(a.cc) || null, purchase_ttc: a.purchase_ttc ?? NaN, colours: toColours(rows) });
      toast(t('saved')); onSaved();
    } catch (e) { fail(e); }
  };
  return (
    <Modal wide title={t('addStock')} onClose={onClose}
      footer={<>
        <span className="muted" style={{ flex: 1 }}>{t('totalBikes', { n })}{a.purchase_ttc ? <> · {t('totalPurchase')} <Money c={a.purchase_ttc * n} /></> : null}</span>
        <button className="btn" onClick={onClose}>{t('cancel')}</button><button className="btn primary" onClick={save}>{t('save')}</button>
      </>}>
      <div className="grid3">
        <Field label={t('brand')}><input className="in" value={a.brand} onChange={(e) => set('brand', e.target.value)} autoFocus /></Field>
        <Field label={`${t('model')} *`}><input className="in" value={a.model} onChange={(e) => set('model', e.target.value)} /></Field>
        <Field label={t('year')}><input className="in" type="number" value={a.year} onChange={(e) => set('year', e.target.value)} /></Field>
        <Field label={`${t('purchasePriceUnit')} *`} hint={settings.vatEnabled ? `${t('vat')} ${settings.defaultVatRate}%` : undefined}>
          <MoneyInput value={a.purchase_ttc} onChange={(v) => set('purchase_ttc', v)} />
        </Field>
        <Field label={t('suggestedSale')}><MoneyInput value={a.sale_ttc} onChange={(v) => set('sale_ttc', v)} /></Field>
        <Field label={t('cc')}><input className="in" type="number" value={a.cc} onChange={(e) => set('cc', e.target.value)} /></Field>
        <Field label={t('supplier')} className="span2"><input className="in" value={a.supplier} onChange={(e) => set('supplier', e.target.value)} /></Field>
        <Field label={t('purchaseDate')}><input className="in" type="date" value={a.purchase_date} onChange={(e) => set('purchase_date', e.target.value)} /></Field>
      </div>
      <h4 style={{ margin: '18px 0 4px', fontWeight: 600 }}>{t('coloursQty')}</h4>
      <ColoursEditor rows={rows} setRows={setRows} />
    </Modal>
  );
}

// ---------------- one model + colour ----------------
function GroupDetail({ groupKey, onClose }: { groupKey: string; onClose: () => void }) {
  const { t, lang, settings, go, fail, confirm, toast } = useApp();
  const [d, reload] = useLoad<any>(() => call('groupDetail', groupKey), [groupKey]);
  const [lotEdit, setLotEdit] = useState<any | null>(null);
  const [lotAdd, setLotAdd] = useState<any | null>(null);
  const [cost, setCost] = useState<any | null>(null);
  const [vins, setVins] = useState<Record<number, string>>({});
  if (!d) return null;
  const inStock = d.units.filter((u: any) => u.status === 'in_stock').length;

  const saveVin = async (id: number) => {
    if (vins[id] === undefined) return;
    try { await call('updateUnit', id, { vin: vins[id] }); reload(); } catch (e) { fail(e); }
  };
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); toast(t('saved')); reload(); } catch (e) { fail(e); } };

  return (
    <Modal wide title={<span className="row" style={{ gap: 10 }}>{d.brand} {d.model} <Swatch colour={d.colour} /></span>} onClose={onClose}
      footer={<>{inStock > 0 && <button className="btn primary" onClick={() => go('newSale', { group: groupKey })}>{t('sell')}</button>}</>}>
      <h4 style={{ margin: '0 0 8px', fontWeight: 600 }}>{t('arrivals')}</h4>
      {d.lots.map((lot: any) => {
        const costsHt = lot.costs.reduce((s: number, c: any) => s + (settings.vatEnabled ? Math.round((c.amount_ttc * 100) / (100 + c.vat_rate)) : c.amount_ttc), 0);
        return (
          <div className="lot" key={lot.id}>
            <div className="lot-h">
              <b>{t('arrivalOf', { date: formatDate(lot.purchase_date) })}{lot.supplier ? ` — ${lot.supplier}` : ''}</b>
              <span className="row" style={{ gap: 12 }}>{lot.colours.map((c: any) => <span key={c.colour}><Swatch colour={c.colour} withName={false} /> {c.n}</span>)}</span>
              <span className="muted">{t('purchasePriceUnit')} : <Money c={lot.purchase_ttc} /></span>
            </div>
            <div style={{ padding: '8px 14px 12px' }}>
              <div className="row" style={{ marginBottom: 6 }}>
                <span className="muted small" style={{ flex: 1 }}>
                  {t('arrivalCosts', { n: lot.total })}{costsHt ? <> — <Money c={Math.round(costsHt / lot.total)} /> {t('perBike')}</> : null}
                </span>
                <button className="btn small" onClick={() => setCost({ lot_id: lot.id, date: toLocalDate(new Date()), category: settings.bikeCostCategories[0], label: '', amount_ttc: null, vat_rate: settings.defaultVatRate })}>{t('addCost')}</button>
                <button className="btn small" onClick={() => setLotAdd({ id: lot.id, rows: [{ colour: d.colour, qty: '' }] })}>{t('addBikesToLot')}</button>
                <button className="btn small ghost" onClick={() => setLotEdit({ ...lot })}>{t('edit')}</button>
                {!lot.hasSales && <button className="btn small ghost danger" onClick={async () => {
                  if (await confirm(`${t('deleteArrival')} (${lot.total}) ?`, { danger: true, ok: t('delete') })) act(() => call('deleteLot', lot.id)).then(() => { if (d.lots.length === 1) onClose(); });
                }}>{t('deleteArrival')}</button>}
              </div>
              {lot.costs.length > 0 && (
                <table className="t"><tbody>{lot.costs.map((c: any) => (
                  <tr key={c.id}><td>{formatDate(c.date)}</td><td>{tCat(lang, 'bc', c.category)}</td><td>{c.label}</td><td className="num"><Money c={c.amount_ttc} /></td>
                    <td className="num"><button className="btn small ghost" onClick={() => setCost({ ...c })}>{t('edit')}</button>
                      <button className="btn small ghost danger" onClick={async () => { if (await confirm(t('deleteConfirm'), { danger: true })) act(() => call('deleteBikeCost', c.id)); }}>{t('delete')}</button></td></tr>
                ))}</tbody></table>
              )}
            </div>
          </div>
        );
      })}

      <h4 style={{ margin: '16px 0 8px', fontWeight: 600 }}>{t('unitsTitle')} ({d.units.length})</h4>
      <div className="t-wrap" style={{ maxHeight: 320, border: '1px solid var(--line)' }}>
        <table className="t">
          <thead><tr><th>#</th><th>{t('vin')}</th><th>{t('purchaseDate')}</th><th className="num">{t('costPrice')}</th><th>{t('status')}</th><th></th></tr></thead>
          <tbody>{d.units.map((u: any, i: number) => (
            <tr key={u.id} className={u.status === 'sold' ? 'dim' : ''}>
              <td className="muted">{i + 1}</td>
              <td>{u.status === 'sold' ? (u.vin || '—') : (
                <input className="in unit-vin" dir="ltr" placeholder={t('vin')} value={vins[u.id] ?? u.vin}
                  onChange={(e) => setVins({ ...vins, [u.id]: e.target.value.toUpperCase() })} onBlur={() => saveVin(u.id)} />
              )}</td>
              <td>{formatDate(u.purchase_date)}</td>
              <td className="num"><Money c={u.cost_price_ht} /></td>
              <td><span className={`pill ${u.status}`}>{t(`st_${u.status}`)}</span>
                {u.sale && <span className="small muted"> {formatDate(u.sale.datetime)} · {u.sale.number}</span>}</td>
              <td className="num">
                {u.status === 'in_stock' && <button className="btn small ghost" onClick={() => act(() => call('updateUnit', u.id, { status: 'reserved' }))}>{t('reserve')}</button>}
                {u.status === 'reserved' && <button className="btn small ghost" onClick={() => act(() => call('updateUnit', u.id, { status: 'in_stock' }))}>{t('unreserve')}</button>}
                {u.status !== 'sold' && <button className="btn small ghost danger" onClick={async () => { if (await confirm(t('deleteConfirm'), { danger: true, ok: t('delete') })) act(() => call('deleteMotorcycle', u.id)).then(() => { if (d.units.length === 1) onClose(); }); }}>✕</button>}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>

      {lotEdit && (
        <Modal title={t('editArrival')} onClose={() => setLotEdit(null)}
          footer={<><button className="btn" onClick={() => setLotEdit(null)}>{t('cancel')}</button>
            <button className="btn primary" onClick={() => act(() => call('updateLot', lotEdit.id, { ...lotEdit, year: Number(lotEdit.year) || null, cc: Number(lotEdit.cc) || null, purchase_ttc: lotEdit.purchase_ttc ?? NaN })).then(() => setLotEdit(null))}>{t('save')}</button></>}>
          <div className="grid2">
            <Field label={t('brand')}><input className="in" value={lotEdit.brand} onChange={(e) => setLotEdit({ ...lotEdit, brand: e.target.value })} /></Field>
            <Field label={`${t('model')} *`}><input className="in" value={lotEdit.model} onChange={(e) => setLotEdit({ ...lotEdit, model: e.target.value })} /></Field>
            <Field label={t('year')}><input className="in" type="number" value={lotEdit.year ?? ''} onChange={(e) => setLotEdit({ ...lotEdit, year: e.target.value })} /></Field>
            <Field label={t('cc')}><input className="in" type="number" value={lotEdit.cc ?? ''} onChange={(e) => setLotEdit({ ...lotEdit, cc: e.target.value })} /></Field>
            <Field label={`${t('purchasePriceUnit')} *`}><MoneyInput value={lotEdit.purchase_ttc} onChange={(v) => setLotEdit({ ...lotEdit, purchase_ttc: v })} /></Field>
            <Field label={t('suggestedSale')}><MoneyInput value={lotEdit.sale_ttc} onChange={(v) => setLotEdit({ ...lotEdit, sale_ttc: v })} /></Field>
            <Field label={t('supplier')}><input className="in" value={lotEdit.supplier ?? ''} onChange={(e) => setLotEdit({ ...lotEdit, supplier: e.target.value })} /></Field>
            <Field label={t('purchaseDate')}><input className="in" type="date" value={lotEdit.purchase_date ?? ''} onChange={(e) => setLotEdit({ ...lotEdit, purchase_date: e.target.value })} /></Field>
          </div>
        </Modal>
      )}

      {lotAdd && (
        <Modal title={t('addBikesToLot')} onClose={() => setLotAdd(null)}
          footer={<><button className="btn" onClick={() => setLotAdd(null)}>{t('cancel')}</button>
            <button className="btn primary" onClick={() => act(() => call('addUnits', lotAdd.id, toColours(lotAdd.rows))).then(() => setLotAdd(null))}>{t('save')}</button></>}>
          <ColoursEditor rows={lotAdd.rows} setRows={(rows) => setLotAdd({ ...lotAdd, rows })} />
        </Modal>
      )}

      {cost && (
        <Modal title={cost.id ? t('edit') : t('addCost')} onClose={() => setCost(null)}
          footer={<><button className="btn" onClick={() => setCost(null)}>{t('cancel')}</button>
            <button className="btn primary" onClick={() => act(() => call('saveLotCost', { ...cost, amount_ttc: cost.amount_ttc ?? NaN })).then(() => setCost(null))}>{t('save')}</button></>}>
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
