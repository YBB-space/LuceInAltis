-- 하루 사용량. 무료 한도를 넘기기 전에 스스로 멈추려고 셉니다. 날짜는 Cloudflare 한도와 같은 UTC 기준입니다.
CREATE TABLE daily (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  used REAL NOT NULL,
  PRIMARY KEY (day, name)
);
