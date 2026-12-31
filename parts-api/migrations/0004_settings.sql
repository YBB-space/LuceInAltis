-- 관리자 이름처럼 관리자 모드에서 바꾸는 값입니다. 누구나 볼 수 있는 값만 넣습니다.
CREATE TABLE settings (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
