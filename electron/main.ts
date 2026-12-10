// Electron main process: owns the database file, backups, PDFs and dialogs.
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { autoUpdater } from 'electron-updater';
import { Store, AppError } from '../src/core/store';
import { exportWorkbook, readBackup, type BackupContent } from '../src/core/excel';
import { renderInvoiceHtml, renderInvoiceFooter, renderSaleCertificate } from '../src/core/invoice';
import { toLocalIso } from '../src/core/calc';
import type { Lang } from '../src/core/i18n';

app.setName('MotoShop'); // → %APPDATA%\MotoShop
if (process.env.MOTOSHOP_DATA_DIR) app.setPath('userData', process.env.MOTOSHOP_DATA_DIR);

if (!app.requestSingleInstanceLock()) {
  app.quit(); // two windows writing the same database would corrupt it
}

let win: BrowserWindow | null = null;
let store: Store;
let dbFile = '';
let dirtySinceBackup = false;
let quitting = false;
let pendingRestore: BackupContent | null = null;

const docsDir = () => path.join(process.env.MOTOSHOP_DOCS_DIR || app.getPath('documents'), 'MotoShop');
const defaultBackupDir = () => path.join(docsDir(), 'Backups');
const invoicesDir = (year: number) => path.join(docsDir(), 'Factures', String(year));

// ---------------- persistence (atomic: temp file → fsync → rename) ----------------
function persist() {
  const data = store.export();
  const tmp = `${dbFile}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, data);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, dbFile);
  dirtySinceBackup = true;
}

async function openStore() {
  const wasmDir = path.dirname(require.resolve('sql.js'));
  const SQL = await initSqlJs({ locateFile: (f: string) => path.join(wasmDir, f) });
  const dir = app.getPath('userData');
  fs.mkdirSync(dir, { recursive: true });
  dbFile = path.join(dir, 'data.sqlite');
  let data: Uint8Array | null = null;
  if (fs.existsSync(dbFile)) data = fs.readFileSync(dbFile);
  try {
    store = new Store(SQL, data);
    const check = store.one('PRAGMA integrity_check');
    if (check && Object.values(check)[0] !== 'ok') throw new Error(String(Object.values(check)[0]));
  } catch (e) {
    // Never silently lose data: keep the damaged file aside and tell the user.
    const aside = `${dbFile}.damaged-${Date.now()}`;
    if (fs.existsSync(dbFile)) fs.copyFileSync(dbFile, aside);
    dialog.showErrorBox('Moto Shop Manager', `Database could not be read (${(e as Error).message}).\nA copy was kept: ${aside}\nYou can restore your latest Excel backup from Settings.`);
    store = new Store(SQL, null);
  }
  store.onChange = persist;
  if (!data) persist();
}

// ---------------- backups ----------------
function backupFileName(dir: string) {
  const stamp = toLocalIso(new Date()).slice(0, 16).replace('T', '_').replace(':', '');
  let name = `MotoShop_backup_${stamp}.xlsx`;
  let i = 2;
  while (fs.existsSync(path.join(dir, name))) name = `MotoShop_backup_${stamp}_${i++}.xlsx`;
  return name;
}

function listBackupFiles(dir: string) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => /^MotoShop_backup_.*\.xlsx$/.test(f))
    .map((f) => ({ name: f, path: path.join(dir, f), size: fs.statSync(path.join(dir, f)).size, mtime: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
}

async function doBackup(): Promise<{ path: string; fallback: boolean }> {
  const s = store.getSettings();
  let dir = s.backupFolder || defaultBackupDir();
  let fallback = false;
  try {
    if (s.backupFolder && !fs.existsSync(s.backupFolder)) throw new Error('missing');
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    dir = defaultBackupDir();
    fallback = true;
    fs.mkdirSync(dir, { recursive: true });
  }
  const buf = await exportWorkbook(store, (s.language || s.invoiceLanguage || 'fr') as Lang);
  const file = path.join(dir, backupFileName(dir));
  fs.writeFileSync(file + '.tmp', buf);
  fs.renameSync(file + '.tmp', file);
  // retention
  const keep = Math.max(1, s.backupsToKeep || 30);
  for (const old of listBackupFiles(dir).slice(keep)) { try { fs.unlinkSync(old.path); } catch { /* ignore */ } }
  dirtySinceBackup = false;
  store.onChange = () => {}; // don't mark dirty just for the timestamp
  store.saveSettings({ lastBackup: toLocalIso(new Date()) }, false);
  store.onChange = persist;
  persist();
  dirtySinceBackup = false;
  return { path: file, fallback };
}

// ---------------- invoices → PDF ----------------
function fontCss(): string {
  const f = (pkg: string, file: string) => {
    try { return fs.readFileSync(path.join(path.dirname(require.resolve(`${pkg}/package.json`)), 'files', file)).toString('base64'); } catch { return ''; }
  };
  const face = (family: string, weight: number, b64: string) => (b64 ? `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${b64}) format('woff2');}` : '');
  return [
    face('IBM Plex Sans', 400, f('@fontsource/ibm-plex-sans', 'ibm-plex-sans-latin-400-normal.woff2')),
    face('IBM Plex Sans', 700, f('@fontsource/ibm-plex-sans', 'ibm-plex-sans-latin-700-normal.woff2')),
    face('IBM Plex Sans Arabic', 400, f('@fontsource/ibm-plex-sans-arabic', 'ibm-plex-sans-arabic-arabic-400-normal.woff2')),
    face('IBM Plex Sans Arabic', 700, f('@fontsource/ibm-plex-sans-arabic', 'ibm-plex-sans-arabic-arabic-700-normal.woff2')),
  ].join('\n');
}

async function printInvoice(id: number, lang: Lang, openAfter = true): Promise<string> {
  const inv = store.getInvoice(id);
  const data = { ...inv.data, shop: { ...inv.data.shop, logo: store.getSettings().shop.logo } };
  const html = renderInvoiceHtml(data, lang, fontCss());
  const tmp = path.join(os.tmpdir(), `motoshop-${inv.number}-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const pw = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    await pw.loadFile(tmp);
    const pdf = await pw.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: renderInvoiceFooter(data, lang) });
    const dir = invoicesDir(inv.year as number);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${inv.number}_${lang}.pdf`);
    fs.writeFileSync(file, pdf);
    store.setInvoicePdf(id, file);
    if (openAfter && !process.env.MOTOSHOP_NO_OPEN) shell.openPath(file);
    return file;
  } finally {
    pw.destroy();
    fs.rmSync(tmp, { force: true });
  }
}

// ---------------- automatic updates (GitHub Releases) ----------------
type UpdateState = { status: 'idle' | 'checking' | 'downloading' | 'ready' | 'latest' | 'error' | 'disabled'; version?: string; percent?: number; error?: string };
let updateState: UpdateState = { status: 'idle' };
function setUpdate(s: UpdateState) { updateState = s; win?.webContents.send('update', s); }

function setupUpdater() {
  if (!app.isPackaged || process.env.MOTOSHOP_NO_UPDATE) { updateState = { status: 'disabled' }; return; }
  autoUpdater.autoDownload = true;          // download quietly in the background
  autoUpdater.autoInstallOnAppQuit = true;  // if the user just closes the app, the update installs then
  autoUpdater.on('checking-for-update', () => setUpdate({ status: 'checking' }));
  autoUpdater.on('update-available', (i) => setUpdate({ status: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => setUpdate({ ...updateState, status: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-not-available', () => setUpdate({ status: 'latest' }));
  autoUpdater.on('update-downloaded', (i) => setUpdate({ status: 'ready', version: i.version }));
  autoUpdater.on('error', (e) => setUpdate({ status: 'error', error: e?.message || String(e) })); // offline etc.: silent, shown in Settings
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 5000);
  setInterval(check, 4 * 60 * 60 * 1000);
}

async function installUpdate() {
  if (updateState.status !== 'ready') return false;
  if (store && !store.isEmpty()) { try { await doBackup(); } catch (e) { console.error('backup before update', e); } }
  quitting = true; // backup already done
  setImmediate(() => autoUpdater.quitAndInstall(true, true)); // silent install (no setup window), then reopen the app
  return true;
}

async function htmlToPdf(html: string, file: string, footerTemplate?: string): Promise<void> {
  const tmp = path.join(os.tmpdir(), `motoshop-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const pw = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    await pw.loadFile(tmp);
    const pdf = await pw.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true,
      ...(footerTemplate ? { displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate } : {}) });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, pdf);
  } finally {
    pw.destroy();
    fs.rmSync(tmp, { force: true });
  }
}

