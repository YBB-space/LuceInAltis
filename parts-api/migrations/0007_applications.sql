CREATE TABLE applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  gender TEXT NOT NULL,
  military_status TEXT NOT NULL DEFAULT '',
  student_id TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  track TEXT NOT NULL,
  introduction TEXT NOT NULL,
  motivation TEXT NOT NULL,
  desired_activities TEXT NOT NULL,
  consent_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'reviewing', 'interview', 'accepted', 'declined')),
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX applications_submitted_at_idx ON applications (submitted_at DESC);
-- 0005 removed the former inventory settings table. Recreate it for public-site switches.
CREATE TABLE IF NOT EXISTS settings (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT OR IGNORE INTO settings (name, value) VALUES ('recruitment_open', '0');
CREATE TABLE join_admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
