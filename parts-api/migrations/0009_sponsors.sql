-- 스폰서 목록. position이 작을수록 앞에 나옵니다.
-- logo와 mail_logo는 사이트 안의 파일 경로(assets/…)이거나, 운영자 페이지에서 올린 PNG를 base64로 적은 글자입니다.
-- mail_logo는 메일 앱이 색을 바꿀 수 없어서 어두운 배경에 흰색 로고를 미리 얹어 둔 그림입니다.
CREATE TABLE sponsors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  logo TEXT NOT NULL,
  mail_logo TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  position INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
INSERT INTO sponsors (name, url, logo, mail_logo, width, height, position) VALUES
  ('INNOSPACE', 'https://www.innospc.com/', 'assets/images/partner-innospace.png', 'assets/images/email/sponsor-innospace.png', 1064, 336, 1),
  ('EasyEDA', 'https://easyeda.com/', 'assets/images/partner-easyeda.png', 'assets/images/email/sponsor-easyeda.png', 1676, 338, 2),
  ('JLCPCB', 'https://jlcpcb.com/', 'assets/images/partner-jlcpcb.png', 'assets/images/email/sponsor-jlcpcb.png', 1200, 247, 3),
  ('Ansys', 'https://www.ansys.com/', 'assets/images/partner-ansys.png', 'assets/images/email/sponsor-ansys.png', 716, 223, 4),
  ('Composite Park', 'https://www.composite-park.co.kr/', 'assets/images/partner-composite.png', 'assets/images/email/sponsor-composite.png', 821, 807, 5),
  ('SJQ', 'https://www.sjqcase.com/', 'assets/images/partner-sjq.png', 'assets/images/email/sponsor-sjq.png', 737, 1222, 6);
