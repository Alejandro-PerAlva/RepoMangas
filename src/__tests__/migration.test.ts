import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { getDb } from '../db/client.ts';
import * as repo from '../db/repo.ts';
import { parseEdition } from '../services/scraper/parser.ts';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');

/** Esquema EXACTO de Mangas 1.2 (user_version 5): sin `code`, sin `release_date_approx`. */
const V12_SCHEMA = `
CREATE TABLE works (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE NOT NULL, title TEXT NOT NULL, original_title TEXT, genre TEXT, synopsis TEXT);
CREATE TABLE authors (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE work_authors (work_id INTEGER NOT NULL, author_id INTEGER NOT NULL, role TEXT NOT NULL, PRIMARY KEY (work_id, author_id, role));
CREATE TABLE editions (id INTEGER PRIMARY KEY, work_id INTEGER NOT NULL, name TEXT NOT NULL, publisher_id INTEGER, publisher TEXT, format TEXT, size TEXT, reading_dir TEXT, status TEXT NOT NULL DEFAULT 'Desconocido', total_jp INTEGER, total_es INTEGER, status_jp TEXT, origin_lang TEXT, followed INTEGER NOT NULL DEFAULT 0, scraped_at INTEGER NOT NULL DEFAULT 0);
CREATE TABLE volumes (id INTEGER PRIMARY KEY AUTOINCREMENT, edition_id INTEGER NOT NULL, number INTEGER NOT NULL, title TEXT NOT NULL, release_date TEXT, price REAL, pages INTEGER, cover_url TEXT, is_pack INTEGER NOT NULL DEFAULT 0, phase INTEGER NOT NULL DEFAULT 0, UNIQUE (edition_id, number));
CREATE TABLE user_volume_state (volume_id INTEGER PRIMARY KEY, owned INTEGER NOT NULL DEFAULT 0, wishlisted INTEGER NOT NULL DEFAULT 0, read INTEGER NOT NULL DEFAULT 0, tag TEXT, updated_at INTEGER NOT NULL);
CREATE TABLE releases (id INTEGER PRIMARY KEY AUTOINCREMENT, edition_id INTEGER NOT NULL, title TEXT NOT NULL, number INTEGER, date TEXT NOT NULL, publisher TEXT NOT NULL, cover_url TEXT, UNIQUE (edition_id, title, date));
CREATE TABLE author_editions (author_id INTEGER NOT NULL, edition_id INTEGER NOT NULL, name TEXT NOT NULL, cover_url TEXT, PRIMARY KEY (author_id, edition_id));
CREATE TABLE publisher_editions (publisher_id INTEGER NOT NULL, edition_id INTEGER NOT NULL, name TEXT NOT NULL, PRIMARY KEY (publisher_id, edition_id));
CREATE TABLE publishers (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
INSERT INTO works (id, key, title, genre) VALUES (1, 'naruto', 'Naruto', 'Shonen');
INSERT INTO authors VALUES (7, 'Masashi Kishimoto');
INSERT INTO work_authors VALUES (1, 7, 'Autor');
INSERT INTO publishers VALUES (5, 'Glénat');
INSERT INTO editions (id, work_id, name, publisher_id, publisher, status, followed, scraped_at) VALUES (1, 1, 'Naruto (Glénat)', 5, 'Glénat', 'Abierta', 1, 999);
INSERT INTO volumes (id, edition_id, number, title, release_date, price, phase) VALUES (10, 1, 1, 'Naruto nº 1', '2002-10-01', 7.5, 0), (11, 1, 2, 'Naruto nº 2', '2002-12-01', 7.5, 0), (12, 1, 3, 'Naruto nº 3', '2003-02-01', 7.5, 0);
INSERT INTO user_volume_state VALUES (10, 1, 0, 1, NULL, 111), (11, 1, 0, 0, NULL, 222);
INSERT INTO releases (edition_id, title, number, date, publisher) VALUES (1, 'Naruto nº 9', 9, '2026-12-05', 'Glénat');
INSERT INTO author_editions VALUES (7, 1, 'Naruto', NULL);
INSERT INTO publisher_editions VALUES (5, 1, 'Naruto');
INSERT INTO meta VALUES ('rel_2026-12', '12345');
PRAGMA user_version = 5;
`;

