import { contextBridge, ipcRenderer } from 'electron';
import type {
  CreateSlipInput,
  OrderStatus,
  ShopSettings,
  UpdateSlipInput,
} from '../src/types/tailor';

const cheefAPI = {
  isElectron: true,
  getStats: () => ipcRenderer.invoke('tailor:getStats'),
  getNextSlipNo: () => ipcRenderer.invoke('tailor:getNextSlipNo'),
  searchSlips: (query: string, limit?: number) =>
    ipcRenderer.invoke('tailor:searchSlips', query, limit),
  listOrders: (filter?: { status?: string; dueToday?: boolean; limit?: number }) =>
    ipcRenderer.invoke('tailor:listOrders', filter),
  getSlip: (orderId: number) => ipcRenderer.invoke('tailor:getSlip', orderId),
  getSlipBySlipNo: (slipNo: string) => ipcRenderer.invoke('tailor:getSlipBySlipNo', slipNo),
  createSlip: (input: CreateSlipInput) => ipcRenderer.invoke('tailor:createSlip', input),
  updateSlip: (input: UpdateSlipInput) => ipcRenderer.invoke('tailor:updateSlip', input),
  updateOrderStatus: (orderId: number, status: OrderStatus) =>
    ipcRenderer.invoke('tailor:updateOrderStatus', orderId, status),
  deleteOrder: (orderId: number) => ipcRenderer.invoke('tailor:deleteOrder', orderId),
  listCustomers: (query?: string) => ipcRenderer.invoke('tailor:listCustomers', query),
  getCustomerHistory: (customerId: number) =>
    ipcRenderer.invoke('tailor:getCustomerHistory', customerId),
  upsertCustomer: (customer: { id?: number; full_name: string; phone: string; address?: string }) =>
    ipcRenderer.invoke('tailor:upsertCustomer', customer),
  getSettings: () => ipcRenderer.invoke('tailor:getSettings'),
  updateSettings: (settings: ShopSettings) => ipcRenderer.invoke('tailor:updateSettings', settings),
  exportBackup: () => ipcRenderer.invoke('tailor:exportBackup'),
  printSlip: () => ipcRenderer.invoke('tailor:printSlip'),
};

contextBridge.exposeInMainWorld('cheefAPI', cheefAPI);
