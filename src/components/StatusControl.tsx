import { CheckCircle2, Clock, PackageCheck, Scissors } from 'lucide-react';
import type { OrderStatus } from '../types/tailor';

export const ORDER_STATUSES: OrderStatus[] = ['Pending', 'Stitching', 'Ready', 'Delivered'];

const STATUS_META: Record<
  OrderStatus,
  { labelUr: string; textClass: string; Icon: typeof Clock }
> = {
  Pending: {
    labelUr: 'زیر التواء',
    textClass: 'text-amber-700',
    Icon: Clock,
  },
  Stitching: {
    labelUr: 'سلائی جاری',
    textClass: 'text-sky-700',
    Icon: Scissors,
  },
  Ready: {
    labelUr: 'تیار',
    textClass: 'text-emerald-700',
    Icon: CheckCircle2,
  },
  Delivered: {
    labelUr: 'حوالہ کر دیا',
    textClass: 'text-slate-500',
    Icon: PackageCheck,
  },
};

export function StatusInlineLabel({ status }: { status: OrderStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.Pending;
  const Icon = meta.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${meta.textClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function StatusSegmentedControl({
  value,
  onChange,
}: {
  value: OrderStatus;
  onChange: (next: OrderStatus) => void;
}) {
  return (
    <div
      className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-md gap-0.5"
      role="group"
      aria-label="Order status"
    >
      {ORDER_STATUSES.map((status) => {
        const meta = STATUS_META[status];
        const Icon = meta.Icon;
        const active = value === status;
        return (
          <button
            key={status}
            type="button"
            onClick={() => onChange(status)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${
              active
                ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 border border-transparent'
            }`}
          >
            <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? meta.textClass : 'text-slate-400'}`} />
            <span>{status}</span>
          </button>
        );
      })}
    </div>
  );
}
