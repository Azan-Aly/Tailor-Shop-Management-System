import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type {
  Customer,
  CustomerHistory,
  MeasurementFields,
  SearchPage,
  SearchResult,
  ShopSettings,
  SlipRecord,
  CreateSlipInput,
  UpdateSlipInput,
} from '../types/tailor.ts';

export interface TailorBackup {
  formatVersion: 1;
  exportedAt: string;
  settings: ShopSettings;
  customers: Customer[];
  slips: SlipRecord[];
}

export interface TailorDatabaseService {
  getNextSlipNo(): string;
  searchSlips(query: string, limit?: number, offset?: number): SearchPage<SearchResult>;
  listOrders(filter?: { limit?: number; offset?: number }): SearchPage<SearchResult>;
  getSlip(orderId: number): SlipRecord | null;
  getSlipBySlipNo(slipNo: string): SlipRecord | null;
  createSlip(input: CreateSlipInput): SlipRecord;
  updateSlip(input: UpdateSlipInput): SlipRecord;
  deleteOrder(orderId: number): void;
  deleteCustomer(customerId: number): void;
  listCustomers(query?: string, limit?: number, offset?: number): SearchPage<Customer>;
  findCustomersByPhone(phone: string): Customer[];
  getCustomerHistory(customerId: number, limit?: number, offset?: number): CustomerHistory | null;
  upsertCustomer(customer: { id?: number; full_name: string; phone: string; address?: string }): Customer;
  getSettings(): ShopSettings;
  updateSettings(settings: ShopSettings): ShopSettings;
  exportAllData(): TailorBackup;
  restoreAllData(backup: unknown): { customerCount: number; slipCount: number };
  backupToFile(destPath: string): Promise<void>;
  getMutationCount(): number;
  close(): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireRecord(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`Invalid backup: ${path} must be an object.`);
  return value;
}

function requireString(record: Record<string, unknown>, key: string, path: string): string {
  const value = record[key];
  if (typeof value !== 'string') {
    throw new Error(`Invalid backup: ${path}.${key} must be text.`);
  }
  return value;
}

function requireInteger(
  record: Record<string, unknown>,
  key: string,
  path: string,
  minimum = 1
): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum) {
    throw new Error(`Invalid backup: ${path}.${key} must be an integer of at least ${minimum}.`);
  }
  return value;
}

function requireFiniteNumber(record: Record<string, unknown>, key: string, path: string): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid backup: ${path}.${key} must be a number.`);
  }
  return value;
}

export function parseTailorBackup(value: unknown): TailorBackup {
  const root = requireRecord(value, 'root');
  if (root.formatVersion !== undefined && root.formatVersion !== 1) {
    throw new Error('This backup version is not supported.');
  }

  const rawSettings = requireRecord(root.settings, 'settings');
  const settings: ShopSettings = {
    shop_name_en: requireString(rawSettings, 'shop_name_en', 'settings'),
    shop_name_ur: requireString(rawSettings, 'shop_name_ur', 'settings'),
    tagline_ur: requireString(rawSettings, 'tagline_ur', 'settings'),
    address_ur: requireString(rawSettings, 'address_ur', 'settings'),
    address_en: requireString(rawSettings, 'address_en', 'settings'),
    phone_primary: requireString(rawSettings, 'phone_primary', 'settings'),
    phone_secondary: requireString(rawSettings, 'phone_secondary', 'settings'),
    proprietor_name: requireString(rawSettings, 'proprietor_name', 'settings'),
    executive_name: requireString(rawSettings, 'executive_name', 'settings'),
    footer_note_ur: requireString(rawSettings, 'footer_note_ur', 'settings'),
  };

  if (!Array.isArray(root.customers)) {
    throw new Error('Invalid backup: customers must be an array.');
  }
  const customers = root.customers.map((value, index): Customer => {
    const path = `customers[${index}]`;
    const customer = requireRecord(value, path);
    const fullName = requireString(customer, 'full_name', path);
    const phone = requireString(customer, 'phone', path);
    if (!fullName.trim() || !phone.trim()) {
      throw new Error(`Invalid backup: ${path} must include a name and phone number.`);
    }
    return {
      id: requireInteger(customer, 'id', path),
      full_name: fullName,
      phone,
      address: requireString(customer, 'address', path),
      created_at: requireString(customer, 'created_at', path),
    };
  });

  const customerIds = new Set<number>();
  for (const customer of customers) {
    if (customerIds.has(customer.id)) throw new Error('Invalid backup: duplicate customer ID.');
    customerIds.add(customer.id);
  }
  const customerById = new Map(customers.map((customer) => [customer.id, customer]));

  if (!Array.isArray(root.slips)) {
    throw new Error('Invalid backup: slips must be an array.');
  }
  const orderIds = new Set<number>();
  const slipNumbers = new Set<string>();
  const measurementIds = new Set<number>();
  const slips = root.slips.map((value, index): SlipRecord => {
    const path = `slips[${index}]`;
    const slip = requireRecord(value, path);
    const orderValue = requireRecord(slip.order, `${path}.order`);
    const order = {
      id: requireInteger(orderValue, 'id', `${path}.order`),
      slip_no: requireString(orderValue, 'slip_no', `${path}.order`),
      customer_id: requireInteger(orderValue, 'customer_id', `${path}.order`),
      order_date: requireString(orderValue, 'order_date', `${path}.order`),
      return_date: requireString(orderValue, 'return_date', `${path}.order`),
      stitching_details: requireString(orderValue, 'stitching_details', `${path}.order`),
      total_amount: requireFiniteNumber(orderValue, 'total_amount', `${path}.order`),
      advance_paid: requireFiniteNumber(orderValue, 'advance_paid', `${path}.order`),
      created_at: requireString(orderValue, 'created_at', `${path}.order`),
    };
    if (!order.slip_no.trim()) throw new Error(`Invalid backup: ${path} has an empty slip number.`);
    if (orderIds.has(order.id)) throw new Error('Invalid backup: duplicate slip ID.');
    if (slipNumbers.has(order.slip_no)) throw new Error('Invalid backup: duplicate slip number.');
    orderIds.add(order.id);
    slipNumbers.add(order.slip_no);

    const customerValue = requireRecord(slip.customer, `${path}.customer`);
    const customerId = requireInteger(customerValue, 'id', `${path}.customer`);
    if (customerId !== order.customer_id || !customerIds.has(customerId)) {
      throw new Error(`Invalid backup: ${path} references a missing or mismatched customer.`);
    }
    const customer = customerById.get(customerId);
    if (!customer) throw new Error(`Invalid backup: ${path} references a missing customer.`);

    const measurementValue = requireRecord(slip.measurements, `${path}.measurements`);
    const measurementId = requireInteger(measurementValue, 'id', `${path}.measurements`, 0);
    if (measurementId > 0) {
      if (measurementIds.has(measurementId)) {
        throw new Error('Invalid backup: duplicate measurement ID.');
      }
      measurementIds.add(measurementId);
    }
    const measurements: SlipRecord['measurements'] = {
      id: measurementId,
      order_id: requireInteger(measurementValue, 'order_id', `${path}.measurements`),
      customer_id: requireInteger(measurementValue, 'customer_id', `${path}.measurements`),
      lambai: requireString(measurementValue, 'lambai', `${path}.measurements`),
      bazu: requireString(measurementValue, 'bazu', `${path}.measurements`),
      teera: requireString(measurementValue, 'teera', `${path}.measurements`),
      gala: requireString(measurementValue, 'gala', `${path}.measurements`),
      chhati: requireString(measurementValue, 'chhati', `${path}.measurements`),
      kamar: requireString(measurementValue, 'kamar', `${path}.measurements`),
      half_chhati: requireString(measurementValue, 'half_chhati', `${path}.measurements`),
      half_kamar: requireString(measurementValue, 'half_kamar', `${path}.measurements`),
      ghera: requireString(measurementValue, 'ghera', `${path}.measurements`),
      moda: requireString(measurementValue, 'moda', `${path}.measurements`),
      shalwar: requireString(measurementValue, 'shalwar', `${path}.measurements`),
      paincha: requireString(measurementValue, 'paincha', `${path}.measurements`),
      updated_at: requireString(measurementValue, 'updated_at', `${path}.measurements`),
    };
    if (measurements.order_id !== order.id || measurements.customer_id !== customerId) {
      throw new Error(`Invalid backup: ${path} measurements reference a different slip or customer.`);
    }

    return { order, customer, measurements };
  });

  if (typeof root.exportedAt !== 'string') {
    throw new Error('Invalid backup: exportedAt must be text.');
  }

  return { formatVersion: 1, exportedAt: root.exportedAt, settings, customers, slips };
}

const DEFAULT_SETTINGS: ShopSettings = {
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

function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function tokenizeSearchTerms(query: string): string[] {
  return query
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function makeFtsExpression(query: string): string {
  return tokenizeSearchTerms(query)
    .map((token) => `"${token.replace(/"/g, '""')}"*`)
    .join(' AND ');
}

