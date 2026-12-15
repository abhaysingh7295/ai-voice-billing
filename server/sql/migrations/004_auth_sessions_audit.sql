CREATE TABLE IF NOT EXISTS app_users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) NOT NULL,
  display_name VARCHAR(180) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('Owner/Admin', 'Manager', 'Cashier') NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_app_users_email (email),
  INDEX idx_app_users_role_active (role, is_active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash CHAR(64) NOT NULL PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  revoked_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_sessions_user_expiry (user_id, expires_at),
  CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id) REFERENCES app_users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  event_type VARCHAR(80) NOT NULL,
  http_method VARCHAR(10) NOT NULL,
  route_path VARCHAR(255) NOT NULL,
  response_status SMALLINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_events_actor_time (actor_user_id, created_at),
  INDEX idx_audit_events_type_time (event_type, created_at),
  CONSTRAINT fk_audit_events_actor FOREIGN KEY (actor_user_id) REFERENCES app_users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

ALTER TABLE invoice_drafts
  ADD COLUMN created_by BIGINT UNSIGNED NULL AFTER customer_name_snapshot,
  ADD COLUMN updated_by BIGINT UNSIGNED NULL AFTER created_by,
  ADD CONSTRAINT fk_invoice_drafts_created_by FOREIGN KEY (created_by) REFERENCES app_users(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_invoice_drafts_updated_by FOREIGN KEY (updated_by) REFERENCES app_users(id) ON DELETE SET NULL,
  ADD INDEX idx_invoice_drafts_owner_updated (created_by, updated_at);
