import * as SQLite from 'expo-sqlite';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS works (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  original_title TEXT,
  genre TEXT,
  synopsis TEXT
);
CREATE TABLE IF NOT EXISTS authors (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS work_authors (
  work_id INTEGER NOT NULL,
  author_id INTEGER NOT NULL,
  role TEXT NOT NULL,
  PRIMARY KEY (work_id, author_id, role)
);
CREATE TABLE IF NOT EXISTS editions (
  id INTEGER PRIMARY KEY,
  work_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  publisher_id INTEGER,
  publisher TEXT,
  format TEXT,
  size TEXT,
  reading_dir TEXT,
  status TEXT NOT NULL DEFAULT 'Desconocido',
  total_jp INTEGER,
  total_es INTEGER,
  status_jp TEXT,
  origin_lang TEXT,
  followed INTEGER NOT NULL DEFAULT 0,
  scraped_at INTEGER NOT NULL DEFAULT 0,
  code TEXT
);
CREATE TABLE IF NOT EXISTS volumes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  edition_id INTEGER NOT NULL,
  number INTEGER NOT NULL,
  title TEXT NOT NULL,
  release_date TEXT,
  release_date_approx INTEGER NOT NULL DEFAULT 0,
  price REAL,
  pages INTEGER,
  cover_url TEXT,
  is_pack INTEGER NOT NULL DEFAULT 0,
  phase INTEGER NOT NULL DEFAULT 0,
  UNIQUE (edition_id, number)
);
CREATE TABLE IF NOT EXISTS user_volume_state (
  volume_id INTEGER PRIMARY KEY,
  owned INTEGER NOT NULL DEFAULT 0,
  wishlisted INTEGER NOT NULL DEFAULT 0,
  read INTEGER NOT NULL DEFAULT 0,
  tag TEXT,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS releases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  edition_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  number INTEGER,
  date TEXT NOT NULL,
  date_approx INTEGER NOT NULL DEFAULT 0,
  publisher TEXT NOT NULL,
  cover_url TEXT,
  UNIQUE (edition_id, title, date)
);
CREATE TABLE IF NOT EXISTS author_editions (
  author_id INTEGER NOT NULL,
  edition_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  cover_url TEXT,
  PRIMARY KEY (author_id, edition_id)
);
CREATE TABLE IF NOT EXISTS publisher_editions (
  publisher_id INTEGER NOT NULL,
  edition_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  cover_url TEXT,
  PRIMARY KEY (publisher_id, edition_id)
);
CREATE TABLE IF NOT EXISTS publishers (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE INDEX IF NOT EXISTS idx_vol_ed ON volumes(edition_id);
CREATE INDEX IF NOT EXISTS idx_rel_date ON releases(date);
CREATE INDEX IF NOT EXISTS idx_rel_ed_date ON releases(edition_id, date);
CREATE INDEX IF NOT EXISTS idx_uvs_owned_read ON user_volume_state(owned, read);
`;

/** Limpia cachés con ids de la web antigua (autores, editoriales, calendario) y fuerza re-descarga de fichas. */
export const LEGACY_RESET_SQL = `
DELETE FROM work_authors;
DELETE FROM authors;
DELETE FROM publishers;
DELETE FROM author_editions;
DELETE FROM publisher_editions;
DELETE FROM releases;
DELETE FROM meta WHERE key LIKE 'rel_%';
UPDATE editions SET publisher_id = NULL, scraped_at = 0;
`;

async function ensureColumn(db: SQLite.SQLiteDatabase, table: string, col: string, ddl: string) {
  const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === col)) {
    await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
  }
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('repomangas.db');
      await db.execAsync(SCHEMA);
      let v = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;

      if (v < 2) {
        await ensureColumn(db, 'volumes', 'is_pack', 'INTEGER NOT NULL DEFAULT 0');
        await db.execAsync(
          'DELETE FROM volumes WHERE id NOT IN (SELECT volume_id FROM user_volume_state); UPDATE editions SET scraped_at = 0; PRAGMA user_version = 2;'
        );
        v = 2;
      }
      if (v < 3) {
        await ensureColumn(db, 'editions', 'status_jp', 'TEXT');
        await ensureColumn(db, 'editions', 'origin_lang', 'TEXT');
        await db.execAsync(
          "UPDATE editions SET status = CASE status WHEN 'En curso' THEN 'Abierta' WHEN 'Finalizada' THEN 'Cerrada' ELSE status END, scraped_at = 0; PRAGMA user_version = 3;"
        );
        v = 3;
      }
      if (v < 4) {
        await ensureColumn(db, 'volumes', 'phase', 'INTEGER NOT NULL DEFAULT 0');
        await db.execAsync('UPDATE editions SET scraped_at = 0; PRAGMA user_version = 4;');
        v = 4;
      }
      if (v < 5) {
        await db.execAsync(
          `UPDATE editions SET followed = 1 WHERE id IN (
             SELECT v.edition_id FROM volumes v JOIN user_volume_state s ON s.volume_id = v.id WHERE s.wishlisted = 1
           );
           UPDATE user_volume_state SET wishlisted = 0, tag = NULL;
           PRAGMA user_version = 5;`
        );
        v = 5;
      }
      if (v < 6) {
        await ensureColumn(db, 'volumes', 'release_date_approx', 'INTEGER NOT NULL DEFAULT 0');
        // Refrescar formatos completos y fechas aproximadas al reabrir series activas sin perder datos del usuario
        await db.execAsync(
          `UPDATE editions SET scraped_at = 0 WHERE status IN ('Abierta', 'Desconocido', 'Pausada', 'Cancelada');
           PRAGMA user_version = 6;`
        );
        v = 6;
      }
      if (v < 7) {
        // Rediseño de listadomanga.es: los ids numéricos antiguos ya no existen (ahora hay un código por entidad).
        // Las ediciones del usuario conservan su id y reciben su `code` al re-descargarse; el resto son cachés regenerables.
        await ensureColumn(db, 'editions', 'code', 'TEXT');
        await db.execAsync(`${LEGACY_RESET_SQL} PRAGMA user_version = 7;`);
        v = 7;
      }
      if (v < 8) {
        await ensureColumn(db, 'releases', 'date_approx', 'INTEGER NOT NULL DEFAULT 0');
        await ensureColumn(db, 'publisher_editions', 'cover_url', 'TEXT');
        await db.execAsync('PRAGMA user_version = 8;');
        v = 8;
      }
      await db.execAsync('CREATE INDEX IF NOT EXISTS idx_vol_ed_pack ON volumes(edition_id, is_pack, phase);');
      await db.execAsync('CREATE INDEX IF NOT EXISTS idx_ed_code ON editions(code);');
      return db;
    })().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

// --- channel-based reactive invalidation ---
export type DbChannel = 'editions' | 'volumes' | 'releases' | 'authors' | 'publishers' | 'all';

const ALL_CHANNELS: DbChannel[] = ['editions', 'volumes', 'releases', 'authors', 'publishers', 'all'];
const versions: Record<DbChannel, number> = {
  editions: 0,
  volumes: 0,
  releases: 0,
  authors: 0,
  publishers: 0,
  all: 0,
};
const listeners: Record<DbChannel, Set<() => void>> = {
  editions: new Set(),
  volumes: new Set(),
  releases: new Set(),
  authors: new Set(),
  publishers: new Set(),
  all: new Set(),
};

export function dbSubscribe(channels: DbChannel[], listener: () => void) {
  const unique = channels.length ? [...new Set(channels)] : (['all'] as DbChannel[]);
  unique.forEach((c) => listeners[c].add(listener));
  return () => {
    unique.forEach((c) => listeners[c].delete(listener));
  };
}

export function dbVersion(channels: DbChannel[]): number {
  const unique = channels.length ? channels : (['all'] as DbChannel[]);
  let sum = 0;
  for (const c of unique) sum += versions[c];
  return sum;
}

export function bump(...channels: DbChannel[]) {
  const targets = !channels.length || channels.includes('all') ? ALL_CHANNELS : [...new Set([...channels, 'all' as DbChannel])];
  const toNotify = new Set<() => void>();
  for (const c of targets) {
    versions[c]++;
    listeners[c].forEach((l) => toNotify.add(l));
  }
  toNotify.forEach((l) => l());
}
