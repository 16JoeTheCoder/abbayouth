// Minimal in-memory D1 for tests (node:sqlite): prepare/bind/first/all/run and atomic batch.
// Applies the real migrations so the schema matches production.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

const isRead = (sql) => /^\s*(SELECT|WITH|PRAGMA)/i.test(sql) || /\bRETURNING\b/i.test(sql);

export function makeDB() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync('apps/sektor/src/host/abbayouth/migrations').sort()) db.exec(readFileSync('apps/sektor/src/host/abbayouth/migrations/' + f, 'utf8'));
  const stmt = (sql, args = []) => ({
    sql,
    args,
    bind: (...a) => stmt(sql, a),
    async first(col) {
      const r = db.prepare(sql).get(...args) ?? null;
      return col && r ? r[col] : r;
    },
    async all() {
      return { results: db.prepare(sql).all(...args), success: true, meta: {} };
    },
    async run() {
      const r = db.prepare(sql).run(...args);
      return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    },
    exec() {
      if (isRead(sql)) return { results: db.prepare(sql).all(...args), success: true, meta: {} };
      const r = db.prepare(sql).run(...args);
      return { results: [], success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    },
  });
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN');
      try {
        const out = list.map((s) => s.exec());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    async exec(sql) {
      db.exec(sql);
    },
  };
}

export const userWith = (email, ...roles) => ({ email, roles, has: (...want) => want.some((w) => roles.includes(w)) || roles.includes('creator') });

// ctx whose waitUntil promises can be awaited.
export function makeCtx() {
  const p = [];
  return { waitUntil: (x) => p.push(x), passThroughOnException() {}, done: () => Promise.all(p) };
}