async function printCertificate(motoId: number, lang: Lang): Promise<string> {
  const d = store.saleCertificate(motoId);
  const file = path.join(docsDir(), 'Attestations', String(d.sale_date).slice(0, 4), `Attestation_${d.invoice_number}_${motoId}_${lang}.pdf`);
  await htmlToPdf(renderSaleCertificate(d, lang, fontCss()), file);
  if (!process.env.MOTOSHOP_NO_OPEN) shell.openPath(file);
  return file;
}

// ---------------- IPC ----------------
type Handler = (...args: any[]) => any;
const handlers: Record<string, Handler> = {
  getSettings: () => store.getSettings(),
  appVersion: () => app.getVersion(),
  updateStatus: () => updateState,
  checkUpdates: async () => { if (updateState.status === 'disabled') return updateState; await autoUpdater.checkForUpdates().catch(() => {}); return updateState; },
  installUpdate: () => installUpdate(),
  saveSettings: (p) => store.saveSettings(p),
  isEmpty: () => store.isEmpty(),
  listMotorcycles: (f) => store.listMotorcycles(f),
  getMotorcycle: (id) => store.getMotorcycle(id),
  saveMotorcycle: (m) => store.saveMotorcycle(m),
  deleteMotorcycle: (id) => store.deleteMotorcycle(id),
  saveBikeCost: (c) => store.saveBikeCost(c),
  deleteBikeCost: (id) => store.deleteBikeCost(id),
  stockGroups: (f) => store.stockGroups(f),
  groupDetail: (k) => store.groupDetail(k),
  addStock: (a) => store.addStock(a),
  addUnits: (id, c) => store.addUnits(id, c),
  updateLot: (id, a) => store.updateLot(id, a),
  deleteLot: (id) => store.deleteLot(id),
  saveLotCost: (c) => store.saveLotCost(c),
  updateUnit: (id, u) => store.updateUnit(id, u),
  listParts: (f) => store.listParts(f),
  savePart: (p) => store.savePart(p),
  receivePart: (id, q, c, r) => store.receivePart(id, q, c, r),
  adjustPart: (id, q, r) => store.adjustPart(id, q, r),
  partMovements: (id) => store.partMovements(id),
  deletePart: (id) => store.deletePart(id),
  listCustomers: (q) => store.listCustomers(q),
  previewSale: (lines) => store.previewSale(lines),
  createSale: (s) => store.createSale(s),
  cancelSale: (id, reason) => store.cancelSale(id, reason),
  listSales: (range, status) => store.listSales(range, status),
  getSale: (id) => store.getSale(id),
  listInvoices: (y) => store.listInvoices(y),
  listPayments: (f) => store.listPayments(f),
  updatePayment: (id, u) => store.updatePayment(id, u),
  receivables: () => store.receivables(),
  listRegistrations: (f) => store.listRegistrations(f),
  updateRegistration: (id, u) => store.updateRegistration(id, u),
  printCertificate: (id, lang) => printCertificate(id, lang),
  bestSellers: (range) => store.bestSellers(range),
  printInvoice: (id, lang) => printInvoice(id, lang),
  saveCharge: (c) => store.saveCharge(c),
  deleteCharge: (id) => store.deleteCharge(id),
  listCharges: (range, cat) => store.listCharges(range, cat),
  dashboard: () => store.dashboard(),
  backupNow: () => doBackup(),
  listBackups: () => listBackupFiles(store.getSettings().backupFolder || defaultBackupDir()),
  paths: () => ({ data: app.getPath('userData'), backups: store.getSettings().backupFolder || defaultBackupDir(), invoices: path.join(docsDir(), 'Factures') }),
  openPath: (p) => shell.openPath(p),
  showItem: (p) => shell.showItemInFolder(p),
  chooseFolder: async () => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  },
  chooseLogo: async () => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }] });
    if (r.canceled) return null;
    const file = r.filePaths[0];
    if (fs.statSync(file).size > 1_000_000) throw new AppError('logo_too_big');
    const ext = path.extname(file).toLowerCase() === '.png' ? 'png' : 'jpeg';
    return `data:image/${ext};base64,${fs.readFileSync(file).toString('base64')}`;
  },
  restorePick: async () => {
    if (!store.isEmpty()) throw new AppError('restore_not_empty');
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
    if (r.canceled) return null;
    try { pendingRestore = await readBackup(fs.readFileSync(r.filePaths[0])); } catch { throw new AppError('bad_backup'); }
    return pendingRestore.counts;
  },
  restoreConfirm: () => {
    if (!pendingRestore) throw new AppError('bad_backup');
    const keepLang = store.getSettings().language;
    store.restoreAll(pendingRestore.data, { ...pendingRestore.settings, language: keepLang || pendingRestore.settings?.language });
    pendingRestore = null;
    return true;
  },
};

