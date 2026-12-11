import { closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const emptyStudio = {
  state: {
    version: 1,
    customers: [],
    appointments: [],
    proposals: [],
    orders: [],
    measurements: [],
    questions: [],
  },
  requests: [],
  quotes: [],
};

export function openAccountStore(filename) {
  if (filename !== ':memory:') {
    filename = resolve(filename);
    mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
    closeSync(openSync(filename, 'a', 0o600));
  }

  const database = new DatabaseSync(filename);
  database.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('customer', 'employee')),
      account_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      employee_version TEXT
    );
    CREATE INDEX IF NOT EXISTS session_expiry ON sessions (expires_at);
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS studio (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      document TEXT NOT NULL
    );
  `);
  database.prepare('INSERT OR IGNORE INTO studio (id, document) VALUES (1, ?)').run(JSON.stringify(emptyStudio));

  const accountById = database.prepare('SELECT * FROM accounts WHERE id = ?');
  const accountByEmail = database.prepare('SELECT * FROM accounts WHERE email = ?');
  const addAccount = database.prepare('INSERT INTO accounts (id, email, password_hash) VALUES (?, ?, ?)');
  const addSession = database.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?, ?)');
  const findSession = database.prepare('SELECT * FROM sessions WHERE token_hash = ? AND expires_at > ?');
  const removeSession = database.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const removeExpiredSessions = database.prepare('DELETE FROM sessions WHERE expires_at <= ?');
  const readSetting = database.prepare('SELECT value FROM settings WHERE key = ?');
  const writeSetting = database.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);
  const readStudio = database.prepare('SELECT document FROM studio WHERE id = 1');
  const writeStudio = database.prepare('UPDATE studio SET document = ? WHERE id = 1');

  function transaction(callback) {
    database.exec('BEGIN IMMEDIATE');
    try {
      const result = callback();
      database.exec('COMMIT');
      return result;
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }

  function loadStudio() {
    return JSON.parse(readStudio.get().document);
  }

  function updateStudio(callback) {
    return transaction(() => {
      const studio = loadStudio();
      const result = callback(studio);
      writeStudio.run(JSON.stringify(studio));
      return result;
    });
  }

  return {
    database,
    transaction,
    loadStudio,
    updateStudio,
    accountById: id => accountById.get(id),
    accountByEmail: email => accountByEmail.get(email),
    addAccount: (id, email, passwordHash) => addAccount.run(id, email, passwordHash),
    addSession: (hash, user, expires, version) => {
      removeExpiredSessions.run(Date.now());
      addSession.run(hash, user.role, user.id, expires, version);
    },
    findSession: hash => findSession.get(hash, Date.now()),
    removeSession: hash => removeSession.run(hash),
    setting: key => readSetting.get(key)?.value,
    setSetting: (key, value) => writeSetting.run(key, value),
    removeEmployeeSessions: () => database.exec("DELETE FROM sessions WHERE role = 'employee'"),
    close: () => database.close(),
  };
}
