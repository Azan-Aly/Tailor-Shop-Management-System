import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { afterEach, test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createTailorDatabase,
  restoreDatabaseFileAtomically,
  validateTailorDatabaseFile,
  type TailorDatabaseService,
} from './database';
import { EMPTY_MEASUREMENTS } from '../types/tailor';

let database: TailorDatabaseService | undefined;

afterEach(() => {
  database?.close();
  database = undefined;
});

test('starts empty and searches paginated slips by name and phone substring', () => {
  database = createTailorDatabase(':memory:');
  assert.deepEqual(database.listOrders().items, []);
  assert.deepEqual(database.listCustomers().items, []);

  database.createSlip({
    slip_no: '7001',
    customer: {
      full_name: 'Tariq Mahmood',
      phone: '0300-4128890',
    },
    order: {
      order_date: '2026-01-10',
      total_amount: 3200,
      advance_paid: 1000,
    },
    measurements: EMPTY_MEASUREMENTS,
  });
  database.createSlip({
    slip_no: '7002',
    customer: {
      full_name: 'Usman Farooq',
      phone: '0333-4902215',
    },
    order: {
      order_date: '2026-01-11',
      total_amount: 3500,
      advance_paid: 0,
    },
    measurements: EMPTY_MEASUREMENTS,
  });

  assert.equal(database.searchSlips('mahmood').items[0]?.slip_no, '7001');
  assert.equal(database.searchSlips('8890').items[0]?.slip_no, '7001');
  assert.equal(database.searchSlips('03').totalCount, 2);
  assert.equal(database.searchSlips('001').items[0]?.slip_no, '7001');
  assert.equal(database.searchSlips('#7002').items[0]?.slip_no, '7002');
  assert.equal(database.listCustomers('7001').items[0]?.full_name, 'Tariq Mahmood');
  assert.equal(database.findCustomersByPhone('03004128890')[0]?.full_name, 'Tariq Mahmood');
  assert.deepEqual(database.listCustomers('---').items, []);
  assert.deepEqual(database.listOrders({ limit: 1, offset: 0 }), {
    items: [database.searchSlips('7002').items[0]],
    hasMore: true,
    totalCount: 2,
  });
  assert.equal(database.listOrders({ limit: 1, offset: 1 }).items[0]?.slip_no, '7001');

  const tariq = database.listCustomers('Tariq Mahmood').items[0];
  assert.ok(tariq);
  database.deleteCustomer(tariq.id);
  assert.equal(database.listCustomers('Tariq Mahmood').totalCount, 0);
  assert.equal(database.searchSlips('7001').totalCount, 0);
  assert.equal(database.findCustomersByPhone('03004128890').length, 0);
});

test('restores a full backup, replacing current data and rebuilding search indexes', () => {
  const db = createTailorDatabase(':memory:');
  database = db;
  const saved = db.createSlip({
    slip_no: '7201',
    customer: { full_name: 'Saved Customer', phone: '0300-1112233' },
    order: { order_date: '2026-02-01', total_amount: 2500, advance_paid: 500 },
    measurements: { ...EMPTY_MEASUREMENTS, lambai: '41' },
  });
  db.updateSettings({ ...db.getSettings(), shop_name_en: 'Saved Tailors' });
  const backup = db.exportAllData();

  db.createSlip({
    slip_no: '7202',
    customer: { full_name: 'Current Customer', phone: '0300-4445566' },
    order: { order_date: '2026-02-02', total_amount: 0, advance_paid: 0 },
    measurements: EMPTY_MEASUREMENTS,
  });
  db.updateSettings({ ...db.getSettings(), shop_name_en: 'Current Tailors' });

  assert.deepEqual(db.restoreAllData(backup), { customerCount: 1, slipCount: 1 });
  assert.equal(db.listOrders().totalCount, 1);
  assert.equal(db.listCustomers('Current Customer').totalCount, 0);
  assert.equal(db.searchSlips('Saved Customer').items[0]?.slip_no, '7201');
  assert.equal(db.getSlip(saved.order.id)?.measurements.lambai, '41');
  assert.equal(db.getSettings().shop_name_en, 'Saved Tailors');
});

