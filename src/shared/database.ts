import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type {
  CreateSlipInput,
  Customer,
  CustomerHistory,
  DashboardStats,
  MeasurementFields,
  OrderStatus,
  SearchResult,
  ShopSettings,
  SlipRecord,
  UpdateSlipInput,
} from '../types/tailor.ts';

export interface TailorDatabaseService {
  getStats(): DashboardStats;
  getNextSlipNo(): string;
  searchSlips(query: string, limit?: number): SearchResult[];
  listOrders(filter?: { status?: string; dueToday?: boolean; limit?: number }): SearchResult[];
  getSlip(orderId: number): SlipRecord | null;
  getSlipBySlipNo(slipNo: string): SlipRecord | null;
  createSlip(input: CreateSlipInput): SlipRecord;
  updateSlip(input: UpdateSlipInput): SlipRecord;
  updateOrderStatus(orderId: number, status: OrderStatus): SlipRecord;
  deleteOrder(orderId: number): void;
  listCustomers(query?: string): Customer[];
  getCustomerHistory(customerId: number): CustomerHistory | null;
  upsertCustomer(customer: { id?: number; full_name: string; phone: string; address?: string }): Customer;
  getSettings(): ShopSettings;
  updateSettings(settings: ShopSettings): ShopSettings;
  exportAllData(): {
    exportedAt: string;
    settings: ShopSettings;
    customers: Customer[];
    slips: SlipRecord[];
  };
  close(): void;
}

