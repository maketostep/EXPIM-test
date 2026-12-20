-- Sale facts for the dashboard. $1 and $2 are inclusive dates; NULL means open end.
-- Aggregate each one-to-many relationship before joining, or money is counted repeatedly.
WITH period_sales AS (
    SELECT * FROM sales
    WHERE deleted_at IS NULL
      AND ($1::date IS NULL OR date >= $1::date)
      AND ($2::date IS NULL OR date <= $2::date)
), fifo AS (
    SELECT a.sale_id, sum(a.qty::numeric * a.unit_cost) AS cogs
    FROM allocations a JOIN period_sales s ON s.id = a.sale_id
    GROUP BY a.sale_id
), costs AS (
    SELECT e.sale_id,
           sum(e.amount) FILTER (WHERE e.kind = 'commission') AS commission,
           sum(e.amount) FILTER (WHERE e.kind = 'logistics') AS logistics,
           sum(e.amount) FILTER (WHERE e.kind = 'advertising') AS advertising
    FROM expenses e JOIN period_sales s ON s.id = e.sale_id
    GROUP BY e.sale_id
)
SELECT s.id, s.product_id AS "productId", s.marketplace_id AS "marketplaceId",
       to_char(s.date, 'YYYY-MM-DD') AS date, s.qty, s.unit_price AS "unitPrice",
       s.qty::numeric * s.unit_price AS revenue,
       coalesce(f.cogs, 0) AS cogs,
       coalesce(c.commission, 0) AS commission,
       coalesce(c.logistics, 0) AS logistics,
       coalesce(c.advertising, 0) AS advertising
FROM period_sales s LEFT JOIN fifo f ON f.sale_id = s.id LEFT JOIN costs c ON c.sale_id = s.id
ORDER BY s.date DESC, s.id DESC;
