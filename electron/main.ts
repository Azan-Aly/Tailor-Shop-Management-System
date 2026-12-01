import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { createTailorDatabase, type TailorDatabaseService } from '../src/shared/database';
import type {
  CreateSlipInput,
  OrderStatus,
  ShopSettings,
  UpdateSlipInput,
} from '../src/types/tailor';

let mainWindow: BrowserWindow | null = null;
let dbService: TailorDatabaseService | null = null;

function getDb(): TailorDatabaseService {
  if (!dbService) {
    const dbPath = path.join(app.getPath('userData'), 'cheef_tailors.db');
    dbService = createTailorDatabase(dbPath);
  }
  return dbService;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    title: 'Cheef Tailors — چیف ٹیلرز',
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
  ipcMain.handle('tailor:getStats', () => getDb().getStats());
  ipcMain.handle('tailor:getNextSlipNo', () => getDb().getNextSlipNo());
  ipcMain.handle('tailor:searchSlips', (_e, query: string, limit?: number) =>
    getDb().searchSlips(query, limit)
  );
  ipcMain.handle(
    'tailor:listOrders',
    (_e, filter?: { status?: string; dueToday?: boolean; limit?: number }) =>
      getDb().listOrders(filter)
  );
  ipcMain.handle('tailor:getSlip', (_e, orderId: number) => getDb().getSlip(orderId));
  ipcMain.handle('tailor:getSlipBySlipNo', (_e, slipNo: string) =>
    getDb().getSlipBySlipNo(slipNo)
  );
  ipcMain.handle('tailor:createSlip', (_e, input: CreateSlipInput) => getDb().createSlip(input));
  ipcMain.handle('tailor:updateSlip', (_e, input: UpdateSlipInput) => getDb().updateSlip(input));
  ipcMain.handle('tailor:updateOrderStatus', (_e, orderId: number, status: OrderStatus) =>
    getDb().updateOrderStatus(orderId, status)
  );
  ipcMain.handle('tailor:deleteOrder', (_e, orderId: number) => {
    getDb().deleteOrder(orderId);
    return { ok: true };
  });
  ipcMain.handle('tailor:listCustomers', (_e, query?: string) => getDb().listCustomers(query));
  ipcMain.handle('tailor:getCustomerHistory', (_e, customerId: number) =>
    getDb().getCustomerHistory(customerId)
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
  ipcMain.handle('tailor:exportBackup', async () => {
    const data = getDb().exportAllData();
    if (!mainWindow) return { saved: false };
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Cheef Tailors Register Backup',
      defaultPath: `cheef_tailors_backup_${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON Register Backup', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) {
      return { saved: false };
    }
    fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2), 'utf-8');
    return { saved: true, filePath: result.filePath };
  });
  ipcMain.handle('tailor:printSlip', async () => {
    if (!mainWindow) return { ok: false };
    return new Promise((resolve) => {
      mainWindow!.webContents.print(
        { silent: false, printBackground: true },
        (success, failureReason) => {
          resolve({ ok: success, error: failureReason });
        }
      );
    });
  });
}

app.whenReady().then(() => {
  getDb();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    dbService?.close();
    app.quit();
  }
});
