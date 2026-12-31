-- 누가 무엇을 가져다 썼는지 남기는 기록. 물품이 바뀌거나 지워져도 그대로 남도록 이름과 위치를 함께 적습니다.
CREATE TABLE use_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  item_name TEXT NOT NULL,
  location TEXT NOT NULL,
  person TEXT NOT NULL,
  qty INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
