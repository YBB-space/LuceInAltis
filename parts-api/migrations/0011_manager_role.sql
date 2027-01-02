-- 최고 관리자(owner)와 팀장(lead) 사이에 관리자(manager)를 더합니다.
-- SQLite는 CHECK를 고칠 수 없어 표를 새로 만들고 계정을 그대로 옮깁니다.
CREATE TABLE join_admins_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  role TEXT NOT NULL DEFAULT 'lead' CHECK (role IN ('owner', 'manager', 'lead'))
);
INSERT INTO join_admins_new (id, username, password_salt, password_hash, created_at, role)
  SELECT id, username, password_salt, password_hash, created_at, role FROM join_admins;
DROP TABLE join_admins;
ALTER TABLE join_admins_new RENAME TO join_admins;
