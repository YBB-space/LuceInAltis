-- 최고 관리자가 아이디와 권한을 정해 두면, 받은 사람이 링크에서 비밀번호를 정해 가입합니다.
-- 링크의 값은 해시만 남겨서, 데이터베이스를 봐도 링크를 만들 수 없습니다.
CREATE TABLE admin_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'manager', 'lead')),
  inviter_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL
);
