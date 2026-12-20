const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { readProducts } = require('./catalog');

const saleSql = readFileSync(join(__dirname, '../db/report.sql'), 'utf8');
const moneyFields = ['revenue', 'cogs', 'commission', 'logistics', 'advertising'];
const safe = (value) => {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new RangeError('Значение выходит за числовой диапазон отчёта.');
  return number;
};

function summarize(rows) {
  const sums = Object.fromEntries(moneyFields.map((key) => [key, rows.reduce((total, row) => total + BigInt(row[key]), 0n)]));
  const expenses = sums.commission + sums.logistics + sums.advertising;
  const profit = sums.revenue - sums.cogs - expenses;
  return {
    ...Object.fromEntries(moneyFields.map((key) => [key, safe(sums[key])])),
    expenses: safe(expenses), profit: safe(profit),
    margin: sums.revenue === 0n ? null : 100 * safe(profit) / safe(sums.revenue),
  };
}

function groups(entities, rows, key) {
  const byId = new Map(entities.map(({ id }) => [id, []]));
  for (const row of rows) byId.get(row[key]).push(row);
  return entities.map(({ id, name }) => ({ id, name, ...summarize(byId.get(id)) }));
}

async function readReport(client, period) {
  const { from, to } = period;
  const products = await readProducts(client);
  const marketplaces = (await client.query('SELECT id, code, name FROM marketplaces ORDER BY id')).rows;
  const saleRows = (await client.query(saleSql, [from, to])).rows;
  const allocationsBySale = new Map(saleRows.map(({ id }) => [id, []]));
  const allocations = (await client.query(`
    SELECT a.sale_id AS "saleId", a.receipt_id AS "receiptId", to_char(r.date, 'YYYY-MM-DD') AS date,
           a.qty, a.unit_cost AS "unitCost", a.qty::numeric * a.unit_cost AS cost
    FROM allocations a JOIN receipts r ON r.id = a.receipt_id
    WHERE a.sale_id = ANY ($1::int[]) ORDER BY r.date, r.id`, [saleRows.map(({ id }) => id)])).rows;
  for (const row of allocations) allocationsBySale.get(row.saleId).push({ ...row, unitCost: safe(row.unitCost), cost: safe(row.cost) });
  const sales = saleRows.map((row) => ({ ...row, unitPrice: safe(row.unitPrice), ...summarize([row]), allocations: allocationsBySale.get(row.id) }));
  const receipts = (await client.query(`
    SELECT id, product_id AS "productId", to_char(date, 'YYYY-MM-DD') AS date, qty,
           unit_cost AS "unitCost", qty::numeric * unit_cost AS value FROM receipts
    WHERE deleted_at IS NULL AND ($1::date IS NULL OR date >= $1::date) AND ($2::date IS NULL OR date <= $2::date)
    ORDER BY date DESC, id DESC`, [from, to])).rows.map((r) => ({ ...r, unitCost: safe(r.unitCost), value: safe(r.value) }));
  const lots = (await client.query(`
    WITH used AS (
      SELECT a.receipt_id, sum(a.qty) AS qty FROM allocations a JOIN sales s ON s.id = a.sale_id
      WHERE s.deleted_at IS NULL AND ($1::date IS NULL OR s.date <= $1::date) GROUP BY a.receipt_id
    )
    SELECT r.id, r.product_id AS "productId", to_char(r.date, 'YYYY-MM-DD') AS date,
           r.qty - coalesce(u.qty, 0) AS qty, r.unit_cost AS "unitCost",
           (r.qty - coalesce(u.qty, 0))::numeric * r.unit_cost AS value
    FROM receipts r LEFT JOIN used u ON u.receipt_id = r.id
    WHERE r.deleted_at IS NULL AND ($1::date IS NULL OR r.date <= $1::date) AND r.qty > coalesce(u.qty, 0)
    ORDER BY r.date, r.id`, [to])).rows;
  const stockRows = products.map(({ id, name }) => {
    const items = lots.filter(({ productId }) => productId === id);
    return {
      id, name, qty: safe(items.reduce((sum, item) => sum + BigInt(item.qty), 0n)),
      value: safe(items.reduce((sum, item) => sum + BigInt(item.value), 0n)),
      lots: items.map((item) => ({ ...item, qty: safe(item.qty), unitCost: safe(item.unitCost), value: safe(item.value) })),
    };
  });
  return {
    period, products, marketplaces, totals: summarize(saleRows),
    byProduct: groups(products, saleRows, 'productId'),
    byMarketplace: groups(marketplaces, saleRows, 'marketplaceId'),
    sales, receipts,
    stock: { value: safe(lots.reduce((sum, lot) => sum + BigInt(lot.value), 0n)), rows: stockRows },
  };
}

module.exports = { readReport };