function escapeFtsPhrase(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function normalizePage(limit = 50, offset = 0): { limit: number; offset: number } {
  return {
    limit: Math.min(200, Math.max(1, Math.trunc(limit) || 50)),
    offset: Math.max(0, Math.trunc(offset) || 0),
  };
}

function assertValidCustomerName(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) {
    throw new Error('Customer name is required.');
  }
  if (!/\p{L}/u.test(trimmed) || !/^[\p{L}\p{M}\s.'/\-\u200C]+$/u.test(trimmed)) {
    throw new Error('Customer name must contain letters only (no numbers or symbols).');
  }
  return trimmed;
}

function assertValidElevenDigitPhone(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    throw new Error('Customer phone number is required.');
  }
  if (!/^[\d\s-]+$/.test(trimmed)) {
    throw new Error('Phone number must contain exactly 11 digits (e.g. 0300-1234567).');
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length !== 11) {
    throw new Error(`Phone number must be exactly 11 digits (received ${digits.length}).`);
  }
  return digits;
}

const REQUIRED_SCHEMA_COLUMNS: Record<string, string[]> = {
  customers: ['id', 'full_name', 'phone', 'address', 'created_at'],
  orders: [
    'id',
    'slip_no',
    'customer_id',
    'order_date',
    'return_date',
    'stitching_details',
    'total_amount',
    'advance_paid',
    'created_at',
  ],
  measurements: [
    'order_id',
    'customer_id',
    'lambai',
    'bazu',
    'teera',
    'gala',
    'chhati',
    'kamar',
    'half_chhati',
    'half_kamar',
    'ghera',
    'moda',
    'shalwar',
    'paincha',
  ],
  shop_settings: ['key', 'value'],
};

async function renameWithRetry(src: string, dest: string): Promise<void> {
  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      fs.renameSync(src, dest);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (attempt < maxAttempts && (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES')) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 60));
        continue;
      }
      throw error;
    }
  }
}

