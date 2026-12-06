CREATE SCHEMA IF NOT EXISTS vardaan_pos;
REVOKE ALL ON SCHEMA vardaan_pos FROM PUBLIC;

CREATE TABLE IF NOT EXISTS vardaan_pos.organizations (
  id uuid PRIMARY KEY, name text NOT NULL
);
CREATE TABLE IF NOT EXISTS vardaan_pos.branches (
  id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES vardaan_pos.organizations,
  name text NOT NULL
);
CREATE TABLE IF NOT EXISTS vardaan_pos.memberships (
  branch_id uuid REFERENCES vardaan_pos.branches, user_id uuid,
  role text NOT NULL CHECK (role IN ('owner','manager','cashier','inventory','kitchen')),
  PRIMARY KEY (branch_id, user_id)
);
CREATE TABLE IF NOT EXISTS vardaan_pos.records (
  branch_id uuid REFERENCES vardaan_pos.branches, id uuid,
  kind text NOT NULL, data jsonb NOT NULL, actor uuid NOT NULL,
  request jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (branch_id, id)
);
CREATE INDEX IF NOT EXISTS pos_records_kind ON vardaan_pos.records (branch_id, kind, created_at);
CREATE TABLE IF NOT EXISTS vardaan_pos.products (
  branch_id uuid REFERENCES vardaan_pos.branches, id uuid,
  name text NOT NULL, sku text NOT NULL, barcode text, base_unit text NOT NULL,
  price bigint NOT NULL CHECK (price >= 0), tax_bps integer NOT NULL CHECK (tax_bps BETWEEN 0 AND 10000),
  case_size integer NOT NULL CHECK (case_size > 0),
  PRIMARY KEY (branch_id, id), UNIQUE (branch_id, sku), UNIQUE (branch_id, barcode)
);
CREATE TABLE IF NOT EXISTS vardaan_pos.stock (
  branch_id uuid, product_id uuid, quantity bigint NOT NULL CHECK (quantity >= 0),
  PRIMARY KEY (branch_id, product_id),
  FOREIGN KEY (branch_id, product_id) REFERENCES vardaan_pos.products (branch_id, id)
);
CREATE TABLE IF NOT EXISTS vardaan_pos.stock_movements (
  branch_id uuid, record_id uuid, product_id uuid, quantity bigint NOT NULL CHECK (quantity <> 0),
  PRIMARY KEY (branch_id, record_id, product_id),
  FOREIGN KEY (branch_id, record_id) REFERENCES vardaan_pos.records (branch_id, id),
  FOREIGN KEY (branch_id, product_id) REFERENCES vardaan_pos.products (branch_id, id)
);

ALTER TABLE vardaan_pos.stock ADD COLUMN IF NOT EXISTS reserved bigint NOT NULL DEFAULT 0
  CHECK (reserved BETWEEN 0 AND quantity);
CREATE TABLE IF NOT EXISTS vardaan_pos.reservation_movements (
  branch_id uuid, record_id uuid, product_id uuid, quantity bigint NOT NULL CHECK (quantity <> 0),
  PRIMARY KEY (branch_id, record_id, product_id),
  FOREIGN KEY (branch_id, record_id) REFERENCES vardaan_pos.records (branch_id, id),
  FOREIGN KEY (branch_id, product_id) REFERENCES vardaan_pos.products (branch_id, id)
);
