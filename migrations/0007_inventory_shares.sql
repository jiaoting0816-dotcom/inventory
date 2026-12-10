CREATE TABLE IF NOT EXISTS inventory_share_settings (
  owner_id TEXT PRIMARY KEY REFERENCES accounts(id),
  paused INTEGER NOT NULL DEFAULT 0 CHECK(paused IN (0,1))
);
CREATE TABLE IF NOT EXISTS inventory_share_grants (
  owner_id TEXT NOT NULL REFERENCES accounts(id),
  viewer_id TEXT NOT NULL REFERENCES accounts(id),
  scope TEXT NOT NULL CHECK(scope IN ('all','selected')),
  anchors TEXT NOT NULL,
  PRIMARY KEY(owner_id,viewer_id),
  CHECK(owner_id <> viewer_id)
);
CREATE INDEX IF NOT EXISTS inventory_share_viewer ON inventory_share_grants(viewer_id);
CREATE TABLE IF NOT EXISTS inventory_image_corrections (
  owner_id TEXT NOT NULL REFERENCES accounts(id),
  item_id INTEGER NOT NULL,
  variant_id TEXT NOT NULL,
  outdated_url TEXT NOT NULL,
  source_ref TEXT NOT NULL,
  reason TEXT NOT NULL,
  verified_at TEXT NOT NULL,
  PRIMARY KEY(owner_id,item_id,variant_id,outdated_url)
);
