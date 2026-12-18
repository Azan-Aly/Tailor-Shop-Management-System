import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import Database from 'better-sqlite3';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  createTailorDatabase,
  parseTailorBackup,
  restoreDatabaseFileAtomically,
  validateTailorDatabaseFile,
  type TailorDatabaseService,
} from '../src/shared/database';
import type {
  CreateSlipInput,
  SearchPage,
  SearchResult,
  ShopSettings,
  UpdateSlipInput,
} from '../src/types/tailor';

let mainWindow: BrowserWindow | null = null;
let dbService: TailorDatabaseService | null = null;
let autoBackupTimer: ReturnType<typeof setInterval> | null = null;
let activeBackupPromise: Promise<BackupStatus> | null = null;
let lastPrimaryMutationCount = -1;
let lastSecondaryMutationCount = -1;
let isQuitting = false;

const DAILY_BACKUP_RETENTION = 14;
const PRE_RESTORE_BACKUP_RETENTION = 10;
const AUTO_BACKUP_INTERVAL_MS = 2 * 60 * 60 * 1000;

interface BackupConfig {
  secondaryBackupDir: string | null;
  lastBackupAt: string | null;
  lastPrimaryError: string | null;
  lastSecondaryBackupAt: string | null;
  lastSecondaryError: string | null;
}

export interface BackupStatus {
  primaryDir: string;
  secondaryDir: string | null;
  lastBackupAt: string | null;
  lastPrimaryError: string | null;
  lastSecondaryBackupAt: string | null;
  lastSecondaryError: string | null;
}

function getPrimaryBackupDir(): string {
  return path.join(app.getPath('userData'), 'backups');
}

function getBackupConfigPath(): string {
  return path.join(app.getPath('userData'), 'backup-config.json');
}

function getDefaultSecondaryBackupDir(): string | null {
  if (process.platform === 'win32' && fs.existsSync('D:\\')) {
    return 'D:\\ChiefTailorsBackups';
  }
  return null;
}

