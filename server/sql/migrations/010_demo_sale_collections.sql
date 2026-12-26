CREATE TABLE IF NOT EXISTS demo_sale_collections (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  sale_id BIGINT UNSIGNED NOT NULL,
  actor_id BIGINT UNSIGNED NOT NULL,
  method ENUM('cash','upi','card','bank') NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  payment_reference VARCHAR(80) NOT NULL DEFAULT '',
  recorded_at DATETIME(3) NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  request_hash CHAR(64) NOT NULL,
  CONSTRAINT fk_collection_sale FOREIGN KEY (sale_id) REFERENCES demo_sales(id) ON DELETE RESTRICT,
  CONSTRAINT fk_collection_actor FOREIGN KEY (actor_id) REFERENCES app_users(id) ON DELETE RESTRICT,
  CONSTRAINT chk_collection_amount CHECK (amount > 0),
  INDEX idx_sale_collections (sale_id, id)
) ENGINE=InnoDB;
