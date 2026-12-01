import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  FilePlus2,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { CustomersDirectory } from './components/CustomersDirectory';
import { OrdersRegister, type RegisterFilter } from './components/OrdersRegister';
import { ShopSettingsModal } from './components/ShopSettingsModal';
import { SlipWorkspace } from './components/SlipWorkspace';
import { tailorApi } from './lib/api';
import type {
  Customer,
  DashboardStats,
  MeasurementFields,
  OrderStatus,
  SearchResult,
  ShopSettings,
  SlipRecord,
} from './types/tailor';

type ActiveView = 'register' | 'new-slip' | 'edit-slip' | 'customers';

const INITIAL_STATS: DashboardStats = {
  totalOrders: 0,
  pendingCount: 0,
  stitchingCount: 0,
  readyCount: 0,
  deliveredCount: 0,
  dueTodayCount: 0,
  totalCustomers: 0,
  outstandingBalance: 0,
};

const INITIAL_SETTINGS: ShopSettings = {
  shop_name_en: 'CHEEF TAILORS',
  shop_name_ur: 'چیف ٹیلرز',
  tagline_ur: 'جینٹس سپیشلسٹ ، گم سلائی کا اعلیٰ مرکز',
  address_ur: 'مین بازار نزد بابائے سراج دی ہٹی، جھنگ صدر',
  address_en: 'Main Bazaar, Near Babaye Siraj Di Hatti, Jhang Saddar',
  phone_primary: '0307-6508292',
  phone_secondary: '0312-6508292',
  proprietor_name: 'عاطف عمران',
  executive_name: 'قمر عباس',
  footer_note_ur:
    'نوٹ: کپڑا تین ماہ کے اندر واپس لے جائیں ورنہ دکاندار ذمہ دار نہ ہوگا، جو گاہک پرچی نہیں لائے گا وہ کپڑوں کا حقدار نہ ہوگا۔',
};