function loadBackupConfig(): BackupConfig {
  const configPath = getBackupConfigPath();
  if (fs.existsSync(configPath)) {
    try {
      const raw = fs.readFileSync(configPath, 'utf-8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(raw) as Partial<BackupConfig>;
      return {
        secondaryBackupDir:
          typeof parsed.secondaryBackupDir === 'string' && parsed.secondaryBackupDir.trim()
            ? parsed.secondaryBackupDir
            : null,
        lastBackupAt: typeof parsed.lastBackupAt === 'string' ? parsed.lastBackupAt : null,
        lastPrimaryError:
          typeof parsed.lastPrimaryError === 'string' ? parsed.lastPrimaryError : null,
        lastSecondaryBackupAt:
          typeof parsed.lastSecondaryBackupAt === 'string' ? parsed.lastSecondaryBackupAt : null,
        lastSecondaryError:
          typeof parsed.lastSecondaryError === 'string' ? parsed.lastSecondaryError : null,
      };
    } catch {
      // Fall through to default config if file is unreadable
    }
  }

  const initial: BackupConfig = {
    secondaryBackupDir: getDefaultSecondaryBackupDir(),
    lastBackupAt: null,
    lastPrimaryError: null,
    lastSecondaryBackupAt: null,
    lastSecondaryError: null,
  };
  saveBackupConfig(initial);
  return initial;
}

function saveBackupConfig(config: BackupConfig): void {
  const configPath = getBackupConfigPath();
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
}

function getLocalDateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function pruneOldDailyBackups(directory: string, keepCount = DAILY_BACKUP_RETENTION): void {
  if (!fs.existsSync(directory)) return;
  const dailyPattern = /^(?:chief|cheef)_tailors_\d{4}-\d{2}-\d{2}\.db$/;
  const files = fs
    .readdirSync(directory)
    .filter((name) => dailyPattern.test(name))
    .sort()
    .reverse();

  for (const oldFile of files.slice(keepCount)) {
    try {
      fs.unlinkSync(path.join(directory, oldFile));
    } catch {
      // Best-effort cleanup
    }
  }
}

async function executeDailyBackup(force = false): Promise<BackupStatus> {
  const config = loadBackupConfig();
  const primaryDir = getPrimaryBackupDir();
  const fileName = `chief_tailors_${getLocalDateStamp()}.db`;
  const primaryFile = path.join(primaryDir, fileName);
  const db = getDb();
  const currentMutations = db.getMutationCount();

  const needsPrimary =
    force || !fs.existsSync(primaryFile) || currentMutations > lastPrimaryMutationCount;
  if (needsPrimary) {
    try {
      await db.backupToFile(primaryFile);
      pruneOldDailyBackups(primaryDir);
      config.lastBackupAt = new Date().toISOString();
      config.lastPrimaryError = null;
      lastPrimaryMutationCount = currentMutations;
    } catch (error) {
      config.lastPrimaryError =
        error instanceof Error ? error.message : 'Unable to write local backup.';
    }
  }

  if (config.secondaryBackupDir) {
    const secondaryFile = path.join(config.secondaryBackupDir, fileName);
    const needsSecondary =
      force || !fs.existsSync(secondaryFile) || currentMutations > lastSecondaryMutationCount;
    if (needsSecondary) {
      try {
        await db.backupToFile(secondaryFile);
        pruneOldDailyBackups(config.secondaryBackupDir);
        config.lastSecondaryBackupAt = new Date().toISOString();
        config.lastSecondaryError = null;
        lastSecondaryMutationCount = currentMutations;
      } catch (error) {
        config.lastSecondaryError =
          error instanceof Error ? error.message : 'Unable to write to secondary backup folder.';
      }
    }
  } else {
    lastSecondaryMutationCount = currentMutations;
  }

  saveBackupConfig(config);
  return {
    primaryDir,
    secondaryDir: config.secondaryBackupDir,
    lastBackupAt: config.lastBackupAt,
    lastPrimaryError: config.lastPrimaryError,
    lastSecondaryBackupAt: config.lastSecondaryBackupAt,
    lastSecondaryError: config.lastSecondaryError,
  };
}

async function runDailyBackup(force = false): Promise<BackupStatus> {
  if (activeBackupPromise) {
    const previous = activeBackupPromise;
    await previous.catch(() => undefined);
    if (!force) {
      return getBackupStatus();
    }
  }

  const run = executeDailyBackup(force);
  activeBackupPromise = run;
  try {
    return await run;
  } finally {
    if (activeBackupPromise === run) {
      activeBackupPromise = null;
    }
  }
}

function getBackupStatus(): BackupStatus {
  const config = loadBackupConfig();
  return {
    primaryDir: getPrimaryBackupDir(),
    secondaryDir: config.secondaryBackupDir,
    lastBackupAt: config.lastBackupAt,
    lastPrimaryError: config.lastPrimaryError,
    lastSecondaryBackupAt: config.lastSecondaryBackupAt,
    lastSecondaryError: config.lastSecondaryError,
  };
}

function getDb(): TailorDatabaseService {
  if (!dbService) {
    const dbPath = path.join(app.getPath('userData'), 'cheef_tailors.db');
    dbService = createTailorDatabase(dbPath);
  }
  return dbService;
}

function prunePreRestoreBackups(directory: string, keepCount = PRE_RESTORE_BACKUP_RETENTION): void {
  if (!fs.existsSync(directory)) return;
  const pattern = /^chief_tailors_before_restore_.+\.(?:db|json)$/;
  const files = fs
    .readdirSync(directory)
    .filter((name) => pattern.test(name))
    .sort()
    .reverse();

  for (const oldFile of files.slice(keepCount)) {
    try {
      fs.unlinkSync(path.join(directory, oldFile));
    } catch {
      // Best-effort cleanup
    }
  }
}

async function savePreRestoreBackup(): Promise<string> {
  const directory = getPrimaryBackupDir();
  fs.mkdirSync(directory, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const baseName = `chief_tailors_before_restore_${timestamp}`;
  let filePath = path.join(directory, `${baseName}.db`);
  let suffix = 2;
  while (fs.existsSync(filePath)) {
    filePath = path.join(directory, `${baseName}_${suffix}.db`);
    suffix += 1;
  }

  try {
    await getDb().backupToFile(filePath);
  } catch {
    // Fallback raw copy if the active DB is damaged and cannot be opened/backed up via SQLite API
    const liveDbPath = path.join(app.getPath('userData'), 'cheef_tailors.db');
    if (fs.existsSync(liveDbPath)) {
      fs.copyFileSync(liveDbPath, filePath);
    }
  }

  prunePreRestoreBackups(directory);
  return filePath;
}

async function migrateLegacyDatabase(): Promise<void> {
  const destination = path.join(app.getPath('userData'), 'cheef_tailors.db');
  if (fs.existsSync(destination)) return;

  const legacyPath = path.join(app.getAppPath(), 'data', 'cheef_tailors.db');
  if (!fs.existsSync(legacyPath)) return;

  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const legacyDatabase = new Database(legacyPath, { readonly: true, fileMustExist: true });
  try {
    await legacyDatabase.backup(destination);
  } catch (error) {
    if (fs.existsSync(destination)) fs.unlinkSync(destination);
    throw error;
  } finally {
    legacyDatabase.close();
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    title: 'Chief Tailors — چیف ٹیلرز',
    backgroundColor: '#F8FAFC',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: 'deny' };
  });

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('tailor:getNextSlipNo', () => getDb().getNextSlipNo());
  ipcMain.handle(
    'tailor:searchSlips',
    (_e, query: string, limit?: number, offset?: number): SearchPage<SearchResult> =>
      getDb().searchSlips(query, limit, offset)
  );
  ipcMain.handle(
    'tailor:listOrders',
    (_e, filter?: { limit?: number; offset?: number }) =>
      getDb().listOrders(filter)
  );
  ipcMain.handle('tailor:getSlip', (_e, orderId: number) => getDb().getSlip(orderId));
  ipcMain.handle('tailor:getSlipBySlipNo', (_e, slipNo: string) =>
    getDb().getSlipBySlipNo(slipNo)
  );
  ipcMain.handle('tailor:createSlip', (_e, input: CreateSlipInput) => getDb().createSlip(input));
  ipcMain.handle('tailor:updateSlip', (_e, input: UpdateSlipInput) => getDb().updateSlip(input));
  ipcMain.handle('tailor:deleteOrder', (_e, orderId: number) => {
    getDb().deleteOrder(orderId);
    return { ok: true };
  });
  ipcMain.handle('tailor:deleteCustomer', (_e, customerId: number) => {
    getDb().deleteCustomer(customerId);
    return { ok: true };
  });
  ipcMain.handle(
    'tailor:listCustomers',
    (_e, query?: string, limit?: number, offset?: number) =>
      getDb().listCustomers(query, limit, offset)
  );
  ipcMain.handle('tailor:findCustomersByPhone', (_e, phone: string) =>
    getDb().findCustomersByPhone(phone)
  );
  ipcMain.handle(
    'tailor:getCustomerHistory',
    (_e, customerId: number, limit?: number, offset?: number) =>
      getDb().getCustomerHistory(customerId, limit, offset)
  );
  ipcMain.handle(
    'tailor:upsertCustomer',
    (_e, customer: { id?: number; full_name: string; phone: string; address?: string }) =>
      getDb().upsertCustomer(customer)
  );
  ipcMain.handle('tailor:getSettings', () => getDb().getSettings());
  ipcMain.handle('tailor:updateSettings', (_e, settings: ShopSettings) =>
    getDb().updateSettings(settings)
  );
  ipcMain.handle('tailor:getBackupStatus', () => getBackupStatus());
  ipcMain.handle('tailor:runBackupNow', async () => runDailyBackup(true));
  ipcMain.handle('tailor:chooseBackupFolder', async () => {
    if (!mainWindow) return { selected: false, status: getBackupStatus() };
    const current = loadBackupConfig();
    const defaultPath =
      current.secondaryBackupDir && fs.existsSync(current.secondaryBackupDir)
        ? current.secondaryBackupDir
        : fs.existsSync('D:\\')
          ? 'D:\\'
          : app.getPath('documents');

    const selection = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose Secondary Backup Folder (e.g. D:\\ChiefTailorsBackups)',
      defaultPath,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (selection.canceled || !selection.filePaths[0]) {
      return { selected: false, status: getBackupStatus() };
    }

    current.secondaryBackupDir = selection.filePaths[0];
    current.lastSecondaryError = null;
    saveBackupConfig(current);
    const status = await runDailyBackup(true);
    return { selected: true, status };
  });

  ipcMain.handle('tailor:exportBackup', async () => {
    if (!mainWindow) return { saved: false };
    const stamp = getLocalDateStamp();
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Chief Tailors Register Backup',
      defaultPath: `chief_tailors_backup_${stamp}.db`,
      filters: [
        { name: 'SQLite Database Backup (Recommended)', extensions: ['db'] },
        { name: 'JSON Register Backup', extensions: ['json'] },
      ],
    });
    if (result.canceled || !result.filePath) {
      return { saved: false };
    }
    if (result.filePath.toLowerCase().endsWith('.json')) {
      const data = getDb().exportAllData();
      fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2), 'utf-8');
    } else {
      await getDb().backupToFile(result.filePath);
    }
    return { saved: true, filePath: result.filePath };
  });
  ipcMain.handle('tailor:restoreBackup', async () => {
    if (!mainWindow) return { restored: false };

    const selection = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Chief Tailors Register Backup',
      properties: ['openFile'],
      filters: [
        { name: 'Chief Tailors Backups', extensions: ['db', 'json'] },
        { name: 'SQLite Database Backup', extensions: ['db'] },
        { name: 'JSON Register Backup', extensions: ['json'] },
      ],
    });
    if (selection.canceled || !selection.filePaths[0]) return { restored: false };

    const chosenPath = selection.filePaths[0];
    if (chosenPath.toLowerCase().endsWith('.db')) {
      const dbPath = path.join(app.getPath('userData'), 'cheef_tailors.db');
      if (path.resolve(chosenPath).toLowerCase() === path.resolve(dbPath).toLowerCase()) {
        throw new Error('Cannot restore the active live database file onto itself.');
      }

      const { customerCount, slipCount } = validateTailorDatabaseFile(chosenPath);

      const confirmation = await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: 'Replace register data?',
        message:
          'Restoring this database backup will replace all current customers, slips, and shop settings.',
        detail: `${customerCount} customers and ${slipCount} slips will be restored. A safety backup of the current data will be saved first.`,
        buttons: ['Cancel', 'Restore Backup'],
        defaultId: 0,
        cancelId: 0,
      });
      if (confirmation.response !== 1) return { restored: false };

      if (activeBackupPromise) {
        await activeBackupPromise.catch(() => undefined);
      }

      const safetyBackupPath = await savePreRestoreBackup();
      dbService?.close();
      dbService = null;

      try {
        await restoreDatabaseFileAtomically(chosenPath, dbPath);
      } finally {
        getDb();
      }
      lastPrimaryMutationCount = -1;
      lastSecondaryMutationCount = -1;
      return { restored: true, customerCount, slipCount, safetyBackupPath };
    }

    let value: unknown;
    try {
      value = JSON.parse(fs.readFileSync(chosenPath, 'utf-8').replace(/^\uFEFF/, ''));
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new Error('The selected file is not valid JSON.');
      }
      throw error;
    }
    const backup = parseTailorBackup(value);
    const confirmation = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      title: 'Replace register data?',
      message: 'Restoring this backup will replace all current customers, slips, and shop settings.',
      detail: `${backup.customers.length} customers and ${backup.slips.length} slips will be restored. A safety backup of the current data will be saved first.`,
      buttons: ['Cancel', 'Restore Backup'],
      defaultId: 0,
      cancelId: 0,
    });
    if (confirmation.response !== 1) return { restored: false };

    if (activeBackupPromise) {
      await activeBackupPromise.catch(() => undefined);
    }

    const safetyBackupPath = await savePreRestoreBackup();
    const result = getDb().restoreAllData(backup);
    return { restored: true, ...result, safetyBackupPath };
  });
  function buildSlipPdfPath(meta?: { slipNo?: string; customerName?: string }): string {
    const dir = path.join(app.getPath('documents'), 'Chief Tailors Slips');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const safeSlip = (meta?.slipNo || 'Slip').replace(/[^a-zA-Z0-9_-]+/g, '');
    const safeName = (meta?.customerName || 'Customer')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, '-')
      .slice(0, 40);
    const baseName = safeName ? `Slip-${safeSlip}-${safeName}` : `Slip-${safeSlip}`;
    let candidate = path.join(dir, `${baseName}.pdf`);
    let counter = 2;
    while (fs.existsSync(candidate)) {
      candidate = path.join(dir, `${baseName}-${counter}.pdf`);
      counter += 1;
    }
    return candidate;
  }

  async function saveSlipAsPdf(meta?: {
    slipNo?: string;
    customerName?: string;
  }): Promise<{ ok: boolean; pdfPath?: string; error?: string }> {
    if (!mainWindow) return { ok: false, error: 'Window unavailable.' };
    const pdfBuffer = await mainWindow.webContents.printToPDF({
      pageSize: 'A5',
      printBackground: true,
      preferCSSPageSize: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    const pdfPath = buildSlipPdfPath(meta);
    fs.writeFileSync(pdfPath, pdfBuffer);
    await shell.openPath(pdfPath);
    return { ok: true, pdfPath };
  }

  ipcMain.handle(
    'tailor:savePdf',
    async (_e, meta?: { slipNo?: string; customerName?: string }) => {
      return saveSlipAsPdf(meta);
    }
  );

  function getWindowsDefaultPrinterName(): Promise<string | null> {
    if (process.platform !== 'win32') return Promise.resolve(null);
    return new Promise((resolve) => {
      execFile(
        'reg',
        ['query', 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Windows', '/v', 'Device'],
        { timeout: 1000, windowsHide: true },
        (error, stdout) => {
          if (error || !stdout) {
            resolve(null);
            return;
          }
          const match = /Device\s+REG_SZ\s+([^\r\n]+)/i.exec(stdout);
          const printerName = match?.[1]?.split(',')[0]?.trim();
          resolve(printerName || null);
        }
      );
    });
  }

  ipcMain.handle(
    'tailor:printSlip',
    async (_e, meta?: { slipNo?: string; customerName?: string }) => {
      if (!mainWindow) return { ok: false, error: 'Window unavailable.' };
      const printers = await mainWindow.webContents.getPrintersAsync();
      const isVirtualPrinter = (p: { name: string; displayName: string }) =>
        /pdf|xps|onenote|fax/i.test(`${p.name} ${p.displayName}`);
      const physicalPrinters = printers.filter((p) => !isVirtualPrinter(p));

      if (physicalPrinters.length === 0) {
        return saveSlipAsPdf(meta);
      }

      let targetPrinter = physicalPrinters[0];
      if (physicalPrinters.length > 1) {
        const defaultName = await getWindowsDefaultPrinterName();
        if (defaultName) {
          const matchedDefault = physicalPrinters.find(
            (p) =>
              p.name.toLowerCase() === defaultName.toLowerCase() ||
              p.displayName.toLowerCase() === defaultName.toLowerCase()
          );
          if (matchedDefault) {
            targetPrinter = matchedDefault;
          }
        }
      }

      return new Promise((resolve) => {
        mainWindow!.webContents.print(
          {
            silent: true,
            printBackground: true,
            pageSize: 'A5',
            margins: { marginType: 'none' },
            deviceName: targetPrinter.name,
          },
          (success, failureReason) => {
            resolve({ ok: success, error: failureReason });
          }
        );
      });
    }
  );
}

app.whenReady().then(async () => {
  await migrateLegacyDatabase();
  getDb();
  registerIpcHandlers();
  createWindow();

  // Run initial daily backup in the background and refresh every 2 hours when data changes
  void runDailyBackup(false).catch(() => undefined);
  autoBackupTimer = setInterval(() => {
    void runDailyBackup(false).catch(() => undefined);
  }, AUTO_BACKUP_INTERVAL_MS);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  dialog.showErrorBox('Chief Tailors could not start', message);
  app.quit();
});

app.on('before-quit', (event) => {
  if (isQuitting) return;
  isQuitting = true;

  if (autoBackupTimer) {
    clearInterval(autoBackupTimer);
    autoBackupTimer = null;
  }

  if (!dbService) return;

  const needsQuitBackup =
    dbService.getMutationCount() > lastPrimaryMutationCount ||
    dbService.getMutationCount() > lastSecondaryMutationCount;

  if (needsQuitBackup) {
    event.preventDefault();
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 5000));
    void Promise.race([runDailyBackup(false).catch(() => undefined), timeout]).finally(() => {
      dbService?.close();
      dbService = null;
      app.quit();
    });
    return;
  }

  dbService.close();
  dbService = null;
});

app.on('window-all-closed', () => {
  if (autoBackupTimer) {
    clearInterval(autoBackupTimer);
    autoBackupTimer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
