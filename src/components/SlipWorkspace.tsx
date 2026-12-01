import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  History,
  Printer,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { tailorApi } from '../lib/api';
import {
  EMPTY_MEASUREMENTS,
  MEASUREMENT_SPECS,
  type Customer,
  type MeasurementFields,
  type OrderStatus,
  type ShopSettings,
  type SlipRecord,
} from '../types/tailor';
import { SlipPrintView } from './SlipPrintView';
import { StatusSegmentedControl } from './StatusControl';

const QUICK_URDU_NOTES = [
  'بین کالر',
  'سادہ کالر',
  'گول دامن',
  'چکور دامن',
  'سائیڈ پاکٹ',
  'فرنٹ پاکٹ',
  'ڈبل سلائی',
  'کٹ کف',
  'سادہ کف',
  'پوشیدہ بٹن',
];

function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function defaultReturnISO(): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + 4);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

interface SlipWorkspaceProps {
  mode: 'create' | 'edit';
  initialSlip: SlipRecord | null;
  prefillCustomer?: { customer: Customer; measurements: MeasurementFields | null } | null;
  settings: ShopSettings;
  onSaved: (saved: SlipRecord) => void;
  onDeleted: () => void;
  onBackToRegister: () => void;
}

export function SlipWorkspace({
  mode,
  initialSlip,
  prefillCustomer,
  settings,
  onSaved,
  onDeleted,
  onBackToRegister,
}: SlipWorkspaceProps) {
  const [slipNo, setSlipNo] = useState('');
  const [customerId, setCustomerId] = useState<number | undefined>(undefined);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [orderDate, setOrderDate] = useState(todayISO());
  const [returnDate, setReturnDate] = useState(defaultReturnISO());
  const [status, setStatus] = useState<OrderStatus>('Pending');
  const [stitchingDetails, setStitchingDetails] = useState('');
  const [totalAmount, setTotalAmount] = useState('3200');
  const [advancePaid, setAdvancePaid] = useState('0');
  const [measurements, setMeasurements] = useState<MeasurementFields>({ ...EMPTY_MEASUREMENTS });

  const [customerSuggestions, setCustomerSuggestions] = useState<Customer[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [previousMeasurements, setPreviousMeasurements] = useState<MeasurementFields | null>(null);

  const [dualCopyPrint, setDualCopyPrint] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const detailsRef = useRef<HTMLTextAreaElement>(null);
  const measurementInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    setError(null);
    setConfirmDelete(false);
    setSavedNotice(null);

    if (mode === 'edit' && initialSlip) {
      setSlipNo(initialSlip.order.slip_no);
      setCustomerId(initialSlip.customer.id);
      setFullName(initialSlip.customer.full_name);
      setPhone(initialSlip.customer.phone);
      setAddress(initialSlip.customer.address || '');
      setOrderDate(initialSlip.order.order_date);
      setReturnDate(initialSlip.order.return_date || '');
      setStatus(initialSlip.order.status);
      setStitchingDetails(initialSlip.order.stitching_details || '');
      setTotalAmount(String(initialSlip.order.total_amount ?? 0));
      setAdvancePaid(String(initialSlip.order.advance_paid ?? 0));
      setMeasurements({
        lambai: initialSlip.measurements.lambai || '',
        bazu: initialSlip.measurements.bazu || '',
        teera: initialSlip.measurements.teera || '',
        gala: initialSlip.measurements.gala || '',
        chhati: initialSlip.measurements.chhati || '',
        kamar: initialSlip.measurements.kamar || '',
        half_chhati: initialSlip.measurements.half_chhati || '',
        half_kamar: initialSlip.measurements.half_kamar || '',
        ghera: initialSlip.measurements.ghera || '',
        moda: initialSlip.measurements.moda || '',
        shalwar: initialSlip.measurements.shalwar || '',
        paincha: initialSlip.measurements.paincha || '',
      });
      setPreviousMeasurements(null);
      return;
    }

    let active = true;
    tailorApi.getNextSlipNo().then((next) => {
      if (active) setSlipNo(next);
    });

    setOrderDate(todayISO());
    setReturnDate(defaultReturnISO());
    setStatus('Pending');
    setStitchingDetails('');
    setTotalAmount('3200');
    setAdvancePaid('0');

    if (prefillCustomer) {
      setCustomerId(prefillCustomer.customer.id);
      setFullName(prefillCustomer.customer.full_name);
      setPhone(prefillCustomer.customer.phone);
      setAddress(prefillCustomer.customer.address || '');
      if (prefillCustomer.measurements) {
        const m = prefillCustomer.measurements;
        setMeasurements({
          lambai: m.lambai || '',
          bazu: m.bazu || '',
          teera: m.teera || '',
          gala: m.gala || '',
          chhati: m.chhati || '',
          kamar: m.kamar || '',
          half_chhati: m.half_chhati || '',
          half_kamar: m.half_kamar || '',
          ghera: m.ghera || '',
          moda: m.moda || '',
          shalwar: m.shalwar || '',
          paincha: m.paincha || '',
        });
        setPreviousMeasurements(m);
      } else {
        setMeasurements({ ...EMPTY_MEASUREMENTS });
        setPreviousMeasurements(null);
      }
    } else {
      setCustomerId(undefined);
      setFullName('');
      setPhone('');
      setAddress('');
      setMeasurements({ ...EMPTY_MEASUREMENTS });
      setPreviousMeasurements(null);
      setTimeout(() => nameInputRef.current?.focus(), 40);
    }

    return () => {
      active = false;
    };
  }, [mode, initialSlip, prefillCustomer]);

  useEffect(() => {
    if (mode !== 'create') return;
    const trimmedName = fullName.trim();
    const trimmedPhone = phone.trim();
    const query = trimmedName.length >= 2 ? trimmedName : trimmedPhone;
    if (query.length < 2 || customerId) {
      setCustomerSuggestions([]);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      tailorApi.listCustomers(query).then((list) => {
        if (active) {
          setCustomerSuggestions(list.slice(0, 6));
          setShowSuggestions(list.length > 0);
        }
      });
    }, 80);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [fullName, phone, mode, customerId]);

  async function selectExistingCustomer(cust: Customer) {
    setCustomerId(cust.id);
    setFullName(cust.full_name);
    setPhone(cust.phone);
    setAddress(cust.address || '');
    setShowSuggestions(false);

    const history = await tailorApi.getCustomerHistory(cust.id);
    if (history?.latestMeasurements) {
      const m = history.latestMeasurements;
      const cleanM: MeasurementFields = {
        lambai: m.lambai || '',
        bazu: m.bazu || '',
        teera: m.teera || '',
        gala: m.gala || '',
        chhati: m.chhati || '',
        kamar: m.kamar || '',
        half_chhati: m.half_chhati || '',
        half_kamar: m.half_kamar || '',
        ghera: m.ghera || '',
        moda: m.moda || '',
        shalwar: m.shalwar || '',
        paincha: m.paincha || '',
      };
      setPreviousMeasurements(cleanM);
      const hasAnyValue = Object.values(measurements).some((v) => v.trim() !== '');
      if (!hasAnyValue) {
        setMeasurements(cleanM);
      }
    }
  }

  function handleMeasurementKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (index < MEASUREMENT_SPECS.length - 1) {
        measurementInputRefs.current[index + 1]?.focus();
        measurementInputRefs.current[index + 1]?.select();
      } else {
        detailsRef.current?.focus();
      }
    }
  }

  function appendUrduNote(phrase: string) {
    setStitchingDetails((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return phrase;
      if (trimmed.includes(phrase)) return prev;
      return `${trimmed}، ${phrase}`;
    });
  }

  async function handleSave(andPrint = false): Promise<SlipRecord | null> {
    if (saving) return null;
    setError(null);
    if (!fullName.trim() || !phone.trim()) {
      setError('Customer name and phone number are required on the slip.');
      nameInputRef.current?.focus();
      return null;
    }

    setSaving(true);
    try {
      let result: SlipRecord;
      if (mode === 'edit' && initialSlip) {
        result = await tailorApi.updateSlip({
          order_id: initialSlip.order.id,
          slip_no: slipNo.trim(),
          customer: {
            id: initialSlip.customer.id,
            full_name: fullName.trim(),
            phone: phone.trim(),
            address: address.trim(),
          },
          order: {
            order_date: orderDate,
            return_date: returnDate,
            stitching_details: stitchingDetails,
            total_amount: parseFloat(totalAmount) || 0,
            advance_paid: parseFloat(advancePaid) || 0,
            status,
          },
          measurements,
        });
      } else {
        result = await tailorApi.createSlip({
          slip_no: slipNo.trim(),
          customer_id: customerId,
          customer: {
            full_name: fullName.trim(),
            phone: phone.trim(),
            address: address.trim(),
          },
          order: {
            order_date: orderDate,
            return_date: returnDate,
            stitching_details: stitchingDetails,
            total_amount: parseFloat(totalAmount) || 0,
            advance_paid: parseFloat(advancePaid) || 0,
            status,
          },
          measurements,
        });
      }

      setSavedNotice(`Slip #${result.order.slip_no} saved`);
      setTimeout(() => setSavedNotice(null), 2800);
      onSaved(result);

      if (andPrint) {
        setTimeout(() => {
          tailorApi.printSlip();
        }, 120);
      }
      return result;
    } catch (err) {
      setError((err as Error).message);
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirmed() {
    if (mode !== 'edit' || !initialSlip) return;
    setSaving(true);
    try {
      await tailorApi.deleteOrder(initialSlip.order.id);
      onDeleted();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="space-y-4">
      {/* Top Toolbar (Hidden when printing) */}
      <div className="no-print bg-white border border-slate-200 rounded-lg px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={onBackToRegister}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Register</span>
            </button>

            <StatusSegmentedControl value={status} onChange={setStatus} />

            {previousMeasurements && (
              <button
                type="button"
                onClick={() => setMeasurements({ ...previousMeasurements })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md whitespace-nowrap shrink-0"
              >
                <History className="w-3.5 h-3.5" />
                <span>Reuse Last Fit</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMeasurements({ ...EMPTY_MEASUREMENTS })}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear Naap</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 mr-1 whitespace-nowrap">
                <Check className="w-3.5 h-3.5" />
                {savedNotice}
              </span>
            )}

            <button
              type="button"
              onClick={() => setDualCopyPrint((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                dualCopyPrint
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{dualCopyPrint ? '2 Copies' : '1 Copy'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Slip'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#28316D] hover:bg-[#1e2554] rounded-md disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Save &amp; Print</span>
            </button>
          </div>
        </div>

        {/* Quick-Insert Urdu Tailoring Terms & Inline Delete */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5" dir="rtl">
            <span className="text-[11px] font-medium text-slate-500 ml-1" dir="ltr">
              Quick Urdu Notes:
            </span>
            {QUICK_URDU_NOTES.map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() => appendUrduNote(phrase)}
                className="px-2 py-0.5 text-xs font-urdu bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded transition-colors leading-[1.5]"
              >
                + {phrase}
              </button>
            ))}
          </div>

          {mode === 'edit' && initialSlip && (
            <div className="shrink-0">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-900 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Slip</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-red-800">Delete #{initialSlip.order.slip_no}?</span>
                  <button
                    type="button"
                    onClick={handleDeleteConfirmed}
                    className="px-2.5 py-1 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="px-3 py-2 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-md">
            {error}
          </div>
        )}
      </div>

      {/* Exact Physical Bilingual Slip (Editable directly on screen AND identical on print) */}
      <SlipPrintView
        slipNo={slipNo}
        orderDate={orderDate}
        returnDate={returnDate}
        customerName={fullName}
        customerPhone={phone}
        customerAddress={address}
        stitchingDetails={stitchingDetails}
        totalAmount={totalAmount}
        advancePaid={advancePaid}
        status={status}
        measurements={measurements}
        settings={settings}
        dualCopy={dualCopyPrint}
        interactive={true}
        handlers={{
          onSlipNoChange: setSlipNo,
          onOrderDateChange: setOrderDate,
          onReturnDateChange: setReturnDate,
          onCustomerNameChange: (val) => {
            setFullName(val);
            if (mode === 'create' && customerId) {
              setCustomerId(undefined);
              setPreviousMeasurements(null);
            }
          },
          onCustomerPhoneChange: setPhone,
          onCustomerAddressChange: setAddress,
          onMeasurementChange: (key, val) =>
            setMeasurements((prev) => ({ ...prev, [key]: val })),
          onMeasurementKeyDown: handleMeasurementKeyDown,
          onStitchingDetailsChange: setStitchingDetails,
          onTotalAmountChange: setTotalAmount,
          onAdvancePaidChange: setAdvancePaid,
          nameInputRef,
          detailsRef,
          measurementInputRefs,
          customerSuggestions,
          showSuggestions,
          onNameFocus: () => {
            if (customerSuggestions.length > 0) setShowSuggestions(true);
          },
          onNameBlur: () => setTimeout(() => setShowSuggestions(false), 160),
          onSelectCustomer: selectExistingCustomer,
        }}
      />
    </div>
  );
}
