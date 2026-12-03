CREATE TABLE IF NOT EXISTS link_imports (
 id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES accounts(id), source_id TEXT NOT NULL,
 payload TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL,
 UNIQUE(owner_id,source_id)
);
CREATE TABLE IF NOT EXISTS link_publications (
 source_id TEXT PRIMARY KEY, import_id TEXT NOT NULL, owner_id TEXT NOT NULL,
 payload TEXT NOT NULL, updated_at TEXT NOT NULL
);
-- Transaction guard: NOT NULL failure rolls back publication when a draft revision is stale.
CREATE TABLE IF NOT EXISTS link_import_guard (id TEXT PRIMARY KEY NOT NULL);
