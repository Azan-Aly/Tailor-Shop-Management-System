import type { KeyboardEvent, RefObject } from 'react';
import {
  MEASUREMENT_SPECS,
  type Customer,
  type MeasurementFields,
  type ShopSettings,
} from '../types/tailor';

export interface SlipInteractiveHandlers {
  onSlipNoChange: (val: string) => void;
  onOrderDateChange: (val: string) => void;
  onReturnDateChange: (val: string) => void;
  onCustomerNameChange: (val: string) => void;
  onCustomerPhoneChange: (val: string) => void;
  onCustomerAddressChange: (val: string) => void;
  onMeasurementChange: (key: keyof MeasurementFields, val: string) => void;
  onMeasurementKeyDown: (index: number, e: KeyboardEvent<HTMLInputElement>) => void;
  onStitchingDetailsChange: (val: string) => void;
  onTotalAmountChange: (val: string) => void;
  onAdvancePaidChange: (val: string) => void;
  nameInputRef?: RefObject<HTMLInputElement | null>;
  detailsRef?: RefObject<HTMLTextAreaElement | null>;
  measurementInputRefs?: { current: Array<HTMLInputElement | null> };
  customerSuggestions?: Customer[];
  showSuggestions?: boolean;
  onNameFocus?: () => void;
  onNameBlur?: () => void;
  onSelectCustomer?: (c: Customer) => void;
}

export interface SlipPrintViewProps {
  slipNo: string;
  orderDate: string;
  returnDate: string;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  stitchingDetails: string;
  totalAmount: number | string;
  advancePaid: number | string;
  measurements: MeasurementFields;
  settings: ShopSettings;
  dualCopy?: boolean;
  interactive?: boolean;
  handlers?: SlipInteractiveHandlers;
}

function formatPKR(value: number | string): string {
  const num = typeof value === 'number' ? value : parseFloat(String(value)) || 0;
  return num.toLocaleString('en-PK', { maximumFractionDigits: 4 });
}

function formatDateDisplay(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return trimmed;
}

function ChiefCrossWatermark() {
  return (
    <div
      dir="ltr"
      className="pointer-events-none select-none flex flex-col items-center justify-center text-[#28316D]/18 font-display font-bold leading-none"
      aria-hidden="true"
    >
      <div className="text-[30px] tracking-tight mb-0.5">C</div>
      <div className="flex items-center gap-1">
        <span className="text-[30px]">C</span>
        <div className="flex flex-col items-center justify-center border-x-2 border-[#28316D]/20 px-1.5 py-0.5 leading-[0.88]">
          <span className="text-[17px] border-b border-[#28316D]/20 pb-0.5">I</span>
          <span className="text-[17px] pt-0.5">E</span>
        </div>
        <span className="text-[30px]">F</span>
      </div>
      <div className="text-[30px] tracking-tight mt-0.5">F</div>
    </div>
  );
}

