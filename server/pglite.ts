import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import type { Pool } from './db.ts';

// Postgres внутри процесса — для разработки и тестов, ставить ничего не нужно. Соединение одно, поэтому к нему очередь.
export async function pglitePool(dir?: string): Promise<Pool> {
  const db = new PGlite(dir);
  const { rows } = await db.query<{ t: string | null }>(`SELECT to_regclass('users')::text AS t`);
  if (!rows[0].t) {
    const sql = resolve(import.meta.dirname, '../netlify/database/migrations');
    for (const f of readdirSync(sql).sort()) await db.exec(readFileSync(resolve(sql, f), 'utf8'));
  }
  let tail: Promise<void> = Promise.resolve();
  const take = async () => {
    const prev = tail;
    let free!: () => void;
    tail = new Promise((r) => { free = r; });
    await prev;
    return free;
  };
  const query = (sql: string, args?: unknown[]) => db.query<any>(sql, args);
  return {
    async query(sql, args) { const free = await take(); try { return await query(sql, args); } finally { free(); } },
    async connect() { const free = await take(); return { query, release: free }; },
  };
}
