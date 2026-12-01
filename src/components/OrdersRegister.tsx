import { Printer, Plus, Search } from 'lucide-react';
import { ORDER_STATUSES, StatusInlineLabel } from './StatusControl';
import type { DashboardStats, OrderStatus, SearchResult } from '../types/tailor';

export type RegisterFilter = 'All' | OrderStatus | 'DueToday';

interface OrdersRegisterProps {
  stats: DashboardStats;
  orders: SearchResult[];
  loading: boolean;
  searchQuery: string;
  filter: RegisterFilter;
  onFilterChange: (next: RegisterFilter) => void;
  onOpenSlip: (orderId: number, autoPrint?: boolean) => void;
  onQuickStatusChange: (orderId: number, nextStatus: OrderStatus) => Promise<void>;
  onCreateNewSlip: () => void;
}

function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function OrdersRegister({
  stats,
  orders,
  loading,
  searchQuery,
  filter,
  onFilterChange,
  onOpenSlip,
  onQuickStatusChange,
  onCreateNewSlip,
}: OrdersRegisterProps) {
  const today = todayISO();

  const filterButtons: Array<{ id: RegisterFilter; label: string; count?: number }> = [
    { id: 'All', label: 'All Slips', count: stats.totalOrders },
    { id: 'Pending', label: 'Pending', count: stats.pendingCount },
    { id: 'Stitching', label: 'Stitching', count: stats.stitchingCount },
    { id: 'Ready', label: 'Ready', count: stats.readyCount },
    { id: 'Delivered', label: 'Delivered', count: stats.deliveredCount },
    { id: 'DueToday', label: 'Due Today', count: stats.dueTodayCount },
  ];

  return (
    <div className="space-y-5">
      {/* Compact Shop Metrics Strip (hairline divided, tabular numerals, zero nested cards) */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500">Active Orders (Pending + Stitching)</div>
          <div className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-1">
            {stats.pendingCount + stats.stitchingCount}
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500">Due Today · واپسی آج</div>
          <div className="font-mono text-2xl font-bold text-amber-700 tabular-nums mt-1">
            {stats.dueTodayCount}
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500">Ready for Pickup · تیار</div>
          <div className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            {stats.readyCount}
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500">Outstanding Balance · بقایا</div>
          <div className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-1">
            Rs. {stats.outstandingBalance.toLocaleString('en-PK')}
          </div>
        </div>
      </div>

      {/* Filter & Register Container */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
            {filterButtons.map((btn) => {
              const active = filter === btn.id && !searchQuery.trim();
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => onFilterChange(btn.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  <span>{btn.label}</span>
                  {typeof btn.count === 'number' && (
                    <span className="ml-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                      {btn.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500">
            {searchQuery.trim() ? (
              <span>
                FTS5 results for <strong className="text-slate-900">&ldquo;{searchQuery}&rdquo;</strong> ·{' '}
                <span className="font-mono tabular-nums">{orders.length}</span> matched
              </span>
            ) : (
              <span>
                Showing <span className="font-mono tabular-nums">{orders.length}</span> slips
              </span>
            )}
          </div>
        </div>

        {/* High-Density Register Table */}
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
            <h3 className="font-display text-sm font-semibold text-slate-900">
              {searchQuery.trim() ? 'No matching slips found' : 'No slips in this view'}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              {searchQuery.trim()
                ? 'Try searching by slip number (e.g. 3098), partial phone number, or customer name.'
                : 'Create a new measurement slip to start recording customer orders.'}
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
                  <th className="py-2.5 px-4 whitespace-nowrap">Dates (Order / Return)</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Stitching Note</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Balance</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {orders.map((row) => {
                  const balance = Math.max(
                    (Number(row.total_amount) || 0) - (Number(row.advance_paid) || 0),
                    0
                  );
                  const isDueToday = row.return_date === today && row.status !== 'Delivered';
                  const isOverdue =
                    Boolean(row.return_date) &&
                    row.return_date < today &&
                    row.status !== 'Delivered';

                  return (
                    <tr
                      key={row.order_id}
                      onClick={() => onOpenSlip(row.order_id)}
                      className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono font-bold text-slate-950 tabular-nums whitespace-nowrap">
                        #{row.slip_no}
                      </td>

                      <td className="py-2.5 px-4 font-medium text-slate-900 max-w-[240px] truncate">
                        {row.full_name}
                      </td>

                      <td className="py-2.5 px-4 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {row.phone}
                      </td>

                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                        <span>{row.order_date}</span>
                        <span className="mx-1.5 text-slate-300">/</span>
                        <span
                          className={
                            isOverdue
                              ? 'text-red-700 font-semibold'
                              : isDueToday
                              ? 'text-amber-700 font-semibold'
                              : 'text-slate-800'
                          }
                        >
                          {row.return_date || '—'}
                        </span>
                        {isDueToday && <span className="ml-1.5 text-amber-700 font-sans">· Due</span>}
                        {isOverdue && <span className="ml-1.5 text-red-700 font-sans">· Overdue</span>}
                      </td>

                      <td
                        className="py-2.5 px-4 text-slate-600 max-w-[220px] truncate font-urdu"
                        dir="auto"
                      >
                        {row.stitching_details || '—'}
                      </td>

                      <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {balance > 0 ? (
                          <span className="text-slate-950">
                            Rs. {balance.toLocaleString('en-PK')}
                          </span>
                        ) : (
                          <span className="text-emerald-700">Paid</span>
                        )}
                      </td>

                      <td
                        className="py-2.5 px-4 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-2">
                          <StatusInlineLabel status={row.status} />
                          <select
                            aria-label={`Change status for slip ${row.slip_no}`}
                            value={row.status}
                            onChange={(e) =>
                              onQuickStatusChange(row.order_id, e.target.value as OrderStatus)
                            }
                            className="text-[11px] text-slate-600 bg-transparent border border-slate-200 rounded px-1.5 py-0.5 hover:border-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-700"
                          >
                            {ORDER_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>

                      <td
                        className="py-2.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenSlip(row.order_id, true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:text-slate-950 bg-white border border-slate-200 hover:border-slate-400 rounded"
                          title="Open and Print Slip"
                        >
                          <Printer className="w-3 h-3" />
                          <span>Print</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
