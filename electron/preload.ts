import { contextBridge, ipcRenderer } from 'electron';
import type {
  CreateSlipInput,
  SearchPage,
  SearchResult,
  ShopSettings,
  UpdateSlipInput,
} from '../src/types/tailor';

const cheefAPI = {
  getNextSlipNo: () => ipcRenderer.invoke('tailor:getNextSlipNo'),
  searchSlips: (query: string, limit?: number, offset?: number) =>
    ipcRenderer.invoke('tailor:searchSlips', query, limit, offset) as Promise<SearchPage<SearchResult>>,
  listOrders: (filter?: { limit?: number; offset?: number }) =>
    ipcRenderer.invoke('tailor:listOrders', filter),
  getSlip: (orderId: number) => ipcRenderer.invoke('tailor:getSlip', orderId),
  getSlipBySlipNo: (slipNo: string) => ipcRenderer.invoke('tailor:getSlipBySlipNo', slipNo),
  createSlip: (input: CreateSlipInput) => ipcRenderer.invoke('tailor:createSlip', input),
  updateSlip: (input: UpdateSlipInput) => ipcRenderer.invoke('tailor:updateSlip', input),
  deleteOrder: (orderId: number) => ipcRenderer.invoke('tailor:deleteOrder', orderId),
  deleteCustomer: (customerId: number) => ipcRenderer.invoke('tailor:deleteCustomer', customerId),
  listCustomers: (query?: string, limit?: number, offset?: number) =>
    ipcRenderer.invoke('tailor:listCustomers', query, limit, offset),
  findCustomersByPhone: (phone: string) =>
    ipcRenderer.invoke('tailor:findCustomersByPhone', phone),
  getCustomerHistory: (customerId: number, limit?: number, offset?: number) =>
    ipcRenderer.invoke('tailor:getCustomerHistory', customerId, limit, offset),
  upsertCustomer: (customer: { id?: number; full_name: string; phone: string; address?: string }) =>
    ipcRenderer.invoke('tailor:upsertCustomer', customer),
  getSettings: () => ipcRenderer.invoke('tailor:getSettings'),
  updateSettings: (settings: ShopSettings) => ipcRenderer.invoke('tailor:updateSettings', settings),
  getBackupStatus: () => ipcRenderer.invoke('tailor:getBackupStatus'),
  chooseBackupFolder: () => ipcRenderer.invoke('tailor:chooseBackupFolder'),
  runBackupNow: () => ipcRenderer.invoke('tailor:runBackupNow'),
  exportBackup: () => ipcRenderer.invoke('tailor:exportBackup'),
  restoreBackup: () => ipcRenderer.invoke('tailor:restoreBackup'),
  printSlip: (meta?: { slipNo?: string; customerName?: string }) =>
    ipcRenderer.invoke('tailor:printSlip', meta),
  savePdf: (meta?: { slipNo?: string; customerName?: string }) =>
    ipcRenderer.invoke('tailor:savePdf', meta),
};

contextBridge.exposeInMainWorld('cheefAPI', cheefAPI);
