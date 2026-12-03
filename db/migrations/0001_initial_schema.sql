CREATE TABLE IF NOT EXISTS app_users (
  id TEXT PRIMARY KEY,
  legacy_firebase_uid TEXT UNIQUE,
  email TEXT,
  full_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'student'
    CHECK (role IN ('student', 'staff', 'admin')),
  matric_number TEXT,
  phone_number TEXT,
  gender TEXT,
  department TEXT NOT NULL DEFAULT '',
  college TEXT NOT NULL DEFAULT '',
  level TEXT NOT NULL DEFAULT '',
  semester TEXT NOT NULL DEFAULT '',
  session TEXT NOT NULL DEFAULT '',
  profile_image_blob_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS app_users_role_idx ON app_users (role);
CREATE INDEX IF NOT EXISTS app_users_department_idx ON app_users (department);
CREATE UNIQUE INDEX IF NOT EXISTS app_users_email_lower_unique_idx
  ON app_users (lower(email))
  WHERE email IS NOT NULL AND email <> '';

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS departments_name_lower_unique_idx
  ON departments (lower(name));

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS categories_name_lower_unique_idx
  ON categories (lower(name));

CREATE TABLE IF NOT EXISTS staff_profiles (
  user_id TEXT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  phone TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  extra_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS complaints (
  id TEXT PRIMARY KEY,
  legacy_firebase_id TEXT UNIQUE,
  reporter_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  student_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  reporter_name TEXT,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  issue_semester TEXT NOT NULL DEFAULT '',
  issue_session TEXT NOT NULL DEFAULT '',
  issue_level TEXT NOT NULL DEFAULT '',
  anonymous BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'Pending',
  response TEXT NOT NULL DEFAULT '',
  rejection_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS complaints_reporter_created_idx
  ON complaints (reporter_id, created_at DESC);
CREATE INDEX IF NOT EXISTS complaints_student_created_idx
  ON complaints (student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS complaints_status_created_idx
  ON complaints (status, created_at DESC);
CREATE INDEX IF NOT EXISTS complaints_department_created_idx
  ON complaints (department, created_at DESC);

CREATE TABLE IF NOT EXISTS legacy_grievances (
  id TEXT PRIMARY KEY,
  legacy_firebase_id TEXT UNIQUE,
  reporter_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  issue_semester TEXT NOT NULL DEFAULT '',
  issue_session TEXT NOT NULL DEFAULT '',
  issue_level TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Pending',
  anonymous BOOLEAN NOT NULL DEFAULT FALSE,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  extra_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS complaint_attachments (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  blob_pathname TEXT,
  legacy_storage_path TEXT,
  byte_size BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS complaint_attachments_complaint_idx
  ON complaint_attachments (complaint_id);

CREATE TABLE IF NOT EXISTS anonymous_trackers (
  lookup_hash CHAR(64) PRIMARY KEY,
  complaint_id TEXT NOT NULL UNIQUE REFERENCES complaints(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  legacy_firebase_id TEXT UNIQUE,
  complaint_id TEXT REFERENCES complaints(id) ON DELETE SET NULL,
  complaint_title TEXT NOT NULL DEFAULT '',
  response TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'New',
  student_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS responses_student_created_idx
  ON responses (student_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  legacy_firebase_id TEXT UNIQUE,
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  complaint_id TEXT REFERENCES complaints(id) ON DELETE SET NULL,
  message TEXT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notifications_user_created_idx
  ON notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh_key TEXT NOT NULL,
  auth_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx
  ON push_subscriptions (user_id);

CREATE TABLE IF NOT EXISTS flagged_complaints (
  id TEXT PRIMARY KEY,
  complaint_id TEXT REFERENCES complaints(id) ON DELETE SET NULL,
  extra_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
