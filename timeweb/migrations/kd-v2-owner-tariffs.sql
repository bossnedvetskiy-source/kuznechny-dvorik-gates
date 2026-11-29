-- Explicit migration ONLY on authorized isolated database. Never auto-run.
CREATE TABLE IF NOT EXISTS kd_v2_owner_tariff_revisions (
 revision INT UNSIGNED NOT NULL PRIMARY KEY,
 previous_revision INT UNSIGNED NOT NULL UNIQUE,
 effective_date DATE NOT NULL,
 source_label VARCHAR(200) NOT NULL,
 entries_json MEDIUMTEXT NOT NULL,
 created_by VARCHAR(160) NOT NULL,
 created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
