import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { formatMoney, parseMoney, periodRange, toLocalDate, toLocalIso } from '../core/calc';
import { COLOURS, colourHex, t as tr, tCat, type Lang } from '../core/i18n';
import type { Settings } from '../core/store';
import { errorText } from './api';

// ---------------- app context ----------------
export type Page = 'dashboard' | 'motorcycles' | 'parts' | 'newSale' | 'sales' | 'payments' | 'registrations' | 'bestSellers' | 'invoices' | 'charges' | 'settings';

export interface Ctx {
  lang: Lang;
  t: (key: string, params?: Record<string, unknown>) => string;
  settings: Settings;
  reloadSettings: () => Promise<void>;
  go: (page: Page, params?: Record<string, unknown>) => void;
  params: Record<string, unknown>;
  toast: (text: string, kind?: 'ok' | 'err') => void;
  fail: (e: unknown) => void;
  confirm: (text: string, opts?: { danger?: boolean; ok?: string }) => Promise<boolean>;
  update: { status: string; version?: string; percent?: number; error?: string };
  setUpdate: (u: Ctx['update']) => void;
}
export const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);

export const VAT_RATES = [20, 10, 0];

// ---------------- primitives ----------------
export function Money({ c, signed, className = '' }: { c: number | null | undefined; signed?: boolean; className?: string }) {
  if (c === null || c === undefined) return <span className="muted">—</span>;
  const cls = signed ? (c < 0 ? 'loss' : c > 0 ? 'gain' : '') : '';
  return <span className={`money ${cls} ${className}`}>{formatMoney(c)}</span>;
}

export function Field({ label, hint, children, className = '' }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      {children}
      {hint && <small className="hint">{hint}</small>}
    </label>
  );
}

/** Amount input: user types "12 500,50"; value is centimes (null when empty). */
export function MoneyInput({ value, onChange, autoFocus, placeholder }: { value: number | null; onChange: (c: number | null) => void; autoFocus?: boolean; placeholder?: string }) {
  const [text, setText] = useState(value === null || value === undefined ? '' : (value / 100).toFixed(2).replace('.', ','));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) {
      last.current = value;
      setText(value === null || value === undefined ? '' : (value / 100).toFixed(2).replace('.', ','));
    }
  }, [value]);
  const bad = text.trim() !== '' && Number.isNaN(parseMoney(text));
  return (
    <input
      className={`in money-in ${bad ? 'bad' : ''}`}
      dir="ltr"
      inputMode="decimal"
      value={text}
      autoFocus={autoFocus}
      placeholder={placeholder ?? '0,00'}
      onChange={(e) => {
        setText(e.target.value);
        const c = e.target.value.trim() === '' ? null : parseMoney(e.target.value);
        const v = c === null || Number.isNaN(c) ? null : c;
        last.current = v;
        onChange(v);
      }}
    />
  );
}

export function RateSelect({ value, onChange }: { value: number; onChange: (r: number) => void }) {
  return (
    <select className="in rate" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {VAT_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
    </select>
  );
}

const modalStack: object[] = [];

export function Modal({ title, onClose, children, footer, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const { t } = useApp();
  const me = useRef({});
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    modalStack.push(me.current);
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && modalStack[modalStack.length - 1] === me.current) closeRef.current(); };
    window.addEventListener('keydown', k);
    return () => { window.removeEventListener('keydown', k); modalStack.splice(modalStack.indexOf(me.current), 1); };
  }, []);
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-h">
          <h3>{title}</h3>
          <button className="btn ghost small" onClick={onClose} aria-label={t('close')}>✕</button>
        </div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Odometer({ value, digits = 3 }: { value: number; digits?: number }) {
  const s = String(Math.max(0, value));
  const padded = s.padStart(Math.max(digits, s.length), '0');
  const leadCount = padded.length - s.length;
  return (
    <div className="odo" aria-label={s}>
      {padded.split('').map((d, i) => <span key={i} className={i < leadCount ? 'lead' : ''}>{d}</span>)}
    </div>
  );
}

// ---------------- period filter ----------------
export type PeriodSel = 'today' | 'month' | 'year' | 'all' | 'custom';

export function usePeriod(initial: PeriodSel = 'month') {
  const [sel, setSel] = useState<PeriodSel>(initial);
  const [from, setFrom] = useState(toLocalDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [to, setTo] = useState(toLocalDate(new Date()));
  let range: [string, string] | undefined;
  if (sel === 'today' || sel === 'month' || sel === 'year') range = periodRange(sel, new Date());
  else if (sel === 'custom' && from && to) {
    const [y, m, d] = to.split('-').map(Number);
    range = [`${from}T00:00:00`, toLocalIso(new Date(y, m - 1, d + 1))];
  }
  return { sel, setSel, from, setFrom, to, setTo, range };
}

export function PeriodFilter({ p }: { p: ReturnType<typeof usePeriod> }) {
  const { t } = useApp();
  const opts: [PeriodSel, string][] = [['today', t('p_today')], ['month', t('p_month')], ['year', t('p_year')], ['all', t('all')], ['custom', t('custom')]];
  return (
    <div className="row">
      <div className="seg">
        {opts.map(([k, l]) => <button key={k} className={p.sel === k ? 'on' : ''} onClick={() => p.setSel(k)}>{l}</button>)}
      </div>
      {p.sel === 'custom' && (
        <>
          <input type="date" className="in" style={{ width: 150 }} value={p.from} onChange={(e) => p.setFrom(e.target.value)} />
          <input type="date" className="in" style={{ width: 150 }} value={p.to} onChange={(e) => p.setTo(e.target.value)} />
        </>
      )}
    </div>
  );
}

// ---------------- helpers ----------------
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): [T | undefined, () => void] {
  const [data, setData] = useState<T>();
  const [n, setN] = useState(0);
  const { fail } = useApp();
  useEffect(() => {
    let alive = true;
    fn().then((d) => { if (alive) setData(d); }).catch(fail);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return [data, () => setN((x) => x + 1)];
}

export function makeT(lang: Lang) {
  return (key: string, params?: Record<string, unknown>) => tr(lang, key, params);
}

export { errorText };

// ---------------- colours ----------------
export function Swatch({ colour, size = 16, withName = true }: { colour: string; size?: number; withName?: boolean }) {
  const { lang } = useApp();
  const hex = colourHex(colour);
  return (
    <span className="swatch-l">
      {hex && <span className="swatch" style={{ width: size, height: size, background: hex }} />}
      {withName && <span>{tCat(lang, 'col', colour) || '—'}</span>}
    </span>
  );
}

export function ColourPicker({ value, onChange, taken = [] }: { value: string; onChange: (c: string) => void; taken?: string[] }) {
  const { lang } = useApp();
  return (
    <div className="palette" role="radiogroup">
      {COLOURS.filter((c) => !taken.includes(c.key) || c.key === value).map((c) => {
        const name = tCat(lang, 'col', c.key);
        return (
          <button key={c.key} type="button" role="radio" aria-checked={value === c.key} title={name} aria-label={name}
            className={`chip ${value === c.key ? 'on' : ''}`} onClick={() => onChange(c.key)}>
            <span className="swatch" style={{ background: c.hex }} />
          </button>
        );
      })}
    </div>
  );
}
