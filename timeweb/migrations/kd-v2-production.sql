-- Explicit migration, only on approved isolated database. Never auto-run.
-- Tasks come only from an approved server-side release basis; client drafts cannot issue them.
CREATE TABLE IF NOT EXISTS kd_v2_tasks (
 id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 order_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 configuration_revision INT UNSIGNED NOT NULL,
 contract_revision INT UNSIGNED NOT NULL,
 item_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 operation VARCHAR(24) NOT NULL,
 eligible_role VARCHAR(24) NOT NULL,
 order_number VARCHAR(80) NOT NULL,
 title VARCHAR(180) NOT NULL,
 drawing_revision VARCHAR(80) NOT NULL,
 depends_on VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NULL,
 active TINYINT(1) NOT NULL DEFAULT 1,
 revision INT UNSIGNED NOT NULL DEFAULT 0,
 status VARCHAR(24) NOT NULL DEFAULT 'waiting',
 assignee_id INT UNSIGNED NULL,
 due_date DATE NULL,
 last_reason VARCHAR(250) NULL,
 tariff_revision VARCHAR(80) NULL,
 amount_kop BIGINT UNSIGNED NULL,
 accepted_at DATETIME(6) NULL,
 UNIQUE KEY uq_task_scope (order_id,configuration_revision,contract_revision,item_id,operation),
 KEY idx_task_assignee (assignee_id,active),
 KEY idx_task_order (order_id,configuration_revision,contract_revision)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kd_v2_task_events (
 task_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 actor_key VARCHAR(160) NOT NULL,
 actor_role VARCHAR(24) NOT NULL,
 payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 action VARCHAR(24) NOT NULL,
 result_revision INT UNSIGNED NOT NULL,
 detail_json TEXT NOT NULL,
 created_at DATETIME(6) NOT NULL,
 PRIMARY KEY (task_id,request_id),
 UNIQUE KEY uq_task_revision (task_id,result_revision),
 CONSTRAINT fk_kd_v2_task_event FOREIGN KEY (task_id) REFERENCES kd_v2_tasks(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A compact immutable release basis, NOT another order/contract register.
-- A future trusted contract/engineering approval service must populate this
-- only after checking the authoritative current order, signed contract and
-- approved drawing versions. No endpoint creates or edits the basis.
CREATE TABLE IF NOT EXISTS kd_v2_release_basis (
 order_id VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 configuration_revision INT UNSIGNED NOT NULL,
 contract_revision INT UNSIGNED NOT NULL,
 order_number VARCHAR(80) NOT NULL,
 signed_contract_ref VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 approved_by VARCHAR(160) NOT NULL,
 approved_at DATETIME(6) NOT NULL,
 operations_json MEDIUMTEXT NOT NULL,
 released_by VARCHAR(160) NULL,
 released_at DATETIME(6) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
