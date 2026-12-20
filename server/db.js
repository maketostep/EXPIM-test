const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { allocateFifo } = require('./fifo');
const { readReport } = require('./report');
const { createCatalog } = require('./catalog');

const sql = (name) => readFileSync(join(__dirname, '../db', name), 'utf8');
const schemaSql = sql('01-schema.sql');
const seedSql = sql('02-seed.sql');
const catalogSql = sql('03-catalog.sql');
const operationTables = new Map([['receipts', 'receipts'], ['sales', 'sales']]);
const failure = (code, message) => Object.assign(new Error(message), { code });

async function transaction(pool, begin, run) {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query(begin);
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    throw error;
  } finally {
    client.release(discard);
  }
}

async function rebuild(client, productId) {
  const values = [productId];
  const receipts = (await client.query(`
    SELECT id, to_char(date, 'YYYY-MM-DD') AS date, qty, unit_cost AS "unitCost"
    FROM receipts WHERE product_id = $1 AND deleted_at IS NULL`, values)).rows;
  const sales = (await client.query(`
    SELECT id, to_char(date, 'YYYY-MM-DD') AS date, qty
    FROM sales WHERE product_id = $1 AND deleted_at IS NULL`, values)).rows;
  const rows = allocateFifo(receipts, sales);
  await client.query('DELETE FROM allocations WHERE sale_id IN (SELECT id FROM sales WHERE product_id = $1)', values);
  if (rows.length) {
    await client.query(`INSERT INTO allocations (sale_id, receipt_id, qty, unit_cost)
      SELECT * FROM unnest($1::int[], $2::int[], $3::int[], $4::bigint[])`,
    [rows.map((r) => r.saleId), rows.map((r) => r.receiptId), rows.map((r) => r.qty), rows.map((r) => r.unitCost)]);
  }
}

async function requireProduct(client, id) {
  // Catalog and stock changes serialize on the same product row.
  const { rows } = await client.query('SELECT archived_at FROM products WHERE id = $1 FOR UPDATE', [id]);
  if (!rows.length) throw failure('NOT_FOUND', 'Товар не найден.');
  return rows[0];
}

function createStore(pool) {
  function change(productId, insert) {
    return transaction(pool, 'BEGIN', async (client) => {
      const product = await requireProduct(client, productId);
      if (product.archived_at) throw failure('ARCHIVED_PRODUCT', 'Товар в архиве. Восстановите его перед добавлением операции.');
      const id = await insert(client);
      await rebuild(client, productId);
      return { id };
    });
  }

  return {
    ...createCatalog(pool, transaction, requireProduct),
    health: () => pool.query('SELECT 1'),
    init: () => transaction(pool, 'BEGIN', async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(63018)');
      await client.query(schemaSql);
      await client.query('CREATE TABLE IF NOT EXISTS app_migrations (version text PRIMARY KEY)');
      if ((await client.query("SELECT 1 FROM app_migrations WHERE version = 'catalog-v1'")).rowCount) return;
      const seed = !(await client.query('SELECT 1 FROM products LIMIT 1')).rowCount;
      if (seed) await client.query(seedSql);
      await client.query(catalogSql);
      if (seed) {
        const products = (await client.query('SELECT id FROM products ORDER BY id')).rows;
        for (const { id } of products) await rebuild(client, id);
      }
      await client.query("INSERT INTO app_migrations VALUES ('catalog-v1')");
    }),
    removeOperation: (kind, id) => transaction(pool, 'BEGIN', async (client) => {
      const table = operationTables.get(kind);
      if (!table) throw failure('NOT_FOUND', 'Операция не найдена.');
      const { rows } = await client.query(`SELECT product_id FROM ${table} WHERE id = $1 AND deleted_at IS NULL`, [id]);
      if (!rows.length) throw failure('NOT_FOUND', 'Операция не найдена или уже удалена.');
      const productId = rows[0].product_id;
      await requireProduct(client, productId);
      const changed = await client.query(`UPDATE ${table} SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL`, [id]);
      if (!changed.rowCount) throw failure('NOT_FOUND', 'Операция уже удалена.');
      await rebuild(client, productId);
      return { id };
    }),
    createReceipt: (input) => change(input.productId, async (client) => {
      const { productId, date, qty, unitCost } = input;
      return (await client.query(`INSERT INTO receipts (product_id, date, qty, unit_cost)
        VALUES ($1, $2, $3, $4) RETURNING id`, [productId, date, qty, unitCost])).rows[0].id;
    }),
    createSale: (input) => change(input.productId, async (client) => {
      const { productId, marketplaceId, date, qty, unitPrice, commission = 0, logistics = 0, advertising = 0 } = input;
      const { id } = (await client.query(`INSERT INTO sales (product_id, marketplace_id, date, qty, unit_price)
        VALUES ($1, $2, $3, $4, $5) RETURNING id`, [productId, marketplaceId, date, qty, unitPrice])).rows[0];
      await client.query(`INSERT INTO expenses (sale_id, kind, amount)
        VALUES ($1, 'commission', $2), ($1, 'logistics', $3), ($1, 'advertising', $4)`, [id, commission, logistics, advertising]);
      return id;
    }),
    getReport: ({ from = null, to = null } = {}) =>
      transaction(pool, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', (client) => readReport(client, { from, to })),
  };
}

module.exports = { createStore };
