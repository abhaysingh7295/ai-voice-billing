CREATE TABLE IF NOT EXISTS voice_settings (
  id TINYINT UNSIGNED PRIMARY KEY,
  provider ENUM('local','openai','gemini','sarvam') NOT NULL DEFAULT 'local',
  language_code VARCHAR(10) NOT NULL DEFAULT 'auto',
  credentials JSON NOT NULL,
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT chk_voice_settings_singleton CHECK (id = 1)
) ENGINE=InnoDB;

INSERT IGNORE INTO voice_settings (id, credentials) VALUES (1, '{}');
