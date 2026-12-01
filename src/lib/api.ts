import type {
  CreateSlipInput,
  Customer,
  CustomerHistory,
  DashboardStats,
  OrderStatus,
  SearchResult,
  ShopSettings,
  SlipRecord,
  UpdateSlipInput,
} from '../types/tailor';

interface ElectronBridge {
  isElectron: boolean;
  getStats: () => Promise<DashboardStats>;
  getNextSlipNo: () => Promise<string>;
  searchSlips: (query: string, limit?: number) => Promise<SearchResult[]>;
  listOrders: (filter?: { status?: string; dueToday?: boolean; limit?: number }) => Promise<SearchResult[]>;
  getSlip: (orderId: number) => Promise<SlipRecord | null>;
  getSlipBySlipNo: (slipNo: string) => Promise<SlipRecord | null>;
  createSlip: (input: CreateSlipInput) => Promise<SlipRecord>;
  updateSlip: (input: UpdateSlipInput) => Promise<SlipRecord>;
  updateOrderStatus: (orderId: number, status: OrderStatus) => Promise<SlipRecord>;
  deleteOrder: (orderId: number) => Promise<{ ok: boolean }>;
  listCustomers: (query?: string) => Promise<Customer[]>;
  getCustomerHistory: (customerId: number) => Promise<CustomerHistory | null>;
  upsertCustomer: (customer: {
    id?: number;
    full_name: string;
    phone: string;
    address?: string;
  }) => Promise<Customer>;
  getSettings: () => Promise<ShopSettings>;
  updateSettings: (settings: ShopSettings) => Promise<ShopSettings>;
  exportBackup: () => Promise<{ saved: boolean; filePath?: string }>;
  printSlip: () => Promise<{ ok: boolean; error?: string }>;
}

declare global {
  interface Window {
    cheefAPI?: ElectronBridge;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const tailorApi = {
  isElectron(): boolean {
    return Boolean(typeof window !== 'undefined' && window.cheefAPI?.isElectron);
  },

  async getStats(): Promise<DashboardStats> {
    if (window.cheefAPI) return window.cheefAPI.getStats();
    return requestJson<DashboardStats>('/api/stats');
  },

  async getNextSlipNo(): Promise<string> {
    if (window.cheefAPI) return window.cheefAPI.getNextSlipNo();
    const res = await requestJson<{ slip_no: string }>('/api/next-slip-no');
    return res.slip_no;
  },

  async searchSlips(query: string, limit = 60): Promise<SearchResult[]> {
    if (window.cheefAPI) return window.cheefAPI.searchSlips(query, limit);
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    return requestJson<SearchResult[]>(`/api/search?${params.toString()}`);
  },

  async listOrders(filter?: {
    status?: string;
    dueToday?: boolean;
    limit?: number;
  }): Promise<SearchResult[]> {
    if (window.cheefAPI) return window.cheefAPI.listOrders(filter);
    const params = new URLSearchParams();
    if (filter?.status) params.set('status', filter.status);
    if (filter?.dueToday) params.set('dueToday', 'true');
    if (filter?.limit) params.set('limit', String(filter.limit));
    return requestJson<SearchResult[]>(`/api/orders?${params.toString()}`);
  },

  async getSlip(orderId: number): Promise<SlipRecord | null> {
    if (window.cheefAPI) return window.cheefAPI.getSlip(orderId);
    return requestJson<SlipRecord>(`/api/slips/${orderId}`);
  },

  async getSlipBySlipNo(slipNo: string): Promise<SlipRecord | null> {
    if (window.cheefAPI) return window.cheefAPI.getSlipBySlipNo(slipNo);
    return requestJson<SlipRecord>(`/api/slips/by-no/${encodeURIComponent(slipNo)}`);
  },

  async createSlip(input: CreateSlipInput): Promise<SlipRecord> {
    if (window.cheefAPI) return window.cheefAPI.createSlip(input);
    return requestJson<SlipRecord>('/api/slips', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async updateSlip(input: UpdateSlipInput): Promise<SlipRecord> {
    if (window.cheefAPI) return window.cheefAPI.updateSlip(input);
    return requestJson<SlipRecord>(`/api/slips/${input.order_id}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  },

  async updateOrderStatus(orderId: number, status: OrderStatus): Promise<SlipRecord> {
    if (window.cheefAPI) return window.cheefAPI.updateOrderStatus(orderId, status);
    return requestJson<SlipRecord>(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  async deleteOrder(orderId: number): Promise<void> {
    if (window.cheefAPI) {
      await window.cheefAPI.deleteOrder(orderId);
      return;
    }
    await requestJson(`/api/orders/${orderId}`, { method: 'DELETE' });
  },

  async listCustomers(query = ''): Promise<Customer[]> {
    if (window.cheefAPI) return window.cheefAPI.listCustomers(query);
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    return requestJson<Customer[]>(`/api/customers?${params.toString()}`);
  },

  async getCustomerHistory(customerId: number): Promise<CustomerHistory | null> {
    if (window.cheefAPI) return window.cheefAPI.getCustomerHistory(customerId);
    return requestJson<CustomerHistory>(`/api/customers/${customerId}/history`);
  },

  async upsertCustomer(customer: {
    id?: number;
    full_name: string;
    phone: string;
    address?: string;
  }): Promise<Customer> {
    if (window.cheefAPI) return window.cheefAPI.upsertCustomer(customer);
    return requestJson<Customer>('/api/customers', {
      method: 'POST',
      body: JSON.stringify(customer),
    });
  },

  async getSettings(): Promise<ShopSettings> {
    if (window.cheefAPI) return window.cheefAPI.getSettings();
    return requestJson<ShopSettings>('/api/settings');
  },

  async updateSettings(settings: ShopSettings): Promise<ShopSettings> {
    if (window.cheefAPI) return window.cheefAPI.updateSettings(settings);
    return requestJson<ShopSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  },

  async exportBackup(): Promise<{ saved: boolean; filePath?: string }> {
    if (window.cheefAPI) return window.cheefAPI.exportBackup();
    const data = await requestJson<Record<string, unknown>>('/api/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cheef_tailors_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return { saved: true };
  },

  async printSlip(): Promise<void> {
    if (typeof window !== 'undefined') {
      window.print();
    }
  },
};