describe('migración de datos de Mangas 1.2 -> 2.1 (SQLite real)', () => {
  before(() => {
    const raw = new DatabaseSync(':memory:');
    raw.exec(V12_SCHEMA);
    (globalThis as any).__testDb = raw;
  });

  it('migra a v8 conservando la colección y limpiando solo cachés con ids antiguos', async () => {
    const db = await getDb();
    assert.equal((await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))!.user_version, 8);
    const ed = await db.getFirstAsync<any>('SELECT * FROM editions WHERE id = 1');
    assert.equal(ed.name, 'Naruto (Glénat)');
    assert.equal(ed.followed, 1);
    assert.equal(ed.code, null);
    assert.equal(ed.scraped_at, 0, 'se fuerza re-descarga');
    assert.equal(ed.publisher_id, null);
    const st = await db.getAllAsync<any>('SELECT * FROM user_volume_state ORDER BY volume_id');
    assert.deepEqual(st.map((s) => [s.volume_id, s.owned, s.read, s.updated_at]), [[10, 1, 1, 111], [11, 1, 0, 222]]);
    for (const t of ['authors', 'work_authors', 'publishers', 'author_editions', 'publisher_editions', 'releases']) {
      assert.equal((await db.getFirstAsync<any>(`SELECT COUNT(*) n FROM ${t}`))!.n, 0, `${t} vacía`);
    }
    assert.equal(await db.getFirstAsync("SELECT 1 FROM meta WHERE key LIKE 'rel_%'"), null);
    assert.deepEqual(await repo.legacyEditionIds(), [1]);
  });

  it('al re-descargar la ficha nueva fija el código y conserva id y progreso (sin duplicar)', async () => {
    const parsed = parseEdition(fx('coleccion.html'), 'ww39g')!;
    await repo.saveEdition(parsed, 1);
    const db = await getDb();
    assert.equal((await db.getFirstAsync<any>('SELECT COUNT(*) n FROM editions'))!.n, 1);
    const ed = await db.getFirstAsync<any>('SELECT id, code, publisher_id, status FROM editions');
    assert.equal(ed.id, 1);
    assert.equal(ed.code, 'ww39g');
    assert.equal(ed.status, 'Cancelada');
    assert.notEqual(ed.publisher_id, null);
    // los volúmenes conservan su id y su estado "tengo/leído"
    const v1 = await db.getFirstAsync<any>('SELECT id, cover_url FROM volumes WHERE edition_id = 1 AND number = 1');
    assert.equal(v1.id, 10);
    assert.match(v1.cover_url, /^https:\/\/cdn\.listadomanga\.es\//);
    const s = await repo.getEdition(1);
    assert.equal(s!.owned_count, 2);
    assert.equal(s!.read_count, 1);
    assert.ok(s!.vol_count >= 40, 'tomos nuevos añadidos');
    assert.deepEqual(await repo.legacyEditionIds(), []);
    // una segunda descarga (sin id conocido) reutiliza la fila por código
    await repo.saveEdition(parsed);
    assert.equal((await db.getFirstAsync<any>('SELECT COUNT(*) n FROM editions'))!.n, 1);
    assert.deepEqual([...(await repo.idsForCodes(['ww39g', 'zzzzz']))], [['ww39g', 1]]);
  });

  it('importar un backup v1.2 restaura datos y regenera cachés con ids nuevos', async () => {
    const backup = JSON.stringify({
      app: 'repomangas', version: 1, exported_at: 1,
      tables: {
        works: [{ id: 2, key: 'berserk', title: 'Berserk' }],
        editions: [{ id: 50, work_id: 2, name: 'Berserk (Panini)', status: 'En curso', followed: 0, scraped_at: 5, publisher_id: 9 }],
        volumes: [{ id: 90, edition_id: 50, number: 1, title: 'Berserk nº 1', release_date: '2017-01-01', phase: 0, is_pack: 0 }],
        user_volume_state: [{ volume_id: 90, owned: 1, wishlisted: 0, read: 1, updated_at: 3 }],
        authors: [{ id: 3, name: 'Kentaro Miura' }],
      },
    });
    await repo.importAll(backup);
    const db = await getDb();
    const ed = await db.getFirstAsync<any>('SELECT * FROM editions WHERE id = 50');
    assert.equal(ed.status, 'Abierta');
    assert.equal(ed.code, null);
    assert.equal(ed.scraped_at, 0);
    assert.equal(ed.publisher_id, null);
    assert.equal((await repo.getEdition(50))!.owned_count, 1);
    assert.equal((await db.getFirstAsync<any>('SELECT COUNT(*) n FROM authors'))!.n, 0);
    assert.deepEqual(await repo.legacyEditionIds(), [50]);
  });

  it('migración v8 añade releases.date_approx y publisher_editions.cover_url, y optimizaciones de repo funcionan', async () => {
    const db = await getDb();
    const relCols = (await db.getAllAsync<{ name: string }>('PRAGMA table_info(releases)')).map((c) => c.name);
    const pubCols = (await db.getAllAsync<{ name: string }>('PRAGMA table_info(publisher_editions)')).map((c) => c.name);
    assert.ok(relCols.includes('date_approx'), 'releases tiene date_approx');
    assert.ok(pubCols.includes('cover_url'), 'publisher_editions tiene cover_url');

    // savePublisherEditions / listPublisherEditions conserva cover_url
    await repo.savePublisherEditions(77, 'Norma Editorial', [
      { id: 50, name: 'Berserk (Panini)', cover_url: 'https://cdn.listadomanga.es/berserk.jpg' },
    ]);
    const pubEds = await repo.listPublisherEditions(77);
    assert.equal(pubEds.length, 1);
    assert.equal(pubEds[0].cover_url, 'https://cdn.listadomanga.es/berserk.jpg');

    // replaceReleases + listReleases(ym) filtra por mes en SQL y propaga date_approx
    await repo.replaceReleases(
      [
        {
          edition_code: 'abcde',
          edition_id: 50,
          title: 'Berserk nº 1',
          number: 1,
          date: '2026-11-15',
          date_approx: 0,
          publisher: 'Panini',
          publisher_id: 99,
          cover_url: null,
        },
        {
          edition_code: 'abcde',
          edition_id: 50,
          title: 'Berserk nº 2',
          number: 2,
          date: '2026-12-01',
          date_approx: 1,
          publisher: 'Panini',
          publisher_id: 99,
          cover_url: null,
        },
      ],
      ['2026-11', '2026-12'],
    );
    const nov = await repo.listReleases('2026-11');
    const dec = await repo.listReleases('2026-12');
    assert.equal(nov.length, 1);
    assert.equal(nov[0].date_approx, 0);
    assert.equal(nov[0].owned, 1);
    assert.equal(nov[0].volume_out, 1);
    assert.equal(dec.length, 1);
    assert.equal(dec[0].date_approx, 1);

    // getEdition(id) optimizado y getStats() consolidado
    await db.runAsync("UPDATE editions SET publisher = 'Panini', followed = 1 WHERE id = 50");
    await db.runAsync('UPDATE volumes SET price = 15 WHERE id = 90');
    await db.runAsync(
      "INSERT INTO volumes (edition_id, number, title, release_date, price, phase, is_pack) VALUES (50, 2, 'Berserk nº 2', '2020-01-01', 15, 0, 0)",
    );
    const ed50 = await repo.getEdition(50);
    assert.ok(ed50);
    assert.equal(ed50.owned_count, 1);
    assert.equal(ed50.read_count, 1);
    assert.equal(ed50.wish_count, 1);
    assert.equal(ed50.wish_price, 15);

    const stats = await repo.getStats();
    assert.equal(stats.owned, 1);
    assert.equal(stats.read, 1);
    assert.equal(stats.value, 15);
    assert.equal(stats.started, 1);
    assert.equal(stats.completed, 0);
    assert.equal(stats.wishNow, 15);
    assert.equal(stats.wishCount, 1);
    assert.equal(stats.wishEditions, 1);
    assert.deepEqual(
      stats.topPublishers.map((p) => ({ name: p.name, count: p.count })),
      [{ name: 'Panini', count: 1 }],
    );
  });
});
