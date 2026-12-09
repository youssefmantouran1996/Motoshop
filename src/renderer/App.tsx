import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LANGS, isRtl, type Lang } from '../core/i18n';
import type { Settings } from '../core/store';
import { call, errorText } from './api';
import { AppCtx, makeT, Modal, type Ctx, type Page } from './ui';
import { Dashboard } from './pages/Dashboard';
import { Motorcycles } from './pages/Motorcycles';
import { Parts } from './pages/Parts';
import { NewSale } from './pages/NewSale';
import { Sales } from './pages/Sales';
import { Invoices } from './pages/Invoices';
import { Charges } from './pages/Charges';
import { SettingsPage } from './pages/Settings';
import { Payments } from './pages/Payments';
import { Registrations } from './pages/Registrations';
import { BestSellers } from './pages/BestSellers';

const ICONS: Record<Page, ReactNode> = {
  dashboard: <path d="M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z" />,
  motorcycles: <path d="M5 18a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm14 0a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM8 15h6l3-5h-4l-1-2h-3m4 2l-3 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />,
  parts: <path d="M12 2l9 5v10l-9 5-9-5V7l9-5zm0 2.3L5 8v8l7 3.9 7-3.9V8l-7-3.7z" />,
  newSale: <path d="M11 5h2v14h-2zM5 11h14v2H5z" />,
  sales: <path d="M4 4h16v2H4zm0 5h16v2H4zm0 5h10v2H4zm0 5h10v2H4z" />,
  invoices: <path d="M6 2h9l5 5v15H6V2zm8 1.5V8h4.5L14 3.5zM9 12h8v1.6H9zm0 4h8v1.6H9z" />,
  payments: <path d="M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm0 3v2h16V8H4zm2 6v1.8h5V14H6z" />,
  registrations: <path d="M3 7h18v10H3V7zm2 2v6h14V9H5zm2 1.5h4v3H7v-3zm6 0h4v1.2h-4v-1.2zm0 1.8h3v1.2h-3v-1.2z" />,
  bestSellers: <path d="M7 3h10v3h3v2a5 5 0 0 1-4.3 4.95A5 5 0 0 1 13 15.9V18h3v3H8v-3h3v-2.1a5 5 0 0 1-2.7-2.95A5 5 0 0 1 4 8V6h3V3zm0 5V8H6a3 3 0 0 0 1 2.2V8zm10 0v2.2A3 3 0 0 0 18 8h-1z" />,
  charges: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm1 14.9V19h-2v-1.1c-1.5-.3-2.6-1.2-2.7-2.6h1.9c.1.8.8 1.3 1.9 1.3 1.2 0 1.6-.6 1.6-1 0-.6-.3-1-1.9-1.4-1.8-.4-3-1.1-3-2.6 0-1.2 1-2.1 2.3-2.4V8h2v1.2c1.4.3 2.2 1.3 2.2 2.5h-1.9c0-.8-.5-1.3-1.5-1.3s-1.4.4-1.4 1c0 .5.4.9 1.9 1.2 1.6.4 3 1 3 2.8 0 1.3-1 2.2-2.4 2.5z" />,
  settings: <path d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.8 1.7 1l.4 2.6h4l.4-2.6c.6-.2 1.2-.6 1.7-1l2.5 1 2-3.5-2.1-1.6zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)" />,
};

const NAV: Page[] = ['dashboard', 'motorcycles', 'parts', 'sales', 'payments', 'registrations', 'bestSellers', 'invoices', 'charges', 'settings'];