export function PhysicalSlipSheet({
  slipNo,
  orderDate,
  returnDate,
  customerName,
  customerPhone,
  customerAddress,
  stitchingDetails,
  totalAmount,
  advancePaid,
  measurements,
  settings,
  interactive = false,
  handlers,
  copyLabel,
}: SlipPrintViewProps & { copyLabel?: string }) {
  const totalNum = typeof totalAmount === 'number' ? totalAmount : parseFloat(String(totalAmount)) || 0;
  const advNum = typeof advancePaid === 'number' ? advancePaid : parseFloat(String(advancePaid)) || 0;
  const balanceNum = Math.round(Math.max(totalNum - advNum, 0) * 1e6) / 1e6;

  return (
    <div className="print-slip-sheet bg-white text-[#28316D] border border-slate-300 shadow-sm px-4 py-3.5 w-full max-w-[560px] mx-auto select-text flex flex-col">
      {/* Top 3-Zone Header Matching Physical Slip */}
      <div className="grid grid-cols-12 items-center gap-2 pb-1 shrink-0">
        {/* Left: Proprietor + Chief Executive + Phones */}
        <div className="col-span-4 text-[#28316D]">
          <div className="grid grid-cols-2 gap-1 text-center" dir="rtl">
            <div>
              <div className="font-urdu text-[10px] leading-[1.3]">پروپرائیٹر:</div>
              <div className="font-urdu text-[12px] font-bold leading-[1.55]">
                {settings.proprietor_name}
              </div>
            </div>
            <div>
              <div className="font-urdu text-[10px] leading-[1.3]">چیف ایگزیکٹو:</div>
              <div className="font-urdu text-[12px] font-bold leading-[1.55]">
                {settings.executive_name}
              </div>
            </div>
          </div>
          <div className="mt-2 text-center font-mono text-[11.5px] font-bold leading-[1.25] tabular-nums tracking-tight">
            <div>{settings.phone_primary}</div>
            {settings.phone_secondary && <div>{settings.phone_secondary}</div>}
          </div>
        </div>

        {/* Center: Solid Navy CHIEF TAILORS Badge */}
        <div className="col-span-4 flex flex-col items-center">
          <div className="bg-[#28316D] text-white rounded-xl px-3 py-1.5 w-full text-center">
            <div className="font-display text-[26px] font-extrabold tracking-wide leading-none uppercase">
              {settings.shop_name_en.split(' ')[0] || 'CHIEF'}
            </div>
            <div className="font-display text-[20px] font-bold tracking-[0.06em] leading-[1.05] uppercase">
              {settings.shop_name_en.split(' ').slice(1).join(' ') || 'TAILORS'}
            </div>
          </div>
        </div>

        {/* Right: Large Urdu Calligraphy Title */}
        <div className="col-span-4 text-right flex flex-col items-end justify-center" dir="rtl">
          <div className="font-urdu text-[34px] font-bold text-[#28316D] leading-[1.1] tracking-tight">
            {settings.shop_name_ur}
          </div>
        </div>
      </div>

      {/* Sub-header Row: Address Pill (Right) + Specialty Tagline (Center/Left) */}
      <div className="grid grid-cols-[1.08fr_0.92fr] items-center gap-2 mt-1 mb-2 shrink-0" dir="rtl">
        <div className="bg-[#28316D] text-white rounded-full px-3 py-0.5 text-center">
          <span className="font-urdu text-[11px] font-bold leading-[1.45] block whitespace-nowrap">
            {settings.address_ur}
          </span>
        </div>
        <div className="text-center">
          <span className="font-urdu text-[12px] font-bold text-[#28316D] leading-[1.45] block whitespace-nowrap">
            {settings.tagline_ur}
          </span>
        </div>
      </div>

      {/* Metadata Lines (Right-to-Left: نمبر | تاریخ | تاریخ واپسی, then نام گاہک / پتہ) */}
      <div className="space-y-3 mb-2.5 text-sm shrink-0" dir="rtl">
        <div className="grid grid-cols-12 gap-4 items-end">
          {/* نمبر */}
          <div className="col-span-4 flex items-end gap-2">
            <span className="font-urdu text-[14px] font-bold shrink-0 leading-[1.4]">نمبر</span>
            <div className="flex-1 border-b border-[#28316D] pb-0.5 text-center" dir="ltr">
              {interactive && handlers ? (
                <>
                  <input
                    aria-label="Slip number"
                    type="text"
                    value={slipNo}
                    onChange={(e) => handlers.onSlipNoChange(e.target.value)}
                    placeholder="3098"
                    className="no-print w-full text-center font-mono text-[17px] font-bold text-slate-950 bg-transparent focus:outline-none focus:bg-slate-50 tabular-nums"
                  />
                  <span className="hidden print:inline font-mono text-[17px] font-bold text-slate-950 tabular-nums">
                    {slipNo || '—'}
                  </span>
                </>
              ) : (
                <span className="font-mono text-[17px] font-bold text-slate-950 tabular-nums">
                  {slipNo || '—'}
                </span>
              )}
            </div>
          </div>

          {/* تاریخ */}
          <div className="col-span-4 flex items-end gap-2">
            <span className="font-urdu text-[14px] font-bold shrink-0 leading-[1.4]">تاریخ</span>
            <div className="flex-1 border-b border-[#28316D] pb-0.5 text-center" dir="ltr">
              {interactive && handlers ? (
                <>
                  <input
                    aria-label="Order date"
                    type="date"
                    value={orderDate}
                    onChange={(e) => handlers.onOrderDateChange(e.target.value)}
                    className="no-print w-full text-center font-mono text-xs font-semibold text-slate-900 bg-transparent focus:outline-none focus:bg-slate-50 tabular-nums"
                  />
                  <span className="hidden print:inline font-mono text-xs font-semibold text-slate-900 tabular-nums">
                    {formatDateDisplay(orderDate)}
                  </span>
                </>
              ) : (
                <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                  {formatDateDisplay(orderDate)}
                </span>
              )}
            </div>
          </div>

          {/* تاریخ واپسی */}
          <div className="col-span-4 flex items-end gap-2">
            <span className="font-urdu text-[14px] font-bold shrink-0 leading-[1.4]">تاریخ واپسی</span>
            <div className="flex-1 border-b border-[#28316D] pb-0.5 text-center" dir="ltr">
              {interactive && handlers ? (
                <>
                  <input
                    aria-label="Return date"
                    type="date"
                    value={returnDate}
                    onChange={(e) => handlers.onReturnDateChange(e.target.value)}
                    className="no-print w-full text-center font-mono text-xs font-bold text-slate-950 bg-transparent focus:outline-none focus:bg-slate-50 tabular-nums"
                  />
                  <span className="hidden print:inline font-mono text-xs font-bold text-slate-950 tabular-nums">
                    {formatDateDisplay(returnDate)}
                  </span>
                </>
              ) : (
                <span className="font-mono text-xs font-bold text-slate-950 tabular-nums">
                  {formatDateDisplay(returnDate)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* نام گاہک / پتہ */}
        <div className="flex items-end gap-2 relative">
          <span className="font-urdu text-[14px] font-bold shrink-0 leading-[1.4]">
            نام گاہک / پتہ
          </span>
          <div className="flex-1 border-b border-[#28316D] pb-0.5 flex items-center gap-2 min-w-0" dir="auto">
            {interactive && handlers ? (
              <>
                <div className="no-print flex-1 grid grid-cols-12 gap-2 items-center" dir="ltr">
                  <input
                    aria-label="Customer name"
                    ref={handlers.nameInputRef}
                    type="text"
                    value={customerName}
                    onChange={(e) => handlers.onCustomerNameChange(e.target.value)}
                    onFocus={handlers.onNameFocus}
                    onBlur={handlers.onNameBlur}
                    placeholder="Customer Name / نام گاہک"
                    className="col-span-5 text-xs font-semibold text-slate-950 bg-transparent focus:outline-none focus:bg-slate-50 px-1"
                  />
                  <input
                    aria-label="Customer phone"
                    type="text"
                    value={customerPhone}
                    onChange={(e) => handlers.onCustomerPhoneChange(e.target.value)}
                    placeholder="0307-0000000"
                    className="col-span-3 font-mono text-xs font-semibold text-slate-900 bg-transparent focus:outline-none focus:bg-slate-50 px-1 tabular-nums border-l border-slate-300"
                  />
                  <input
                    aria-label="Customer address"
                    type="text"
                    value={customerAddress}
                    onChange={(e) => handlers.onCustomerAddressChange(e.target.value)}
                    placeholder="Address / پتہ"
                    className="col-span-4 text-xs text-slate-700 bg-transparent focus:outline-none focus:bg-slate-50 px-1 border-l border-slate-300"
                  />
                </div>
                <div
                  className="hidden print:flex w-full items-center justify-between gap-3 text-xs text-slate-950 px-1"
                  dir="ltr"
                >
                  <span className="font-semibold">
                    {customerName || '—'}
                  </span>
                  {customerPhone && (
                    <span className="font-mono font-semibold text-[#28316D] tabular-nums shrink-0">
                      {customerPhone}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="w-full flex items-center justify-between gap-3 text-xs text-slate-950 px-1" dir="ltr">
                <span className="font-semibold truncate">
                  {customerName || '—'}
                </span>
                {customerPhone && (
                  <span className="font-mono font-semibold text-[#28316D] tabular-nums shrink-0">
                    {customerPhone}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Inline customer auto-suggest dropdown in interactive mode */}
          {interactive &&
            handlers?.showSuggestions &&
            handlers.customerSuggestions &&
            handlers.customerSuggestions.length > 0 && (
              <div
                dir="ltr"
                className="no-print absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-[#28316D] rounded shadow-md divide-y divide-slate-100 max-h-52 overflow-y-auto"
              >
                {handlers.customerSuggestions.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handlers.onSelectCustomer?.(c);
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {c.full_name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {c.address || 'No address'} · {c.order_count ?? 0} previous slips
                      </div>
                    </div>
                    <span className="font-mono text-xs text-[#28316D] font-semibold tabular-nums shrink-0">
                      {c.phone}
                    </span>
                  </button>
                ))}
              </div>
            )}
        </div>
      </div>

      {/* Main 3-Column Table (RTL: پیمائش | تفصیل | روپے) */}
      <div className="border-b border-[#28316D] flex-1 flex flex-col min-h-0" dir="rtl">
        {/* Dark Navy Header Bar */}
        <div className="bg-[#28316D] text-white rounded-[3px] grid grid-cols-12 text-center font-urdu text-[15px] font-bold overflow-hidden shrink-0">
          <div className="col-span-4 py-1 border-l-2 border-white leading-[1.35]">پیمائش</div>
          <div className="col-span-5 py-1 border-l-2 border-white leading-[1.35]">تفصیل</div>
          <div className="col-span-3 py-1 leading-[1.35]">روپے</div>
        </div>

        {/* 3-Column Body */}
        <div className="grid grid-cols-12 flex-1 min-h-[420px] print:min-h-0">
          {/* Right Column: پیمائش (Exact 12 Measurement Rows) */}
          <div className="col-span-4 border-l-[1.5px] border-[#28316D] pl-3 pr-1 py-2 print:py-1.5 flex flex-col justify-between">
            {MEASUREMENT_SPECS.map((spec, idx) => (
              <div key={spec.key} className="flex items-end gap-2 h-[31px] print:h-auto print:flex-1 print:min-h-0">
                <label
                  htmlFor={interactive ? `slip-m-${spec.key}` : undefined}
                  className="font-urdu text-[14px] font-bold text-[#28316D] w-[62px] text-right shrink-0 leading-[1.4]"
                  title={spec.en}
                >
                  {spec.ur}
                </label>
                <div className="flex-1 border-b border-[#28316D] pb-0.5 text-center" dir="ltr">
                  {interactive && handlers ? (
                    <>
                      <input
                        aria-label={`${spec.en} measurement`}
                        id={`slip-m-${spec.key}`}
                        ref={(el) => {
                          if (handlers.measurementInputRefs) {
                            handlers.measurementInputRefs.current[idx] = el;
                          }
                        }}
                        type="text"
                        value={measurements[spec.key]}
                        onChange={(e) => handlers.onMeasurementChange(spec.key, e.target.value)}
                        onKeyDown={(e) => handlers.onMeasurementKeyDown(idx, e)}
                        placeholder={spec.placeholder}
                        title="Use ↑ or ↓ to move between measurements"
                        className="no-print w-full text-center font-mono text-[14px] font-bold text-slate-950 bg-transparent focus:outline-none focus:bg-slate-50 tabular-nums placeholder:text-slate-300"
                      />
                      <span className="hidden print:inline font-mono text-[14px] font-bold text-slate-950 tabular-nums">
                        {measurements[spec.key] || ''}
                      </span>
                    </>
                  ) : (
                    <span className="font-mono text-[14px] font-bold text-slate-950 tabular-nums">
                      {measurements[spec.key] || ''}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Center Column: تفصیل + CHIEF Cross Watermark + دستخط */}
          <div className="col-span-5 border-l-[1.5px] border-[#28316D] px-3 py-2.5 flex flex-col justify-between relative">
            {/* Watermark centered */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <ChiefCrossWatermark />
            </div>

            <div className="relative z-10 flex-1 flex flex-col">
              {interactive && handlers ? (
                <>
                  <textarea
                    aria-label="Stitching details"
                    ref={handlers.detailsRef}
                    value={stitchingDetails}
                    onChange={(e) => handlers.onStitchingDetailsChange(e.target.value)}
                    dir="auto"
                    placeholder="بین کالر، گول دامن، سائیڈ پاکٹ..."
                    className="no-print w-full flex-1 resize-none bg-transparent text-sm font-urdu text-slate-950 leading-[1.9] focus:outline-none focus:bg-white/60 p-1 rounded"
                  />
                  <div
                    className="hidden print:block w-full flex-1 text-sm font-urdu text-slate-950 whitespace-pre-wrap leading-[1.9] pt-1"
                    dir="auto"
                  >
                    {stitchingDetails?.trim() || ''}
                  </div>
                </>
              ) : (
                <div
                  className="w-full flex-1 text-sm font-urdu text-slate-950 whitespace-pre-wrap leading-[1.9] pt-1"
                  dir="auto"
                >
                  {stitchingDetails?.trim() || ''}
                </div>
              )}
            </div>

            {/* Bottom Signature Line inside Center Column */}
            <div className="relative z-10 flex items-end justify-end gap-2 pt-3 pb-1">
              <div className="w-28 border-b border-[#28316D]" />
              <span className="font-urdu text-[13px] font-bold text-[#28316D] leading-[1.4]">
                دستخط
              </span>
            </div>
          </div>

          {/* Left Column: روپے + میزان */}
          <div className="col-span-3 px-2.5 py-2.5 flex flex-col justify-between">
            <div className="space-y-3 pt-1" dir="ltr">
              {/* Total Amount */}
              <div className="border-b border-slate-200 pb-2">
                <div className="flex items-center justify-between text-[11px] text-[#28316D]">
                  <span>Total</span>
                  <span className="font-urdu font-bold leading-none" dir="rtl">
                    کل رقم
                  </span>
                </div>
                {interactive && handlers ? (
                  <>
                    <input
                      aria-label="Total amount"
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={totalAmount}
                      onChange={(e) => handlers.onTotalAmountChange(e.target.value)}
                      className="no-print w-full mt-0.5 text-right font-mono text-sm font-bold text-slate-950 bg-transparent focus:outline-none focus:bg-slate-50 tabular-nums"
                    />
                    <div className="hidden print:block text-right font-mono text-sm font-bold text-slate-950 tabular-nums mt-0.5">
                      {totalNum > 0 ? formatPKR(totalNum) : '—'}
                    </div>
                  </>
                ) : (
                  <div className="text-right font-mono text-sm font-bold text-slate-950 tabular-nums mt-0.5">
                    {totalNum > 0 ? formatPKR(totalNum) : '—'}
                  </div>
                )}
              </div>

              {/* Advance Paid */}
              <div className="border-b border-slate-200 pb-2">
                <div className="flex items-center justify-between text-[11px] text-[#28316D]">
                  <span>Advance</span>
                  <span className="font-urdu font-bold leading-none" dir="rtl">
                    پیشگی
                  </span>
                </div>
                {interactive && handlers ? (
                  <>
                    <input
                      aria-label="Advance paid"
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={advancePaid}
                      onChange={(e) => handlers.onAdvancePaidChange(e.target.value)}
                      className="no-print w-full mt-0.5 text-right font-mono text-sm font-semibold text-slate-900 bg-transparent focus:outline-none focus:bg-slate-50 tabular-nums"
                    />
                    <div className="hidden print:block text-right font-mono text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                      {advNum > 0 ? formatPKR(advNum) : '—'}
                    </div>
                  </>
                ) : (
                  <div className="text-right font-mono text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                    {advNum > 0 ? formatPKR(advNum) : '—'}
                  </div>
                )}
              </div>

              {/* Balance */}
              <div>
                <div className="flex items-center justify-between text-[11px] text-[#28316D]">
                  <span>Balance</span>
                  <span className="font-urdu font-bold leading-none" dir="rtl">
                    بقایا
                  </span>
                </div>
                <div className="text-right font-mono text-sm font-bold text-slate-950 tabular-nums mt-0.5">
                  {formatPKR(balanceNum)}
                </div>
              </div>
            </div>

            {/* Bottom میزان Total Line */}
            <div className="flex items-end gap-1.5 pt-3 pb-1">
              <span className="font-urdu text-[13px] font-bold text-[#28316D] shrink-0 leading-[1.4]">
                میزان
              </span>
              <div
                className="flex-1 border-b border-[#28316D] text-center font-mono text-sm font-bold text-slate-950 pb-0.5 tabular-nums"
                dir="ltr"
              >
                {totalNum > 0 ? formatPKR(totalNum) : ''}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Footer Note Pill Banner */}
      <div className="mt-2 print:mt-1.5 bg-[#28316D] text-white rounded-full px-3 py-1 print:py-0.5 text-center shrink-0" dir="rtl">
        <span className="font-urdu text-[11px] print:text-[10px] font-bold leading-[1.5] print:leading-[1.35] block">
          {settings.footer_note_ur}
        </span>
      </div>

      {copyLabel && (
        <div className="mt-1 text-center text-[10px] text-slate-500">{copyLabel}</div>
      )}
    </div>
  );
}

export function SlipPrintView(props: SlipPrintViewProps) {
  return (
    <div className="print-only-container space-y-5">
      <PhysicalSlipSheet
        {...props}
        copyLabel={props.dualCopy ? 'Shop / Master Cutting Copy' : undefined}
      />
      {props.dualCopy && (
        <>
          <div className="no-print border-t border-dashed border-slate-400 my-2 text-center text-[10px] text-slate-400">
            Cut here
          </div>
          <PhysicalSlipSheet {...props} interactive={false} copyLabel="Customer Receipt Copy" />
        </>
      )}
    </div>
  );
}
