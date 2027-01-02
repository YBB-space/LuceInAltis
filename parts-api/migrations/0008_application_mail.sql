-- 접수 확인 메일 결과. ''은 보내지 않음, sent는 보냄, failed는 실패입니다.
ALTER TABLE applications ADD COLUMN mail_status TEXT NOT NULL DEFAULT '';