ipcMain.handle('api', async (_e, method: string, args: any[]) => {
  try {
    const h = handlers[method];
    if (!h) throw new Error(`unknown method ${method}`);
    return { ok: true, result: await h(...(args || [])) };
  } catch (e: any) {
    if (e instanceof AppError) return { ok: false, code: e.code, params: e.params };
    console.error(method, e);
    return { ok: false, code: 'unknown', params: { message: e?.message || String(e) } };
  }
});

// ---------------- window / lifecycle ----------------
function createWindow() {
  win = new BrowserWindow({
    width: 1366, height: 820, minWidth: 1100, minHeight: 680,
    title: 'Moto Shop Manager',
    autoHideMenuBar: true,
    backgroundColor: '#f5f7fa',
    icon: path.join(__dirname, '../build/icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenuBarVisibility(false);
  if (process.env.VITE_DEV) win.loadURL('http://localhost:5173');
  else win.loadFile(path.join(__dirname, '../dist/index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(async () => {
  await openStore();
  createWindow();
  setupUpdater();
  // hourly backup while open, only if data changed
  setInterval(() => { if (dirtySinceBackup) doBackup().catch((e) => console.error('backup', e)); }, 60 * 60 * 1000);
});

// automatic backup on close
app.on('before-quit', (e) => {
  if (quitting || !store || store.isEmpty()) return;
  e.preventDefault();
  quitting = true;
  doBackup().catch((err) => console.error('backup on quit', err)).finally(() => app.quit());
});

app.on('window-all-closed', () => app.quit());
