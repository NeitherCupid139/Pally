-- Account-scope cloud devices and keep short-lived, opaque pairing invites.
-- Existing rows stay unowned; they cannot be adopted safely without proving ownership.
ALTER TABLE devices ADD COLUMN owner_id TEXT REFERENCES "user" (id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS devices_owner_created_idx ON devices (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS device_pairings (
    id_hash    TEXT PRIMARY KEY,
    owner_id   TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
    device_id  TEXT NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
    ciphertext TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    claimed_at INTEGER
);
CREATE INDEX IF NOT EXISTS device_pairings_expiry_idx ON device_pairings (expires_at, claimed_at);