test('rejects invalid backups without changing current register data', () => {
  const db = createTailorDatabase(':memory:');
  database = db;
  const existing = db.createSlip({
    slip_no: '7301',
    customer: { full_name: 'Keep Customer', phone: '0300-1112233' },
    order: { order_date: '2026-02-01', total_amount: 0, advance_paid: 0 },
    measurements: EMPTY_MEASUREMENTS,
  });
  const backup = db.exportAllData();
  const firstSlip = backup.slips[0];
  assert.ok(firstSlip);
  const invalidBackup = {
    ...backup,
    slips: [{ ...firstSlip, order: { ...firstSlip.order, customer_id: 9999 } }],
  };

  assert.throws(() => db.restoreAllData(invalidBackup), /missing or mismatched customer/);
  assert.equal(db.getSlip(existing.order.id)?.customer.full_name, 'Keep Customer');
  assert.equal(db.searchSlips('Keep Customer').totalCount, 1);
});

function alphaSuffix(num: number): string {
  return String(num)
    .split('')
    .map((digit) => String.fromCharCode(65 + Number(digit)))
    .join('');
}

test('searches and pages through more than one thousand customer records', () => {
  database = createTailorDatabase(':memory:');
  for (let index = 0; index < 1205; index += 1) {
    database.createSlip({
      slip_no: String(8000 + index),
      customer: {
        full_name: `Customer ${alphaSuffix(index)}`,
        phone: `0300-${String(index).padStart(7, '0')}`,
      },
      order: {
        order_date: '2026-01-10',
        total_amount: 0,
        advance_paid: 0,
      },
      measurements: EMPTY_MEASUREMENTS,
    });
  }

  const customerPage = database.listCustomers('', 50, 1000);
  assert.equal(customerPage.items.length, 50);
  assert.equal(customerPage.hasMore, true);
  assert.equal(database.listCustomers('Customer BCAE').items[0]?.full_name, 'Customer BCAE');
  assert.equal(database.searchSlips('1204').items[0]?.phone, '0300-0001204');
});

test('paginates customer histories without losing the latest measurements', () => {
  database = createTailorDatabase(':memory:');
  const first = database.createSlip({
    slip_no: '7101',
    customer: { full_name: 'Amin Khan', phone: '0300-1112233' },
    order: { order_date: '2026-01-10', total_amount: 0, advance_paid: 0 },
    measurements: { ...EMPTY_MEASUREMENTS, lambai: '40' },
  });
  database.createSlip({
    slip_no: '7102',
    customer_id: first.customer.id,
    customer: { full_name: 'Amin Khan', phone: '0300-1112233' },
    order: { order_date: '2026-01-11', total_amount: 0, advance_paid: 0 },
    measurements: { ...EMPTY_MEASUREMENTS, lambai: '41' },
  });

  const firstPage = database.getCustomerHistory(first.customer.id, 1, 0);
  const secondPage = database.getCustomerHistory(first.customer.id, 1, 1);

  assert.equal(firstPage?.orders[0]?.order.slip_no, '7102');
  assert.equal(firstPage?.hasMore, true);
  assert.equal(secondPage?.orders[0]?.order.slip_no, '7101');
  assert.equal(secondPage?.latestMeasurements?.lambai, '41');
});

