import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { afterEach, test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTailorDatabase, type TailorDatabaseService } from './database';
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

test('searches and pages through more than one thousand customer records', () => {
  database = createTailorDatabase(':memory:');
  for (let index = 0; index < 1205; index += 1) {
    database.createSlip({
      slip_no: String(8000 + index),
      customer: {
        full_name: `Customer ${index}`,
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
  assert.equal(database.listCustomers('Customer 1204').items[0]?.full_name, 'Customer 1204');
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
  } finally {
    database?.close();
    database = undefined;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
