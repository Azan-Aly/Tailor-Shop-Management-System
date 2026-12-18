import { ChevronLeft, ChevronRight, FilePlus2, Printer, Plus, Search } from 'lucide-react';
import type { SearchResult } from '../types/tailor';

interface OrdersRegisterProps {
  orders: SearchResult[];
  loading: boolean;
  searchQuery: string;
  page: number;
  hasMore: boolean;
  totalCount: number;
  onPageChange: (page: number) => void;
  onOpenSlip: (orderId: number, autoPrint?: boolean) => void;
  onNewSlipForCustomer: (customerId: number) => void;
  onCreateNewSlip: () => void;
}

export function OrdersRegister({
  orders,
  loading,
  searchQuery,
  page,
  hasMore,
  totalCount,
  onPageChange,
  onOpenSlip,
  onNewSlipForCustomer,
  onCreateNewSlip,
}: OrdersRegisterProps) {
  const startRow = page * 50 + 1;
  const endRow = page * 50 + orders.length;

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
        <h1 className="font-display text-sm font-semibold text-slate-950">
          Measurement Slip Register
        </h1>
        <div className="text-xs text-slate-500">
          {searchQuery.trim() ? (
            <span>
              <strong className="font-mono text-slate-900 tabular-nums">{totalCount}</strong>{' '}
              {totalCount === 1 ? 'matching slip' : 'matching slips'} for{' '}
              <strong className="text-slate-900">&ldquo;{searchQuery}&rdquo;</strong>
            </span>
          ) : totalCount > 0 ? (
            <span>
              Showing <span className="font-mono tabular-nums text-slate-800">{startRow}–{endRow}</span>{' '}
              of <span className="font-mono tabular-nums text-slate-800">{totalCount}</span> slips
            </span>
          ) : (
            <span>Recent slips</span>
          )}
        </div>
      </div>

      {loading ? (
        <div className="divide-y divide-slate-100">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="px-4 py-3 flex items-center gap-4 animate-pulse">
              <div className="h-4 w-14 bg-slate-200 rounded" />
              <div className="h-4 w-48 bg-slate-200 rounded" />
              <div className="h-4 w-28 bg-slate-100 rounded" />
              <div className="h-4 flex-1 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="py-14 px-6 text-center">
          <Search className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <h2 className="font-display text-sm font-semibold text-slate-900">
            {searchQuery.trim() ? 'No matching slips found' : 'No slips yet'}
          </h2>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {searchQuery.trim()
              ? 'Try a slip number, part of a phone number, or a customer name.'
              : 'Create a measurement slip to start recording customers.'}
          </p>
          <button
            type="button"
            onClick={onCreateNewSlip}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Measurement Slip</span>
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Slip #</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Customer / گاہک</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Phone</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Order / Return Date</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Stitching Note</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {orders.map((row) => (
                <tr
                  key={row.order_id}
                  className="hover:bg-slate-50/90 transition-colors"
                >
                  <td className="py-2.5 px-4 font-mono font-bold text-slate-950 tabular-nums whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenSlip(row.order_id)}
                      className="rounded text-left underline-offset-2 hover:underline"
                      aria-label={`Open Slip #${row.slip_no} for ${row.full_name}`}
                    >
                      #{row.slip_no}
                    </button>
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900 max-w-[260px] truncate">
                    {row.full_name}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                    {row.phone}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                    <span>{row.order_date}</span>
                    <span className="mx-1.5 text-slate-300">/</span>
                    <span className="text-slate-800">{row.return_date || '—'}</span>
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 max-w-[220px] truncate font-urdu" dir="auto">
                    {row.stitching_details || '—'}
                  </td>
                  <td
                    className="py-2.5 px-4 text-right whitespace-nowrap"
                  >
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onNewSlipForCustomer(row.customer_id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded"
                        title="Create new slip reusing this customer's latest measurements"
                      >
                        <FilePlus2 className="w-3 h-3" />
                        <span>New Slip</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSlip(row.order_id, true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:border-slate-400 rounded"
                        title="Open and Print Slip"
                      >
                        <Printer className="w-3 h-3" />
                        <span>Print</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && orders.length > 0 && (
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2.5">
          <span className="text-xs text-slate-500">
            Page <span className="font-mono tabular-nums">{page + 1}</span>
            <span className="mx-1.5 text-slate-300">·</span>
            Showing <span className="font-mono tabular-nums">{startRow}–{endRow}</span> of{' '}
            <span className="font-mono tabular-nums">{totalCount}</span>
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onPageChange(page - 1)}
              disabled={page === 0}
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <button
              type="button"
              onClick={() => onPageChange(page + 1)}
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
  );
}
