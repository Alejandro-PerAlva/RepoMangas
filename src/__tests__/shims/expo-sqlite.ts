// Sustituto de `expo-sqlite` para tests en Node: misma API asíncrona sobre node:sqlite (SQLite real).
import { DatabaseSync } from 'node:sqlite';

type Params = unknown[];
const flat = (p: Params): any[] => (p.length === 1 && Array.isArray(p[0]) ? (p[0] as any[]) : (p as any[]));

export class SQLiteDatabase {
  raw: DatabaseSync;
  constructor(raw: DatabaseSync) {
    this.raw = raw;
  }
  async execAsync(sql: string) { this.raw.exec(sql); }
  async runAsync(sql: string, ...p: Params) {
    const r = this.raw.prepare(sql).run(...flat(p));
    return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
  }
  async getAllAsync<T = any>(sql: string, ...p: Params): Promise<T[]> {
    return this.raw.prepare(sql).all(...flat(p)) as T[];
  }
  async getFirstAsync<T = any>(sql: string, ...p: Params): Promise<T | null> {
    return (this.raw.prepare(sql).get(...flat(p)) as T | undefined) ?? null;
  }
  async withTransactionAsync(fn: () => Promise<void>) {
    this.raw.exec('BEGIN');
    try {
      await fn();
      this.raw.exec('COMMIT');
    } catch (e) {
      this.raw.exec('ROLLBACK');
      throw e;
    }
  }
}

export async function openDatabaseAsync(_name: string) {
  const g = globalThis as any;
  g.__testDb ??= new DatabaseSync(':memory:');
  return new SQLiteDatabase(g.__testDb);
}
