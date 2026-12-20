INSERT INTO products (id, sku, name) VALUES (1, 'EXP-A', 'Товар А'), (2, 'EXP-B', 'Товар Б');
INSERT INTO marketplaces (id, code, name) VALUES (1, 'ozon', 'Ozon'), (2, 'wb', 'Wildberries');
INSERT INTO product_marketplace_ids (product_id, marketplace_id, external_id) VALUES
    (1, 1, 'OZ-101'), (1, 2, 'WB-732'), (2, 1, 'OZ-205'), (2, 2, 'WB-814');

INSERT INTO receipts (product_id, date, qty, unit_cost) VALUES
    (1, '2025-12-01', 1, 80000),
    (1, '2025-12-03', 3, 100000),
    (2, '2025-12-04', 5, 60000);

WITH demo (product_id, marketplace_id, date, qty, unit_price, commission, logistics, advertising) AS (
    VALUES
        (1, 1, DATE '2025-12-05', 2, 150000, 30000, 10000, 15000),
        (1, 2, DATE '2025-12-06', 1, 150000, 15000, 5000, 10000),
        (2, 1, DATE '2025-12-07', 2, 120000, 24000, 12000, 8000)
), inserted AS (
    INSERT INTO sales (product_id, marketplace_id, date, qty, unit_price)
    SELECT product_id, marketplace_id, date, qty, unit_price FROM demo ORDER BY date
    RETURNING id, product_id, marketplace_id, date
)
INSERT INTO expenses (sale_id, kind, amount)
SELECT i.id, e.kind, e.amount
FROM inserted i JOIN demo d USING (product_id, marketplace_id, date)
CROSS JOIN LATERAL (VALUES ('commission', d.commission), ('logistics', d.logistics), ('advertising', d.advertising)) e(kind, amount);
