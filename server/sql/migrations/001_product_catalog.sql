CREATE TABLE IF NOT EXISTS units (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  label VARCHAR(80) NOT NULL,
  dimension ENUM('mass', 'volume', 'count', 'package', 'other') NOT NULL DEFAULT 'other',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS product_categories (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS products (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  sku VARCHAR(64) NULL UNIQUE,
  barcode VARCHAR(128) NULL UNIQUE,
  category_id BIGINT UNSIGNED NULL,
  brand VARCHAR(120) NULL,
  description VARCHAR(500) NULL,
  hsn_code VARCHAR(20) NULL,
  gst_rate DECIMAL(5,2) NULL,
  tax_inclusive TINYINT(1) NOT NULL DEFAULT 0,
  purchase_cost DECIMAL(12,2) NULL,
  selling_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  mrp DECIMAL(12,2) NULL,
  base_unit_id BIGINT UNSIGNED NOT NULL,
  reorder_level DECIMAL(12,3) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES product_categories(id) ON DELETE SET NULL,
  CONSTRAINT fk_products_base_unit FOREIGN KEY (base_unit_id) REFERENCES units(id),
  CONSTRAINT chk_products_gst_rate CHECK (gst_rate IS NULL OR (gst_rate >= 0 AND gst_rate <= 100)),
  CONSTRAINT chk_products_prices CHECK (selling_price >= 0 AND (purchase_cost IS NULL OR purchase_cost >= 0) AND (mrp IS NULL OR mrp >= 0)),
  INDEX idx_products_name (name),
  INDEX idx_products_category_active (category_id, is_active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS product_unit_conversions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  unit_id BIGINT UNSIGNED NOT NULL,
  conversion_to_base DECIMAL(18,6) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_product_unit_conversions_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_product_unit_conversions_unit FOREIGN KEY (unit_id) REFERENCES units(id),
  CONSTRAINT chk_product_unit_conversions_positive CHECK (conversion_to_base > 0),
  UNIQUE KEY uq_product_unit_conversion (product_id, unit_id),
  INDEX idx_product_unit_conversion_unit (unit_id)
) ENGINE=InnoDB;

INSERT IGNORE INTO units (code, label, dimension) VALUES
  ('kg', 'Kilogram', 'mass'),
  ('g', 'Gram', 'mass'),
  ('l', 'Litre', 'volume'),
  ('ml', 'Millilitre', 'volume'),
  ('piece', 'Piece', 'count'),
  ('dozen', 'Dozen', 'count'),
  ('packet', 'Packet', 'package'),
  ('box', 'Box', 'package'),
  ('bottle', 'Bottle', 'package'),
  ('other', 'Other', 'other');
