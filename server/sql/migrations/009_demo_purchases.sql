CREATE TABLE IF NOT EXISTS demo_purchases (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  supplier_id BIGINT UNSIGNED NOT NULL,
  invoice_number VARCHAR(64) NOT NULL,
  invoice_date DATE NOT NULL,
  actor_id BIGINT UNSIGNED NOT NULL,
  receipt JSON NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  request_hash CHAR(64) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_demo_supplier_invoice (supplier_id, invoice_number),
  CONSTRAINT fk_demo_purchase_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT,
  CONSTRAINT fk_demo_purchase_actor FOREIGN KEY (actor_id) REFERENCES app_users(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS demo_purchase_returns (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  purchase_id BIGINT UNSIGNED NOT NULL,
  revision INT UNSIGNED NOT NULL,
  actor_id BIGINT UNSIGNED NOT NULL,
  details JSON NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  request_hash CHAR(64) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_demo_purchase_revision (purchase_id, revision),
  CONSTRAINT fk_demo_return_purchase FOREIGN KEY (purchase_id) REFERENCES demo_purchases(id) ON DELETE RESTRICT,
  CONSTRAINT fk_demo_purchase_return_actor FOREIGN KEY (actor_id) REFERENCES app_users(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
