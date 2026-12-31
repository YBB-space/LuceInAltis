-- 적혀 있으면 이 사람에게 먼저 문의해야 쓸 수 있는 물품입니다.
ALTER TABLE items ADD COLUMN keeper TEXT NOT NULL DEFAULT '';
-- 문의할 관리자는 이제 물품마다 적습니다.
DROP TABLE settings;

CREATE TABLE irons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  deleted_at TEXT
);
INSERT INTO irons (name) VALUES ('인두기 1');

-- ended_at이 비어 있으면 지금 쓰는 중입니다.
CREATE TABLE iron_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  iron_id INTEGER NOT NULL,
  iron_name TEXT NOT NULL,
  person TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at TEXT
);
-- 인두기 하나를 두 사람이 동시에 시작하지 못하게 합니다.
CREATE UNIQUE INDEX iron_in_use ON iron_logs (iron_id) WHERE ended_at IS NULL;
