-- Ta2lk Video Intelligence v1 metadata schema.
-- Media binaries stay on the local workstation; D1 stores metadata and evidence references only.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS vi_sources (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('instagram','tiktok','other')),
  source_url TEXT NOT NULL, creator_handle TEXT, speaker_name TEXT, title TEXT,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','rights_pending','rights_verified','rights_rejected','rights_expired','archived')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_vi_sources_owner_created ON vi_sources(owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS vi_rights_grants (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, source_id TEXT NOT NULL,
  rights_holder TEXT NOT NULL, evidence_ref TEXT NOT NULL, evidence_sha256 TEXT,
  verified_at TEXT NOT NULL, valid_from TEXT, expires_at TEXT,
  allowed_platforms_json TEXT NOT NULL CHECK (json_valid(allowed_platforms_json)),
  allows_editing INTEGER NOT NULL DEFAULT 0 CHECK (allows_editing IN (0,1)),
  allows_translation INTEGER NOT NULL DEFAULT 0 CHECK (allows_translation IN (0,1)),
  allows_commercial_use INTEGER NOT NULL DEFAULT 0 CHECK (allows_commercial_use IN (0,1)),
  restrictions TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending','active','rejected','expired','revoked')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (source_id) REFERENCES vi_sources(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_vi_rights_owner_source ON vi_rights_grants(owner_id, source_id, status);

CREATE TABLE IF NOT EXISTS vi_candidates (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, source_id TEXT NOT NULL, rights_grant_id TEXT NOT NULL,
  source_in_ms INTEGER NOT NULL DEFAULT 0 CHECK (source_in_ms >= 0),
  source_out_ms INTEGER NOT NULL CHECK (source_out_ms > source_in_ms),
  target_message TEXT NOT NULL, originality_note TEXT,
  language_from TEXT NOT NULL DEFAULT 'en', language_to TEXT NOT NULL DEFAULT 'ar',
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','blocked_rights','processing','awaiting_approval','approved','rejected','failed','published')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (source_id) REFERENCES vi_sources(id) ON DELETE CASCADE,
  FOREIGN KEY (rights_grant_id) REFERENCES vi_rights_grants(id)
);
CREATE INDEX IF NOT EXISTS idx_vi_candidates_owner_status ON vi_candidates(owner_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS vi_jobs (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, candidate_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','transcribing','transcribed','translating','translated','rendering','quality_check','awaiting_approval','approved','rejected','failed','cancelled')),
  worker_id TEXT, attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  error_code TEXT, error_message TEXT, started_at TEXT, finished_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (candidate_id) REFERENCES vi_candidates(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_vi_jobs_owner_status ON vi_jobs(owner_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS vi_assets (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, job_id TEXT NOT NULL,
  asset_type TEXT NOT NULL CHECK (asset_type IN ('source_copy','transcript','translation','subtitle','render','thumbnail','manifest','publish_package')),
  local_relpath TEXT NOT NULL, sha256 TEXT NOT NULL, mime_type TEXT, size_bytes INTEGER,
  duration_ms INTEGER, width INTEGER, height INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (job_id) REFERENCES vi_jobs(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_vi_assets_owner_job ON vi_assets(owner_id, job_id);

CREATE TABLE IF NOT EXISTS vi_approvals (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, job_id TEXT NOT NULL, asset_sha256 TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved','rejected')),
  reviewer_note TEXT, decided_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (job_id) REFERENCES vi_jobs(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_vi_approvals_owner_job ON vi_approvals(owner_id, job_id, decided_at DESC);

CREATE TABLE IF NOT EXISTS vi_publish_attempts (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, job_id TEXT NOT NULL, approval_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('instagram','tiktok')),
  status TEXT NOT NULL DEFAULT 'prepared' CHECK (status IN ('prepared','manual_published','api_published','failed','cancelled')),
  platform_post_id TEXT, published_at TEXT, notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (job_id) REFERENCES vi_jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (approval_id) REFERENCES vi_approvals(id)
);
CREATE INDEX IF NOT EXISTS idx_vi_publish_owner_job ON vi_publish_attempts(owner_id, job_id);

CREATE TABLE IF NOT EXISTS vi_audit_events (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
  event_type TEXT NOT NULL, details_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_vi_audit_owner_created ON vi_audit_events(owner_id, created_at DESC);