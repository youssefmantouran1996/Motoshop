import { useEffect, useState } from 'react';
import { formatDateTime, toLocalIso } from '../../core/calc';
import { LANGS } from '../../core/i18n';
import type { Settings } from '../../core/store';
import { call } from '../api';
import { Field, Modal, useApp, useLoad, VAT_RATES } from '../ui';

export function SettingsPage() {
  const { t, settings, reloadSettings, fail, toast, confirm, update, setUpdate } = useApp();
  const [version] = useLoad<string>(() => call('appVersion'), []);
  const [s, setS] = useState<Settings>(settings);
  useEffect(() => setS(settings), [settings]);
  const [backups, reloadBackups] = useLoad<any[]>(() => call('listBackups'), [settings.backupFolder]);
  const [paths] = useLoad<any>(() => call('paths'), [settings.backupFolder]);
  const [empty, reloadEmpty] = useLoad<boolean>(() => call('isEmpty'), []);
  const [restore, setRestore] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false);

  const shop = (k: keyof Settings['shop'], v: string) => setS({ ...s, shop: { ...s.shop, [k]: v } });
  const save = async (patch: Partial<Settings> = s) => {
    try { await call('saveSettings', patch); await reloadSettings(); toast(t('saved')); } catch (e) { fail(e); }
  };
  const backupNow = async () => {
    setBusy(true);
    try {
      const r = await call('backupNow');
      toast(r.fallback ? t('backupFallback') : `${t('backupDone')} — ${r.path}`, r.fallback ? 'err' : 'ok');
      reloadBackups(); await reloadSettings();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const pickRestore = async () => { try { const c = await call('restorePick'); if (c) setRestore(c); } catch (e) { fail(e); } };
  const doRestore = async () => {
    try { await call('restoreConfirm'); setRestore(null); toast(t('restoreDone')); await reloadSettings(); reloadEmpty(); } catch (e) { fail(e); }
  };

  const idFields: [keyof Settings['shop'], string][] = [['ice', 'ice'], ['if_', 'if_'], ['rc', 'rc'], ['tp', 'tp'], ['cnss', 'cnss']];

  return (
    <>
      <div className="page-head"><h1>{t('nav_settings')}</h1><button className="btn primary" onClick={() => save()}>{t('save')}</button></div>
      <div className="settings">
        <section className="panel">
          <h2>{t('shopIdentity')}</h2>
          <div className="panel-b grid2">
            <Field label={t('shopName')} className="span2"><input className="in" value={s.shop.name} onChange={(e) => shop('name', e.target.value)} /></Field>
            <Field label={t('address')}><input className="in" value={s.shop.address} onChange={(e) => shop('address', e.target.value)} /></Field>
            <Field label={t('city')}><input className="in" value={s.shop.city} onChange={(e) => shop('city', e.target.value)} /></Field>
            <Field label={t('phone')}><input className="in" value={s.shop.phone} onChange={(e) => shop('phone', e.target.value)} /></Field>
            <Field label={t('email')}><input className="in" value={s.shop.email} onChange={(e) => shop('email', e.target.value)} /></Field>
            {idFields.map(([k, l]) => (
              <Field key={k} label={t(l)}><input className="in" value={s.shop[k]} onChange={(e) => shop(k, k === 'ice' ? e.target.value.replace(/\D/g, '').slice(0, 15) : e.target.value)} /></Field>
            ))}
            <Field label={t('logo')} className="span2">
              <div className="row">
                {s.shop.logo && <img className="logo-prev" src={s.shop.logo} alt="" />}
                <button className="btn" onClick={async () => { try { const l = await call('chooseLogo'); if (l) shop('logo', l); } catch (e) { fail(e); } }}>{t('chooseLogo')}</button>
                {s.shop.logo && <button className="btn ghost danger" onClick={() => shop('logo', '')}>{t('removeLogo')}</button>}
              </div>
            </Field>
          </div>
        </section>

        <div style={{ display: 'grid', gap: 14 }}>
          <section className="panel">
            <h2>{t('interfaceLanguage')}</h2>
            <div className="panel-b">
              <div className="seg">{LANGS.map((l) => <button key={l.code} className={settings.language === l.code ? 'on' : ''} onClick={() => save({ language: l.code })}>{l.name}</button>)}</div>
            </div>
          </section>
          <section className="panel">
            <h2>{t('taxSettings')}</h2>
            <div className="panel-b grid2">
              <label className="check span2"><input type="checkbox" checked={s.vatEnabled} onChange={(e) => setS({ ...s, vatEnabled: e.target.checked })} />{t('vatEnabled')}</label>
              <Field label={t('defaultVatRate')}>
                <select className="in" value={s.defaultVatRate} onChange={(e) => setS({ ...s, defaultVatRate: Number(e.target.value) })} disabled={!s.vatEnabled}>
                  {VAT_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                </select>
              </Field>
              <span />
            </div>
          </section>
          <section className="panel">
            <h2>{t('invoiceSettings')}</h2>
            <div className="panel-b grid2">
              <Field label={t('invoiceLanguage')} className="span2">
                <div className="seg">{LANGS.map((l) => <button key={l.code} className={s.invoiceLanguage === l.code ? 'on' : ''} onClick={() => setS({ ...s, invoiceLanguage: l.code })}>{l.name}</button>)}</div>
              </Field>
              <Field label={t('paymentTerms')} className="span2"><input className="in" value={s.paymentTerms} onChange={(e) => setS({ ...s, paymentTerms: e.target.value })} /></Field>
              <Field label={t('invoiceFooter')} className="span2"><input className="in" value={s.invoiceFooter} onChange={(e) => setS({ ...s, invoiceFooter: e.target.value })} /></Field>
            </div>
          </section>
        </div>

        <section className="panel" style={{ gridColumn: '1 / -1' }}>
          <h2>{t('updates')}</h2>
          <div className="panel-b">
            <div className="row">
              <span>{t('appVersionLabel')} : <b>{version}</b></span>
              <span className="muted">{update.status === 'checking' ? t('upd_checking')
                : update.status === 'downloading' ? t('upd_downloading', { v: update.version, p: update.percent ?? 0 })
                : update.status === 'ready' ? t('upd_ready', { v: update.version })
                : update.status === 'latest' ? t('upd_latest')
                : update.status === 'error' ? t('upd_error')
                : update.status === 'disabled' ? t('upd_disabled') : ''}</span>
              <span style={{ flex: 1 }} />
              {update.status === 'ready'
                ? <button className="btn primary" onClick={() => call('installUpdate')}>{t('upd_install')}</button>
                : <button className="btn" disabled={update.status === 'checking' || update.status === 'downloading' || update.status === 'disabled'}
                    onClick={async () => setUpdate(await call('checkUpdates'))}>{t('checkUpdates')}</button>}
            </div>
            {update.status === 'error' && update.error && <p className="small muted" dir="ltr" style={{ margin: '6px 0 0', wordBreak: 'break-word' }}>{update.error.split('\n')[0].slice(0, 220)}</p>}
            <p className="small muted" style={{ marginBottom: 0 }}>{t('upd_auto')}</p>
          </div>
        </section>

        <section className="panel" style={{ gridColumn: '1 / -1' }}>
          <h2>{t('backups')}</h2>
          <div className="panel-b grid3">
            <Field label={t('backupFolder')} className="span2">
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input className="in" readOnly value={s.backupFolder || paths?.backups || ''} />
                <button className="btn" onClick={async () => { const f = await call('chooseFolder'); if (f) { setS({ ...s, backupFolder: f }); save({ backupFolder: f }); } }}>{t('chooseFolder')}</button>
                {paths && <button className="btn ghost" onClick={() => call('openPath', paths.backups)}>{t('openFolder')}</button>}
              </div>
            </Field>
            <Field label={t('backupsToKeep')}><input className="in" type="number" min={1} max={365} value={s.backupsToKeep} onChange={(e) => setS({ ...s, backupsToKeep: Math.max(1, Number(e.target.value) || 30) })} /></Field>
            <div className="span3 row">
              <button className="btn primary" disabled={busy} onClick={backupNow}>{t('exportNow')}</button>
              <span className="muted">{t('lastBackup')} : {settings.lastBackup ? formatDateTime(settings.lastBackup) : '—'}</span>
            </div>
            {backups && backups.length > 0 && (
              <div className="span3">
                <div className="muted small" style={{ marginBottom: 4 }}>{t('recentBackups')}</div>
                <table className="t"><tbody>{backups.slice(0, 5).map((b) => (
                  <tr key={b.path}><td>{b.name}</td><td className="muted">{formatDateTime(toLocalIso(new Date(b.mtime)))}</td><td className="num muted">{Math.ceil(b.size / 1024)} Ko</td>
                    <td className="num"><button className="btn small ghost" onClick={() => call('showItem', b.path)}>{t('openFolder')}</button></td></tr>
                ))}</tbody></table>
              </div>
            )}
            <div className="span3" style={{ borderTop: '1px solid var(--line-2)', paddingTop: 12 }}>
              <div className="row">
                <button className="btn" disabled={!empty} onClick={pickRestore}>{t('restore')}</button>
                <span className="muted small">{t('restoreHelp')}</span>
              </div>
            </div>
            {paths && <div className="span3 muted small">{t('dataFolder')} : {paths.data}</div>}
          </div>
        </section>
      </div>

      {restore && (
        <Modal title={t('restore')} onClose={() => setRestore(null)}
          footer={<><button className="btn" onClick={() => setRestore(null)}>{t('cancel')}</button><button className="btn primary" onClick={async () => { if (await confirm(t('restore') + ' ?')) doRestore(); }}>{t('confirm')}</button></>}>
          <p style={{ marginTop: 0 }}>{t('restorePreview')}</p>
          <ul>{Object.entries(restore).filter(([k]) => k !== 'audit_log').map(([k, n]) => <li key={k}>{t(`xl_${k}`)} : <b>{n}</b></li>)}</ul>
        </Modal>
      )}
    </>
  );
}
