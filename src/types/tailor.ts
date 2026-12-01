export type OrderStatus = 'Pending' | 'Stitching' | 'Ready' | 'Delivered';

export interface MeasurementFields {
  lambai: string;       // لمبائی (Length)
  bazu: string;         // بازو (Sleeve)
  teera: string;        // تیرا (Shoulder)
  gala: string;         // گلا (Neck / Collar)
  chhati: string;       // چھاتی (Chest)
  kamar: string;        // کمر (Waist)
  half_chhati: string;  // ہاف چھاتی (Half Chest)
  half_kamar: string;   // ہاف کمر (Half Waist)
  ghera: string;        // گھیرا (Damman / Flare)
  moda: string;         // موڑا (Armhole)
  shalwar: string;      // شلوار (Shalwar Length)
  paincha: string;      // پانچہ (Ankle Opening)
}

export interface Measurements extends MeasurementFields {
  id: number;
  order_id: number;
  customer_id: number;
  updated_at: string;
}

export interface Customer {
  id: number;
  full_name: string;
  phone: string;
  address: string;
  created_at: string;
  order_count?: number;
  last_order_date?: string | null;
  latest_slip_no?: string | null;
  outstanding_balance?: number;
}

export interface Order {
  id: number;
  slip_no: string;
  customer_id: number;
  order_date: string;
  return_date: string;
  stitching_details: string;
  total_amount: number;
  advance_paid: number;
  status: OrderStatus;
  created_at: string;
}

export interface SlipRecord {
  order: Order;
  customer: Customer;
  measurements: Measurements;
}

export interface SearchResult {
  customer_id: number;
  order_id: number;
  slip_no: string;
  full_name: string;
  phone: string;
  status: OrderStatus;
  order_date: string;
  return_date: string;
  total_amount: number;
  advance_paid: number;
  stitching_details: string;
}

export interface DashboardStats {
  totalOrders: number;
  pendingCount: number;
  stitchingCount: number;
  readyCount: number;
  deliveredCount: number;
  dueTodayCount: number;
  totalCustomers: number;
  outstandingBalance: number;
}

export interface ShopSettings {
  shop_name_en: string;
  shop_name_ur: string;
  tagline_ur: string;
  address_ur: string;
  address_en: string;
  phone_primary: string;
  phone_secondary: string;
  proprietor_name: string;
  executive_name: string;
  footer_note_ur: string;
}

export interface CreateSlipInput {
  slip_no: string;
  customer_id?: number;
  customer: {
    full_name: string;
    phone: string;
    address?: string;
  };
  order: {
    order_date: string;
    return_date?: string;
    stitching_details?: string;
    total_amount: number;
    advance_paid: number;
    status?: OrderStatus;
  };
  measurements: MeasurementFields;
}

export interface UpdateSlipInput {
  order_id: number;
  slip_no: string;
  customer: {
    id: number;
    full_name: string;
    phone: string;
    address?: string;
  };
  order: {
    order_date: string;
    return_date?: string;
    stitching_details?: string;
    total_amount: number;
    advance_paid: number;
    status: OrderStatus;
  };
  measurements: MeasurementFields;
}

export interface CustomerHistory {
  customer: Customer;
  orders: SlipRecord[];
  latestMeasurements: MeasurementFields | null;
}

export interface MeasurementFieldSpec {
  key: keyof MeasurementFields;
  ur: string;
  en: string;
  placeholder: string;
  group: 'upper' | 'chest' | 'lower';
}

export const MEASUREMENT_SPECS: MeasurementFieldSpec[] = [
  { key: 'lambai', ur: 'لمبائی', en: 'Length', placeholder: '41.5', group: 'upper' },
  { key: 'bazu', ur: 'بازو', en: 'Sleeve', placeholder: '24.5', group: 'upper' },
  { key: 'teera', ur: 'تیرا', en: 'Shoulder', placeholder: '18.5', group: 'upper' },
  { key: 'gala', ur: 'گلا', en: 'Collar / Neck', placeholder: '15.5', group: 'upper' },
  { key: 'chhati', ur: 'چھاتی', en: 'Chest', placeholder: '42', group: 'chest' },
  { key: 'kamar', ur: 'کمر', en: 'Waist', placeholder: '38', group: 'chest' },
  { key: 'half_chhati', ur: 'ہاف چھاتی', en: 'Half Chest', placeholder: '21', group: 'chest' },
  { key: 'half_kamar', ur: 'ہاف کمر', en: 'Half Waist', placeholder: '19', group: 'chest' },
  { key: 'ghera', ur: 'گھیرا', en: 'Damman / Flare', placeholder: '23.5', group: 'lower' },
  { key: 'moda', ur: 'موڑا', en: 'Armhole', placeholder: '9.5', group: 'lower' },
  { key: 'shalwar', ur: 'شلوار', en: 'Shalwar Length', placeholder: '40', group: 'lower' },
  { key: 'paincha', ur: 'پانچہ', en: 'Ankle Opening', placeholder: '7.5', group: 'lower' },
];

export const EMPTY_MEASUREMENTS: MeasurementFields = {
  lambai: '',
  bazu: '',
  teera: '',
  gala: '',
  chhati: '',
  kamar: '',
  half_chhati: '',
  half_kamar: '',
  ghera: '',
  moda: '',
  shalwar: '',
  paincha: '',
};
