import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowLeft,
  Copy,
  Eye,
  FileDown,
  FileEdit,
  History,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { tailorApi } from '../lib/api';
import {
  EMPTY_MEASUREMENTS,
  MEASUREMENT_SPECS,
  type Customer,
  type MeasurementFields,
  type ShopSettings,
  type SlipRecord,
} from '../types/tailor';
import { toast } from 'sonner';
import { SlipPrintView } from './SlipPrintView';

const QUICK_URDU_NOTES = [
  'ہاف بین',
  'فل بین',
  'گول بین',
  'کالر',
  'کالر بیک چھوٹا',
  'گول کالر',
  'گول گھیرہ',
  'ب گھیرہ',
  'سیدھا گھیرہ',
  'گم سلائی',
  'سادہ سلائی',
  'دو سائیڈ پاکٹ',
  'ایک شلوار پاکٹ',
  'ایک سامنے پاکٹ',
  'دو سلائی موٹا دھاگہ',
  'دو سلائی سادہ دھاگہ',
  'تین سلائی موٹا دھاگہ',
  'تین سلائی سادہ دھاگہ',
  'پٹی پر پانچ بٹن',
  'کانٹا',
  'کانٹی',
  'ڈبل بین',
  'ڈبل کف',
  'ڈیزائن',
  'کندھا کف سپوکنگ',
  'کف سپوکنگ'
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

function formatPKR(value: number): string {
  return value.toLocaleString('en-PK', { maximumFractionDigits: 4 });
}

function isValidCustomerName(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return /\p{L}/u.test(trimmed) && /^[\p{L}\p{M}\s.'/\-\u200C]+$/u.test(trimmed);
}

function isValidMeasurementValue(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return (
    /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed) ||
    /^(?:\d+\s+)?\d+\/\d+$/.test(trimmed) ||
    /^\d+[¼½¾]$/.test(trimmed)
  );
}

function isPartiallyValidMeasurementValue(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (isValidMeasurementValue(trimmed)) return true;
  return (
    /^\.$/.test(trimmed) ||
    /^\d+\s+$/.test(trimmed) ||
    /^\d+\s+\d+\/?$/.test(trimmed) ||
    /^\d+\/$/.test(trimmed)
  );
}

function normalizeMeasurementValue(value: string): string {
  const trimmed = value.trim();
  if (/^\.\d+$/.test(trimmed)) return `0${trimmed}`;
  if (/^\d+\.$/.test(trimmed)) return trimmed.slice(0, -1);
  return trimmed;
}

function getPhoneDigits(value: string): string {
  return value.replace(/\D/g, '');
}

function isValidPhoneDigits(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (!/^[\d\s-]+$/.test(trimmed)) return false;
  return getPhoneDigits(trimmed).length === 11;
}

interface SlipWorkspaceProps {
  mode: 'create' | 'edit';
  initialSlip: SlipRecord | null;
  autoPrintRequestId?: number;
  prefillCustomer?: { customer: Customer; measurements: MeasurementFields | null } | null;
  settings: ShopSettings;
  onSaved: (saved: SlipRecord) => void;
  onDeleted: () => void;
  onBackToRegister: () => void;
}

export function SlipWorkspace({
  mode,
  initialSlip,
  autoPrintRequestId = 0,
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
  const [orderDate, setOrderDate] = useState(todayISO());
  const [returnDate, setReturnDate] = useState(defaultReturnISO());
  const [stitchingDetails, setStitchingDetails] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [advancePaid, setAdvancePaid] = useState('');
  const [measurements, setMeasurements] = useState<MeasurementFields>({ ...EMPTY_MEASUREMENTS });

  const [customerSuggestions, setCustomerSuggestions] = useState<Customer[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [phoneDuplicate, setPhoneDuplicate] = useState<Customer | null>(null);
  const [previousMeasurements, setPreviousMeasurements] = useState<MeasurementFields | null>(null);

  const [showPreview, setShowPreview] = useState(false);
  const [dualCopyPrint, setDualCopyPrint] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [focusedMeasurementKey, setFocusedMeasurementKey] = useState<
    keyof MeasurementFields | null
  >(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const detailsRef = useRef<HTMLTextAreaElement>(null);
  const measurementInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const handledAutoPrintRef = useRef(0);

  useEffect(() => {
    setPhoneDuplicate(null);
    setShowValidationErrors(false);

    if (mode === 'edit' && initialSlip) {
      setSlipNo(initialSlip.order.slip_no);
      setCustomerId(initialSlip.customer.id);
      setFullName(initialSlip.customer.full_name);
      setPhone(initialSlip.customer.phone.replace(/\D/g, ''));
      setOrderDate(initialSlip.order.order_date);
      setReturnDate(initialSlip.order.return_date || '');
      setStitchingDetails(initialSlip.order.stitching_details || '');
      setTotalAmount(
        initialSlip.order.total_amount ? String(initialSlip.order.total_amount) : ''
      );
      setAdvancePaid(
        initialSlip.order.advance_paid ? String(initialSlip.order.advance_paid) : ''
      );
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
    tailorApi
      .getNextSlipNo()
      .then((next) => {
        if (active) setSlipNo(next);
      })
      .catch((cause: unknown) => {
        if (active)
          toast.error(cause instanceof Error ? cause.message : 'Unable to reserve a slip number.');
      });

    setOrderDate(todayISO());
    setReturnDate(defaultReturnISO());
    setStitchingDetails('');
    setTotalAmount('');
    setAdvancePaid('');

    if (prefillCustomer) {
      setCustomerId(prefillCustomer.customer.id);
      setFullName(prefillCustomer.customer.full_name);
      setPhone(prefillCustomer.customer.phone.replace(/\D/g, ''));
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
      setMeasurements({ ...EMPTY_MEASUREMENTS });
      setPreviousMeasurements(null);
      setTimeout(() => nameInputRef.current?.focus(), 40);
    }

    return () => {
      active = false;
    };
  }, [mode, initialSlip, prefillCustomer]);

  // Trigger Order Register -> Print only after SlipWorkspace has hydrated initialSlip into the DOM
  useEffect(() => {
    if (
      mode !== 'edit' ||
      !initialSlip ||
      autoPrintRequestId === 0 ||
      autoPrintRequestId === handledAutoPrintRef.current
    ) {
      return;
    }
    if (slipNo !== initialSlip.order.slip_no || fullName !== initialSlip.customer.full_name) {
      return;
    }

    handledAutoPrintRef.current = autoPrintRequestId;
    let cancelled = false;
    const rafId = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (cancelled) return;
        void tailorApi
          .printSlip({
            slipNo: initialSlip.order.slip_no,
            customerName: initialSlip.customer.full_name,
          })
          .then((res) => {
            if (res.pdfPath) {
              const fileName = res.pdfPath.split(/[\\/]/).pop() ?? 'PDF';
              toast.success(`No printer connected — saved ${fileName}`);
            }
          })
          .catch((error: unknown) => {
            toast.error(error instanceof Error ? error.message : 'Unable to print the slip.');
          });
      });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [mode, initialSlip, autoPrintRequestId, slipNo, fullName]);

  // Customer auto-suggest when typing name or phone on new slips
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
      tailorApi
        .listCustomers(query, 12, 0)
        .then((result) => {
          if (active) {
            setCustomerSuggestions(result.items);
            setShowSuggestions(result.items.length > 0);
          }
        })
        .catch((cause: unknown) => {
          if (active)
            toast.error(cause instanceof Error ? cause.message : 'Unable to search customers.');
        });
    }, 80);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [fullName, phone, mode, customerId]);

  // Duplicate phone detection on new slips when customerId is not linked yet
  useEffect(() => {
    if (mode !== 'create' || customerId) {
      setPhoneDuplicate(null);
      return;
    }
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 7) {
      setPhoneDuplicate(null);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      tailorApi
        .findCustomersByPhone(phone)
        .then((matches) => {
          if (active) {
            setPhoneDuplicate(matches[0] ?? null);
          }
        })
        .catch(() => {
          if (active) setPhoneDuplicate(null);
        });
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [phone, mode, customerId]);

  async function selectExistingCustomer(cust: Customer) {
    setCustomerId(cust.id);
    setFullName(cust.full_name);
    setPhone(cust.phone.replace(/\D/g, ''));
    setShowSuggestions(false);
    setPhoneDuplicate(null);

    try {
      const history = await tailorApi.getCustomerHistory(cust.id, 1, 0);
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
        if (!hasAnyValue) setMeasurements(cleanM);
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Unable to load saved measurements.');
    }
  }

  function handleMeasurementKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    const direction = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (direction !== 0) {
      const target = measurementInputRefs.current[index + direction];
      if (target) {
        e.preventDefault();
        target.focus();
        target.select();
      }
      return;
    }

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

  async function resetFormForNextSlip() {
    setCustomerId(undefined);
    setFullName('');
    setPhone('');
    setOrderDate(todayISO());
    setReturnDate(defaultReturnISO());
    setStitchingDetails('');
    setTotalAmount('');
    setAdvancePaid('');
    setMeasurements({ ...EMPTY_MEASUREMENTS });
    setPreviousMeasurements(null);
    setPhoneDuplicate(null);
    setShowPreview(false);
    setShowValidationErrors(false);
    try {
      const next = await tailorApi.getNextSlipNo();
      setSlipNo(next);
    } catch {
      // Keep current slip number if next lookup fails
    }
    setTimeout(() => nameInputRef.current?.focus(), 40);
  }

  function validateSlipForm(): boolean {
    const focusLater = (fn: () => void) => {
      if (showPreview) {
        setShowPreview(false);
        setTimeout(fn, 40);
      } else {
        fn();
      }
    };

    if (!fullName.trim()) {
      setShowValidationErrors(true);
      toast.error("Please enter the customer's name.");
      focusLater(() => nameInputRef.current?.focus());
      return false;
    }

    if (!isValidCustomerName(fullName)) {
      setShowValidationErrors(true);
      toast.error('Customer name must contain letters only — نام میں صرف حروف لکھیں');
      focusLater(() => nameInputRef.current?.focus());
      return false;
    }

    if (!isValidPhoneDigits(phone)) {
      setShowValidationErrors(true);
      const trimmedPhone = phone.trim();
      if (trimmedPhone && !/^[\d\s-]+$/.test(trimmedPhone)) {
        toast.error('Phone number must contain digits only (11 digits, e.g. 0300-1234567).');
      } else {
        const count = getPhoneDigits(phone).length;
        toast.error(
          `Phone number must be exactly 11 digits (currently ${count}/11) — فون نمبر 11 ہندسوں کا ہونا چاہیے`
        );
      }
      focusLater(() => phoneInputRef.current?.focus());
      return false;
    }

    const emptyIndex = MEASUREMENT_SPECS.findIndex((spec) => !measurements[spec.key].trim());
    if (emptyIndex !== -1) {
      const missingSpec = MEASUREMENT_SPECS[emptyIndex];
      setShowValidationErrors(true);
      toast.error(
        `Please enter ${missingSpec.en} (${missingSpec.ur}) — تمام پیمائشیں مکمل کریں`
      );
      focusLater(() => {
        measurementInputRefs.current[emptyIndex]?.focus();
        measurementInputRefs.current[emptyIndex]?.select();
      });
      return false;
    }

    const invalidIndex = MEASUREMENT_SPECS.findIndex(
      (spec) => !isValidMeasurementValue(measurements[spec.key])
    );
    if (invalidIndex !== -1) {
      const badSpec = MEASUREMENT_SPECS[invalidIndex];
      setShowValidationErrors(true);
      toast.error(`Please enter numbers only in ${badSpec.en} (${badSpec.ur}) — صرف نمبر لکھیں`);
      focusLater(() => {
        measurementInputRefs.current[invalidIndex]?.focus();
        measurementInputRefs.current[invalidIndex]?.select();
      });
      return false;
    }

    if (totalAmount.trim() !== '') {
      const totalVal = Number(totalAmount);
      if (!Number.isFinite(totalVal) || totalVal < 0) {
        setShowValidationErrors(true);
        toast.error('Total amount cannot be negative.');
        return false;
      }
    }

    if (advancePaid.trim() !== '') {
      const advVal = Number(advancePaid);
      if (!Number.isFinite(advVal) || advVal < 0) {
        setShowValidationErrors(true);
        toast.error('Advance paid cannot be negative.');
        return false;
      }
    }

    return true;
  }

  async function handleSave(andPrint = false): Promise<SlipRecord | null> {
    if (saving) return null;
    if (!validateSlipForm()) return null;

    const cleanPhone = getPhoneDigits(phone);
    const normalizedMeasurements: MeasurementFields = {
      lambai: normalizeMeasurementValue(measurements.lambai),
      bazu: normalizeMeasurementValue(measurements.bazu),
      teera: normalizeMeasurementValue(measurements.teera),
      gala: normalizeMeasurementValue(measurements.gala),
      chhati: normalizeMeasurementValue(measurements.chhati),
      kamar: normalizeMeasurementValue(measurements.kamar),
      half_chhati: normalizeMeasurementValue(measurements.half_chhati),
      half_kamar: normalizeMeasurementValue(measurements.half_kamar),
      ghera: normalizeMeasurementValue(measurements.ghera),
      moda: normalizeMeasurementValue(measurements.moda),
      shalwar: normalizeMeasurementValue(measurements.shalwar),
      paincha: normalizeMeasurementValue(measurements.paincha),
    };
    setMeasurements(normalizedMeasurements);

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
            phone: cleanPhone,
          },
          order: {
            order_date: orderDate,
            return_date: returnDate,
            stitching_details: stitchingDetails,
            total_amount: parseFloat(totalAmount) || 0,
            advance_paid: parseFloat(advancePaid) || 0,
          },
          measurements: normalizedMeasurements,
        });
      } else {
        result = await tailorApi.createSlip({
          slip_no: slipNo.trim(),
          customer_id: customerId,
          customer: {
            full_name: fullName.trim(),
            phone: cleanPhone,
          },
          order: {
            order_date: orderDate,
            return_date: returnDate,
            stitching_details: stitchingDetails,
            total_amount: parseFloat(totalAmount) || 0,
            advance_paid: parseFloat(advancePaid) || 0,
          },
          measurements: normalizedMeasurements,
        });
      }

      let savedPdfName: string | null = null;
      if (andPrint) {
        if (slipNo.trim() !== result.order.slip_no) {
          setSlipNo(result.order.slip_no);
        }
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 40)))
        );
        const printRes = await tailorApi.printSlip({
          slipNo: result.order.slip_no,
          customerName: result.customer.full_name,
        });
        if (printRes.pdfPath) {
          savedPdfName = printRes.pdfPath.split(/[\\/]/).pop() ?? 'PDF';
        }
      }

      if (savedPdfName) {
        toast.success(`Slip #${result.order.slip_no} saved — No printer found, saved ${savedPdfName}`);
      } else {
        toast.success(
          mode === 'create'
            ? `Slip #${result.order.slip_no} saved — Ready for next slip`
            : `Slip #${result.order.slip_no} saved`
        );
      }
      onSaved(result);

      if (mode === 'create') {
        await resetFormForNextSlip();
      }
      return result;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save the slip.');
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePdf() {
    if (saving) return;
    if (!validateSlipForm()) return;
    try {
      const res = await tailorApi.savePdf({
        slipNo: slipNo.trim() || 'Slip',
        customerName: fullName.trim() || 'Customer',
      });
      if (res.pdfPath) {
        const fileName = res.pdfPath.split(/[\\/]/).pop() ?? 'PDF';
        toast.success(`Saved ${fileName}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save PDF.');
    }
  }

  async function handleDeleteConfirmed() {
    if (mode !== 'edit' || !initialSlip) return;
    setSaving(true);
    try {
      await tailorApi.deleteOrder(initialSlip.order.id);
      toast.success(`Deleted Slip #${initialSlip.order.slip_no}`);
      onDeleted();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete the slip.');
      setSaving(false);
    }
  }

  function promptDeleteSlip() {
    if (mode !== 'edit' || !initialSlip) return;
    toast(`Delete Slip #${initialSlip.order.slip_no}?`, {
      id: `delete-slip-${initialSlip.order.id}`,
      description: 'This will permanently remove this measurement slip.',
      duration: Infinity,
      action: {
        label: 'Confirm Delete',
        onClick: () => {
          void handleDeleteConfirmed();
        },
      },
      cancel: {
        label: 'Cancel',
        onClick: () => {},
      },
    });
  }

  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        void handleSave(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const totalNum = parseFloat(totalAmount) || 0;
  const advNum = parseFloat(advancePaid) || 0;
  const balanceNum = Math.round(Math.max(totalNum - advNum, 0) * 1e6) / 1e6;

  return (
    <div className="space-y-3 print:space-y-0">
      {/* Top Action Toolbar (Hidden when printing) */}
      <div className="no-print bg-white border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onBackToRegister}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Register</span>
          </button>

          <span className="text-xs font-semibold text-slate-800 px-1">
            {mode === 'edit' ? `Editing Slip #${slipNo}` : `New Slip #${slipNo || '...'}`}
          </span>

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
            onClick={() => {
              if (mode === 'create') {
                void resetFormForNextSlip();
              } else {
                setMeasurements({ ...EMPTY_MEASUREMENTS });
              }
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            aria-pressed={showPreview}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              showPreview
                ? 'bg-sky-700 text-white border-sky-700 hover:bg-sky-800'
                : 'bg-sky-50 text-sky-800 border-sky-300 hover:bg-sky-100'
            }`}
          >
            {showPreview ? <FileEdit className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showPreview ? 'Back to Form' : 'Print Preview'}</span>
          </button>

          <button
            type="button"
            onClick={() => setDualCopyPrint((v) => !v)}
            aria-pressed={dualCopyPrint}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              dualCopyPrint
                ? 'bg-amber-600 text-white border-amber-600 hover:bg-amber-700'
                : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
            }`}
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{dualCopyPrint ? '2 Copies' : '1 Copy'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSave(false)}
            aria-disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-md disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Slip'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSave(true)}
            aria-disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#28316D] hover:bg-[#1e2554] rounded-md disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Save &amp; Print</span>
          </button>

          <button
            type="button"
            onClick={handleSavePdf}
            aria-disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-md disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            title="Save A5 PDF with Slip # and Customer Name"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Save PDF</span>
          </button>

          {mode === 'edit' && initialSlip && (
            <button
              type="button"
              onClick={promptDeleteSlip}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:text-red-900 bg-white hover:bg-red-50 border border-red-200 rounded-md whitespace-nowrap shrink-0 ml-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          )}
        </div>
      </div>

      {/* Single-Screen Bilingual Data-Entry Form (hidden when printing or previewing) */}
      {!showPreview && (
        <div className="no-print space-y-3">
          {/* Card 1: Order & Customer Details */}
          <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="grid grid-cols-12 gap-3">
              {/* Slip # */}
              <div className="col-span-6 sm:col-span-2">
                <label
                  htmlFor="form-slip-no"
                  className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1"
                >
                  <span>Slip #</span>
                  <span className="font-urdu text-[11px] text-slate-500">نمبر</span>
                </label>
                <input
                  id="form-slip-no"
                  type="text"
                  value={slipNo}
                  onChange={(e) => setSlipNo(e.target.value)}
                  placeholder="3098"
                  className="w-full px-2.5 py-1.5 text-sm font-mono font-bold text-slate-950 bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-700 tabular-nums"
                />
              </div>

              {/* Order Date */}
              <div className="col-span-6 sm:col-span-2">
                <label
                  htmlFor="form-order-date"
                  className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1"
                >
                  <span>Order Date</span>
                  <span className="font-urdu text-[11px] text-slate-500">تاریخ</span>
                </label>
                <input
                  id="form-order-date"
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-700 tabular-nums"
                />
              </div>

              {/* Return Date */}
              <div className="col-span-6 sm:col-span-2">
                <label
                  htmlFor="form-return-date"
                  className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1"
                >
                  <span>Return Date</span>
                  <span className="font-urdu text-[11px] text-slate-500">تاریخ واپسی</span>
                </label>
                <input
                  id="form-return-date"
                  type="date"
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-700 tabular-nums"
                />
              </div>

              {/* Customer Name (with auto-suggest) */}
              <div className="col-span-12 sm:col-span-3 relative">
                <label
                  htmlFor="form-cust-name"
                  className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1"
                >
                  <span>Customer Name *</span>
                  <span className="font-urdu text-[11px] text-slate-500">نام گاہک</span>
                </label>
                <input
                  id="form-cust-name"
                  ref={nameInputRef}
                  type="text"
                  name="customer-name"
                  autoComplete="name"
                  required
                  aria-invalid={(fullName.trim() !== '' || showValidationErrors) && !isValidCustomerName(fullName)}
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (mode === 'create' && customerId) {
                      setCustomerId(undefined);
                      setPreviousMeasurements(null);
                    }
                  }}
                  onFocus={() => {
                    if (customerSuggestions.length > 0) setShowSuggestions(true);
                  }}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      setShowSuggestions(false);
                      phoneInputRef.current?.focus();
                      phoneInputRef.current?.select();
                    }
                  }}
                  placeholder="e.g. Muhammad Akram"
                  className={`w-full px-2.5 py-1.5 text-sm font-medium text-slate-950 rounded-md focus:outline-none border ${
                    (fullName.trim() || showValidationErrors) && !isValidCustomerName(fullName)
                      ? 'border-red-500 bg-red-50 focus:ring-2 focus:ring-red-500'
                      : 'bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700'
                  }`}
                />

                {mode === 'create' &&
                  showSuggestions &&
                  customerSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-emerald-700 rounded-md shadow-lg divide-y divide-slate-100 max-h-60 overflow-y-auto">
                      {customerSuggestions.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            selectExistingCustomer(c);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-emerald-50 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {c.full_name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {c.order_count ?? 0} previous slips
                            </div>
                          </div>
                          <span className="font-mono text-xs text-emerald-800 font-semibold tabular-nums shrink-0">
                            {c.phone}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
              </div>

              {/* Phone */}
              <div className="col-span-6 sm:col-span-3">
                <label
                  htmlFor="form-cust-phone"
                  className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span>Phone *</span>
                    <span
                      className={`font-mono text-[10px] font-semibold tabular-nums ${
                        isValidPhoneDigits(phone)
                          ? 'text-emerald-700'
                          : phone.trim() || showValidationErrors
                            ? 'text-red-600'
                            : 'text-slate-400'
                      }`}
                    >
                      {getPhoneDigits(phone).length}/11
                    </span>
                  </span>
                  <span className="font-urdu text-[11px] text-slate-500">فون نمبر</span>
                </label>
                <input
                  id="form-cust-phone"
                  ref={phoneInputRef}
                  type="text"
                  name="customer-phone"
                  autoComplete="tel"
                  inputMode="numeric"
                  required
                  aria-invalid={(phone.trim() !== '' || showValidationErrors) && !isValidPhoneDigits(phone)}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      measurementInputRefs.current[0]?.focus();
                      measurementInputRefs.current[0]?.select();
                    }
                  }}
                  placeholder="03070000000"
                  className={`w-full px-2.5 py-1.5 text-sm font-mono font-semibold text-slate-950 rounded-md focus:outline-none tabular-nums border ${
                    (phone.trim() || showValidationErrors) && !isValidPhoneDigits(phone)
                      ? 'border-red-500 bg-red-50 focus:ring-2 focus:ring-red-500'
                      : 'bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700'
                  }`}
                />
              </div>
            </div>

            {phoneDuplicate && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md border border-amber-300 bg-amber-50 text-xs text-amber-950">
                <span>
                  Existing customer found with phone{' '}
                  <strong className="font-mono">{phoneDuplicate.phone}</strong>:{' '}
                  <strong>{phoneDuplicate.full_name}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => selectExistingCustomer(phoneDuplicate)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Link Customer &amp; Reuse Fit</span>
                </button>
              </div>
            )}
          </section>

          {/* Card 2: 12 Measurements Grid (4x3 — all visible at once without scrolling) */}
          <section className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="font-display text-xs font-bold tracking-wide text-slate-700">
                Measurements 
              </h2>
              <span className="font-urdu text-sm font-bold text-[#28316D]" dir="rtl">
                پیمائش
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {MEASUREMENT_SPECS.map((spec, idx) => {
                const value = measurements[spec.key];
                const isFocused = focusedMeasurementKey === spec.key;
                const isEmptyError = showValidationErrors && !value.trim();
                const isInvalid = isFocused
                  ? !isPartiallyValidMeasurementValue(value)
                  : !isValidMeasurementValue(value) || isEmptyError;
                return (
                  <div
                    key={spec.key}
                    className={`border rounded-md px-2.5 py-1.5 ${
                      isInvalid
                        ? 'border-red-500 bg-red-50 focus-within:border-red-600 focus-within:ring-1 focus-within:ring-red-600'
                        : 'border-slate-200 bg-slate-50/70 focus-within:bg-white focus-within:border-emerald-700 focus-within:ring-1 focus-within:ring-emerald-700'
                    }`}
                  >
                    <label
                      htmlFor={`slip-m-${spec.key}`}
                      className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-0.5 cursor-pointer"
                    >
                      <span className="truncate">{spec.en}</span>
                      <span
                        className="font-urdu text-xs font-bold text-[#28316D] leading-none"
                        dir="rtl"
                      >
                        {spec.ur}
                      </span>
                    </label>
                    <input
                      id={`slip-m-${spec.key}`}
                      ref={(el) => {
                        measurementInputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="decimal"
                      value={measurements[spec.key]}
                      onFocus={() => setFocusedMeasurementKey(spec.key)}
                      onBlur={() => {
                        setFocusedMeasurementKey((curr) => (curr === spec.key ? null : curr));
                        setMeasurements((prev) => ({
                          ...prev,
                          [spec.key]: normalizeMeasurementValue(prev[spec.key]),
                        }));
                      }}
                      onChange={(e) =>
                        setMeasurements((prev) => ({ ...prev, [spec.key]: e.target.value }))
                      }
                      onKeyDown={(e) => handleMeasurementKeyDown(idx, e)}
                      placeholder={spec.placeholder}
                      aria-invalid={isInvalid}
                      aria-describedby={isInvalid ? `slip-m-${spec.key}-error` : undefined}
                      className="measurement-input w-full font-mono text-base font-bold text-slate-950 bg-transparent focus:outline-none tabular-nums placeholder:text-slate-300"
                    />
                    {isInvalid && (
                      <span id={`slip-m-${spec.key}-error`} className="sr-only">
                        Enter numbers only
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Card 3: Stitching Notes & Billing */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* Stitching Notes */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-4 space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="form-stitching-notes"
                  className="text-xs font-semibold text-slate-800"
                >
                  Stitching Notes
                </label>
                <span className="font-urdu text-xs font-bold text-[#28316D]" dir="rtl">
                  تفصیل
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5" dir="rtl">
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

              <textarea
                id="form-stitching-notes"
                ref={detailsRef}
                rows={2}
                value={stitchingDetails}
                onChange={(e) => setStitchingDetails(e.target.value)}
                dir="auto"
                placeholder="بین کالر، گول دامن، سائیڈ پاکٹ..."
                className="w-full px-2.5 py-1.5 text-sm font-urdu text-slate-950 bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-700 leading-[1.8]"
              />
            </div>

            {/* Billing */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Billing</span>
                <span className="font-urdu text-xs font-bold text-[#28316D]" dir="rtl">
                  روپے
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="form-total-amount"
                    className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1"
                  >
                    <span>Total</span>
                    <span className="font-urdu text-[11px]">کل رقم</span>
                  </label>
                  <input
                    id="form-total-amount"
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    placeholder="0"
                    className="w-full px-2 py-1.5 text-right font-mono text-sm font-bold text-slate-950 bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-700 tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="form-advance-paid"
                    className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1"
                  >
                    <span>Advance</span>
                    <span className="font-urdu text-[11px]">پیشگی</span>
                  </label>
                  <input
                    id="form-advance-paid"
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={advancePaid}
                    onChange={(e) => setAdvancePaid(e.target.value)}
                    placeholder="0"
                    className="w-full px-2 py-1.5 text-right font-mono text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-700 tabular-nums"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
                    <span>Balance</span>
                    <span className="font-urdu text-[11px]">بقایا</span>
                  </div>
                  <div className="w-full px-2 py-1.5 text-right font-mono text-sm font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md tabular-nums">
                    {formatPKR(balanceNum)}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Exact Physical Bilingual Slip (Shown in Print Preview AND always used when printing) */}
      <div className={showPreview ? 'block' : 'hidden print:block'}>
        <SlipPrintView
          slipNo={slipNo}
          orderDate={orderDate}
          returnDate={returnDate}
          customerName={fullName}
          customerPhone={phone}
          stitchingDetails={stitchingDetails}
          totalAmount={totalAmount}
          advancePaid={advancePaid}
          measurements={measurements}
          settings={settings}
          dualCopy={dualCopyPrint}
          interactive={false}
        />
      </div>
    </div>
  );
}
