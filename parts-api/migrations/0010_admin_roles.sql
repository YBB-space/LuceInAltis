-- owner는 최고 관리자(모든 메뉴), lead는 팀장(지원서 보기만)입니다.
-- 역할을 빠뜨리고 만든 계정이 모든 권한을 갖지 않도록 기본값은 lead로 두고, 지금 있는 계정만 owner로 바꿉니다.
ALTER TABLE join_admins ADD COLUMN role TEXT NOT NULL DEFAULT 'lead' CHECK (role IN ('owner', 'lead'));
UPDATE join_admins SET role = 'owner';
