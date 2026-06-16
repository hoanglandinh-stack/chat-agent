import Database from 'better-sqlite3';
import fs from 'fs';
import { config } from '../config.js';

let _db: Database.Database | null = null;

const MIGRATION_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY,
  email       TEXT NOT NULL UNIQUE,
  username    TEXT NOT NULL UNIQUE,
  password    TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'USER' CHECK(role IN ('USER','ADMIN')),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  INTEGER NOT NULL
);

INSERT OR IGNORE INTO settings VALUES ('base_url',      'https://api.openai.com/v1',    unixepoch()*1000);
INSERT OR IGNORE INTO settings VALUES ('api_key',       '',                              unixepoch()*1000);
INSERT OR IGNORE INTO settings VALUES ('model',         'gpt-4o-mini',                   unixepoch()*1000);
INSERT OR IGNORE INTO settings VALUES ('vision_model',  '',                              unixepoch()*1000);
INSERT OR IGNORE INTO settings VALUES ('temperature',   '0.7',                           unixepoch()*1000);
INSERT OR IGNORE INTO settings VALUES ('system_prompt', 'You are a helpful assistant.',  unixepoch()*1000);

CREATE TABLE IF NOT EXISTS skills (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  version      TEXT NOT NULL DEFAULT '1.0.0',
  author       TEXT NOT NULL DEFAULT '',
  enabled      INTEGER NOT NULL DEFAULT 1,
  skill_md     TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS skill_resources (
  id         TEXT PRIMARY KEY,
  skill_id   TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  filename   TEXT NOT NULL,
  mime_type  TEXT NOT NULL DEFAULT 'application/octet-stream',
  size       INTEGER NOT NULL,
  data       BLOB NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  id            TEXT PRIMARY KEY,
  filename      TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type     TEXT NOT NULL,
  size          INTEGER NOT NULL,
  content       TEXT NOT NULL,
  file_path     TEXT,
  uploaded_by   TEXT NOT NULL REFERENCES users(id),
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chats (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL DEFAULT 'New Chat',
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chats_user ON chats(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id           TEXT PRIMARY KEY,
  chat_id      TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
  role         TEXT NOT NULL CHECK(role IN ('user','assistant','system')),
  content      TEXT NOT NULL,
  document_ids TEXT,
  created_at   INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat_id, created_at ASC);
`;

export function getDb(): Database.Database {
  if (!_db) {
    fs.mkdirSync(config.dataDir, { recursive: true });
    _db = new Database(`${config.dataDir}/app.db`);
    _db.pragma('journal_mode = WAL');
    _db.pragma('foreign_keys = ON');
    _db.exec(MIGRATION_SQL);
    // Add document_ids column to existing messages (idempotent)
    const msgCols = _db.prepare('PRAGMA table_info(messages)').all() as { name: string }[];
    if (!msgCols.some((c) => c.name === 'document_ids')) {
      _db.exec('ALTER TABLE messages ADD COLUMN document_ids TEXT');
    }
    // Add file_path column to existing documents (idempotent)
    const docCols = _db.prepare('PRAGMA table_info(documents)').all() as { name: string }[];
    if (!docCols.some((c) => c.name === 'file_path')) {
      _db.exec('ALTER TABLE documents ADD COLUMN file_path TEXT');
    }
    // Ensure vision_model setting exists for existing DBs
    _db.exec(`INSERT OR IGNORE INTO settings VALUES ('vision_model', '', unixepoch()*1000)`);
  }
  return _db;
}

export function getSettings(): Record<string, string> {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}
