CREATE TABLE IF NOT EXISTS product_voice_aliases (
  phrase VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  CONSTRAINT fk_voice_alias_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
