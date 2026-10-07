-- Additive and rerunnable. Existing reports remain unowned; never claim them automatically.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS auth_user (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
 email_verified BOOLEAN NOT NULL DEFAULT false, image TEXT,
 created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_session (
 id TEXT PRIMARY KEY, expires_at TIMESTAMPTZ NOT NULL, token TEXT NOT NULL UNIQUE,
 created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL,
 ip_address TEXT, user_agent TEXT, user_id TEXT NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS auth_session_user_idx ON auth_session(user_id);
CREATE TABLE IF NOT EXISTS auth_account (
 id TEXT PRIMARY KEY, account_id TEXT NOT NULL, provider_id TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
 access_token TEXT, refresh_token TEXT, id_token TEXT,
 access_token_expires_at TIMESTAMPTZ, refresh_token_expires_at TIMESTAMPTZ,
 scope TEXT, password TEXT, created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL,
 UNIQUE(provider_id,account_id)
);
CREATE INDEX IF NOT EXISTS auth_account_user_idx ON auth_account(user_id);
CREATE TABLE IF NOT EXISTS auth_verification (
 id TEXT PRIMARY KEY, identifier TEXT NOT NULL, value TEXT NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_verification_identifier_idx ON auth_verification(identifier);
CREATE TABLE IF NOT EXISTS auth_rate_limit (key TEXT PRIMARY KEY, count INTEGER NOT NULL, start_ms BIGINT NOT NULL);
ALTER TABLE user_reports ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES auth_user(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS user_reports_user_idx ON user_reports(user_id);