test('rebuilds legacy search indexes without altering saved slips', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cheef-tailors-db-'));
  const dbPath = path.join(directory, 'legacy.db');
  const legacy = new Database(dbPath);
  legacy.exec(`
    CREATE TABLE customers (
      id INTEGER PRIMARY KEY,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE orders (
      id INTEGER PRIMARY KEY,
      slip_no TEXT UNIQUE NOT NULL,
      customer_id INTEGER NOT NULL,
      order_date TEXT NOT NULL,
      return_date TEXT DEFAULT '',
      stitching_details TEXT DEFAULT '',
      total_amount REAL DEFAULT 0,
      advance_paid REAL DEFAULT 0,
      status TEXT DEFAULT 'Pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE VIRTUAL TABLE slip_search USING fts5(
      customer_id UNINDEXED, order_id UNINDEXED, slip_no, full_name, phone,
      tokenize = 'unicode61'
    );
  `);
  legacy.prepare(`INSERT INTO customers (id, full_name, phone, address) VALUES (1, ?, ?, ?)`)
    .run('Legacy Customer', '0300-5558890', 'Old address');
  legacy.prepare(
    `INSERT INTO orders (id, slip_no, customer_id, order_date, stitching_details)
     VALUES (1, '6501', 1, '2025-12-01', 'Saved note')`
  ).run();
  legacy.prepare(
    `INSERT INTO slip_search (customer_id, order_id, slip_no, full_name, phone)
     VALUES (1, 1, '6501', 'Legacy Customer', '0300-5558890')`
  ).run();
  legacy.close();

  try {
    const migrated = createTailorDatabase(dbPath);
    try {
      const slip = migrated.getSlip(1);
      assert.equal(slip?.customer.full_name, 'Legacy Customer');
      assert.equal(slip && 'status' in slip.order, false);
      assert.equal(migrated.searchSlips('8890').items[0]?.slip_no, '6501');
      assert.equal(migrated.searchSlips('Saved note').items[0]?.slip_no, '6501');
    } finally {
      migrated.close();
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('handles 10,000 customers and 25,000 slips within strict latency budgets', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cheef-tailors-bench-'));
  const dbPath = path.join(directory, 'bench.db');

  try {
    const raw = new Database(dbPath);
    raw.exec(`
      CREATE TABLE customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        full_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        phone_digits TEXT DEFAULT '',
        address TEXT DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slip_no TEXT UNIQUE NOT NULL,
        customer_id INTEGER NOT NULL,
        order_date TEXT NOT NULL,
        return_date TEXT DEFAULT '',
        stitching_details TEXT DEFAULT '',
        total_amount REAL DEFAULT 0,
        advance_paid REAL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE measurements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL UNIQUE,
        customer_id INTEGER NOT NULL,
        lambai TEXT DEFAULT '', bazu TEXT DEFAULT '', teera TEXT DEFAULT '',
        gala TEXT DEFAULT '', chhati TEXT DEFAULT '', kamar TEXT DEFAULT '',
        half_chhati TEXT DEFAULT '', half_kamar TEXT DEFAULT '', ghera TEXT DEFAULT '',
        moda TEXT DEFAULT '', shalwar TEXT DEFAULT '', paincha TEXT DEFAULT '',
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const insertCust = raw.prepare(
      `INSERT INTO customers (full_name, phone, phone_digits, address) VALUES (?, ?, ?, ?)`
    );
    const insertOrder = raw.prepare(
      `INSERT INTO orders (slip_no, customer_id, order_date, return_date, stitching_details, total_amount, advance_paid)
       VALUES (?, ?, '2026-01-15', '2026-01-19', ?, 3200, 1000)`
    );
    const insertMeas = raw.prepare(
      `INSERT INTO measurements (order_id, customer_id, lambai, bazu, teera, gala, chhati, kamar, half_chhati, half_kamar, ghera, moda, shalwar, paincha)
       VALUES (?, ?, '41.5', '24.5', '18.5', '15.5', '42', '38', '21', '19', '23.5', '9.5', '40', '7.5')`
    );

    const seedTx = raw.transaction(() => {
      let slipCounter = 10000;
      for (let i = 0; i < 10000; i += 1) {
        const name = i < 200 ? 'Muhammad Akram' : `Customer ${i}`;
        const phone = `0300-${String(1000000 + i)}`;
        const phoneDigits = `0300${String(1000000 + i)}`;
        const address = `Sector ${i % 50}, Block ${i % 10}`;
        const custId = Number(insertCust.run(name, phone, phoneDigits, address).lastInsertRowid);

        const orderCount = i < 5000 ? 3 : 2;
        for (let j = 0; j < orderCount; j += 1) {
          slipCounter += 1;
          const note = j === 0 ? 'بین کالر، گول دامن' : 'سادہ کالر، سائیڈ پاکٹ';
          const orderId = Number(
            insertOrder.run(String(slipCounter), custId, note).lastInsertRowid
          );
          insertMeas.run(orderId, custId);
        }
      }
    });
    seedTx();
    raw.close();

    database = createTailorDatabase(dbPath);

    const t0 = performance.now();
    const sameNameCustomers = database.listCustomers('Muhammad Akram', 50, 0);
    const listCustomersMs = performance.now() - t0;
    assert.equal(sameNameCustomers.totalCount, 200);
    assert.equal(sameNameCustomers.items.length, 50);
    assert.equal(sameNameCustomers.hasMore, true);
    assert.ok(listCustomersMs < 100, `listCustomers took ${listCustomersMs.toFixed(1)}ms`);

    const t1 = performance.now();
    const sameNameSlips = database.searchSlips('Muhammad Akram', 50, 0);
    const searchNameMs = performance.now() - t1;
    assert.equal(sameNameSlips.totalCount, 600);
    assert.ok(sameNameSlips.items[0]?.address?.startsWith('Sector'));
    assert.ok(searchNameMs < 100, `searchSlips(name) took ${searchNameMs.toFixed(1)}ms`);

    const t2 = performance.now();
    const phoneMatch = database.searchSlips('1009999', 50, 0);
    const searchPhoneMs = performance.now() - t2;
    assert.equal(phoneMatch.totalCount, 2);
    assert.ok(searchPhoneMs < 100, `searchSlips(phone) took ${searchPhoneMs.toFixed(1)}ms`);

    const t3 = performance.now();
    const partialSlip = database.searchSlips('34999', 50, 0);
    const searchSlipMs = performance.now() - t3;
    assert.equal(partialSlip.items[0]?.slip_no, '34999');
    assert.ok(searchSlipMs < 100, `searchSlips(slip) took ${searchSlipMs.toFixed(1)}ms`);

    const t4 = performance.now();
    const exported = database.exportAllData();
    const exportMs = performance.now() - t4;
    assert.equal(exported.customers.length, 10000);
    assert.equal(exported.slips.length, 25000);
    assert.ok(exportMs < 1500, `exportAllData(25k) took ${exportMs.toFixed(1)}ms`);

    const t5 = performance.now();
    const created = database.createSlip({
      slip_no: '999001',
      customer: { full_name: 'Fast Write Check', phone: '0300-8887766', address: 'Saddar' },
      order: { order_date: '2026-12-18', total_amount: 3000, advance_paid: 500 },
      measurements: EMPTY_MEASUREMENTS,
    });
    const createMs = performance.now() - t5;
    assert.ok(createMs < 25, `createSlip(25k) took ${createMs.toFixed(1)}ms`);

    const t6 = performance.now();
    database.updateSlip({
      order_id: created.order.id,
      slip_no: '999001',
      customer: {
        id: created.customer.id,
        full_name: 'Fast Write Updated',
        phone: '0300-8887766',
        address: 'Saddar',
      },
      order: { order_date: '2026-12-18', total_amount: 3200, advance_paid: 1000 },
      measurements: EMPTY_MEASUREMENTS,
    });
    const updateMs = performance.now() - t6;
    assert.ok(updateMs < 25, `updateSlip(25k) took ${updateMs.toFixed(1)}ms`);
    assert.equal(database.searchSlips('Fast Write Updated').totalCount, 1);

    const t7 = performance.now();
    database.deleteCustomer(created.customer.id);
    const deleteMs = performance.now() - t7;
    assert.ok(deleteMs < 25, `deleteCustomer(25k) took ${deleteMs.toFixed(1)}ms`);
    assert.equal(database.searchSlips('Fast Write Updated').totalCount, 0);
  } finally {
    database?.close();
    database = undefined;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('serializes concurrent backupToFile calls and tracks mutations cleanly', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cheef-tailors-backup-lock-'));
  const dbPath = path.join(directory, 'live.db');
  const backupPath = path.join(directory, 'daily.db');

  try {
    const db = createTailorDatabase(dbPath);
    database = db;
    assert.equal(db.getMutationCount(), 0);

    const slip = db.createSlip({
      slip_no: '9001',
      customer: { full_name: 'Concurrent Test', phone: '0300-7778899' },
      order: { order_date: '2026-12-18', total_amount: 3000, advance_paid: 500 },
      measurements: { ...EMPTY_MEASUREMENTS, lambai: '42' },
    });
    assert.equal(db.getMutationCount(), 1);

    // Reads must not bump mutation count
    assert.equal(db.listOrders().totalCount, 1);
    assert.equal(db.getMutationCount(), 1);

    // Fire 8 concurrent backups to the exact same destination path
    await Promise.all(Array.from({ length: 8 }, () => db.backupToFile(backupPath)));

    const verify = new Database(backupPath, { readonly: true });
    try {
      assert.equal(verify.pragma('integrity_check', { simple: true }), 'ok');
      const saved = verify.prepare(`SELECT slip_no FROM orders WHERE id = ?`).get(slip.order.id) as
        | { slip_no: string }
        | undefined;
      assert.equal(saved?.slip_no, '9001');
    } finally {
      verify.close();
    }

    // No leftover .tmp files in directory
    const leftovers = fs.readdirSync(directory).filter((name) => name.endsWith('.tmp'));
    assert.deepEqual(leftovers, []);

    db.updateSettings({ ...db.getSettings(), shop_name_en: 'CHIEF TAILORS UPDATED' });
    assert.equal(db.getMutationCount(), 2);
  } finally {
    database?.close();
    database = undefined;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('validates SQLite backups strictly and restores atomically', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cheef-tailors-restore-db-'));
  const livePath = path.join(directory, 'live.db');
  const backupPath = path.join(directory, 'valid-backup.db');
  const corruptPath = path.join(directory, 'corrupt.db');
  const foreignPath = path.join(directory, 'foreign.db');
  const partialPath = path.join(directory, 'partial.db');

  try {
    // Prepare invalid files
    fs.writeFileSync(corruptPath, 'definitely not a sqlite database');
    const foreign = new Database(foreignPath);
    foreign.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)');
    foreign.close();
    const partial = new Database(partialPath);
    partial.exec('CREATE TABLE customers (id INTEGER); CREATE TABLE orders (id INTEGER);');
    partial.close();

    assert.throws(
      () => validateTailorDatabaseFile(corruptPath),
      /not a valid Chief Tailors database backup/
    );
    assert.throws(
      () => validateTailorDatabaseFile(foreignPath),
      /missing table "customers"/
    );
    assert.throws(
      () => validateTailorDatabaseFile(partialPath),
      /missing column "customers\.full_name"/
    );

    // Create valid backup with 1 customer + 1 slip
    const source = createTailorDatabase(livePath);
    source.createSlip({
      slip_no: '9101',
      customer: { full_name: 'Backup Owner', phone: '0300-2223344', address: 'Saddar' },
      order: { order_date: '2026-12-10', total_amount: 4000, advance_paid: 1500 },
      measurements: { ...EMPTY_MEASUREMENTS, lambai: '43' },
    });
    await source.backupToFile(backupPath);

    // Mutate live DB to a different state
    source.createSlip({
      slip_no: '9102',
      customer: { full_name: 'Later Entry', phone: '0300-5556677' },
      order: { order_date: '2026-12-18', total_amount: 2000, advance_paid: 0 },
      measurements: EMPTY_MEASUREMENTS,
    });
    source.close();

    // Must refuse restoring live DB onto itself
    await assert.rejects(
      () => restoreDatabaseFileAtomically(livePath, livePath),
      /onto itself/
    );

    // Atomic restore replaces live DB cleanly
    const restoredCounts = await restoreDatabaseFileAtomically(backupPath, livePath);
    assert.deepEqual(restoredCounts, { customerCount: 1, slipCount: 1 });

    // No temp or rollback files left behind
    const leftovers = fs
      .readdirSync(directory)
      .filter((name) => name.endsWith('.tmp') || name.endsWith('.bak'));
    assert.deepEqual(leftovers, []);

    const reopened = createTailorDatabase(livePath);
    database = reopened;
    assert.equal(reopened.listOrders().totalCount, 1);
    assert.equal(reopened.searchSlips('Backup Owner').items[0]?.slip_no, '9101');
    assert.equal(reopened.searchSlips('Later Entry').totalCount, 0);
  } finally {
    database?.close();
    database = undefined;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('computes pure-numeric next slip numbers and supports cross-field searches', () => {
  const db = createTailorDatabase(':memory:');
  database = db;

  db.createSlip({
    slip_no: '3098',
    customer: { full_name: 'Ali Raza', phone: '0300-4455667', address: 'Main Bazaar' },
    order: { order_date: '2026-12-18', stitching_details: 'ہاف بین', total_amount: 3000, advance_paid: 500 },
    measurements: EMPTY_MEASUREMENTS,
  });
  db.createSlip({
    slip_no: '9999-A',
    customer: { full_name: 'Bilal Khan', phone: '0321-7788990', address: 'Saddar' },
    order: { order_date: '2026-12-18', stitching_details: 'فل بین', total_amount: 3200, advance_paid: 1000 },
    measurements: EMPTY_MEASUREMENTS,
  });

  // Alphanumeric slip "9999-A" must not jump next numeric slip to 10000
  assert.equal(db.getNextSlipNo(), '3099');

  // Cross-field searches (name + slip_no, name + phone digits, name + Urdu stitching note)
  assert.equal(db.searchSlips('Ali 3098').items[0]?.slip_no, '3098');
  assert.equal(db.searchSlips('Ali 3098').totalCount, 1);
  assert.equal(db.searchSlips('Ali 667').items[0]?.slip_no, '3098');
  assert.equal(db.searchSlips('Bilal فل').items[0]?.slip_no, '9999-A');
  assert.equal(db.searchSlips('9999-A').items[0]?.slip_no, '9999-A');
});

test('preserves customer address when creating repeat slips or editing without address field', () => {
  const db = createTailorDatabase(':memory:');
  database = db;

  const first = db.createSlip({
    slip_no: '4001',
    customer: { full_name: 'Haji Akram', phone: '0300-1122334', address: 'Main Bazaar, Jhang' },
    order: { order_date: '2026-12-18', total_amount: 3000, advance_paid: 1000 },
    measurements: EMPTY_MEASUREMENTS,
  });
  assert.equal(first.customer.address, 'Main Bazaar, Jhang');

  // Repeat slip omitting address (like SlipWorkspace) must preserve existing address
  const second = db.createSlip({
    slip_no: '4002',
    customer_id: first.customer.id,
    customer: { full_name: 'Haji Akram', phone: '03001122334' },
    order: { order_date: '2026-12-18', total_amount: 3500, advance_paid: 500 },
    measurements: EMPTY_MEASUREMENTS,
  });
  assert.equal(second.customer.address, 'Main Bazaar, Jhang');

  // Updating slip omitting address must also preserve existing address
  const edited = db.updateSlip({
    order_id: second.order.id,
    slip_no: '4002',
    customer: { id: first.customer.id, full_name: 'Haji Muhammad Akram', phone: '03001122334' },
    order: { order_date: '2026-12-18', total_amount: 3600, advance_paid: 600 },
    measurements: EMPTY_MEASUREMENTS,
  });
  assert.equal(edited.customer.address, 'Main Bazaar, Jhang');
  assert.equal(db.searchSlips('Jhang').totalCount, 2);
});

test('enforces exactly 11 digits on customer phone numbers across create, update, and upsert', () => {
  const db = createTailorDatabase(':memory:');
  database = db;

  // Less than 11 digits -> rejected
  assert.throws(
    () =>
      db.createSlip({
        slip_no: '5001',
        customer: { full_name: 'Short Phone', phone: '0300123456' },
        order: { order_date: '2026-12-31', total_amount: 2000, advance_paid: 0 },
        measurements: EMPTY_MEASUREMENTS,
      }),
    /exactly 11 digits/
  );

  // Greater than 11 digits -> rejected
  assert.throws(
    () =>
      db.createSlip({
        slip_no: '5002',
        customer: { full_name: 'Long Phone', phone: '030012345678' },
        order: { order_date: '2026-12-31', total_amount: 2000, advance_paid: 0 },
        measurements: EMPTY_MEASUREMENTS,
      }),
    /exactly 11 digits/
  );

  // Non-digit characters other than space/hyphen -> rejected
  assert.throws(
    () =>
      db.createSlip({
        slip_no: '5003',
        customer: { full_name: 'Alpha Phone', phone: '0300-123456a' },
        order: { order_date: '2026-12-31', total_amount: 2000, advance_paid: 0 },
        measurements: EMPTY_MEASUREMENTS,
      }),
    /exactly 11 digits/
  );

  // Formatted 11-digit phone -> accepted
  const valid = db.createSlip({
    slip_no: '5004',
    customer: { full_name: 'Valid Phone', phone: '0300-123 4567' },
    order: { order_date: '2026-12-31', total_amount: 2500, advance_paid: 500 },
    measurements: EMPTY_MEASUREMENTS,
  });
  assert.equal(valid.order.slip_no, '5004');

  // updateSlip with invalid phone length -> rejected
  assert.throws(
    () =>
      db.updateSlip({
        order_id: valid.order.id,
        slip_no: '5004',
        customer: { id: valid.customer.id, full_name: 'Valid Phone', phone: '030012345' },
        order: { order_date: '2026-12-31', total_amount: 2500, advance_paid: 500 },
        measurements: EMPTY_MEASUREMENTS,
      }),
    /exactly 11 digits/
  );

  // upsertCustomer with invalid phone length -> rejected
  assert.throws(
    () => db.upsertCustomer({ full_name: 'Bad Upsert', phone: '0300123456789' }),
    /exactly 11 digits/
  );
});

test('enforces text-only customer names and stores float measurements and billing', () => {
  const db = createTailorDatabase(':memory:');
  database = db;

  const invalidNames = ['Ali 123', 'علی ۱۲۳', 'Ali@Shop', '---'];
  for (const badName of invalidNames) {
    assert.throws(
      () =>
        db.createSlip({
          slip_no: '6001',
          customer: { full_name: badName, phone: '03001234567' },
          order: { order_date: '2027-01-01', total_amount: 0, advance_paid: 0 },
          measurements: EMPTY_MEASUREMENTS,
        }),
      /letters only/
    );
    assert.throws(
      () => db.upsertCustomer({ full_name: badName, phone: '03001234567' }),
      /letters only/
    );
  }

  const first = db.createSlip({
    slip_no: '6002',
    customer: { full_name: 'M. Ali-Khan', phone: '03001234567' },
    order: { order_date: '2027-01-01', total_amount: 3250.5, advance_paid: 1000.25 },
    measurements: {
      ...EMPTY_MEASUREMENTS,
      lambai: '41.5',
      bazu: '0.5',
      teera: '18.75',
      paincha: '7.25',
    },
  });
  const loaded = db.getSlip(first.order.id);
  assert.equal(loaded?.customer.full_name, 'M. Ali-Khan');
  assert.equal(loaded?.order.total_amount, 3250.5);
  assert.equal(loaded?.order.advance_paid, 1000.25);
  assert.equal(loaded?.measurements.lambai, '41.5');
  assert.equal(loaded?.measurements.bazu, '0.5');
  assert.equal(loaded?.measurements.teera, '18.75');
  assert.equal(loaded?.measurements.paincha, '7.25');

  // Urdu and bilingual slash names accepted
  const urdu = db.createSlip({
    slip_no: '6003',
    customer: { full_name: 'حاجی محمد اکرم', phone: '03001234568' },
    order: { order_date: '2027-01-01', total_amount: 0, advance_paid: 0 },
    measurements: EMPTY_MEASUREMENTS,
  });
  assert.equal(urdu.customer.full_name, 'حاجی محمد اکرم');

  const bilingual = db.createSlip({
    slip_no: '6004',
    customer: { full_name: 'Tariq Mahmood / طارق محمود', phone: '03001234569' },
    order: { order_date: '2027-01-01', total_amount: 0, advance_paid: 0 },
    measurements: EMPTY_MEASUREMENTS,
  });
  assert.equal(bilingual.customer.full_name, 'Tariq Mahmood / طارق محمود');

  // updateSlip rejects invalid names
  assert.throws(
    () =>
      db.updateSlip({
        order_id: first.order.id,
        slip_no: '6002',
        customer: { id: first.customer.id, full_name: 'Ali 99', phone: '03001234567' },
        order: { order_date: '2027-01-01', total_amount: 3250.5, advance_paid: 1000.25 },
        measurements: EMPTY_MEASUREMENTS,
      }),
    /letters only/
  );
});
