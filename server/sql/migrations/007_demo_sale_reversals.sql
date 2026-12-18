CREATE TABLE IF NOT EXISTS demo_sale_reversals (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  sale_id BIGINT UNSIGNED NOT NULL,
  revision INT UNSIGNED NOT NULL,
  actor_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('return', 'cancel') NOT NULL,
  reason VARCHAR(240) NOT NULL,
  refund DECIMAL(16,2) NOT NULL,
  refunded_total DECIMAL(16,2) NOT NULL,
  status_after ENUM('Partially returned', 'Returned', 'Cancelled') NOT NULL,
  details JSON NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  request_hash CHAR(64) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_demo_reversal_revision (sale_id, revision),
  CONSTRAINT fk_demo_reversal_sale FOREIGN KEY (sale_id) REFERENCES demo_sales(id) ON DELETE RESTRICT,
  CONSTRAINT fk_demo_reversal_user FOREIGN KEY (actor_id) REFERENCES app_users(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
