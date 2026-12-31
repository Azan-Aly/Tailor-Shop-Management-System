import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  FilePlus2,
  Search,
  Settings,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { CustomersDirectory } from './components/CustomersDirectory';
import { OrdersRegister } from './components/OrdersRegister';
import { ShopSettingsModal } from './components/ShopSettingsModal';
import { SlipWorkspace } from './components/SlipWorkspace';
import { Toaster } from './components/ui/sonner';
import { tailorApi } from './lib/api';
import type {
  Customer,
  MeasurementFields,
  SearchResult,
  ShopSettings,
  SlipRecord,
} from './types/tailor';

type ActiveView = 'register' | 'new-slip' | 'edit-slip' | 'customers';

const INITIAL_SETTINGS: ShopSettings = {
  shop_name_en: 'CHIEF TAILORS',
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
  const [view, setView] = useState<ActiveView>('new-slip');
  const [settings, setSettings] = useState<ShopSettings>(INITIAL_SETTINGS);
  const [orders, setOrders] = useState<SearchResult[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [ordersHaveMore, setOrdersHaveMore] = useState(false);
  const [ordersTotalCount, setOrdersTotalCount] = useState(0);
  const [ordersPage, setOrdersPage] = useState(0);
  const [ordersRefreshTick, setOrdersRefreshTick] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');

  const [activeSlip, setActiveSlip] = useState<SlipRecord | null>(null);
  const [autoPrintRequestId, setAutoPrintRequestId] = useState(0);
  const [prefillCustomer, setPrefillCustomer] = useState<{
    customer: Customer;
    measurements: MeasurementFields | null;
  } | null>(null);

  const [showSettings, setShowSettings] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const ordersRequestId = useRef(0);

  useEffect(() => {
    const titles: Record<ActiveView, string> = {
      register: 'Order Register',
      'new-slip': 'New Measurement Slip',
      'edit-slip': 'Edit Measurement Slip',
      customers: 'Customer Directory',
    };
    document.title = `${titles[view]} · Chief Tailors`;
    mainRef.current?.focus();
  }, [view]);

  useEffect(() => {
    const appShell = document.getElementById('app-shell');
    if (!appShell) return;
    appShell.inert = showSettings;
  }, [showSettings]);

  const refreshSettings = useCallback(async () => {
    try {
      setSettings(await tailorApi.getSettings());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load shop settings.');
    }
  }, []);

  const fetchOrders = useCallback(async (query = searchQuery, pageIndex = ordersPage) => {
    const requestId = ++ordersRequestId.current;
    setLoadingOrders(true);
    try {
      const q = query.trim();
      const page = q
        ? await tailorApi.searchSlips(q, 50, pageIndex * 50)
        : await tailorApi.listOrders({ limit: 50, offset: pageIndex * 50 });
      if (requestId === ordersRequestId.current) {
        setOrders(page.items);
        setOrdersHaveMore(page.hasMore);
        setOrdersTotalCount(page.totalCount);
      }
    } catch (error) {
      if (requestId === ordersRequestId.current) {
        toast.error(error instanceof Error ? error.message : 'Unable to load slips.');
      }
    } finally {
      if (requestId === ordersRequestId.current) setLoadingOrders(false);
    }
  }, [searchQuery, ordersPage]);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchOrders();
    }, searchQuery.trim() ? 120 : 0);
    return () => {
      clearTimeout(timer);
      ordersRequestId.current += 1;
    };
  }, [fetchOrders, searchQuery, ordersRefreshTick]);

  const handleOpenSlip = useCallback(async (orderId: number, autoPrint = false) => {
    try {
      const slip = await tailorApi.getSlip(orderId);
      if (!slip) return;
      setActiveSlip(slip);
      setPrefillCustomer(null);
      setView('edit-slip');
      if (autoPrint) {
        setAutoPrintRequestId((id) => id + 1);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to open the slip.');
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

  const handleReuseCustomerFromOrder = useCallback(
    async (customerId: number) => {
      try {
        const history = await tailorApi.getCustomerHistory(customerId, 1, 0);
        if (!history) return;
        handleCreateSlipForCustomer(history.customer, history.latestMeasurements);
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Unable to load customer measurements.'
        );
      }
    },
    [handleCreateSlipForCustomer]
  );

  const handleSlipSaved = useCallback(
    (saved: SlipRecord) => {
      setPrefillCustomer(null);
      setSearchQuery('');
      setOrdersPage(0);
      setOrdersRefreshTick((tick) => tick + 1);
      if (view === 'edit-slip') {
        setActiveSlip(saved);
      } else {
        setActiveSlip(null);
      }
    },
    [view]
  );

  const handleSlipDeleted = useCallback(() => {
    setActiveSlip(null);
    setSearchQuery('');
    setOrdersPage(0);
    setOrdersRefreshTick((tick) => tick + 1);
    setView('register');
  }, []);

  const handleExportBackup = useCallback(async () => {
    try {
      const res = await tailorApi.exportBackup();
      if (res.saved) {
        toast.success('Register backup exported');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to export the backup.');
    }
  }, []);

  const handleRestoreBackup = useCallback(async () => {
    try {
      const result = await tailorApi.restoreBackup();
      if (!result.restored) return;

      setActiveSlip(null);
      setPrefillCustomer(null);
      setSearchQuery('');
      setOrdersPage(0);
      setView('register');
      await Promise.all([refreshSettings(), fetchOrders('', 0)]);
      toast.success('Register backup restored.', {
        description: `Safety backup saved at ${result.safetyBackupPath}`,
        duration: 10000,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to restore the backup.');
    }
  }, [fetchOrders, refreshSettings]);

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
    if (e.key === 'Enter' && orders.length === 1 && view === 'register') {
      e.preventDefault();
      handleOpenSlip(orders[0].order_id);
    } else if (e.key === 'Escape') {
      setSearchQuery('');
      searchInputRef.current?.blur();
    }
  }

  return (
    <>
      <div id="app-shell" className="min-h-screen print:min-h-0 flex print:block bg-[#F8FAFC] print:bg-white text-slate-900">
        <a
          href="#main-content"
          className="no-print fixed left-4 top-4 z-[100] -translate-y-24 rounded-md bg-slate-950 px-4 py-2 text-sm font-semibold text-white focus:translate-y-0"
        >
          Skip to content
        </a>
        <Toaster />
      {/* Left Navigation Sidebar (248px desktop rail, hidden during print) */}
      <aside className="no-print w-62 shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between">
        <div>
          {/* Brand Lockup */}
          <div className="px-5 py-5 border-b border-slate-200">
            <div
              className="font-display text-base font-bold tracking-tight text-slate-950 truncate"
              title={settings.shop_name_en || 'CHIEF TAILORS'}
            >
              {settings.shop_name_en || 'CHIEF TAILORS'}
            </div>
            <div className="font-urdu text-lg font-bold text-emerald-800 leading-[1.6] mt-0.5 truncate" dir="rtl">
              {settings.shop_name_ur || 'چیف ٹیلرز'}
            </div>
          </div>

          {/* Primary Navigation */}
          <nav className="p-3 space-y-1" aria-label="Primary Workspace">
            <button
              type="button"
              onClick={handleCreateNewSlip}
              aria-current={view === 'new-slip' ? 'page' : undefined}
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
              onClick={() => setView('register')}
              aria-current={view === 'register' ? 'page' : undefined}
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
              onClick={() => setView('customers')}
              aria-current={view === 'customers' ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                view === 'customers'
                  ? 'bg-emerald-800 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Users className="w-4 h-4 shrink-0" />
                <span>Customers</span>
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
            ref={settingsButtonRef}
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

          <button
            type="button"
            onClick={handleRestoreBackup}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>Restore Register Backup</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Search & Quick Action Header (hidden when printing) */}
        <header className="no-print bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between gap-8">
          <div className="flex-1 max-w-2xl relative">
            <label htmlFor="global-slip-search" className="sr-only">
              Search slips
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="global-slip-search"
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setOrdersPage(0);
                if (view !== 'register') setView('register');
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Instant search by Slip # (3098), Phone (0300...), or Customer Name..."
              className="w-full pl-10 pr-9 py-2 text-sm bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setOrdersPage(0);
                }}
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
        <main
          id="main-content"
          ref={mainRef}
          tabIndex={-1}
          className="flex-1 p-6 print:p-0 max-w-[1440px] print:max-w-none w-full mx-auto"
        >
          {view === 'register' && (
            <OrdersRegister
              orders={orders}
              loading={loadingOrders}
              searchQuery={searchQuery}
              page={ordersPage}
              hasMore={ordersHaveMore}
              totalCount={ordersTotalCount}
              onPageChange={setOrdersPage}
              onOpenSlip={handleOpenSlip}
              onNewSlipForCustomer={handleReuseCustomerFromOrder}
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
              autoPrintRequestId={autoPrintRequestId}
              settings={settings}
              onSaved={handleSlipSaved}
              onDeleted={handleSlipDeleted}
              onBackToRegister={() => setView('register')}
            />
          )}

          {view === 'customers' && (
            <CustomersDirectory
              settings={settings}
              onOpenSlip={(orderId) => handleOpenSlip(orderId)}
              onCreateSlipForCustomer={handleCreateSlipForCustomer}
              onCustomerDeleted={fetchOrders}
            />
          )}
        </main>
      </div>
    </div>

      {showSettings && (
        <ShopSettingsModal
          settings={settings}
          onClose={() => {
            setShowSettings(false);
            setTimeout(() => settingsButtonRef.current?.focus(), 0);
          }}
          onSave={async (next) => {
            const updated = await tailorApi.updateSettings(next);
            setSettings(updated);
            toast.success('Shop settings updated');
          }}
        />
      )}
    </>
  );
}
