import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileDown,
  FilePlus2,
  Phone,
  Search,
  Trash2,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { tailorApi } from '../lib/api';
import { SlipPrintView } from './SlipPrintView';
import {
  MEASUREMENT_SPECS,
  type Customer,
  type CustomerHistory,
  type MeasurementFields,
  type ShopSettings,
  type SlipRecord,
} from '../types/tailor';

interface CustomersDirectoryProps {
  settings: ShopSettings;
  onOpenSlip: (orderId: number) => void;
  onCreateSlipForCustomer: (
    customer: Customer,
    latestMeasurements: MeasurementFields | null
  ) => void;
  onCustomerDeleted?: () => void;
}

export function CustomersDirectory({
  settings,
  onOpenSlip,
  onCreateSlipForCustomer,
  onCustomerDeleted,
}: CustomersDirectoryProps) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [historyPage, setHistoryPage] = useState(0);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedHistory, setSelectedHistory] = useState<CustomerHistory | null>(null);
  const [latestSlip, setLatestSlip] = useState<SlipRecord | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [savingPdf, setSavingPdf] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      tailorApi
        .listCustomers(query, 50, page * 50)
        .then((result) => {
          if (active) {
            setCustomers(result.items);
            setHasMore(result.hasMore);
            setTotalCount(result.totalCount);
            setLoading(false);
          }
        })
        .catch((cause: unknown) => {
          if (active) {
            toast.error(cause instanceof Error ? cause.message : 'Unable to load customers.');
            setLoading(false);
          }
        });
    }, 60);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, page]);

  async function handleSelectCustomer(customerId: number, requestedPage = 0) {
    setHistoryLoading(true);
    setHistoryPage(requestedPage);
    try {
      const history = await tailorApi.getCustomerHistory(customerId, 25, requestedPage * 25);
      setSelectedHistory(history);
      if (requestedPage === 0) {
        setLatestSlip(history?.orders[0] ?? null);
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Unable to load customer history.');
    } finally {
      setHistoryLoading(false);
    }
  }

  async function handleSaveLatestPdf() {
    if (savingPdf || !selectedHistory) return;
    if (!latestSlip) {
      toast.error('No saved slip available to export as PDF for this customer.');
      return;
    }
    setSavingPdf(true);
    try {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const res = await tailorApi.savePdf({
        slipNo: latestSlip.order.slip_no,
        customerName: latestSlip.customer.full_name,
      });
      if (res.pdfPath) {
        const fileName = res.pdfPath.split(/[\\/]/).pop() ?? 'PDF';
        toast.success(`Saved ${fileName}`);
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Unable to save PDF.');
    } finally {
      setSavingPdf(false);
    }
  }

  async function executeDeleteCustomer(customerId: number, customerName: string) {
    if (deleting) return;
    setDeleting(true);
    try {
      await tailorApi.deleteCustomer(customerId);
      setCustomers((prev) => prev.filter((c) => c.id !== customerId));
      setTotalCount((prev) => Math.max(0, prev - 1));
      setSelectedHistory(null);
      setLatestSlip(null);
      toast.success(`Deleted ${customerName}`);
      onCustomerDeleted?.();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Unable to delete customer.');
    } finally {
      setDeleting(false);
    }
  }

  function promptDeleteCustomer() {
    if (!selectedHistory) return;
    const { id, full_name } = selectedHistory.customer;
    toast(`Delete ${full_name}?`, {
      id: `delete-customer-${id}`,
      description: 'This will permanently remove the customer and all of their saved slips.',
      duration: Infinity,
      action: {
        label: 'Confirm Delete',
        onClick: () => {
          void executeDeleteCustomer(id, full_name);
        },
      },
      cancel: {
        label: 'Cancel',
        onClick: () => {},
      },
    });
  }

  return (
    <>
    <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Searchable Customer List */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-base font-bold text-slate-900">
              Customer Directory <span className="font-urdu text-sm font-normal text-slate-500 mr-1">· گاہک ریکارڈ</span>
            </h1>
            <p className="text-xs text-slate-500">
              Select any customer to view saved measurements and past slips
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <label htmlFor="customer-directory-search" className="sr-only">
              Search customers
            </label>
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="customer-directory-search"
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Filter name, phone, or slip #..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-6 text-xs text-slate-500">Loading customer register...</div>
        ) : customers.length === 0 ? (
          <div className="py-12 px-6 text-center text-xs text-slate-500">
            No customers match &ldquo;{query}&rdquo;.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto overscroll-contain">
            {customers.map((c) => {
              const isSelected = selectedHistory?.customer.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectCustomer(c.id)}
                  className={`w-full text-left px-4 py-3 flex items-center justify-between gap-4 transition-colors ${
                    isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {c.full_name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                      <span className="font-mono tabular-nums">{c.phone}</span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
                      {c.order_count ?? 0} slips
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {c.latest_slip_no ? `Last #${c.latest_slip_no}` : 'No slips'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
        {!loading && customers.length > 0 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2.5">
            <span className="text-xs text-slate-500">
              Page <span className="font-mono tabular-nums">{page + 1}</span>
              <span className="mx-1.5 text-slate-300">·</span>
              Showing <span className="font-mono tabular-nums">{page * 50 + 1}–{page * 50 + customers.length}</span> of{' '}
              <span className="font-mono tabular-nums">{totalCount}</span>
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPage((current) => current - 1)}
                disabled={page === 0}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <button
                type="button"
                onClick={() => setPage((current) => current + 1)}
                disabled={!hasMore}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right: Customer Measurement Card & Order History */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
        {historyLoading ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Loading customer measurements...
          </div>
        ) : !selectedHistory ? (
          <div className="py-14 text-center">
            <User className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
            <div className="text-sm font-semibold text-slate-800">Select a Customer</div>
            <p className="text-xs text-slate-500 mt-1">
              Click any row on the left to inspect saved 12-field measurements and order history.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-3 pb-4 border-b border-slate-200">
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-slate-900 truncate text-balance">
                  {selectedHistory.customer.full_name}
                </h2>
                <div className="flex items-center gap-2 text-xs text-slate-600 mt-1 font-mono tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.5} />
                  <span>{selectedHistory.customer.phone}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onCreateSlipForCustomer(
                      selectedHistory.customer,
                      selectedHistory.latestMeasurements
                    )
                  }
                  className="inline-flex items-center gap-1.5 pl-2.5 pr-3 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg whitespace-nowrap active:scale-[0.96] transition-[background-color,transform] duration-150 ease-out"
                >
                  <FilePlus2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                  <span>New Slip (Reuse Fit)</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveLatestPdf}
                  disabled={!latestSlip || savingPdf}
                  title={
                    latestSlip
                      ? `Save Slip #${latestSlip.order.slip_no} as A5 PDF`
                      : 'No saved slip available to export'
                  }
                  className="inline-flex items-center gap-1.5 pl-2.5 pr-3 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.96] transition-[background-color,transform] duration-150 ease-out"
                >
                  <FileDown className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                  <span>{savingPdf ? 'Saving PDF...' : 'Save PDF'}</span>
                </button>

                <button
                  type="button"
                  onClick={promptDeleteCustomer}
                  disabled={deleting}
                  className="inline-flex items-center gap-1.5 pl-2.5 pr-3 py-2 text-xs font-medium text-red-700 hover:text-red-900 bg-white hover:bg-red-50 border border-red-200 rounded-lg whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.96] transition-[background-color,border-color,color,transform] duration-150 ease-out ml-auto"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span>{deleting ? 'Deleting...' : 'Delete'}</span>
                </button>
              </div>
            </div>

            {/* Latest Saved Measurements */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-800">
                  Latest Saved Measurements
                </span>
                <span className="font-urdu text-xs text-slate-500" dir="rtl">
                  آخری ناپ
                </span>
              </div>
              {selectedHistory.latestMeasurements ? (
                <div className="grid grid-cols-3 gap-2">
                  {MEASUREMENT_SPECS.map((spec) => (
                    <div
                      key={spec.key}
                      className="border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50"
                    >
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span className="truncate">{spec.en}</span>
                        <span className="font-urdu text-xs text-slate-700 leading-none" dir="rtl">
                          {spec.ur}
                        </span>
                      </div>
                      <div className="font-mono text-sm font-bold text-slate-950 tabular-nums mt-0.5">
                        {selectedHistory.latestMeasurements?.[spec.key] || '—'}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No measurements recorded yet.</p>
              )}
            </div>

            {/* Order History */}
            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-800 mb-2">
                Order History
              </h3>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
                {selectedHistory.orders.map((item) => (
                  <button
                    key={item.order.id}
                    type="button"
                    onClick={() => onOpenSlip(item.order.id)}
                    className="w-full text-left px-3 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-950 tabular-nums">
                          #{item.order.slip_no}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {item.order.order_date}
                        </span>
                      </div>
                      <div
                        className="text-[11px] text-slate-600 truncate font-urdu mt-0.5"
                        dir="auto"
                      >
                        {item.order.stitching_details || 'No stitching notes'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              {selectedHistory.orders.length > 0 && (
                <div className="flex items-center justify-between pt-2.5">
                  <span className="text-xs text-slate-500">
                    Page <span className="font-mono tabular-nums">{historyPage + 1}</span>
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectCustomer(selectedHistory.customer.id, historyPage - 1)
                      }
                      disabled={historyPage === 0 || historyLoading}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Previous
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectCustomer(selectedHistory.customer.id, historyPage + 1)
                      }
                      disabled={!selectedHistory.hasMore || historyLoading}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>

    {latestSlip && (
      <div className="hidden print:block">
        <SlipPrintView
          slipNo={latestSlip.order.slip_no}
          orderDate={latestSlip.order.order_date}
          returnDate={latestSlip.order.return_date}
          customerName={latestSlip.customer.full_name}
          customerPhone={latestSlip.customer.phone}
          customerAddress={latestSlip.customer.address}
          stitchingDetails={latestSlip.order.stitching_details}
          totalAmount={latestSlip.order.total_amount}
          advancePaid={latestSlip.order.advance_paid}
          measurements={latestSlip.measurements}
          settings={settings}
          dualCopy={false}
          interactive={false}
        />
      </div>
    )}
    </>
  );
}
