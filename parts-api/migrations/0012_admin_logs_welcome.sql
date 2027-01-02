-- 운영자 페이지에서 바꾼 내용입니다. 계정을 지우거나 아이디를 바꿔도 그때의 이름이 남도록 글자로 적어 둡니다.
CREATE TABLE admin_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  role TEXT NOT NULL,
  area TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- 처음 로그인한 계정에 안내를 한 번만 보여 주려고, 안내를 닫은 때를 적습니다.
ALTER TABLE join_admins ADD COLUMN welcomed_at TEXT;