export default function App() {
  const [view, setView] = useState<ActiveView>('register');
  const [stats, setStats] = useState<DashboardStats>(INITIAL_STATS);
  const [settings, setSettings] = useState<ShopSettings>(INITIAL_SETTINGS);
  const [orders, setOrders] = useState<SearchResult[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<RegisterFilter>('All');

  const [activeSlip, setActiveSlip] = useState<SlipRecord | null>(null);
  const [prefillCustomer, setPrefillCustomer] = useState<{
    customer: Customer;
    measurements: MeasurementFields | null;
  } | null>(null);

  const [showSettings, setShowSettings] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const refreshStatsAndSettings = useCallback(async () => {
    try {
      const [nextStats, nextSettings] = await Promise.all([
        tailorApi.getStats(),
        tailorApi.getSettings(),
      ]);
      setStats(nextStats);
      setSettings(nextSettings);
    } catch {
      // ignore transient startup errors
    }
  }, []);

  const fetchOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const q = searchQuery.trim();
      const rows = q
        ? await tailorApi.searchSlips(q, 100)
        : await tailorApi.listOrders(
            filter === 'DueToday'
              ? { dueToday: true, limit: 150 }
              : { status: filter, limit: 150 }
          );
      setOrders(rows);
    } finally {
      setLoadingOrders(false);
    }
  }, [searchQuery, filter]);

  useEffect(() => {
    refreshStatsAndSettings();
  }, [refreshStatsAndSettings]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchOrders();
    }, searchQuery.trim() ? 40 : 0);
    return () => clearTimeout(timer);
  }, [fetchOrders, searchQuery]);

  const handleOpenSlip = useCallback(async (orderId: number, autoPrint = false) => {
    const slip = await tailorApi.getSlip(orderId);
    if (!slip) return;
    setActiveSlip(slip);
    setPrefillCustomer(null);
    setView('edit-slip');
    if (autoPrint) {
      setTimeout(() => {
        tailorApi.printSlip();
      }, 150);
    }
  }, []);

  const handleCreateNewSlip = useCallback(() => {
    setActiveSlip(null);
    setPrefillCustomer(null);
    setView('new-slip');
  }, []);

  const handleCreateSlipForCustomer = useCallback(
    (customer: Customer, latestMeasurements: MeasurementFields | null) => {
      setActiveSlip(null);
      setPrefillCustomer({ customer, measurements: latestMeasurements });
      setView('new-slip');
    },
    []
  );

  const handleQuickStatusChange = useCallback(
    async (orderId: number, nextStatus: OrderStatus) => {
      await tailorApi.updateOrderStatus(orderId, nextStatus);
      await Promise.all([fetchOrders(), refreshStatsAndSettings()]);
    },
    [fetchOrders, refreshStatsAndSettings]
  );

  const handleSlipSaved = useCallback(
    async (saved: SlipRecord) => {
      setActiveSlip(saved);
      setPrefillCustomer(null);
      setView('edit-slip');
      await Promise.all([fetchOrders(), refreshStatsAndSettings()]);
    },
    [fetchOrders, refreshStatsAndSettings]
  );

  const handleSlipDeleted = useCallback(async () => {
    setActiveSlip(null);
    setView('register');
    await Promise.all([fetchOrders(), refreshStatsAndSettings()]);
  }, [fetchOrders, refreshStatsAndSettings]);

  const handleExportBackup = useCallback(async () => {
    const res = await tailorApi.exportBackup();
    if (res.saved) {
      setBackupNotice('Register backup exported');
      setTimeout(() => setBackupNotice(null), 3000);
    }
  }, []);

  // Global keyboard shortcuts: Ctrl+K or / -> Focus FTS5 Search, Ctrl+N -> New Slip
  useEffect(() => {
    function onGlobalKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setView('register');
        setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 20);
        return;
      }

      if (!isInput && e.key === '/') {
        e.preventDefault();
        setView('register');
        setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 20);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleCreateNewSlip();
      }
    }

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [handleCreateNewSlip]);

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && orders.length > 0 && view === 'register') {
      e.preventDefault();
      handleOpenSlip(orders[0].order_id);
    } else if (e.key === 'Escape') {
      setSearchQuery('');
      searchInputRef.current?.blur();
    }
  }

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* Left Navigation Sidebar (248px desktop rail, hidden during print) */}
      <aside className="no-print w-62 shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between">
        <div>
          {/* Brand Lockup */}
          <div className="px-5 py-5 border-b border-slate-200">
            <div className="font-display text-base font-bold tracking-tight text-slate-950 whitespace-nowrap">
              CHEEF TAILORS
            </div>
            <div className="font-urdu text-lg font-bold text-emerald-800 leading-[1.6] mt-0.5" dir="rtl">
              چیف ٹیلرز
            </div>
          </div>

          {/* Primary Navigation */}
          <nav className="p-3 space-y-1" aria-label="Primary Workspace">
            <button
              type="button"
              onClick={() => setView('register')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                view === 'register'
                  ? 'bg-emerald-800 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>Order Register</span>
              </span>
              <span
                className={`font-urdu text-xs leading-none ${
                  view === 'register' ? 'text-emerald-100' : 'text-slate-400'
                }`}
                dir="rtl"
              >
                رجسٹر
              </span>
            </button>

            <button
              type="button"
              onClick={handleCreateNewSlip}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                view === 'new-slip'
                  ? 'bg-emerald-800 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <FilePlus2 className="w-4 h-4 shrink-0" />
                <span>New Measurement Slip</span>
              </span>
              <span
                className={`font-urdu text-xs leading-none ${
                  view === 'new-slip' ? 'text-emerald-100' : 'text-slate-400'
                }`}
                dir="rtl"
              >
                نئی پرچی
              </span>
            </button>

            <button
              type="button"
              onClick={() => setView('customers')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                view === 'customers'
                  ? 'bg-emerald-800 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Users className="w-4 h-4 shrink-0" />
                <span>Customers ({stats.totalCustomers})</span>
              </span>
              <span
                className={`font-urdu text-xs leading-none ${
                  view === 'customers' ? 'text-emerald-100' : 'text-slate-400'
                }`}
                dir="rtl"
              >
                گاہک
              </span>
            </button>
          </nav>
        </div>

        {/* Bottom Utility & Keyboard Guide */}
        <div className="p-3 border-t border-slate-200 space-y-2">
          <div className="px-2 py-2 bg-slate-50 border border-slate-200 rounded-md space-y-1 text-[11px] text-slate-600">
            <div className="font-semibold text-slate-800 mb-1">Keyboard Shortcuts</div>
            <div className="flex items-center justify-between">
              <span>Search Slips</span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 bg-white border border-slate-300 rounded">
                Ctrl+K
              </kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>New Slip</span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 bg-white border border-slate-300 rounded">
                Ctrl+N
              </kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>Save Slip</span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 bg-white border border-slate-300 rounded">
                Ctrl+S
              </kbd>
            </div>
            <div className="flex items-center justify-between">
              <span>Print Slip</span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 bg-white border border-slate-300 rounded">
                Ctrl+P
              </kbd>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5 shrink-0" />
            <span>Shop Header Settings</span>
          </button>

          <button
            type="button"
            onClick={handleExportBackup}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Export Register Backup</span>
          </button>

          {backupNotice && (
            <div className="px-3 py-1.5 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded">
              {backupNotice}
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Search & Quick Action Header (hidden when printing) */}
        <header className="no-print bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between gap-8">
          <div className="flex-1 max-w-2xl relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (view !== 'register') setView('register');
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Instant search by Slip # (3098), Phone (0300...), or Customer Name..."
              className="w-full pl-10 pr-9 py-2 text-sm bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleCreateNewSlip}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>New Slip</span>
            </button>
          </div>
        </header>

        {/* Active Workspace Viewport */}
        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {view === 'register' && (
            <OrdersRegister
              stats={stats}
              orders={orders}
              loading={loadingOrders}
              searchQuery={searchQuery}
              filter={filter}
              onFilterChange={(next) => {
                setSearchQuery('');
                setFilter(next);
              }}
              onOpenSlip={handleOpenSlip}
              onQuickStatusChange={handleQuickStatusChange}
              onCreateNewSlip={handleCreateNewSlip}
            />
          )}

          {view === 'new-slip' && (
            <SlipWorkspace
              mode="create"
              initialSlip={null}
              prefillCustomer={prefillCustomer}
              settings={settings}
              onSaved={handleSlipSaved}
              onDeleted={handleSlipDeleted}
              onBackToRegister={() => setView('register')}
            />
          )}

          {view === 'edit-slip' && activeSlip && (
            <SlipWorkspace
              mode="edit"
              initialSlip={activeSlip}
              settings={settings}
              onSaved={handleSlipSaved}
              onDeleted={handleSlipDeleted}
              onBackToRegister={() => setView('register')}
            />
          )}

          {view === 'customers' && (
            <CustomersDirectory
              onOpenSlip={(orderId) => handleOpenSlip(orderId)}
              onCreateSlipForCustomer={handleCreateSlipForCustomer}
            />
          )}
        </main>
      </div>

      {showSettings && (
        <ShopSettingsModal
          settings={settings}
          onClose={() => setShowSettings(false)}
          onSave={async (next) => {
            const updated = await tailorApi.updateSettings(next);
            setSettings(updated);
          }}
        />
      )}
    </div>
  );
}