export function App() {
  const [settings, setSettings] = useState<Settings>();
  const [page, setPage] = useState<Page>('dashboard');
  const [params, setParams] = useState<Record<string, unknown>>({});
  const [toasts, setToasts] = useState<{ id: number; text: string; kind: string }[]>([]);
  const [confirmBox, setConfirmBox] = useState<{ text: string; danger?: boolean; ok?: string; resolve: (v: boolean) => void } | null>(null);
  const toastId = useRef(0);
  const [update, setUpdate] = useState<Ctx['update']>({ status: 'idle' });
  useEffect(() => {
    call('updateStatus').then(setUpdate).catch(() => {});
    window.api.onUpdate?.(setUpdate);
  }, []);

  const reloadSettings = useCallback(async () => setSettings(await call<Settings>('getSettings')), []);
  useEffect(() => { reloadSettings(); }, [reloadSettings]);

  const lang: Lang = (settings?.language || 'fr') as Lang;
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl(lang) ? 'rtl' : 'ltr';
  }, [lang]);

  const ctx: Ctx | null = useMemo(() => {
    if (!settings) return null;
    const t = makeT(lang);
    const toast = (text: string, kind: 'ok' | 'err' = 'ok') => {
      const id = ++toastId.current;
      setToasts((x) => [...x, { id, text, kind }]);
      setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), kind === 'err' ? 6000 : 3000);
    };
    return {
      lang, t, settings, reloadSettings, params, toast, update, setUpdate,
      go: (p, prm = {}) => { setPage(p); setParams(prm); },
      fail: (e) => toast(errorText(lang, e), 'err'),
      confirm: (text, opts = {}) => new Promise<boolean>((resolve) => setConfirmBox({ text, ...opts, resolve })),
    };
  }, [settings, lang, params, reloadSettings, update]);

  if (!settings || !ctx) return null;

  if (!settings.language) {
    return (
      <div className="lang-pick" dir="ltr">
        <div className="box">
          <Logo size={56} />
          <h1>
            <div dir="rtl">اختر اللغة</div>
            <div>Choisissez la langue</div>
            <div>Choose your language</div>
          </h1>
          <div className="opts">
            {LANGS.map((l) => (
              <button key={l.code} onClick={async () => { await call('saveSettings', { language: l.code, invoiceLanguage: l.code }); reloadSettings(); }}>{l.name}</button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const t = ctx.t;
  const pageEl = {
    dashboard: <Dashboard />, motorcycles: <Motorcycles />, parts: <Parts />, newSale: <NewSale key={JSON.stringify(params)} />,
    sales: <Sales />, payments: <Payments key={JSON.stringify(params)} />, registrations: <Registrations />, bestSellers: <BestSellers />,
    invoices: <Invoices />, charges: <Charges />, settings: <SettingsPage />,
  }[page];

  return (
    <AppCtx.Provider value={ctx}>
      <div className="shell">
        <nav className="side">
          <div className="brand"><Logo size={30} /><div>{settings.shop.name || 'Moto Shop'}<small>{t('appName')}</small></div></div>
          <button className={`nav-btn cta`} onClick={() => ctx.go('newSale')}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">{ICONS.newSale}</svg>{t('nav_newSale')}
          </button>
          {NAV.map((p) => (
            <button key={p} className={`nav-btn ${page === p ? 'active' : ''}`} onClick={() => ctx.go(p)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">{ICONS[p]}</svg>{t(`nav_${p}`)}
            </button>
          ))}
          <div className="grow" />
          <div className="foot">
            {LANGS.map((l) => (
              <button key={l.code} className="btn ghost small" style={{ color: l.code === lang ? '#fff' : '#9aa3cc', fontWeight: l.code === lang ? 600 : 400 }}
                onClick={async () => { await call('saveSettings', { language: l.code }); reloadSettings(); }}>{l.name}</button>
            ))}
          </div>
        </nav>
        <main className="main">
          {update.status === 'ready' && (
            <div className="banner update">
              <span>{t('upd_banner', { v: update.version })}</span>
              <button className="btn primary small" onClick={() => call('installUpdate')}>{t('upd_install')}</button>
            </div>
          )}
          {pageEl}
        </main>
      </div>
      <div className="toasts">{toasts.map((x) => <div key={x.id} className={`toast ${x.kind === 'err' ? 'err' : ''}`}>{x.text}</div>)}</div>
      {confirmBox && (
        <Modal title={t('confirm')} onClose={() => { confirmBox.resolve(false); setConfirmBox(null); }}
          footer={<>
            <button className="btn" onClick={() => { confirmBox.resolve(false); setConfirmBox(null); }}>{t('cancel')}</button>
            <button className={`btn ${confirmBox.danger ? 'danger solid' : 'primary'}`} autoFocus onClick={() => { confirmBox.resolve(true); setConfirmBox(null); }}>{confirmBox.ok || t('confirm')}</button>
          </>}>
          <p style={{ margin: 0 }}>{confirmBox.text}</p>
        </Modal>
      )}
    </AppCtx.Provider>
  );
}

export function Logo({ size = 30 }: { size?: number }) {
  // speedometer mark
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="19" fill="#2e46c8" />
      <path d="M8 26a12 12 0 1 1 24 0" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <path d="M20 26l7-9" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="20" cy="26" r="2.6" fill="#fff" />
    </svg>
  );
}
