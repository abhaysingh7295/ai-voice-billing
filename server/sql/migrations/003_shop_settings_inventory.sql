CREATE TABLE IF NOT EXISTS shop_settings (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY DEFAULT 1,
  shop_name VARCHAR(180) NULL,
  address_line1 VARCHAR(180) NULL,
  address_line2 VARCHAR(180) NULL,
  city VARCHAR(120) NULL,
  state VARCHAR(120) NULL,
  state_code CHAR(2) NULL,
  pincode VARCHAR(12) NULL,
  gstin VARCHAR(15) NULL,
  gst_registration_type ENUM('regular', 'composition') NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_shop_settings_singleton CHECK (id = 1)
) ENGINE=InnoDB;

INSERT IGNORE INTO shop_settings (id) VALUES (1);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  movement_type ENUM('opening', 'purchase_in', 'sale_out', 'sale_return_in', 'purchase_return_out', 'adjustment_in', 'adjustment_out') NOT NULL,
  quantity DECIMAL(12,3) NOT NULL,
  unit_id BIGINT UNSIGNED NOT NULL,
  unit_code_snapshot VARCHAR(30) NOT NULL,
  unit_label_snapshot VARCHAR(80) NOT NULL,
  conversion_to_base DECIMAL(18,6) NOT NULL,
  quantity_base DECIMAL(18,6) NOT NULL,
  reason VARCHAR(240) NOT NULL,
  source_id VARCHAR(64) NULL,
  idempotency_key VARCHAR(128) NOT NULL UNIQUE,
  request_hash CHAR(64) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_inventory_movements_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  CONSTRAINT fk_inventory_movements_unit FOREIGN KEY (unit_id) REFERENCES units(id) ON DELETE RESTRICT,
  CONSTRAINT chk_inventory_movements_quantity CHECK (quantity > 0 AND quantity_base > 0 AND conversion_to_base > 0),
  INDEX idx_inventory_movements_product_date (product_id, created_at),
  INDEX idx_inventory_movements_type_date (movement_type, created_at)
) ENGINE=InnoDB;