const DEFAULT_SETTINGS: ShopSettings = {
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

function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysISO(base: string, days: number): string {
  const dt = new Date(`${base}T00:00:00`);
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createTailorDatabase(dbPath: string): TailorDatabaseService {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');

  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        full_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        address TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
    CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(full_name);

    CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slip_no TEXT UNIQUE NOT NULL,
        customer_id INTEGER NOT NULL,
        order_date TEXT NOT NULL,
        return_date TEXT DEFAULT '',
        stitching_details TEXT DEFAULT '',
        total_amount REAL DEFAULT 0,
        advance_paid REAL DEFAULT 0,
        status TEXT DEFAULT 'Pending',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_orders_return_date ON orders(return_date);

    CREATE TABLE IF NOT EXISTS measurements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL UNIQUE,
        customer_id INTEGER NOT NULL,
        lambai TEXT DEFAULT '',
        bazu TEXT DEFAULT '',
        teera TEXT DEFAULT '',
        gala TEXT DEFAULT '',
        chhati TEXT DEFAULT '',
        kamar TEXT DEFAULT '',
        half_chhati TEXT DEFAULT '',
        half_kamar TEXT DEFAULT '',
        ghera TEXT DEFAULT '',
        moda TEXT DEFAULT '',
        shalwar TEXT DEFAULT '',
        paincha TEXT DEFAULT '', -- پانچہ
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS slip_search USING fts5(
        customer_id UNINDEXED,
        order_id UNINDEXED,
        slip_no,
        full_name,
        phone,
        tokenize = 'unicode61'
    );

    CREATE TABLE IF NOT EXISTS shop_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );
  `);

  const upsertFtsStmt = db.prepare(`
    INSERT INTO slip_search (customer_id, order_id, slip_no, full_name, phone)
    VALUES (?, ?, ?, ?, ?)
  `);
  const deleteFtsByOrderStmt = db.prepare(`DELETE FROM slip_search WHERE order_id = ?`);

  function syncFtsForOrder(orderId: number): void {
    const row = db
      .prepare(
        `SELECT o.id AS order_id, o.customer_id, o.slip_no, c.full_name, c.phone
         FROM orders o
         JOIN customers c ON c.id = o.customer_id
         WHERE o.id = ?`
      )
      .get(orderId) as
      | { order_id: number; customer_id: number; slip_no: string; full_name: string; phone: string }
      | undefined;

    deleteFtsByOrderStmt.run(orderId);
    if (row) {
      upsertFtsStmt.run(row.customer_id, row.order_id, row.slip_no, row.full_name, row.phone);
    }
  }

  function syncFtsForCustomer(customerId: number): void {
    const orders = db
      .prepare(`SELECT id FROM orders WHERE customer_id = ?`)
      .all(customerId) as Array<{ id: number }>;
    for (const o of orders) {
      syncFtsForOrder(o.id);
    }
  }

  function ensureSettings(): void {
    const stmt = db.prepare(`INSERT OR IGNORE INTO shop_settings (key, value) VALUES (?, ?)`);
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      stmt.run(key, value);
    }
    // Upgrade legacy placeholder defaults from initial seed if still untouched
    const currentPhone = db
      .prepare(`SELECT value FROM shop_settings WHERE key = 'phone_primary'`)
      .get() as { value: string } | undefined;
    if (currentPhone?.value === '0300-4421980') {
      const updateStmt = db.prepare(
        `INSERT INTO shop_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      );
      for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
        updateStmt.run(key, value);
      }
    }
  }

  function seedInitialDataIfEmpty(): void {
    const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM orders`).get() as { cnt: number };
    if (countRow.cnt > 0) {
      return;
    }

    const today = todayISO();
    const seedSlips: Array<{
      slip_no: string;
      name: string;
      phone: string;
      address: string;
      order_date: string;
      return_date: string;
      details: string;
      total: number;
      advance: number;
      status: OrderStatus;
      m: MeasurementFields;
    }> = [
      {
        slip_no: '3095',
        name: 'Tariq Mahmood / طارق محمود',
        phone: '0300-4128890',
        address: 'Model Town Block C, Lahore',
        order_date: addDaysISO(today, -6),
        return_date: addDaysISO(today, -1),
        details: 'بین کالر، ڈبل سلائی، سائیڈ پاکٹ 2، سادہ کف، بٹن سیاہ',
        total: 3200,
        advance: 3200,
        status: 'Delivered',
        m: {
          lambai: '41.5',
          bazu: '24.5',
          teera: '18.5',
          gala: '15.5',
          chhati: '42',
          kamar: '38',
          half_chhati: '21',
          half_kamar: '19',
          ghera: '23.5',
          moda: '9.5',
          shalwar: '40',
          paincha: '7.5',
        },
      },
      {
        slip_no: '3096',
        name: 'Haji Muhammad Akram / حاجی محمد اکرم',
        phone: '0321-8451120',
        address: 'Gulberg III, Lahore',
        order_date: addDaysISO(today, -4),
        return_date: today,
        details: 'گول دامن، فرنٹ پاکٹ، کالر 16، سفید کپڑا 2 سوٹ',
        total: 6400,
        advance: 3000,
        status: 'Ready',
        m: {
          lambai: '43',
          bazu: '25',
          teera: '19',
          gala: '16',
          chhati: '44',
          kamar: '41',
          half_chhati: '22',
          half_kamar: '20.5',
          ghera: '24.5',
          moda: '10',
          shalwar: '41',
          paincha: '8',
        },
      },
      {
        slip_no: '3097',
        name: 'Usman Farooq / عثمان فاروق',
        phone: '0333-4902215',
        address: 'Johar Town Phase 2',
        order_date: addDaysISO(today, -3),
        return_date: today,
        details: 'سادہ بین، چکور دامن، کف 2.5 انچ، سائیڈ جیب',
        total: 3500,
        advance: 1500,
        status: 'Ready',
        m: {
          lambai: '40',
          bazu: '24',
          teera: '18',
          gala: '15',
          chhati: '40',
          kamar: '36',
          half_chhati: '20',
          half_kamar: '18',
          ghera: '22.5',
          moda: '9',
          shalwar: '39.5',
          paincha: '7',
        },
      },
      {
        slip_no: '3098',
        name: 'Chaudhry Imran Gill / چوہدری عمران گل',
        phone: '0301-7789034',
        address: 'DHA Phase 5',
        order_date: addDaysISO(today, -2),
        return_date: addDaysISO(today, 2),
        details: 'بوسکی سوٹ، بین پٹی پوشیدہ بٹن، کٹ کف، نرمی سے سلائی',
        total: 4200,
        advance: 2000,
        status: 'Stitching',
        m: {
          lambai: '42',
          bazu: '25',
          teera: '18.75',
          gala: '15.75',
          chhati: '43',
          kamar: '39.5',
          half_chhati: '21.5',
          half_kamar: '19.75',
          ghera: '24',
          moda: '9.75',
          shalwar: '40.5',
          paincha: '7.5',
        },
      },
      {
        slip_no: '3099',
        name: 'Bilal Ahmed Qureshi / بلال احمد قریشی',
        phone: '0345-6110924',
        address: 'Wapda Town',
        order_date: addDaysISO(today, -1),
        return_date: addDaysISO(today, 3),
        details: 'کرتا پاجامہ، سٹڈ بٹن، گول بین، ڈبل جیب',
        total: 3800,
        advance: 1000,
        status: 'Stitching',
        m: {
          lambai: '41',
          bazu: '24.25',
          teera: '18',
          gala: '15.25',
          chhati: '41',
          kamar: '37',
          half_chhati: '20.5',
          half_kamar: '18.5',
          ghera: '23',
          moda: '9.25',
          shalwar: '39.5',
          paincha: '7.25',
        },
      },
      {
        slip_no: '3100',
        name: 'Saad Bin Zubair / سعد بن زبیر',
        phone: '0312-9084411',
        address: 'Bahria Town Sector C',
        order_date: today,
        return_date: addDaysISO(today, 4),
        details: 'واش اینڈ ویئر، تیز کالر، چکور کف، سائیڈ پاکٹ',
        total: 3200,
        advance: 1500,
        status: 'Pending',
        m: {
          lambai: '39.5',
          bazu: '23.5',
          teera: '17.5',
          gala: '15',
          chhati: '39',
          kamar: '35',
          half_chhati: '19.5',
          half_kamar: '17.5',
          ghera: '22',
          moda: '9',
          shalwar: '39',
          paincha: '7',
        },
      },
      {
        slip_no: '3101',
        name: 'Mian Khalid Javed / میاں خالد جاوید',
        phone: '0302-5541209',
        address: 'Cavalry Ground',
        order_date: today,
        return_date: addDaysISO(today, 5),
        details: 'کاٹن 2 سوٹ + 1 ویسٹ کوٹ، بین کالر، گول دامن',
        total: 11500,
        advance: 5000,
        status: 'Pending',
        m: {
          lambai: '42.5',
          bazu: '25.5',
          teera: '19.25',
          gala: '16.25',
          chhati: '45',
          kamar: '42',
          half_chhati: '22.5',
          half_kamar: '21',
          ghera: '25',
          moda: '10.25',
          shalwar: '41',
          paincha: '8',
        },
      },
    ];

    const insertTx = db.transaction(() => {
      for (const s of seedSlips) {
        const custRes = db
          .prepare(`INSERT INTO customers (full_name, phone, address) VALUES (?, ?, ?)`)
          .run(s.name, s.phone, s.address);
        const custId = Number(custRes.lastInsertRowid);

        const orderRes = db
          .prepare(
            `INSERT INTO orders (slip_no, customer_id, order_date, return_date, stitching_details, total_amount, advance_paid, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(s.slip_no, custId, s.order_date, s.return_date, s.details, s.total, s.advance, s.status);
        const orderId = Number(orderRes.lastInsertRowid);

        db.prepare(
          `INSERT INTO measurements (
            order_id, customer_id, lambai, bazu, teera, gala, chhati, kamar,
            half_chhati, half_kamar, ghera, moda, shalwar, paincha
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          orderId,
          custId,
          s.m.lambai,
          s.m.bazu,
          s.m.teera,
          s.m.gala,
          s.m.chhati,
          s.m.kamar,
          s.m.half_chhati,
          s.m.half_kamar,
          s.m.ghera,
          s.m.moda,
          s.m.shalwar,
          s.m.paincha
        );

        syncFtsForOrder(orderId);
      }
    });

    insertTx();
  }

  ensureSettings();
  seedInitialDataIfEmpty();

  // Guarantee FTS5 index consistency on boot if any rows were imported directly
  const orderCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM orders`).get() as { cnt: number }).cnt;
  const ftsCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM slip_search`).get() as { cnt: number }).cnt;
  if (orderCount !== ftsCount) {
    const rebuildTx = db.transaction(() => {
      db.prepare(`DELETE FROM slip_search`).run();
      db.prepare(`
        INSERT INTO slip_search (customer_id, order_id, slip_no, full_name, phone)
        SELECT o.customer_id, o.id, o.slip_no, c.full_name, c.phone
        FROM orders o
        JOIN customers c ON c.id = o.customer_id
      `).run();
    });
    rebuildTx();
  }

  function getSlip(orderId: number): SlipRecord | null {
    const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as SlipRecord['order'] | undefined;
    if (!order) return null;
    const customer = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(order.customer_id) as Customer | undefined;
    if (!customer) return null;
    const measurements = db
      .prepare(`SELECT * FROM measurements WHERE order_id = ?`)
      .get(order.id) as SlipRecord['measurements'] | undefined;

    return {
      order,
      customer,
      measurements: measurements ?? {
        id: 0,
        order_id: order.id,
        customer_id: customer.id,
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
        updated_at: order.created_at,
      },
    };
  }

  return {
    getStats(): DashboardStats {
      const today = todayISO();
      const row = db
        .prepare(
          `SELECT
            COUNT(*) AS totalOrders,
            SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pendingCount,
            SUM(CASE WHEN status = 'Stitching' THEN 1 ELSE 0 END) AS stitchingCount,
            SUM(CASE WHEN status = 'Ready' THEN 1 ELSE 0 END) AS readyCount,
            SUM(CASE WHEN status = 'Delivered' THEN 1 ELSE 0 END) AS deliveredCount,
            SUM(CASE WHEN return_date = ? AND status != 'Delivered' THEN 1 ELSE 0 END) AS dueTodayCount,
            COALESCE(SUM(CASE WHEN status != 'Delivered' THEN MAX(total_amount - advance_paid, 0) ELSE 0 END), 0) AS outstandingBalance
           FROM orders`
        )
        .get(today) as Omit<DashboardStats, 'totalCustomers'>;

      const custRow = db.prepare(`SELECT COUNT(*) AS cnt FROM customers`).get() as { cnt: number };

      return {
        totalOrders: row.totalOrders ?? 0,
        pendingCount: row.pendingCount ?? 0,
        stitchingCount: row.stitchingCount ?? 0,
        readyCount: row.readyCount ?? 0,
        deliveredCount: row.deliveredCount ?? 0,
        dueTodayCount: row.dueTodayCount ?? 0,
        totalCustomers: custRow.cnt ?? 0,
        outstandingBalance: row.outstandingBalance ?? 0,
      };
    },

    getNextSlipNo(): string {
      const rows = db.prepare(`SELECT slip_no FROM orders`).all() as Array<{ slip_no: string }>;
      let maxNum = 3097;
      for (const r of rows) {
        const parsed = parseInt(r.slip_no.replace(/\D/g, ''), 10);
        if (!Number.isNaN(parsed) && parsed > maxNum) {
          maxNum = parsed;
        }
      }
      return String(maxNum + 1);
    },

    searchSlips(rawQuery: string, limit = 50): SearchResult[] {
      const q = rawQuery.trim();
      if (!q) {
        return this.listOrders({ limit });
      }

      // Build FTS5 prefix expression using unicode61 tokens
      const tokens = q
        .replace(/['"*()^:]/g, ' ')
        .split(/[\s\-_/]+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0);

      let ftsRows: SearchResult[] = [];
      if (tokens.length > 0) {
        const matchExpr = tokens.map((t) => `"${t}"*`).join(' AND ');
        try {
          ftsRows = db
            .prepare(
              `SELECT
                o.customer_id,
                o.id AS order_id,
                o.slip_no,
                c.full_name,
                c.phone,
                o.status,
                o.order_date,
                o.return_date,
                o.total_amount,
                o.advance_paid,
                o.stitching_details
               FROM slip_search
               JOIN orders o ON o.id = slip_search.order_id
               JOIN customers c ON c.id = slip_search.customer_id
               WHERE slip_search MATCH ?
               ORDER BY bm25(slip_search, 4.0, 2.0, 3.0), o.id DESC
               LIMIT ?`
            )
            .all(matchExpr, limit) as SearchResult[];
        } catch {
          ftsRows = [];
        }
      }

      // Substring fallback (handles trailing-4-digits phone search like "8890" or partial Urdu/English infix)
      if (ftsRows.length < limit) {
        const likePattern = `%${q}%`;
        const digitsOnly = q.replace(/\D/g, '');
        const digitPattern = digitsOnly.length >= 3 ? `%${digitsOnly}%` : likePattern;
        const seen = new Set(ftsRows.map((r) => r.order_id));

        const fallbackRows = db
          .prepare(
            `SELECT
              o.customer_id,
              o.id AS order_id,
              o.slip_no,
              c.full_name,
              c.phone,
              o.status,
              o.order_date,
              o.return_date,
              o.total_amount,
              o.advance_paid,
              o.stitching_details
             FROM orders o
             JOIN customers c ON c.id = o.customer_id
             WHERE o.slip_no LIKE ?
                OR c.full_name LIKE ?
                OR c.phone LIKE ?
                OR REPLACE(REPLACE(c.phone, '-', ''), ' ', '') LIKE ?
             ORDER BY o.id DESC
             LIMIT ?`
          )
          .all(likePattern, likePattern, likePattern, digitPattern, limit) as SearchResult[];

        for (const r of fallbackRows) {
          if (!seen.has(r.order_id)) {
            seen.add(r.order_id);
            ftsRows.push(r);
            if (ftsRows.length >= limit) break;
          }
        }
      }

      return ftsRows;
    },

    listOrders(filter?: { status?: string; dueToday?: boolean; limit?: number }): SearchResult[] {
      const limit = filter?.limit ?? 100;
      const conditions: string[] = [];
      const params: Array<string | number> = [];

      if (filter?.status && filter.status !== 'All') {
        conditions.push(`o.status = ?`);
        params.push(filter.status);
      }

      if (filter?.dueToday) {
        conditions.push(`o.return_date = ? AND o.status != 'Delivered'`);
        params.push(todayISO());
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      params.push(limit);

      return db
        .prepare(
          `SELECT
            o.customer_id,
            o.id AS order_id,
            o.slip_no,
            c.full_name,
            c.phone,
            o.status,
            o.order_date,
            o.return_date,
            o.total_amount,
            o.advance_paid,
            o.stitching_details
           FROM orders o
           JOIN customers c ON c.id = o.customer_id
           ${whereSql}
           ORDER BY o.id DESC
           LIMIT ?`
        )
        .all(...params) as SearchResult[];
    },

    getSlip(orderId: number): SlipRecord | null {
      return getSlip(orderId);
    },

    getSlipBySlipNo(slipNo: string): SlipRecord | null {
      const row = db.prepare(`SELECT id FROM orders WHERE slip_no = ?`).get(slipNo.trim()) as
        | { id: number }
        | undefined;
      return row ? getSlip(row.id) : null;
    },

    createSlip(input: CreateSlipInput): SlipRecord {
      const slipNo = input.slip_no.trim() || this.getNextSlipNo();
      const existingSlip = db.prepare(`SELECT id FROM orders WHERE slip_no = ?`).get(slipNo) as
        | { id: number }
        | undefined;
      if (existingSlip) {
        throw new Error(`Slip #${slipNo} already exists. Please use a unique slip number.`);
      }

      const fullName = input.customer.full_name.trim();
      const phone = input.customer.phone.trim();
      const address = (input.customer.address ?? '').trim();

      if (!fullName || !phone) {
        throw new Error('Customer name and phone number are required.');
      }

      const tx = db.transaction(() => {
        let customerId = input.customer_id;

        if (customerId) {
          db.prepare(`UPDATE customers SET full_name = ?, phone = ?, address = ? WHERE id = ?`).run(
            fullName,
            phone,
            address,
            customerId
          );
          syncFtsForCustomer(customerId);
        } else {
          const custRes = db
            .prepare(`INSERT INTO customers (full_name, phone, address) VALUES (?, ?, ?)`)
            .run(fullName, phone, address);
          customerId = Number(custRes.lastInsertRowid);
        }

        const orderRes = db
          .prepare(
            `INSERT INTO orders (
              slip_no, customer_id, order_date, return_date, stitching_details,
              total_amount, advance_paid, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            slipNo,
            customerId,
            input.order.order_date || todayISO(),
            input.order.return_date ?? '',
            input.order.stitching_details ?? '',
            Number(input.order.total_amount) || 0,
            Number(input.order.advance_paid) || 0,
            input.order.status ?? 'Pending'
          );
        const orderId = Number(orderRes.lastInsertRowid);

        const m = input.measurements;
        db.prepare(
          `INSERT INTO measurements (
            order_id, customer_id, lambai, bazu, teera, gala, chhati, kamar,
            half_chhati, half_kamar, ghera, moda, shalwar, paincha
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          orderId,
          customerId,
          m.lambai ?? '',
          m.bazu ?? '',
          m.teera ?? '',
          m.gala ?? '',
          m.chhati ?? '',
          m.kamar ?? '',
          m.half_chhati ?? '',
          m.half_kamar ?? '',
          m.ghera ?? '',
          m.moda ?? '',
          m.shalwar ?? '',
          m.paincha ?? ''
        );

        syncFtsForOrder(orderId);
        return orderId;
      });

      const createdOrderId = tx();
      const record = getSlip(createdOrderId);
      if (!record) {
        throw new Error('Failed to load created slip.');
      }
      return record;
    },

    updateSlip(input: UpdateSlipInput): SlipRecord {
      const slipNo = input.slip_no.trim();
      if (!slipNo) {
        throw new Error('Slip number cannot be empty.');
      }
      const duplicate = db
        .prepare(`SELECT id FROM orders WHERE slip_no = ? AND id != ?`)
        .get(slipNo, input.order_id) as { id: number } | undefined;
      if (duplicate) {
        throw new Error(`Slip #${slipNo} is already assigned to another order.`);
      }

      const tx = db.transaction(() => {
        db.prepare(`UPDATE customers SET full_name = ?, phone = ?, address = ? WHERE id = ?`).run(
          input.customer.full_name.trim(),
          input.customer.phone.trim(),
          (input.customer.address ?? '').trim(),
          input.customer.id
        );

        db.prepare(
          `UPDATE orders
           SET slip_no = ?, order_date = ?, return_date = ?, stitching_details = ?,
               total_amount = ?, advance_paid = ?, status = ?
           WHERE id = ?`
        ).run(
          slipNo,
          input.order.order_date,
          input.order.return_date ?? '',
          input.order.stitching_details ?? '',
          Number(input.order.total_amount) || 0,
          Number(input.order.advance_paid) || 0,
          input.order.status,
          input.order_id
        );

        const m = input.measurements;
        db.prepare(
          `INSERT INTO measurements (
            order_id, customer_id, lambai, bazu, teera, gala, chhati, kamar,
            half_chhati, half_kamar, ghera, moda, shalwar, paincha, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(order_id) DO UPDATE SET
            lambai = excluded.lambai,
            bazu = excluded.bazu,
            teera = excluded.teera,
            gala = excluded.gala,
            chhati = excluded.chhati,
            kamar = excluded.kamar,
            half_chhati = excluded.half_chhati,
            half_kamar = excluded.half_kamar,
            ghera = excluded.ghera,
            moda = excluded.moda,
            shalwar = excluded.shalwar,
            paincha = excluded.paincha,
            updated_at = CURRENT_TIMESTAMP`
        ).run(
          input.order_id,
          input.customer.id,
          m.lambai ?? '',
          m.bazu ?? '',
          m.teera ?? '',
          m.gala ?? '',
          m.chhati ?? '',
          m.kamar ?? '',
          m.half_chhati ?? '',
          m.half_kamar ?? '',
          m.ghera ?? '',
          m.moda ?? '',
          m.shalwar ?? '',
          m.paincha ?? ''
        );

        syncFtsForCustomer(input.customer.id);
        syncFtsForOrder(input.order_id);
      });

      tx();
      const updated = getSlip(input.order_id);
      if (!updated) {
        throw new Error('Slip not found after update.');
      }
      return updated;
    },

    updateOrderStatus(orderId: number, status: OrderStatus): SlipRecord {
      db.prepare(`UPDATE orders SET status = ? WHERE id = ?`).run(status, orderId);
      const updated = getSlip(orderId);
      if (!updated) {
        throw new Error('Order not found.');
      }
      return updated;
    },

    deleteOrder(orderId: number): void {
      const tx = db.transaction(() => {
        deleteFtsByOrderStmt.run(orderId);
        db.prepare(`DELETE FROM orders WHERE id = ?`).run(orderId);
      });
      tx();
    },

    listCustomers(query = ''): Customer[] {
      const q = query.trim();
      const baseSql = `
        SELECT
          c.id,
          c.full_name,
          c.phone,
          c.address,
          c.created_at,
          COUNT(o.id) AS order_count,
          MAX(o.order_date) AS last_order_date,
          (SELECT o2.slip_no FROM orders o2 WHERE o2.customer_id = c.id ORDER BY o2.id DESC LIMIT 1) AS latest_slip_no,
          COALESCE(SUM(CASE WHEN o.status != 'Delivered' THEN MAX(o.total_amount - o.advance_paid, 0) ELSE 0 END), 0) AS outstanding_balance
        FROM customers c
        LEFT JOIN orders o ON o.customer_id = c.id
      `;

      if (!q) {
        return db
          .prepare(`${baseSql} GROUP BY c.id ORDER BY c.id DESC LIMIT 200`)
          .all() as Customer[];
      }

      const like = `%${q}%`;
      const digits = q.replace(/\D/g, '');
      const digitLike = digits.length >= 3 ? `%${digits}%` : like;
      return db
        .prepare(
          `${baseSql}
           WHERE c.full_name LIKE ? OR c.phone LIKE ? OR REPLACE(REPLACE(c.phone, '-', ''), ' ', '') LIKE ?
           GROUP BY c.id
           ORDER BY c.id DESC
           LIMIT 200`
        )
        .all(like, like, digitLike) as Customer[];
    },

    getCustomerHistory(customerId: number): CustomerHistory | null {
      const customer = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(customerId) as
        | Customer
        | undefined;
      if (!customer) return null;

      const orderRows = db
        .prepare(`SELECT id FROM orders WHERE customer_id = ? ORDER BY id DESC`)
        .all(customerId) as Array<{ id: number }>;

      const orders: SlipRecord[] = [];
      for (const row of orderRows) {
        const slip = getSlip(row.id);
        if (slip) orders.push(slip);
      }

      const latestMeasurements = orders.length > 0 ? orders[0].measurements : null;

      return {
        customer,
        orders,
        latestMeasurements,
      };
    },

    upsertCustomer(cust: { id?: number; full_name: string; phone: string; address?: string }): Customer {
      const fullName = cust.full_name.trim();
      const phone = cust.phone.trim();
      const address = (cust.address ?? '').trim();
      if (!fullName || !phone) {
        throw new Error('Name and phone are required.');
      }

      if (cust.id) {
        const tx = db.transaction(() => {
          db.prepare(`UPDATE customers SET full_name = ?, phone = ?, address = ? WHERE id = ?`).run(
            fullName,
            phone,
            address,
            cust.id
          );
          syncFtsForCustomer(cust.id!);
        });
        tx();
        return db.prepare(`SELECT * FROM customers WHERE id = ?`).get(cust.id) as Customer;
      } else {
        const res = db
          .prepare(`INSERT INTO customers (full_name, phone, address) VALUES (?, ?, ?)`)
          .run(fullName, phone, address);
        return db.prepare(`SELECT * FROM customers WHERE id = ?`).get(Number(res.lastInsertRowid)) as Customer;
      }
    },

    getSettings(): ShopSettings {
      const rows = db.prepare(`SELECT key, value FROM shop_settings`).all() as Array<{
        key: string;
        value: string;
      }>;
      const map: Record<string, string> = {};
      for (const r of rows) {
        map[r.key] = r.value;
      }
      return {
        shop_name_en: map.shop_name_en ?? DEFAULT_SETTINGS.shop_name_en,
        shop_name_ur: map.shop_name_ur ?? DEFAULT_SETTINGS.shop_name_ur,
        tagline_ur: map.tagline_ur ?? DEFAULT_SETTINGS.tagline_ur,
        address_ur: map.address_ur ?? DEFAULT_SETTINGS.address_ur,
        address_en: map.address_en ?? DEFAULT_SETTINGS.address_en,
        phone_primary: map.phone_primary ?? DEFAULT_SETTINGS.phone_primary,
        phone_secondary: map.phone_secondary ?? DEFAULT_SETTINGS.phone_secondary,
        proprietor_name: map.proprietor_name ?? DEFAULT_SETTINGS.proprietor_name,
        executive_name: map.executive_name ?? DEFAULT_SETTINGS.executive_name,
        footer_note_ur: map.footer_note_ur ?? DEFAULT_SETTINGS.footer_note_ur,
      };
    },

    updateSettings(settings: ShopSettings): ShopSettings {
      const stmt = db.prepare(
        `INSERT INTO shop_settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      );
      const tx = db.transaction(() => {
        for (const [key, value] of Object.entries(settings)) {
          stmt.run(key, String(value ?? ''));
        }
      });
      tx();
      return this.getSettings();
    },

    exportAllData() {
      const settings = this.getSettings();
      const customers = this.listCustomers('');
      const orderIds = db.prepare(`SELECT id FROM orders ORDER BY id DESC`).all() as Array<{ id: number }>;
      const slips: SlipRecord[] = [];
      for (const row of orderIds) {
        const slip = getSlip(row.id);
        if (slip) slips.push(slip);
      }
      return {
        exportedAt: new Date().toISOString(),
        settings,
        customers,
        slips,
      };
    },

    close(): void {
      db.close();
    },
  };
}