export function validateTailorDatabaseFile(filePath: string): {
  customerCount: number;
  slipCount: number;
} {
  let candidateDb: Database.Database;
  try {
    candidateDb = new Database(filePath, { readonly: true, fileMustExist: true });
  } catch {
    throw new Error('The selected file is not a valid Chief Tailors database backup.');
  }

  try {
    let integrity: unknown;
    try {
      integrity = candidateDb.pragma('integrity_check', { simple: true });
    } catch {
      throw new Error('The selected file is not a valid Chief Tailors database backup.');
    }
    if (integrity !== 'ok') {
      throw new Error('The selected database backup failed integrity verification.');
    }

    const existingTables = new Set(
      (
        candidateDb
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
          .all() as Array<{ name: string }>
      ).map((row) => row.name)
    );

    for (const [table, requiredCols] of Object.entries(REQUIRED_SCHEMA_COLUMNS)) {
      if (!existingTables.has(table)) {
        throw new Error(
          `The selected database is not a valid Chief Tailors backup (missing table "${table}").`
        );
      }
      const actualCols = new Set(
        (candidateDb.prepare(`PRAGMA table_info("${table}")`).all() as Array<{ name: string }>).map(
          (col) => col.name
        )
      );
      for (const col of requiredCols) {
        if (!actualCols.has(col)) {
          throw new Error(
            `The selected database is not a valid Chief Tailors backup (missing column "${table}.${col}").`
          );
        }
      }
    }

    const counts = candidateDb
      .prepare(
        'SELECT (SELECT COUNT(*) FROM customers) AS customers, (SELECT COUNT(*) FROM orders) AS slips'
      )
      .get() as { customers: number; slips: number };
    return { customerCount: counts.customers, slipCount: counts.slips };
  } finally {
    candidateDb.close();
  }
}

