"use strict";
/**
 * Database layer.
 * - If DATABASE_URL is set (Railway Postgres plugin adds it automatically),
 *   Ilmora uses PostgreSQL.
 * - Otherwise it uses a built-in SQLite file (DATABASE_PATH, default ./data/ilmora.db),
 *   so the app also runs with zero setup.
 */
const fs = require("fs");
const path = require("path");
const { RESOURCES } = require("./schema");

const usePostgres = /^postgres(ql)?:\/\//.test(process.env.DATABASE_URL || "");
let pgPool = null;
let sqlite = null;

async function init() {
  if (usePostgres) {
    const { Pool } = require("pg");
    pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false },
    });
    await pgPool.query("SELECT 1");
  } else {
    const { DatabaseSync } = require("node:sqlite");
    const file = process.env.DATABASE_PATH || path.join(__dirname, "..", "data", "ilmora.db");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    sqlite = new DatabaseSync(file);
    sqlite.exec("PRAGMA journal_mode = WAL;");
  }
  await createTables();
}

function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

async function all(sql, params = []) {
  if (pgPool) return (await pgPool.query(toPg(sql), params)).rows;
  return sqlite.prepare(sql).all(...params);
}
async function get(sql, params = []) {
  const rows = await all(sql, params);
  return rows[0] || null;
}
async function run(sql, params = []) {
  if (pgPool) {
    const isInsert = /^\s*insert/i.test(sql);
    const res = await pgPool.query(toPg(sql) + (isInsert ? " RETURNING id" : ""), params);
    return { lastID: res.rows[0] ? res.rows[0].id : null, changes: res.rowCount };
  }
  const res = sqlite.prepare(sql).run(...params);
  return { lastID: Number(res.lastInsertRowid), changes: Number(res.changes) };
}

async function addColumnIfMissing(table, column, type) {
  if (usePostgres) {
    await run(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${type}`);
  } else {
    const cols = await all(`PRAGMA table_info(${table})`);
    if (!cols.some(c => c.name === column)) await run(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

async function createTables() {
  const idCol = usePostgres ? "id SERIAL PRIMARY KEY" : "id INTEGER PRIMARY KEY AUTOINCREMENT";
  // Tenants: every school is isolated; the Super Admin controls all schools.
  await run(`CREATE TABLE IF NOT EXISTS schools (
    ${idCol}, name TEXT NOT NULL, code TEXT UNIQUE, city TEXT, phone TEXT, email TEXT,
    plan TEXT DEFAULT 'Standard', status TEXT DEFAULT 'Active',
    created_at TEXT, updated_at TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS users (
    ${idCol}, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'admin',
    school_id INTEGER, created_at TEXT, updated_at TEXT)`);
  await addColumnIfMissing("users", "school_id", "INTEGER");
  await addColumnIfMissing("users", "linked_student", "TEXT");
  await addColumnIfMissing("users", "linked_student_id", "INTEGER");
  await addColumnIfMissing("users", "assigned_classes", "TEXT");
  await run(`CREATE TABLE IF NOT EXISTS sessions (
    ${idCol}, token_hash TEXT UNIQUE NOT NULL, user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL, created_at TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS demo_requests (
    ${idCol}, name TEXT, school TEXT, phone TEXT, size TEXT, message TEXT,
    status TEXT DEFAULT 'New', created_at TEXT, updated_at TEXT)`);
  await run(`CREATE TABLE IF NOT EXISTS activity_log (
    ${idCol}, user_email TEXT, action TEXT, resource TEXT, record_id INTEGER,
    school_id INTEGER, created_at TEXT)`);
  await addColumnIfMissing("activity_log", "school_id", "INTEGER");

  for (const r of RESOURCES) {
    const cols = r.fields.map(fl => `${fl.name} ${fl.type === "number" ? "REAL" : "TEXT"}`).join(", ");
    await run(`CREATE TABLE IF NOT EXISTS ${r.id} (${idCol}, school_id INTEGER, ${cols}, created_at TEXT, updated_at TEXT)`);
    await addColumnIfMissing(r.id, "school_id", "INTEGER");
  }
}

module.exports = { init, all, get, run, usePostgres: () => usePostgres };
