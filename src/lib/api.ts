import type {
  CreateSlipInput,
  Customer,
  CustomerHistory,
  SearchPage,
  SearchResult,
  ShopSettings,
  SlipRecord,
  UpdateSlipInput,
} from '../types/tailor';

export interface BackupStatus {
  primaryDir: string;
  secondaryDir: string | null;
  lastBackupAt: string | null;
  lastPrimaryError: string | null;
  lastSecondaryBackupAt: string | null;
  lastSecondaryError: string | null;
}

interface ElectronBridge {
  getNextSlipNo: () => Promise<string>;
  searchSlips: (query: string, limit?: number, offset?: number) => Promise<SearchPage<SearchResult>>;
  listOrders: (filter?: { limit?: number; offset?: number }) => Promise<SearchPage<SearchResult>>;
  getSlip: (orderId: number) => Promise<SlipRecord | null>;
  getSlipBySlipNo: (slipNo: string) => Promise<SlipRecord | null>;
  createSlip: (input: CreateSlipInput) => Promise<SlipRecord>;
  updateSlip: (input: UpdateSlipInput) => Promise<SlipRecord>;
  deleteOrder: (orderId: number) => Promise<{ ok: boolean }>;
  deleteCustomer: (customerId: number) => Promise<{ ok: boolean }>;
  listCustomers: (
    query?: string,
    limit?: number,
    offset?: number
  ) => Promise<SearchPage<Customer>>;
  findCustomersByPhone: (phone: string) => Promise<Customer[]>;
  getCustomerHistory: (
    customerId: number,
    limit?: number,
    offset?: number
  ) => Promise<CustomerHistory | null>;
  upsertCustomer: (customer: {
    id?: number;
    full_name: string;
    phone: string;
    address?: string;
  }) => Promise<Customer>;
  getSettings: () => Promise<ShopSettings>;
  updateSettings: (settings: ShopSettings) => Promise<ShopSettings>;
  getBackupStatus: () => Promise<BackupStatus>;
  chooseBackupFolder: () => Promise<{ selected: boolean; status: BackupStatus }>;
  runBackupNow: () => Promise<BackupStatus>;
  exportBackup: () => Promise<{ saved: boolean; filePath?: string }>;
  restoreBackup: () => Promise<
    | { restored: false }
    | {
        restored: true;
        customerCount: number;
        slipCount: number;
        safetyBackupPath: string;
      }
  >;
  printSlip: (meta?: { slipNo?: string; customerName?: string }) => Promise<{
    ok: boolean;
    pdfPath?: string;
    error?: string;
  }>;
  savePdf: (meta?: { slipNo?: string; customerName?: string }) => Promise<{
    ok: boolean;
    pdfPath?: string;
    error?: string;
  }>;
}

declare global {
  interface Window {
    cheefAPI?: ElectronBridge;
  }
}

function getBridge(): ElectronBridge {
  if (!window.cheefAPI) {
    throw new Error('The desktop application bridge is unavailable. Restart the app and try again.');
  }
  return window.cheefAPI;
}

export const tailorApi = {
  getNextSlipNo(): Promise<string> {
    return getBridge().getNextSlipNo();
  },

  searchSlips(query: string, limit = 60, offset = 0): Promise<SearchPage<SearchResult>> {
    return getBridge().searchSlips(query, limit, offset);
  },

  listOrders(filter?: { limit?: number; offset?: number }): Promise<SearchPage<SearchResult>> {
    return getBridge().listOrders(filter);
  },

  getSlip(orderId: number): Promise<SlipRecord | null> {
    return getBridge().getSlip(orderId);
  },

  getSlipBySlipNo(slipNo: string): Promise<SlipRecord | null> {
    return getBridge().getSlipBySlipNo(slipNo);
  },

  createSlip(input: CreateSlipInput): Promise<SlipRecord> {
    return getBridge().createSlip(input);
  },

  updateSlip(input: UpdateSlipInput): Promise<SlipRecord> {
    return getBridge().updateSlip(input);
  },

  async deleteOrder(orderId: number): Promise<void> {
    await getBridge().deleteOrder(orderId);
  },

  async deleteCustomer(customerId: number): Promise<void> {
    await getBridge().deleteCustomer(customerId);
  },

  listCustomers(query = '', limit = 50, offset = 0): Promise<SearchPage<Customer>> {
    return getBridge().listCustomers(query, limit, offset);
  },

  findCustomersByPhone(phone: string): Promise<Customer[]> {
    return getBridge().findCustomersByPhone(phone);
  },

  getCustomerHistory(
    customerId: number,
    limit = 25,
    offset = 0
  ): Promise<CustomerHistory | null> {
    return getBridge().getCustomerHistory(customerId, limit, offset);
  },

  upsertCustomer(customer: {
    id?: number;
    full_name: string;
    phone: string;
    address?: string;
  }): Promise<Customer> {
    return getBridge().upsertCustomer(customer);
  },

  getSettings(): Promise<ShopSettings> {
    return getBridge().getSettings();
  },

  updateSettings(settings: ShopSettings): Promise<ShopSettings> {
    return getBridge().updateSettings(settings);
  },

  getBackupStatus(): Promise<BackupStatus> {
    return getBridge().getBackupStatus();
  },

  chooseBackupFolder(): Promise<{ selected: boolean; status: BackupStatus }> {
    return getBridge().chooseBackupFolder();
  },

  runBackupNow(): Promise<BackupStatus> {
    return getBridge().runBackupNow();
  },

  exportBackup(): Promise<{ saved: boolean; filePath?: string }> {
    return getBridge().exportBackup();
  },

  restoreBackup(): ReturnType<ElectronBridge['restoreBackup']> {
    return getBridge().restoreBackup();
  },

  async printSlip(meta?: { slipNo?: string; customerName?: string }): Promise<{ pdfPath?: string }> {
    const result = await getBridge().printSlip(meta);
    if (!result.ok) {
      throw new Error(result.error || 'Unable to print the slip.');
    }
    return { pdfPath: result.pdfPath };
  },

  async savePdf(meta?: { slipNo?: string; customerName?: string }): Promise<{ pdfPath?: string }> {
    const result = await getBridge().savePdf(meta);
    if (!result.ok) {
      throw new Error(result.error || 'Unable to save PDF.');
    }
    return { pdfPath: result.pdfPath };
  },
};
