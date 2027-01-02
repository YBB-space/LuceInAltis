-- 변경 기록 한 줄만 되돌릴 때 쓰는 값입니다. 되돌릴 수 없는 기록은 비어 있습니다.
ALTER TABLE admin_logs ADD COLUMN undo TEXT;
ALTER TABLE admin_logs ADD COLUMN undone_at TEXT;
