CREATE TABLE IF NOT EXISTS demo_sales (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  draft_public_id CHAR(36) NOT NULL UNIQUE,
  confirmed_by BIGINT UNSIGNED NOT NULL,
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  request_hash CHAR(64) NOT NULL,
  receipt JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_demo_sale_draft FOREIGN KEY (draft_public_id) REFERENCES invoice_drafts(public_id) ON DELETE RESTRICT,
  CONSTRAINT fk_demo_sale_user FOREIGN KEY (confirmed_by) REFERENCES app_users(id) ON DELETE RESTRICT,
  INDEX idx_demo_sale_time (created_at)
) ENGINE=InnoDB;