export async function restoreDatabaseFileAtomically(
  sourcePath: string,
  targetDbPath: string
): Promise<{ customerCount: number; slipCount: number }> {
  if (path.resolve(sourcePath).toLowerCase() === path.resolve(targetDbPath).toLowerCase()) {
    throw new Error('Cannot restore the active live database file onto itself.');
  }

  const counts = validateTailorDatabaseFile(sourcePath);

  fs.mkdirSync(path.dirname(targetDbPath), { recursive: true });
  const suffix = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  const stagedPath = `${targetDbPath}.restore.${suffix}.tmp`;
  const rollbackPath = `${targetDbPath}.rollback.${suffix}.bak`;

  const sourceDb = new Database(sourcePath, { readonly: true, fileMustExist: true });
  try {
    await sourceDb.backup(stagedPath);
  } catch (error) {
    try {
      if (fs.existsSync(stagedPath)) fs.unlinkSync(stagedPath);
    } catch {
      // Best-effort cleanup
    }
    throw error;
  } finally {
    sourceDb.close();
  }

  try {
    validateTailorDatabaseFile(stagedPath);
  } catch (error) {
    try {
      if (fs.existsSync(stagedPath)) fs.unlinkSync(stagedPath);
    } catch {
      // Best-effort cleanup
    }
    throw error;
  }

  let movedOriginal = false;
  try {
    if (fs.existsSync(targetDbPath)) {
      await renameWithRetry(targetDbPath, rollbackPath);
      movedOriginal = true;
    }
    for (const walSuffix of ['-wal', '-shm']) {
      if (fs.existsSync(`${targetDbPath}${walSuffix}`)) {
        fs.unlinkSync(`${targetDbPath}${walSuffix}`);
      }
    }
    await renameWithRetry(stagedPath, targetDbPath);
  } catch (error) {
    try {
      if (fs.existsSync(stagedPath)) fs.unlinkSync(stagedPath);
    } catch {
      // Best-effort cleanup
    }
    if (movedOriginal && fs.existsSync(rollbackPath) && !fs.existsSync(targetDbPath)) {
      try {
        await renameWithRetry(rollbackPath, targetDbPath);
      } catch {
        // Leave rollback file intact for manual recovery
      }
    }
    throw error;
  }

  if (movedOriginal && fs.existsSync(rollbackPath)) {
    try {
      fs.unlinkSync(rollbackPath);
    } catch {
      // Best-effort cleanup
    }
  }

  return counts;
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
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);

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
        stitching_details,
        tokenize = 'unicode61'
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS slip_no_search USING fts5(
        customer_id UNINDEXED,
        order_id UNINDEXED,
        slip_no,
        tokenize = 'trigram'
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS customer_search USING fts5(
        customer_id UNINDEXED,
        full_name,
        address,
        tokenize = 'unicode61'
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS phone_search USING fts5(
        customer_id UNINDEXED,
        phone_digits,
        tokenize = 'trigram'
    );

    CREATE TABLE IF NOT EXISTS shop_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );
  `);

  const slipSearchColumns = db
    .prepare(`PRAGMA table_info(slip_search)`)
    .all() as Array<{ name: string }>;
  if (
    !slipSearchColumns.some((column) => column.name === 'stitching_details') ||
    slipSearchColumns.some((column) => column.name === 'full_name' || column.name === 'phone')
  ) {
    db.exec(`
      DROP TABLE slip_search;
      CREATE VIRTUAL TABLE slip_search USING fts5(
        customer_id UNINDEXED,
        order_id UNINDEXED,
        slip_no,
        stitching_details,
        tokenize = 'unicode61'
      );
    `);
  }

  db.function('digits_only', (value: string) => value.replace(/\D/g, ''));

  const customerColumns = db
    .prepare(`PRAGMA table_info(customers)`)
    .all() as Array<{ name: string }>;
  if (!customerColumns.some((column) => column.name === 'phone_digits')) {
    db.exec(`ALTER TABLE customers ADD COLUMN phone_digits TEXT DEFAULT ''`);
    db.exec(`UPDATE customers SET phone_digits = digits_only(phone)`);
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_customers_phone_digits ON customers(phone_digits);
    CREATE INDEX IF NOT EXISTS idx_orders_customer_id_desc ON orders(customer_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_numeric_slip_no
      ON orders(CAST(slip_no AS INTEGER))
      WHERE slip_no GLOB '[0-9]*' AND slip_no NOT GLOB '*[^0-9]*';
  `);

  const upsertFtsStmt = db.prepare(`
    INSERT INTO slip_search (rowid, customer_id, order_id, slip_no, stitching_details)
    VALUES (?, ?, ?, ?, ?)
  `);
  const upsertSlipNoFtsStmt = db.prepare(`
    INSERT INTO slip_no_search (rowid, customer_id, order_id, slip_no)
    VALUES (?, ?, ?, ?)
  `);
  const deleteFtsByOrderStmt = db.prepare(`DELETE FROM slip_search WHERE rowid = ?`);
  const deleteSlipNoFtsByOrderStmt = db.prepare(`DELETE FROM slip_no_search WHERE rowid = ?`);
  const deleteCustomerSearchStmt = db.prepare(`DELETE FROM customer_search WHERE rowid = ?`);
  const deletePhoneSearchStmt = db.prepare(`DELETE FROM phone_search WHERE rowid = ?`);
  const upsertCustomerSearchStmt = db.prepare(`
    INSERT INTO customer_search (rowid, customer_id, full_name, address)
    VALUES (?, ?, ?, ?)
  `);
  const upsertPhoneSearchStmt = db.prepare(`
    INSERT INTO phone_search (rowid, customer_id, phone_digits)
    VALUES (?, ?, ?)
  `);

  function syncCustomerSearch(customerId: number): void {
    const customer = db
      .prepare(`SELECT id, full_name, address, phone FROM customers WHERE id = ?`)
      .get(customerId) as
      | { id: number; full_name: string; address: string; phone: string }
      | undefined;

    deleteCustomerSearchStmt.run(customerId);
    deletePhoneSearchStmt.run(customerId);
    if (customer) {
      upsertCustomerSearchStmt.run(
        customer.id,
        customer.id,
        customer.full_name,
        customer.address ?? ''
      );
      upsertPhoneSearchStmt.run(customer.id, customer.id, customer.phone.replace(/\D/g, ''));
    }
  }

  function syncFtsForOrder(orderId: number): void {
    const row = db
      .prepare(
        `SELECT id AS order_id, customer_id, slip_no, stitching_details
         FROM orders
         WHERE id = ?`
      )
      .get(orderId) as
      | { order_id: number; customer_id: number; slip_no: string; stitching_details: string }
      | undefined;

    deleteFtsByOrderStmt.run(orderId);
    deleteSlipNoFtsByOrderStmt.run(orderId);
    if (row) {
      upsertFtsStmt.run(
        row.order_id,
        row.customer_id,
        row.order_id,
        row.slip_no,
        row.stitching_details ?? ''
      );
      upsertSlipNoFtsStmt.run(row.order_id, row.customer_id, row.order_id, row.slip_no);
    }
  }

  function syncFtsForCustomer(customerId: number): void {
    syncCustomerSearch(customerId);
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
    // Migrate legacy CHEEF TAILORS spelling in existing databases
    const currentShopName = db
      .prepare(`SELECT value FROM shop_settings WHERE key = 'shop_name_en'`)
      .get() as { value: string } | undefined;
    if (currentShopName?.value?.trim().toUpperCase() === 'CHEEF TAILORS') {
      db.prepare(`UPDATE shop_settings SET value = 'CHIEF TAILORS' WHERE key = 'shop_name_en'`).run();
    }
  }

  ensureSettings();

  const FTS_ROWID_SCHEMA_VERSION = 3;
  const userVersion = Number(db.pragma('user_version', { simple: true }) ?? 0);
  const orderCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM orders`).get() as { cnt: number }).cnt;
  const ftsCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM slip_search`).get() as { cnt: number }).cnt;
  const slipNoFtsCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM slip_no_search`).get() as { cnt: number }).cnt;
  const customerCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM customers`).get() as { cnt: number }).cnt;
  const customerFtsCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM customer_search`).get() as { cnt: number }).cnt;
  const phoneFtsCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM phone_search`).get() as { cnt: number }).cnt;
  if (
    userVersion < FTS_ROWID_SCHEMA_VERSION ||
    orderCount !== ftsCount ||
    orderCount !== slipNoFtsCount ||
    customerCount !== customerFtsCount ||
    customerCount !== phoneFtsCount
  ) {
    const rebuildTx = db.transaction(() => {
      db.prepare(`DELETE FROM slip_search`).run();
      db.prepare(`
        INSERT INTO slip_search (rowid, customer_id, order_id, slip_no, stitching_details)
        SELECT id, customer_id, id, slip_no, COALESCE(stitching_details, '')
        FROM orders
      `).run();
      db.prepare(`DELETE FROM slip_no_search`).run();
      db.prepare(`
        INSERT INTO slip_no_search (rowid, customer_id, order_id, slip_no)
        SELECT id, customer_id, id, slip_no
        FROM orders
      `).run();
      db.prepare(`DELETE FROM customer_search`).run();
      db.prepare(`
        INSERT INTO customer_search (rowid, customer_id, full_name, address)
        SELECT id, id, full_name, COALESCE(address, '')
        FROM customers
      `).run();
      db.prepare(`DELETE FROM phone_search`).run();
      db.prepare(`
        INSERT INTO phone_search (rowid, customer_id, phone_digits)
        SELECT id, id, digits_only(phone)
        FROM customers
      `).run();
    });
    rebuildTx();
    if (userVersion < FTS_ROWID_SCHEMA_VERSION) {
      db.pragma(`user_version = ${FTS_ROWID_SCHEMA_VERSION}`);
    }
  }

  let mutationCount = 0;
  let backupQueue: Promise<void> = Promise.resolve();

  function markMutated(): void {
    mutationCount += 1;
  }

  function getSlip(orderId: number): SlipRecord | null {
    const order = db
      .prepare(
        `SELECT id, slip_no, customer_id, order_date, return_date, stitching_details,
                total_amount, advance_paid, created_at
         FROM orders
         WHERE id = ?`
      )
      .get(orderId) as SlipRecord['order'] | undefined;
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
    getNextSlipNo(): string {
      const row = db
        .prepare(
          `SELECT MAX(CAST(slip_no AS INTEGER)) AS max_num
           FROM orders
           WHERE slip_no GLOB '[0-9]*' AND slip_no NOT GLOB '*[^0-9]*'`
        )
        .get() as { max_num: number | null };
      return String(Math.max(3097, row.max_num ?? 0) + 1);
    },

    searchSlips(rawQuery: string, requestedLimit = 50, requestedOffset = 0): SearchPage<SearchResult> {
      const { limit, offset } = normalizePage(requestedLimit, requestedOffset);
      const q = rawQuery.trim();
      if (!q) {
        return this.listOrders({ limit, offset });
      }

      const tokens = tokenizeSearchTerms(q);
      const matchExpression = makeFtsExpression(q);
      const digits = q.replace(/\D/g, '');
      const slipToken = q.replace(/^#+/, '').trim();
      const isSingleSlipLikeToken = slipToken.length >= 1 && !/\s/.test(slipToken) && /\d/.test(slipToken);

      function buildSingleTermOrderUnion(term: string): { sql: string; params: Array<string | number> } {
        const termFts = `"${term.replace(/"/g, '""')}"*`;
        const termDigits = term.replace(/\D/g, '');
        const parts: string[] = [
          `SELECT order_id FROM slip_search WHERE slip_search MATCH ?`,
          `SELECT o.id AS order_id
           FROM orders o
           JOIN customer_search cs ON cs.customer_id = o.customer_id
           WHERE customer_search MATCH ?`,
        ];
        const termParams: Array<string | number> = [termFts, termFts];
        if (term.length >= 3 && /\d/.test(term)) {
          parts.push(`SELECT order_id FROM slip_no_search WHERE slip_no_search MATCH ?`);
          termParams.push(escapeFtsPhrase(term));
        }
        if (termDigits.length >= 3) {
          parts.push(
            `SELECT o.id AS order_id
             FROM orders o
             JOIN phone_search ps ON ps.customer_id = o.customer_id
             WHERE phone_search MATCH ?`
          );
          termParams.push(termDigits);
        }
        return { sql: parts.join(' UNION '), params: termParams };
      }

      function executeMatchedOrderQuery(
        matchedSql: string,
        matchedParams: Array<string | number>
      ): SearchPage<SearchResult> {
        const matchedCte = `WITH matched AS (${matchedSql})`;
        const rows = db
          .prepare(
            `${matchedCte}
             SELECT
              COUNT(*) OVER() AS total_count,
              o.customer_id,
              o.id AS order_id,
              o.slip_no,
              c.full_name,
              c.phone,
              c.address,
              o.order_date,
              o.return_date,
              o.stitching_details
             FROM matched m
             JOIN orders o ON o.id = m.order_id
             JOIN customers c ON c.id = o.customer_id
             ORDER BY (CASE WHEN o.slip_no = ? THEN 0 ELSE 1 END), o.id DESC
             LIMIT ? OFFSET ?`
          )
          .all(...matchedParams, slipToken, limit + 1, offset) as Array<
          SearchResult & { total_count: number }
        >;

        let totalCount = rows[0]?.total_count ?? 0;
        if (rows.length === 0 && offset > 0) {
          const totalRow = db
            .prepare(`${matchedCte} SELECT COUNT(*) AS cnt FROM matched`)
            .get(...matchedParams) as { cnt: number };
          totalCount = totalRow.cnt;
        }

        const hasMore = rows.length > limit;
        if (hasMore) rows.pop();
        const items: SearchResult[] = rows.map(({ total_count: _ignored, ...rest }) => rest);
        return { items, hasMore, totalCount };
      }

      const unionParts: string[] = [];
      const params: Array<string | number> = [];

      if (matchExpression) {
        unionParts.push(`SELECT order_id FROM slip_search WHERE slip_search MATCH ?`);
        params.push(matchExpression);
        unionParts.push(
          `SELECT o.id AS order_id
           FROM orders o
           JOIN customer_search cs ON cs.customer_id = o.customer_id
           WHERE customer_search MATCH ?`
        );
        params.push(matchExpression);
      }

      if (isSingleSlipLikeToken) {
        if (slipToken.length >= 3) {
          unionParts.push(`SELECT order_id FROM slip_no_search WHERE slip_no_search MATCH ?`);
          params.push(escapeFtsPhrase(slipToken));
        } else {
          unionParts.push(`SELECT id AS order_id FROM orders WHERE slip_no = ?`);
          params.push(slipToken);
        }
      }

      if (digits.length >= 3 && !/[\p{L}]/u.test(q)) {
        unionParts.push(
          `SELECT o.id AS order_id
           FROM orders o
           JOIN phone_search ps ON ps.customer_id = o.customer_id
           WHERE phone_search MATCH ?`
        );
        params.push(digits);
      } else if (digits.length > 0 && !/[\p{L}]/u.test(q)) {
        unionParts.push(
          `SELECT o.id AS order_id
           FROM orders o
           JOIN customers c ON c.id = o.customer_id
           WHERE c.phone_digits LIKE ?`
        );
        params.push(`${digits}%`);
      }

      if (unionParts.length === 0) {
        return { items: [], hasMore: false, totalCount: 0 };
      }

      const primaryResult = executeMatchedOrderQuery(unionParts.join(' UNION '), params);
      if (primaryResult.totalCount > 0 || tokens.length < 2) {
        return primaryResult;
      }

      // Cross-field fallback for multi-term queries such as "Ali 3098" or "Akram 8890"
      const cappedTokens = tokens.slice(0, 4);
      const intersectParts: string[] = [];
      const intersectParams: Array<string | number> = [];
      for (const token of cappedTokens) {
        const sub = buildSingleTermOrderUnion(token);
        intersectParts.push(`SELECT order_id FROM (${sub.sql})`);
        intersectParams.push(...sub.params);
      }
      return executeMatchedOrderQuery(intersectParts.join(' INTERSECT '), intersectParams);
    },

    listOrders(filter?: { limit?: number; offset?: number }): SearchPage<SearchResult> {
      const { limit, offset } = normalizePage(filter?.limit, filter?.offset);
      const totalRow = db.prepare(`SELECT COUNT(*) AS cnt FROM orders`).get() as { cnt: number };
      const rows = db
        .prepare(
          `SELECT
            o.customer_id,
            o.id AS order_id,
            o.slip_no,
            c.full_name,
            c.phone,
            c.address,
            o.order_date,
            o.return_date,
            o.stitching_details
           FROM orders o
           JOIN customers c ON c.id = o.customer_id
           ORDER BY o.id DESC
           LIMIT ? OFFSET ?`
        )
        .all(limit + 1, offset) as SearchResult[];
      const hasMore = rows.length > limit;
      if (hasMore) rows.pop();
      return { items: rows, hasMore, totalCount: totalRow.cnt };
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

      const fullName = assertValidCustomerName(input.customer.full_name);
      const phone = input.customer.phone.trim();
      const hasAddress = input.customer.address !== undefined;
      const address = (input.customer.address ?? '').trim();

      if (!phone) {
        throw new Error('Customer name and phone number are required.');
      }
      const phoneDigits = assertValidElevenDigitPhone(phone);

      const tx = db.transaction(() => {
        let customerId = input.customer_id;

        if (customerId) {
          if (hasAddress) {
            db.prepare(
              `UPDATE customers SET full_name = ?, phone = ?, phone_digits = ?, address = ? WHERE id = ?`
            ).run(fullName, phone, phoneDigits, address, customerId);
          } else {
            db.prepare(
              `UPDATE customers SET full_name = ?, phone = ?, phone_digits = ? WHERE id = ?`
            ).run(fullName, phone, phoneDigits, customerId);
          }
          syncFtsForCustomer(customerId);
        } else {
          const custRes = db
            .prepare(
              `INSERT INTO customers (full_name, phone, phone_digits, address) VALUES (?, ?, ?, ?)`
            )
            .run(fullName, phone, phoneDigits, address);
          customerId = Number(custRes.lastInsertRowid);
          syncCustomerSearch(customerId);
        }

        const orderRes = db
          .prepare(
            `INSERT INTO orders (
              slip_no, customer_id, order_date, return_date, stitching_details,
              total_amount, advance_paid
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            slipNo,
            customerId,
            input.order.order_date || todayISO(),
            input.order.return_date ?? '',
            input.order.stitching_details ?? '',
            Number(input.order.total_amount) || 0,
            Number(input.order.advance_paid) || 0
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
      markMutated();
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

      const fullName = assertValidCustomerName(input.customer.full_name);
      const phone = input.customer.phone.trim();
      if (!phone) {
        throw new Error('Customer name and phone number are required.');
      }
      const phoneDigits = assertValidElevenDigitPhone(phone);

      const hasAddress = input.customer.address !== undefined;
      const tx = db.transaction(() => {
        if (hasAddress) {
          db.prepare(
            `UPDATE customers SET full_name = ?, phone = ?, phone_digits = ?, address = ? WHERE id = ?`
          ).run(
            fullName,
            phone,
            phoneDigits,
            (input.customer.address ?? '').trim(),
            input.customer.id
          );
        } else {
          db.prepare(
            `UPDATE customers SET full_name = ?, phone = ?, phone_digits = ? WHERE id = ?`
          ).run(
            fullName,
            phone,
            phoneDigits,
            input.customer.id
          );
        }

        db.prepare(
          `UPDATE orders
           SET slip_no = ?, order_date = ?, return_date = ?, stitching_details = ?,
               total_amount = ?, advance_paid = ?
           WHERE id = ?`
        ).run(
          slipNo,
          input.order.order_date,
          input.order.return_date ?? '',
          input.order.stitching_details ?? '',
          Number(input.order.total_amount) || 0,
          Number(input.order.advance_paid) || 0,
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
      markMutated();
      const updated = getSlip(input.order_id);
      if (!updated) {
        throw new Error('Slip not found after update.');
      }
      return updated;
    },

    deleteOrder(orderId: number): void {
      const tx = db.transaction(() => {
        deleteFtsByOrderStmt.run(orderId);
        deleteSlipNoFtsByOrderStmt.run(orderId);
        db.prepare(`DELETE FROM orders WHERE id = ?`).run(orderId);
      });
      tx();
      markMutated();
    },

    deleteCustomer(customerId: number): void {
      const tx = db.transaction(() => {
        const orderRows = db
          .prepare(`SELECT id FROM orders WHERE customer_id = ?`)
          .all(customerId) as Array<{ id: number }>;
        for (const row of orderRows) {
          deleteFtsByOrderStmt.run(row.id);
          deleteSlipNoFtsByOrderStmt.run(row.id);
        }
        deleteCustomerSearchStmt.run(customerId);
        deletePhoneSearchStmt.run(customerId);
        db.prepare(`DELETE FROM customers WHERE id = ?`).run(customerId);
      });
      tx();
      markMutated();
    },

    listCustomers(query = '', requestedLimit = 50, requestedOffset = 0): SearchPage<Customer> {
      const { limit, offset } = normalizePage(requestedLimit, requestedOffset);
      const q = query.trim();
      const digits = q.replace(/\D/g, '');
      const slipToken = q.replace(/^#+/, '').trim();
      const matchExpression = makeFtsExpression(q);
      const isSingleSlipLikeToken = slipToken.length >= 1 && !/\s/.test(slipToken) && /\d/.test(slipToken);

      let totalCount = 0;
      let baseRows: Customer[] = [];

      if (!q) {
        const totalRow = db.prepare(`SELECT COUNT(*) AS cnt FROM customers`).get() as { cnt: number };
        totalCount = totalRow.cnt;
        baseRows = db
          .prepare(
            `SELECT id, full_name, phone, address, created_at
             FROM customers
             ORDER BY id DESC
             LIMIT ? OFFSET ?`
          )
          .all(limit + 1, offset) as Customer[];
      } else {
        const unionParts: string[] = [];
        const params: Array<string | number> = [];

        if (matchExpression) {
          unionParts.push(`SELECT customer_id FROM customer_search WHERE customer_search MATCH ?`);
          params.push(matchExpression);
          unionParts.push(`SELECT customer_id FROM slip_search WHERE slip_search MATCH ?`);
          params.push(matchExpression);
        }
        if (isSingleSlipLikeToken) {
          if (slipToken.length >= 3) {
            unionParts.push(`SELECT customer_id FROM slip_no_search WHERE slip_no_search MATCH ?`);
            params.push(escapeFtsPhrase(slipToken));
          } else {
            unionParts.push(`SELECT customer_id FROM orders WHERE slip_no = ?`);
            params.push(slipToken);
          }
        }
        if (digits.length >= 3 && !/[\p{L}]/u.test(q)) {
          unionParts.push(`SELECT customer_id FROM phone_search WHERE phone_search MATCH ?`);
          params.push(digits);
        } else if (digits.length > 0 && !/[\p{L}]/u.test(q)) {
          unionParts.push(`SELECT id AS customer_id FROM customers WHERE phone_digits LIKE ?`);
          params.push(`${digits}%`);
        }

        if (unionParts.length === 0) {
          return { items: [], hasMore: false, totalCount: 0 };
        }

        const matchedCte = `WITH matched AS (${unionParts.join(' UNION ')})`;
        const rowsWithTotal = db
          .prepare(
            `${matchedCte}
             SELECT
              COUNT(*) OVER() AS total_count,
              c.id, c.full_name, c.phone, c.address, c.created_at
             FROM matched m
             JOIN customers c ON c.id = m.customer_id
             ORDER BY c.id DESC
             LIMIT ? OFFSET ?`
          )
          .all(...params, limit + 1, offset) as Array<Customer & { total_count: number }>;

        totalCount = rowsWithTotal[0]?.total_count ?? 0;
        if (rowsWithTotal.length === 0 && offset > 0) {
          const totalRow = db
            .prepare(`${matchedCte} SELECT COUNT(*) AS cnt FROM matched`)
            .get(...params) as { cnt: number };
          totalCount = totalRow.cnt;
        }
        baseRows = rowsWithTotal.map(({ total_count: _ignored, ...rest }) => rest);
      }

      const hasMore = baseRows.length > limit;
      if (hasMore) baseRows.pop();

      if (baseRows.length === 0) {
        return { items: [], hasMore: false, totalCount };
      }

      const ids = baseRows.map((c) => c.id);
      const placeholders = ids.map(() => '?').join(', ');
      const statsRows = db
        .prepare(
          `SELECT
             o.customer_id,
             COUNT(*) AS order_count,
             MAX(o.order_date) AS last_order_date,
             (SELECT o2.slip_no FROM orders o2 WHERE o2.customer_id = o.customer_id ORDER BY o2.id DESC LIMIT 1) AS latest_slip_no
           FROM orders o
           WHERE o.customer_id IN (${placeholders})
           GROUP BY o.customer_id`
        )
        .all(...ids) as Array<{
        customer_id: number;
        order_count: number;
        last_order_date: string | null;
        latest_slip_no: string | null;
      }>;

      const statsMap = new Map(statsRows.map((s) => [s.customer_id, s]));
      const items = baseRows.map((c) => {
        const stats = statsMap.get(c.id);
        return {
          ...c,
          order_count: stats?.order_count ?? 0,
          last_order_date: stats?.last_order_date ?? null,
          latest_slip_no: stats?.latest_slip_no ?? null,
        };
      });

      return { items, hasMore, totalCount };
    },

    findCustomersByPhone(phone: string): Customer[] {
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 4) return [];
      return db
        .prepare(
          `SELECT id, full_name, phone, address, created_at
           FROM customers
           WHERE phone_digits = ?
           ORDER BY id DESC`
        )
        .all(digits) as Customer[];
    },

    getCustomerHistory(
      customerId: number,
      requestedLimit = 25,
      requestedOffset = 0
    ): CustomerHistory | null {
      const { limit, offset } = normalizePage(requestedLimit, requestedOffset);
      const customer = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(customerId) as
        | Customer
        | undefined;
      if (!customer) return null;

      const orderRows = db
        .prepare(`SELECT id FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT ? OFFSET ?`)
        .all(customerId, limit + 1, offset) as Array<{ id: number }>;
      const hasMore = orderRows.length > limit;
      if (hasMore) orderRows.pop();

      const orders: SlipRecord[] = [];
      for (const row of orderRows) {
        const slip = getSlip(row.id);
        if (slip) orders.push(slip);
      }

      const latestOrder = db
        .prepare(`SELECT id FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 1`)
        .get(customerId) as { id: number } | undefined;
      const latestMeasurements = latestOrder ? getSlip(latestOrder.id)?.measurements ?? null : null;

      return {
        customer,
        orders,
        hasMore,
        latestMeasurements,
      };
    },

    upsertCustomer(cust: { id?: number; full_name: string; phone: string; address?: string }): Customer {
      const fullName = assertValidCustomerName(cust.full_name);
      const phone = cust.phone.trim();
      const address = (cust.address ?? '').trim();
      if (!phone) {
        throw new Error('Name and phone are required.');
      }
      const phoneDigits = assertValidElevenDigitPhone(phone);

      if (cust.id) {
        const hasAddress = cust.address !== undefined;
        const tx = db.transaction(() => {
          if (hasAddress) {
            db.prepare(
              `UPDATE customers SET full_name = ?, phone = ?, phone_digits = ?, address = ? WHERE id = ?`
            ).run(fullName, phone, phoneDigits, address, cust.id);
          } else {
            db.prepare(
              `UPDATE customers SET full_name = ?, phone = ?, phone_digits = ? WHERE id = ?`
            ).run(fullName, phone, phoneDigits, cust.id);
          }
          syncFtsForCustomer(cust.id!);
        });
        tx();
        markMutated();
        return db.prepare(`SELECT * FROM customers WHERE id = ?`).get(cust.id) as Customer;
      } else {
        const res = db
          .prepare(
            `INSERT INTO customers (full_name, phone, phone_digits, address) VALUES (?, ?, ?, ?)`
          )
          .run(fullName, phone, phoneDigits, address);
        const customerId = Number(res.lastInsertRowid);
        syncCustomerSearch(customerId);
        markMutated();
        return db.prepare(`SELECT * FROM customers WHERE id = ?`).get(customerId) as Customer;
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
      markMutated();
      return this.getSettings();
    },

    restoreAllData(value: unknown): { customerCount: number; slipCount: number } {
      const backup = parseTailorBackup(value);
      const tx = db.transaction((data: TailorBackup) => {
        db.exec(`
          DELETE FROM slip_search;
          DELETE FROM slip_no_search;
          DELETE FROM customer_search;
          DELETE FROM phone_search;
          DELETE FROM measurements;
          DELETE FROM orders;
          DELETE FROM customers;
          DELETE FROM shop_settings;
        `);

        const insertCustomer = db.prepare(
          `INSERT INTO customers (id, full_name, phone, phone_digits, address, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        );
        for (const customer of data.customers) {
          insertCustomer.run(
            customer.id,
            customer.full_name,
            customer.phone,
            customer.phone.replace(/\D/g, ''),
            customer.address,
            customer.created_at
          );
        }

        const insertOrder = db.prepare(
          `INSERT INTO orders (
            id, slip_no, customer_id, order_date, return_date, stitching_details,
            total_amount, advance_paid, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        const insertMeasurements = db.prepare(
          `INSERT INTO measurements (
            id, order_id, customer_id, lambai, bazu, teera, gala, chhati, kamar,
            half_chhati, half_kamar, ghera, moda, shalwar, paincha, updated_at
          ) VALUES (NULLIF(?, 0), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        const insertSlipSearch = db.prepare(
          `INSERT INTO slip_search (rowid, customer_id, order_id, slip_no, stitching_details)
           VALUES (?, ?, ?, ?, ?)`
        );
        const insertSlipNoSearch = db.prepare(
          `INSERT INTO slip_no_search (rowid, customer_id, order_id, slip_no)
           VALUES (?, ?, ?, ?)`
        );
        for (const slip of data.slips) {
          const { order, measurements } = slip;
          insertOrder.run(
            order.id,
            order.slip_no,
            order.customer_id,
            order.order_date,
            order.return_date,
            order.stitching_details,
            order.total_amount,
            order.advance_paid,
            order.created_at
          );
          insertMeasurements.run(
            measurements.id,
            measurements.order_id,
            measurements.customer_id,
            measurements.lambai,
            measurements.bazu,
            measurements.teera,
            measurements.gala,
            measurements.chhati,
            measurements.kamar,
            measurements.half_chhati,
            measurements.half_kamar,
            measurements.ghera,
            measurements.moda,
            measurements.shalwar,
            measurements.paincha,
            measurements.updated_at
          );
          insertSlipSearch.run(
            order.id,
            order.customer_id,
            order.id,
            order.slip_no,
            order.stitching_details
          );
          insertSlipNoSearch.run(order.id, order.customer_id, order.id, order.slip_no);
        }

        const insertCustomerSearch = db.prepare(
          `INSERT INTO customer_search (rowid, customer_id, full_name, address) VALUES (?, ?, ?, ?)`
        );
        const insertPhoneSearch = db.prepare(
          `INSERT INTO phone_search (rowid, customer_id, phone_digits) VALUES (?, ?, ?)`
        );
        for (const customer of data.customers) {
          insertCustomerSearch.run(customer.id, customer.id, customer.full_name, customer.address);
          insertPhoneSearch.run(customer.id, customer.id, customer.phone.replace(/\D/g, ''));
        }

        const insertSetting = db.prepare(
          `INSERT INTO shop_settings (key, value) VALUES (?, ?)`
        );
        for (const [key, setting] of Object.entries(data.settings)) {
          insertSetting.run(key, setting);
        }
      });

      tx(backup);
      markMutated();
      return { customerCount: backup.customers.length, slipCount: backup.slips.length };
    },

    exportAllData() {
      const settings = this.getSettings();
      const customers = db
        .prepare(`SELECT id, full_name, phone, address, created_at FROM customers ORDER BY id DESC`)
        .all() as Customer[];
      const orders = db
        .prepare(
          `SELECT id, slip_no, customer_id, order_date, return_date, stitching_details,
                  total_amount, advance_paid, created_at
           FROM orders
           ORDER BY id DESC`
        )
        .all() as SlipRecord['order'][];
      const measurementRows = db
        .prepare(`SELECT * FROM measurements`)
        .all() as SlipRecord['measurements'][];

      const customerById = new Map<number, Customer>(customers.map((c) => [c.id, c]));
      const measurementByOrderId = new Map<number, SlipRecord['measurements']>(
        measurementRows.map((m) => [m.order_id, m])
      );

      const slips: SlipRecord[] = [];
      for (const order of orders) {
        const customer = customerById.get(order.customer_id);
        if (!customer) continue;
        slips.push({
          order,
          customer,
          measurements: measurementByOrderId.get(order.id) ?? {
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
        });
      }

      return {
        formatVersion: 1,
        exportedAt: new Date().toISOString(),
        settings,
        customers,
        slips,
      };
    },

    async backupToFile(destPath: string): Promise<void> {
      const task = backupQueue.then(async () => {
        const targetDir = path.dirname(destPath);
        fs.mkdirSync(targetDir, { recursive: true });
        const uniqueSuffix = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
        const tmpPath = `${destPath}.${uniqueSuffix}.tmp`;
        try {
          await db.backup(tmpPath);
          await renameWithRetry(tmpPath, destPath);
        } catch (error) {
          try {
            if (fs.existsSync(tmpPath)) {
              fs.unlinkSync(tmpPath);
            }
          } catch {
            // Best-effort cleanup of temp file
          }
          throw error;
        }
      });
      backupQueue = task.catch(() => undefined);
      return task;
    },

    getMutationCount(): number {
      return mutationCount;
    },

    close(): void {
      db.close();
    },
  };
}
