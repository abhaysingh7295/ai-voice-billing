ALTER TABLE clients
  ADD COLUMN mobile VARCHAR(30) NULL AFTER email,
  ADD COLUMN gstin VARCHAR(15) NULL AFTER mobile,
  ADD COLUMN address TEXT NULL AFTER gstin,
  ADD COLUMN notes TEXT NULL AFTER address,
  ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER notes,
  ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at,
  ADD INDEX idx_clients_name (name),
  ADD INDEX idx_clients_mobile (mobile);

CREATE TABLE IF NOT EXISTS suppliers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  contact_person VARCHAR(180) NULL,
  mobile VARCHAR(30) NULL,
  email VARCHAR(254) NULL,
  address_line1 VARCHAR(180) NULL,
  address_line2 VARCHAR(180) NULL,
  city VARCHAR(120) NULL,
  state VARCHAR(120) NULL,
  state_code CHAR(2) NULL,
  pincode VARCHAR(12) NULL,
  gstin VARCHAR(15) NULL,
  notes TEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_suppliers_name (name),
  INDEX idx_suppliers_mobile (mobile),
  INDEX idx_suppliers_gstin (gstin)
) ENGINE=InnoDB;
