-- 전원 장치(ESP32)를 연결한 인두기. device_hash는 연결 키의 SHA-256이고, 비어 있으면 장치가 없는 인두기입니다.
ALTER TABLE irons ADD COLUMN device_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE irons ADD COLUMN seen_at TEXT;
ALTER TABLE irons ADD COLUMN relay_on INTEGER NOT NULL DEFAULT 0;
-- powered_at: 사람이 버튼을 눌러 전원이 처음 켜진 시각. ended_by: 사람이 아닌 장치가 끝낸 이유.
ALTER TABLE iron_logs ADD COLUMN powered_at TEXT;
ALTER TABLE iron_logs ADD COLUMN ended_by TEXT NOT NULL DEFAULT '';
