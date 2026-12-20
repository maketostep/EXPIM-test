const catalogError = (code, message) => Object.assign(new Error(message), { code });

const hasHistory = `EXISTS (SELECT 1 FROM receipts WHERE product_id = p.id)
    OR EXISTS (SELECT 1 FROM sales WHERE product_id = p.id)`;

async function readProducts(client) {
  return (await client.query(`
    SELECT p.id, p.sku, p.name, p.archived_at IS NOT NULL AS archived, (${hasHistory}) AS "hasHistory",
      coalesce((SELECT jsonb_object_agg(m.code, i.external_id)
        FROM product_marketplace_ids i JOIN marketplaces m ON m.id = i.marketplace_id
        WHERE i.product_id = p.id), '{}'::jsonb) AS "externalIds"
    FROM products p ORDER BY p.id`)).rows;
}

async function saveMappings(client, id, externalIds) {
  const marketplaces = (await client.query('SELECT id, code FROM marketplaces ORDER BY id')).rows;
  for (const { id: marketId, code } of marketplaces) {
    const externalId = externalIds[code];
    if (externalId) {
      await client.query(`INSERT INTO product_marketplace_ids (product_id, marketplace_id, external_id)
        VALUES ($1, $2, $3) ON CONFLICT (product_id, marketplace_id)
        DO UPDATE SET external_id = excluded.external_id`, [id, marketId, externalId]);
    } else {
      const history = await client.query('SELECT 1 FROM sales WHERE product_id = $1 AND marketplace_id = $2 LIMIT 1', [id, marketId]);
      if (history.rowCount) throw catalogError('MAPPING_IN_USE', `Нельзя убрать артикул ${code === 'wb' ? 'Wildberries' : 'Ozon'}: по нему уже есть продажи.`);
      await client.query('DELETE FROM product_marketplace_ids WHERE product_id = $1 AND marketplace_id = $2', [id, marketId]);
    }
  }
}

function createCatalog(pool, transaction, requireProduct) {
  const write = (run) => transaction(pool, 'BEGIN', run);
  return {
    getProducts: () => readProducts(pool),
    createProduct: ({ name, sku, externalIds }) => write(async (client) => {
      const { id } = (await client.query('INSERT INTO products (name, sku) VALUES ($1, $2) RETURNING id', [name, sku])).rows[0];
      await saveMappings(client, id, externalIds);
      return { id };
    }),
    updateProduct: (id, { name, sku, externalIds }) => write(async (client) => {
      await requireProduct(client, id);
      await client.query('UPDATE products SET name = $2, sku = $3 WHERE id = $1', [id, name, sku]);
      await saveMappings(client, id, externalIds);
      return { id };
    }),
    deleteProduct: (id) => write(async (client) => {
      await requireProduct(client, id);
      const { used } = (await client.query(`SELECT (${hasHistory}) AS used FROM products p WHERE id = $1`, [id])).rows[0];
      if (used) {
        await client.query('UPDATE products SET archived_at = coalesce(archived_at, now()) WHERE id = $1', [id]);
      } else {
        await client.query('DELETE FROM product_marketplace_ids WHERE product_id = $1', [id]);
        await client.query('DELETE FROM products WHERE id = $1', [id]);
      }
      return { archived: used };
    }),
    restoreProduct: (id) => write(async (client) => {
      await requireProduct(client, id);
      await client.query('UPDATE products SET archived_at = NULL WHERE id = $1', [id]);
      return { id };
    }),
  };
}

module.exports = { createCatalog, readProducts };
