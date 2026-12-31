CREATE TABLE items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  location TEXT NOT NULL,          -- 보관 위치 (엑셀의 시트 이름)
  slot TEXT NOT NULL DEFAULT '',   -- 칸 (엑셀의 number)
  type TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL DEFAULT '',
  value TEXT NOT NULL DEFAULT '',
  qty INTEGER,                     -- NULL이면 수량을 아직 모름
  tags TEXT NOT NULL DEFAULT '',   -- 검색용 키워드 (비우면 AI가 채움)
  note TEXT NOT NULL DEFAULT '',
  vector TEXT,                     -- 뜻 검색용 벡터 (NULL이면 다시 계산)
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TEXT
);
