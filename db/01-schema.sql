CREATE TABLE IF NOT EXISTS products (
    id integer PRIMARY KEY,
    sku text NOT NULL UNIQUE,
    name text NOT NULL
);

CREATE TABLE IF NOT EXISTS marketplaces (
    id integer PRIMARY KEY,
    code text NOT NULL UNIQUE,
    name text NOT NULL
);

CREATE TABLE IF NOT EXISTS product_marketplace_ids (
    product_id integer REFERENCES products,
    marketplace_id integer REFERENCES marketplaces,
    external_id text NOT NULL,
    PRIMARY KEY (product_id, marketplace_id),
    UNIQUE (marketplace_id, external_id)
);

CREATE TABLE IF NOT EXISTS receipts (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id integer NOT NULL REFERENCES products,
    date date NOT NULL,
    qty integer NOT NULL CHECK (qty > 0),
    unit_cost bigint NOT NULL CHECK (unit_cost >= 0)
);

CREATE TABLE IF NOT EXISTS sales (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id integer NOT NULL,
    marketplace_id integer NOT NULL,
    date date NOT NULL,
    qty integer NOT NULL CHECK (qty > 0),
    unit_price bigint NOT NULL CHECK (unit_price >= 0),
    FOREIGN KEY (product_id, marketplace_id) REFERENCES product_marketplace_ids
);

CREATE TABLE IF NOT EXISTS expenses (
    sale_id integer REFERENCES sales ON DELETE CASCADE,
    kind text CHECK (kind IN ('commission', 'logistics', 'advertising')),
    amount bigint NOT NULL CHECK (amount >= 0),
    PRIMARY KEY (sale_id, kind)
);

CREATE TABLE IF NOT EXISTS allocations (
    sale_id integer REFERENCES sales ON DELETE CASCADE,
    receipt_id integer REFERENCES receipts,
    qty integer NOT NULL CHECK (qty > 0),
    unit_cost bigint NOT NULL CHECK (unit_cost >= 0),
    PRIMARY KEY (sale_id, receipt_id)
);

CREATE INDEX IF NOT EXISTS receipts_fifo ON receipts (product_id, date, id);
CREATE INDEX IF NOT EXISTS sales_fifo ON sales (product_id, date, id);
CREATE INDEX IF NOT EXISTS sales_period ON sales (date, id);
CREATE INDEX IF NOT EXISTS allocations_by_receipt ON allocations (receipt_id);
