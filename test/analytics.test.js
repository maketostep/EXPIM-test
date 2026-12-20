const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Pool } = require('pg');
const { allocateFifo } = require('../server/fifo');
const { createStore } = require('../server/db');

async function withStore(run) {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith('_test') || url === process.env.DATABASE_URL) {
    throw new Error('Provide TEST_DATABASE_URL for a separate database named *_test.');
  }
  const admin = new Pool({ connectionString: url });
  const schema = `t_${randomUUID().replaceAll('-', '')}`;
  let pool;
  let created = false;
  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    created = true;
    pool = new Pool({ connectionString: url, options: `-c search_path=${schema}` });
    const store = createStore(pool);
    await store.init();
    await run(store);
  } finally {
    try {
      await pool?.end();
      if (created) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    } finally {
      await admin.end();
    }
  }
}

const amounts = ({ totals, stock }) => [totals.revenue, totals.cogs, totals.expenses, totals.profit, stock.value];

test('FIFO splits across lots and consumes same-day sales in ID order', () => {
  const allocations = allocateFifo(
    [{ id: 2, date: '2025-12-03', qty: 3, unitCost: 100000 }, { id: 1, date: '2025-12-01', qty: 1, unitCost: 80000 }],
    [{ id: 2, date: '2025-12-03', qty: 1 }, { id: 1, date: '2025-12-03', qty: 2 }],
  );
  assert.deepEqual(allocations, [
    { saleId: 1, receiptId: 1, qty: 1, unitCost: 80000 },
    { saleId: 1, receiptId: 2, qty: 1, unitCost: 100000 },
    { saleId: 2, receiptId: 2, qty: 1, unitCost: 100000 },
  ]);
});

test('PostgreSQL report reconciles the demo, including historic inventory and margin', () => withStore(async (store) => {
  const full = await store.getReport();
  assert.deepEqual(amounts(full), [690000, 400000, 129000, 161000, 280000]);
  assert.deepEqual(full.byProduct.map(({ revenue, profit }) => [revenue, profit]), [[450000, 85000], [240000, 76000]]);
  assert.deepEqual(full.sales.find(({ date }) => date === '2025-12-05').allocations.map(({ unitCost }) => unitCost), [80000, 100000]);
  const window = await store.getReport({ from: '2025-12-06', to: '2025-12-06' });
  assert.deepEqual(amounts(window), [150000, 100000, 30000, 20000, 400000]);
  assert.equal(window.receipts.length, 0);
  assert.equal((await store.getReport({ to: '2025-12-04' })).totals.margin, null);
}));

test('a rejected sale is atomic and backdated receipts replay committed sales', () => withStore(async (store) => {
  const before = await store.getReport();
  const sale = { productId: 1, marketplaceId: 1, date: '2025-11-29', qty: 1, unitPrice: 100000 };
  await assert.rejects(() => store.createSale(sale), { code: 'INSUFFICIENT_STOCK' });
  assert.deepEqual(await store.getReport(), before);
  await store.createReceipt({ productId: 1, date: '2025-11-30', qty: 1, unitCost: 70000 });
  assert.deepEqual(amounts(await store.getReport()), [690000, 370000, 129000, 191000, 380000]);
  await store.createSale({ ...sale, date: '2025-12-08', commission: 1000, logistics: 2000, advertising: 3000 });
  assert.deepEqual(amounts(await store.getReport()), [790000, 470000, 135000, 185000, 280000]);
}));

test('catalog edits preserve identity; unused products delete and used products archive', () => withStore(async (store) => {
  const created = await store.createProduct({ name: 'Пробный товар', sku: 'TRY-1', externalIds: { ozon: 'TRY-OZ' } });
  assert.ok(created.id > 2);
  await store.updateProduct(created.id, { name: 'Новый товар', sku: 'TRY-2', externalIds: { ozon: 'TRY-OZ', wb: 'TRY-WB' } });
  const edited = (await store.getProducts()).find((p) => p.id === created.id);
  assert.deepEqual([edited.name, edited.sku, edited.externalIds.wb, edited.hasHistory], ['Новый товар', 'TRY-2', 'TRY-WB', false]);
  assert.deepEqual(await store.deleteProduct(created.id), { archived: false });
  assert.ok(!(await store.getProducts()).some((p) => p.id === created.id));
  const before = amounts(await store.getReport());
  assert.deepEqual(await store.deleteProduct(1), { archived: true });
  assert.equal((await store.getProducts()).find((p) => p.id === 1).archived, true);
  assert.deepEqual(amounts(await store.getReport()), before);
  await assert.rejects(() => store.createReceipt({ productId: 1, date: '2025-12-08', qty: 1, unitCost: 1 }), { code: 'ARCHIVED_PRODUCT' });
  await store.restoreProduct(1);
  assert.equal((await store.getProducts()).find((p) => p.id === 1).archived, false);
}));

test('operation deletion rejects stock gaps and reallocates FIFO after voiding sales', () => withStore(async (store) => {
  const before = await store.getReport();
  await assert.rejects(() => store.removeOperation('receipts', 2), { code: 'INSUFFICIENT_STOCK' });
  assert.deepEqual(await store.getReport(), before);
  await store.removeOperation('sales', 1);
  assert.deepEqual(amounts(await store.getReport()), [390000, 200000, 74000, 116000, 480000]);
  await store.removeOperation('receipts', 1);
  const result = await store.getReport();
  assert.deepEqual(amounts(result), [390000, 220000, 74000, 96000, 380000]);
  assert.deepEqual(result.sales.find((sale) => sale.id === 2).allocations.map(({ receiptId, unitCost }) => [receiptId, unitCost]), [[2, 100000]]);
  assert.ok(!result.sales.some((sale) => sale.id === 1));
  assert.ok(!result.receipts.some((receipt) => receipt.id === 1));
}));
