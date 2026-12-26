import { LEGACY_RESET_SQL, bump, getDb } from './client';
import { ALL_RESTORE_TABLES, BACKUP_TABLES_V2, inspectBackup, parseAndNormalizeBackup } from './backup';
import type {
  ContinueItem, EditionSummary, LinkItem, ParsedEdition, ParsedRelease, ReleaseItem, Stats, Volume, WishlistVolume,
} from '../types';

export { inspectBackup };

const now = () => Date.now();
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const placeholders = (n: number) => Array(n).fill('?').join(',');

/** A volume can only be owned/read once it is published (phase = 0) and on sale. */
export const OUT_SQL = (today: string) =>
  `v.phase = 0 AND (v.release_date IS NULL OR v.release_date_approx = 1 OR v.release_date <= '${today}')`;

/** Completa: serie cerrada en España, con al menos 1 tomo editado y todos los tomos tenidos. */
export const COMPLETE_SQL = `e.status = 'Cerrada'
  AND (SELECT COUNT(*) FROM volumes v WHERE v.is_pack = 0 AND v.phase = 0 AND v.edition_id = e.id) > 0
  AND NOT EXISTS (
    SELECT 1 FROM volumes v LEFT JOIN user_volume_state s ON s.volume_id = v.id
    WHERE v.is_pack = 0 AND v.edition_id = e.id AND COALESCE(s.owned, 0) = 0
  )`;

/** Aggregated edition summary avoiding 9 correlated subqueries per row. */
const summarySql = (aggFilter = '') => `
SELECT e.id, e.work_id, e.name, w.title AS work_title, e.publisher_id, e.publisher, e.format, e.size,
  w.genre, e.status, e.status_jp, e.origin_lang, e.total_jp, e.followed, e.total_es,
  (SELECT group_concat(a.name, ', ') FROM (
     SELECT DISTINCT a.name FROM work_authors wa JOIN authors a ON a.id = wa.author_id WHERE wa.work_id = w.id
   ) a) AS authors,
  (SELECT cover_url FROM volumes v WHERE v.is_pack = 0 AND v.edition_id = e.id ORDER BY v.number LIMIT 1) AS cover_url,
  COALESCE(agg.vol_count, 0) AS vol_count,
  COALESCE(agg.preparing_count, 0) AS preparing_count,
  COALESCE(agg.unreleased_count, 0) AS unreleased_count,
  COALESCE(agg.owned_count, 0) AS owned_count,
  COALESCE(agg.read_count, 0) AS read_count,
  CASE WHEN e.followed = 1 THEN COALESCE(agg.missing_wish_count, 0) ELSE 0 END AS wish_count,
  CASE WHEN e.followed = 1 THEN COALESCE(agg.missing_wish_price, 0) ELSE 0 END AS wish_price,
  COALESCE(agg.price_owned, 0) AS price_owned,
  COALESCE(agg.last_added, 0) AS last_added,
  agg.next_unread AS next_unread
FROM editions e
JOIN works w ON w.id = e.work_id
LEFT JOIN (
  SELECT v.edition_id,
    SUM(CASE WHEN v.phase = 0 THEN 1 ELSE 0 END) AS vol_count,
    SUM(CASE WHEN v.phase = 1 THEN 1 ELSE 0 END) AS preparing_count,
    SUM(CASE WHEN v.phase = 2 THEN 1 ELSE 0 END) AS unreleased_count,
    SUM(CASE WHEN COALESCE(s.owned, 0) = 1 THEN 1 ELSE 0 END) AS owned_count,
    SUM(CASE WHEN COALESCE(s.read, 0) = 1 THEN 1 ELSE 0 END) AS read_count,
    SUM(CASE WHEN v.phase IN (0, 1) AND COALESCE(s.owned, 0) = 0 THEN 1 ELSE 0 END) AS missing_wish_count,
    SUM(CASE WHEN v.phase IN (0, 1) AND COALESCE(s.owned, 0) = 0 THEN COALESCE(v.price, 0) ELSE 0 END) AS missing_wish_price,
    SUM(CASE WHEN COALESCE(s.owned, 0) = 1 THEN COALESCE(v.price, 0) ELSE 0 END) AS price_owned,
    MAX(CASE WHEN COALESCE(s.owned, 0) = 1 THEN s.updated_at ELSE 0 END) AS last_added,
    MIN(CASE WHEN COALESCE(s.owned, 0) = 1 AND COALESCE(s.read, 0) = 0 THEN v.number ELSE NULL END) AS next_unread
  FROM volumes v
  LEFT JOIN user_volume_state s ON s.volume_id = v.id
  WHERE v.is_pack = 0 ${aggFilter}
  GROUP BY v.edition_id
) agg ON agg.edition_id = e.id`;

const SUMMARY_SQL = summarySql();

export async function listAllEditions(): Promise<EditionSummary[]> {
  const db = await getDb();
  return db.getAllAsync<EditionSummary>(`${SUMMARY_SQL} ORDER BY w.title COLLATE NOCASE`);
}

export async function listOwnedEditions(): Promise<EditionSummary[]> {
  const db = await getDb();
  return db.getAllAsync<EditionSummary>(
    `${SUMMARY_SQL} WHERE COALESCE(agg.owned_count, 0) > 0 ORDER BY w.title COLLATE NOCASE`
  );
}

export async function listWishedEditions(): Promise<EditionSummary[]> {
  const db = await getDb();
  return db.getAllAsync<EditionSummary>(
    `${SUMMARY_SQL} WHERE e.followed = 1 AND COALESCE(agg.missing_wish_count, 0) > 0 ORDER BY w.title COLLATE NOCASE`
  );
}

export async function getEdition(id: number): Promise<EditionSummary | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const db = await getDb();
  return db.getFirstAsync<EditionSummary>(`${summarySql('AND v.edition_id = ?')} WHERE e.id = ?`, id, id);
}

export async function getEditionMeta(id: number) {
  if (!Number.isInteger(id) || id <= 0) return null;
  const db = await getDb();
  return db.getFirstAsync<{
    id: number; work_id: number; reading_dir: string | null; total_jp: number | null;
    synopsis: string | null; original_title: string | null; scraped_at: number;
  }>(
    `SELECT e.id, e.work_id, e.reading_dir, e.total_jp, e.scraped_at, w.synopsis, w.original_title
     FROM editions e JOIN works w ON w.id = e.work_id WHERE e.id = ?`, id
  );
}

export async function getEditionAuthors(editionId: number) {
  if (!Number.isInteger(editionId) || editionId <= 0) return [];
  const db = await getDb();
  return db.getAllAsync<{ id: number; name: string }>(
    `SELECT DISTINCT a.id, a.name FROM editions e JOIN work_authors wa ON wa.work_id = e.work_id
     JOIN authors a ON a.id = wa.author_id WHERE e.id = ?`, editionId
  );
}

export async function listSiblingEditions(workId: number, excludeEditionId: number): Promise<LinkItem[]> {
  const db = await getDb();
  return db.getAllAsync<LinkItem>(
    `SELECT e.id, e.name,
       (SELECT cover_url FROM volumes v WHERE v.is_pack = 0 AND v.edition_id = e.id ORDER BY v.number LIMIT 1) AS cover_url
     FROM editions e
     WHERE e.work_id = ? AND e.id != ?
     ORDER BY e.name COLLATE NOCASE`,
    workId, excludeEditionId
  );
}

export async function listVolumes(editionId: number): Promise<Volume[]> {
  if (!Number.isInteger(editionId) || editionId <= 0) return [];
  const db = await getDb();
  return db.getAllAsync<Volume>(
    `SELECT v.*, COALESCE(s.owned,0) owned, COALESCE(s.wishlisted,0) wishlisted,
            COALESCE(s.read,0) read, s.tag
     FROM volumes v LEFT JOIN user_volume_state s ON s.volume_id = v.id
     WHERE v.edition_id = ? ORDER BY v.is_pack, v.number`, editionId
  );
}

/** Deseos = tomos en tienda o en preparación de las colecciones marcadas como deseo (los no editados no entran). */
export const WISH_FROM = `FROM volumes v JOIN editions e ON e.id = v.edition_id LEFT JOIN user_volume_state s ON s.volume_id = v.id
  WHERE e.followed = 1 AND v.is_pack = 0 AND v.phase IN (0,1) AND COALESCE(s.owned,0) = 0`;

export async function listWishlist(): Promise<WishlistVolume[]> {
  const db = await getDb();
  return db.getAllAsync<WishlistVolume>(
    `SELECT v.*, 0 AS owned, 1 AS wishlisted, COALESCE(s.read,0) AS read, s.tag,
            e.name AS edition_name, e.publisher
     ${WISH_FROM}
     ORDER BY v.phase, v.release_date IS NULL, v.release_date, e.name COLLATE NOCASE, v.number`
  );
}

export async function saveEdition(p: ParsedEdition, knownId?: number): Promise<number[]> {
  const db = await getDb();
  const newVolumeIds: number[] = [];
  const key = p.work_title.trim().toLowerCase();
  await db.withTransactionAsync(async () => {
    // La fila existente (por código, o la que se está refrescando con id antiguo) conserva su id y todo el progreso del usuario.
    const byCode = await db.getFirstAsync<{ id: number }>('SELECT id FROM editions WHERE code = ?', p.code);
    const edId = byCode?.id ?? knownId ?? p.id;
    await db.runAsync(
      `INSERT INTO works (key, title, original_title, genre, synopsis) VALUES (?,?,?,?,?)
       ON CONFLICT(key) DO UPDATE SET original_title = COALESCE(excluded.original_title, original_title),
         genre = COALESCE(excluded.genre, genre), synopsis = COALESCE(excluded.synopsis, synopsis)`,
      key, p.work_title, p.original_title, p.genre, p.synopsis
    );
    const w = await db.getFirstAsync<{ id: number }>('SELECT id FROM works WHERE key = ?', key);
    const workId = w!.id;
    if (p.publisher_id && p.publisher) {
      await db.runAsync('INSERT OR REPLACE INTO publishers (id, name) VALUES (?,?)', p.publisher_id, p.publisher);
    }
    for (const a of p.authors) {
      await db.runAsync('INSERT OR REPLACE INTO authors (id, name) VALUES (?,?)', a.id, a.name);
      await db.runAsync('INSERT OR IGNORE INTO work_authors (work_id, author_id, role) VALUES (?,?,?)', workId, a.id, a.role);
    }
    await db.runAsync(
      `INSERT INTO editions (id, work_id, name, publisher_id, publisher, format, size, reading_dir, status, total_jp, total_es, status_jp, origin_lang, scraped_at, code)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET work_id=excluded.work_id, name=excluded.name, publisher_id=excluded.publisher_id,
         publisher=excluded.publisher, format=excluded.format, size=excluded.size, reading_dir=excluded.reading_dir,
         status=excluded.status, total_jp=excluded.total_jp, total_es=excluded.total_es, status_jp=excluded.status_jp,
         origin_lang=excluded.origin_lang, scraped_at=excluded.scraped_at, code=excluded.code`,
      edId, workId, p.name, p.publisher_id, p.publisher, p.format, p.size, p.reading_dir, p.status,
      p.total_jp, p.total_es, p.status_jp, p.origin_lang, now(), p.code
    );
    const known = new Set(
      (await db.getAllAsync<{ number: number }>('SELECT number FROM volumes WHERE edition_id = ?', edId)).map((r) => r.number)
    );
    const scrapedNumbers: number[] = [];
    for (const v of p.volumes) {
      scrapedNumbers.push(v.number);
      const r = await db.runAsync(
        `INSERT INTO volumes (edition_id, number, title, release_date, release_date_approx, price, pages, cover_url, is_pack, phase)
         VALUES (?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(edition_id, number) DO UPDATE SET title=excluded.title, release_date=excluded.release_date,
           release_date_approx=excluded.release_date_approx, price=excluded.price, pages=excluded.pages,
           cover_url=excluded.cover_url, is_pack=excluded.is_pack, phase=excluded.phase`,
        edId, v.number, v.title, v.release_date, v.release_date_approx, v.price, v.pages, v.cover_url, v.is_pack, v.phase
      );
      if (!known.has(v.number) && !v.is_pack && v.phase === 0) newVolumeIds.push(r.lastInsertRowId);
    }
    // Prune stale volumes removed upstream on listadomanga.es, preserving any volume with user progress
    if (scrapedNumbers.length > 0) {
      await db.runAsync(
        `DELETE FROM volumes
         WHERE edition_id = ?
           AND number NOT IN (${placeholders(scrapedNumbers.length)})
           AND NOT EXISTS (
             SELECT 1 FROM user_volume_state s WHERE s.volume_id = volumes.id AND (s.owned = 1 OR s.read = 1)
           )`,
        edId, ...scrapedNumbers
      );
    }
  });
  bump('editions', 'volumes', 'authors', 'publishers');
  return newVolumeIds;
}

/** Código de la web de una edición guardada (null = id antiguo aún sin resolver; undefined = no está en la BD). */
export async function getEditionKey(id: number): Promise<{ code: string | null } | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const db = await getDb();
  return db.getFirstAsync<{ code: string | null }>('SELECT code FROM editions WHERE id = ?', id);
}

/** Ediciones guardadas con id de la web antigua: se re-descargan para obtener su código sin perder datos. */
export async function legacyEditionIds(): Promise<number[]> {
  const db = await getDb();
  return (await db.getAllAsync<{ id: number }>('SELECT id FROM editions WHERE code IS NULL')).map((r) => r.id);
}

/** Para cada código devuelve el id de la edición ya guardada (id antiguo incluido) o null si no existe. */
export async function idsForCodes(codes: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const list = [...new Set(codes)];
  if (!list.length) return out;
  const db = await getDb();
  for (let i = 0; i < list.length; i += 200) {
    const chunk = list.slice(i, i + 200);
    const rows = await db.getAllAsync<{ id: number; code: string }>(
      `SELECT id, code FROM editions WHERE code IN (${placeholders(chunk.length)})`, ...chunk
    );
    rows.forEach((r) => out.set(r.code, r.id));
  }
  return out;
}

// Reference counter for open Edition screens to avoid purging an edition open in another stack entry
const activeEditionScreens = new Map<number, number>();
export function retainEditionScreen(id: number) {
  activeEditionScreens.set(id, (activeEditionScreens.get(id) ?? 0) + 1);
}
export function releaseEditionScreen(id: number): number {
  const next = Math.max(0, (activeEditionScreens.get(id) ?? 1) - 1);
  if (next === 0) activeEditionScreens.delete(id);
  else activeEditionScreens.set(id, next);
  return next;
}

/** Removes a downloaded edition (and orphaned work/author links) unless the user keeps it: owned, read or followed. */
export async function purgeEditionIfUnused(id: number) {
  if (!Number.isInteger(id) || id <= 0) return;
  if ((activeEditionScreens.get(id) ?? 0) > 0) return;
  const db = await getDb();
  const row = await db.getFirstAsync<{ followed: number; used: number }>(
    `SELECT e.followed,
       (SELECT COUNT(*) FROM volumes v JOIN user_volume_state s ON s.volume_id = v.id
        WHERE v.edition_id = e.id AND (s.owned = 1 OR s.read = 1)) AS used
     FROM editions e WHERE e.id = ?`, id
  );
  if (!row || row.followed > 0 || row.used > 0) return;
  await db.withTransactionAsync(() => purgeIds(db, [id]));
  bump('editions', 'volumes');
}

/** Startup cleanup: drop every downloaded edition the user does not keep. */
export async function purgeUnusedEditions() {
  const db = await getDb();
  const ids = (await db.getAllAsync<{ id: number }>(
    `SELECT e.id FROM editions e WHERE e.followed = 0 AND NOT EXISTS (
       SELECT 1 FROM volumes v JOIN user_volume_state s ON s.volume_id = v.id
       WHERE v.edition_id = e.id AND (s.owned = 1 OR s.read = 1))`
  )).map((r) => r.id);
  if (!ids.length) return;
  await db.withTransactionAsync(() => purgeIds(db, ids));
  bump('editions', 'volumes');
}

async function purgeIds(db: Awaited<ReturnType<typeof getDb>>, ids: number[]) {
  const cleanIds = ids.filter((n) => Number.isInteger(n) && n > 0);
  if (!cleanIds.length) return;
  const ph = placeholders(cleanIds.length);
  await db.runAsync(`DELETE FROM user_volume_state WHERE volume_id IN (SELECT id FROM volumes WHERE edition_id IN (${ph}))`, ...cleanIds);
  await db.runAsync(`DELETE FROM volumes WHERE edition_id IN (${ph})`, ...cleanIds);
  await db.runAsync(`DELETE FROM editions WHERE id IN (${ph})`, ...cleanIds);
  await db.runAsync('DELETE FROM works WHERE id NOT IN (SELECT work_id FROM editions)');
  await db.runAsync('DELETE FROM work_authors WHERE work_id NOT IN (SELECT id FROM works)');
}

export async function editionIsCached(id: number): Promise<boolean> {
  if (!Number.isInteger(id) || id <= 0) return false;
  const db = await getDb();
  const r = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) n FROM editions WHERE id = ? AND scraped_at > 0', id);
  return !!r && r.n > 0;
}

// ---------- user state ----------
async function ensureState(volumeId: number) {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR IGNORE INTO user_volume_state (volume_id, updated_at) VALUES (?, ?)', volumeId, now()
  );
}

/**
 * Tras añadir tomos: colección completa y cerrada -> sale de deseos; en cualquier otro caso entra en deseos.
 * Si se quitan todos los tomos tenidos (owned === 0), solo limpia deseos si se indica explicitly.
 */
async function syncAutoWish(editionId: number, added: boolean) {
  const db = await getDb();
  const r = await db.getFirstAsync<{ status: string; total: number; missing: number; owned: number }>(
    `SELECT e.status,
       (SELECT COUNT(*) FROM volumes v WHERE v.is_pack = 0 AND v.edition_id = e.id) AS total,
       (SELECT COUNT(*) FROM volumes v LEFT JOIN user_volume_state s ON s.volume_id = v.id
         WHERE v.is_pack = 0 AND v.edition_id = e.id AND COALESCE(s.owned,0) = 0) AS missing,
       (SELECT COUNT(*) FROM volumes v JOIN user_volume_state s ON s.volume_id = v.id
         WHERE v.is_pack = 0 AND v.edition_id = e.id AND s.owned = 1) AS owned
     FROM editions e WHERE e.id = ?`, editionId
  );
  if (!r) return;
  if (added) {
    const done = r.status === 'Cerrada' && r.total > 0 && r.missing === 0;
    await db.runAsync('UPDATE editions SET followed = ? WHERE id = ?', done ? 0 : 1, editionId);
  } else if (r.owned === 0) {
    await db.runAsync('UPDATE editions SET followed = 0 WHERE id = ?', editionId);
  }
}

export async function isVolumeOut(volumeId: number): Promise<boolean> {
  const db = await getDb();
  const today = todayISO();
  const ok = await db.getFirstAsync<{ id: number }>(
    `SELECT v.id FROM volumes v WHERE v.id = ? AND ${OUT_SQL(today)}`, volumeId
  );
  return !!ok;
}

export async function setVolumeFlag(volumeId: number, flag: 'owned' | 'read', value: boolean): Promise<void> {
  const db = await getDb();
  if (value && !(await isVolumeOut(volumeId))) {
    return; // aún no ha salido a tienda
  }
  await ensureState(volumeId);
  const extra = flag === 'owned' && !value ? ', read = 0' : flag === 'read' && value ? ', owned = 1' : '';
  await db.runAsync(
    `UPDATE user_volume_state SET ${flag} = ?, updated_at = ?${extra} WHERE volume_id = ?`,
    value ? 1 : 0, now(), volumeId
  );
  const ed = await db.getFirstAsync<{ edition_id: number }>('SELECT edition_id FROM volumes WHERE id = ?', volumeId);
  if (ed) {
    if (value) await syncAutoWish(ed.edition_id, true);
    else if (flag === 'owned') await syncAutoWish(ed.edition_id, false);
  }
  bump('editions', 'volumes', 'releases');
}

export async function ownedAndReadUpTo(editionId: number, n: number) {
  const db = await getDb();
  const today = todayISO();
  const vols = await db.getAllAsync<{ id: number }>(
    `SELECT v.id FROM volumes v WHERE ${OUT_SQL(today)} AND v.is_pack = 0 AND v.edition_id = ? AND v.number <= ?`,
    editionId, n
  );
  await db.withTransactionAsync(async () => {
    const t = now();
    for (const v of vols) {
      await ensureState(v.id);
      await db.runAsync('UPDATE user_volume_state SET owned=1, read=1, updated_at=? WHERE volume_id=?', t, v.id);
    }
  });
  if (vols.length) await syncAutoWish(editionId, true);
  bump('editions', 'volumes', 'releases');
}

export type BulkAction = 'ownAll' | 'readOwned' | 'clear';
export async function bulkAction(editionId: number, action: BulkAction) {
  const db = await getDb();
  const today = todayISO();
  const vols = action === 'ownAll'
    ? await db.getAllAsync<{ id: number }>(
        `SELECT v.id FROM volumes v WHERE v.edition_id = ? AND v.is_pack = 0 AND ${OUT_SQL(today)}`, editionId
      )
    : await db.getAllAsync<{ id: number }>('SELECT id FROM volumes WHERE edition_id = ?', editionId);

  await db.withTransactionAsync(async () => {
    const t = now();
    if (vols.length) {
      for (const v of vols) await ensureState(v.id);
      const ids = vols.map((v) => v.id);
      const ph = placeholders(ids.length);
      if (action === 'ownAll') {
        await db.runAsync(`UPDATE user_volume_state SET owned=1, updated_at=? WHERE volume_id IN (${ph})`, t, ...ids);
      } else if (action === 'readOwned') {
        await db.runAsync(`UPDATE user_volume_state SET read=1, updated_at=? WHERE owned=1 AND volume_id IN (${ph})`, t, ...ids);
      } else {
        await db.runAsync(`UPDATE user_volume_state SET owned=0, wishlisted=0, read=0, tag=NULL, updated_at=? WHERE volume_id IN (${ph})`, t, ...ids);
      }
    }
    if (action === 'clear') {
      await db.runAsync('UPDATE editions SET followed = 0 WHERE id = ?', editionId);
    }
  });
  if (action === 'ownAll' && vols.length) await syncAutoWish(editionId, true);
  bump('editions', 'volumes', 'releases');
}

export async function setFollowed(editionId: number, followed: boolean) {
  const db = await getDb();
  await db.runAsync('UPDATE editions SET followed = ? WHERE id = ?', followed ? 1 : 0, editionId);
  bump('editions', 'releases');
}

// ---------- releases ----------
export async function replaceReleases(items: ParsedRelease[], monthPrefixes: string[]) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const m of monthPrefixes) await db.runAsync('DELETE FROM releases WHERE date LIKE ?', `${m}%`);
    for (const r of items) {
      await db.runAsync(
        'INSERT OR IGNORE INTO releases (edition_id, title, number, date, date_approx, publisher, cover_url) VALUES (?,?,?,?,?,?,?)',
        r.edition_id, r.title, r.number, r.date, r.date_approx ?? 0, r.publisher, r.cover_url
      );
    }
    for (const r of items) {
      if (r.publisher_id) {
        await db.runAsync('INSERT OR IGNORE INTO publishers (id, name) VALUES (?,?)', r.publisher_id, r.publisher);
      }
    }
  });
  bump('releases', 'publishers');
}

export async function listReleases(ym?: string): Promise<ReleaseItem[]> {
  const db = await getDb();
  const today = todayISO();
  const where = ym ? 'WHERE r.date LIKE ?' : '';
  const sql = `SELECT r.*,
       COALESCE((SELECT s.owned FROM volumes v JOIN user_volume_state s ON s.volume_id = v.id
                 WHERE v.edition_id = r.edition_id AND v.number = r.number AND v.is_pack = 0), 0) AS owned,
       CASE WHEN EXISTS (SELECT 1 FROM editions e WHERE e.id = r.edition_id AND (e.followed = 1 OR EXISTS
              (SELECT 1 FROM volumes v JOIN user_volume_state s ON s.volume_id = v.id
               WHERE v.edition_id = e.id AND s.owned = 1))) THEN 1 ELSE 0 END AS mine,
       COALESCE((SELECT CASE WHEN ${OUT_SQL(today)} THEN 1 ELSE 0 END FROM volumes v
                 WHERE v.edition_id = r.edition_id AND v.number = r.number AND v.is_pack = 0), 0) AS volume_out
     FROM releases r ${where} ORDER BY r.date, r.publisher, r.title`;
  return ym ? db.getAllAsync<ReleaseItem>(sql, `${ym}%`) : db.getAllAsync<ReleaseItem>(sql);
}

export async function editionsToTrack(editionIds: number[]): Promise<number[]> {
  const cleanIds = editionIds.filter((n) => Number.isInteger(n) && n > 0);
  if (!cleanIds.length) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: number }>(
    `SELECT e.id FROM editions e WHERE e.id IN (${placeholders(cleanIds.length)}) AND (e.followed = 1 OR EXISTS
      (SELECT 1 FROM volumes v JOIN user_volume_state s ON s.volume_id = v.id WHERE v.edition_id = e.id AND s.owned = 1))`,
    ...cleanIds
  );
  return rows.map((r) => r.id);
}

// ---------- author / publisher ----------
export async function saveAuthorEditions(authorId: number, name: string, items: LinkItem[]) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('INSERT OR REPLACE INTO authors (id, name) VALUES (?,?)', authorId, name);
    await db.runAsync('DELETE FROM author_editions WHERE author_id = ?', authorId);
    for (const i of items) {
      await db.runAsync(
        'INSERT OR REPLACE INTO author_editions (author_id, edition_id, name, cover_url) VALUES (?,?,?,?)',
        authorId, i.id, i.name, i.cover_url
      );
    }
  });
  bump('authors');
}

export async function listAuthorEditions(authorId: number): Promise<LinkItem[]> {
  if (!Number.isInteger(authorId) || authorId <= 0) return [];
  const db = await getDb();
  return db.getAllAsync<LinkItem>(
    'SELECT edition_id AS id, name, cover_url FROM author_editions WHERE author_id = ? ORDER BY name COLLATE NOCASE',
    authorId
  );
}

export async function getAuthorName(id: number) {
  if (!Number.isInteger(id) || id <= 0) return null;
  const db = await getDb();
  return (await db.getFirstAsync<{ name: string }>('SELECT name FROM authors WHERE id = ?', id))?.name ?? null;
}

export async function savePublisherEditions(publisherId: number, name: string | null, items: LinkItem[]) {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    if (name) await db.runAsync('INSERT OR REPLACE INTO publishers (id, name) VALUES (?,?)', publisherId, name);
    await db.runAsync('DELETE FROM publisher_editions WHERE publisher_id = ?', publisherId);
    for (const i of items) {
      await db.runAsync(
        'INSERT OR REPLACE INTO publisher_editions (publisher_id, edition_id, name, cover_url) VALUES (?,?,?,?)',
        publisherId, i.id, i.name, i.cover_url ?? null
      );
    }
  });
  bump('publishers');
}

export async function listPublisherEditions(publisherId: number): Promise<LinkItem[]> {
  if (!Number.isInteger(publisherId) || publisherId <= 0) return [];
  const db = await getDb();
  return db.getAllAsync<LinkItem>(
    `SELECT pe.edition_id AS id, pe.name,
       COALESCE(
         pe.cover_url,
         (SELECT cover_url FROM volumes v WHERE v.is_pack = 0 AND v.edition_id = pe.edition_id ORDER BY number LIMIT 1)
       ) AS cover_url
     FROM publisher_editions pe WHERE publisher_id = ? ORDER BY pe.name COLLATE NOCASE`,
    publisherId
  );
}

export async function getPublisherName(id: number): Promise<string | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const db = await getDb();
  const p = await db.getFirstAsync<{ name: string }>('SELECT name FROM publishers WHERE id = ?', id);
  if (p?.name) return p.name;
  const e = await db.getFirstAsync<{ publisher: string }>('SELECT publisher FROM editions WHERE publisher_id = ? LIMIT 1', id);
  return e?.publisher ?? null;
}

// ---------- meta / stats ----------
export async function getMeta(key: string) {
  const db = await getDb();
  return (await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', key))?.value ?? null;
}

export async function setMeta(key: string, value: string) {
  const db = await getDb();
  await db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)', key, value);
}

export async function getStats(): Promise<Stats> {
  const db = await getDb();
  const today = todayISO();
  const monthEnd = today.slice(0, 7) + '-31';
  const outSql = OUT_SQL(today);

  const coll = await db.getFirstAsync<{
    owned: number; read: number; value: number; started: number; completed: number;
  }>(
    `SELECT
       COALESCE(SUM(CASE WHEN s.owned = 1 THEN 1 ELSE 0 END), 0) AS owned,
       COALESCE(SUM(CASE WHEN s.owned = 1 AND s.read = 1 THEN 1 ELSE 0 END), 0) AS read,
       COALESCE(SUM(CASE WHEN s.owned = 1 THEN COALESCE(v.price, 0) ELSE 0 END), 0) AS value,
       COUNT(DISTINCT CASE WHEN s.owned = 1 THEN v.edition_id END) AS started,
       (SELECT COUNT(*) FROM editions e WHERE ${COMPLETE_SQL}) AS completed
     FROM volumes v
     JOIN user_volume_state s ON s.volume_id = v.id
     WHERE v.is_pack = 0`
  );

  const wish = await db.getFirstAsync<{
    wishNow: number; wishMonth: number; wishLater: number; wishCount: number; wishEditions: number;
  }>(
    `SELECT
       COALESCE(SUM(CASE WHEN ${outSql} THEN COALESCE(v.price, 0) ELSE 0 END), 0) AS wishNow,
       COALESCE(SUM(CASE WHEN NOT (${outSql}) AND v.release_date > ? AND v.release_date <= ? THEN COALESCE(v.price, 0) ELSE 0 END), 0) AS wishMonth,
       COALESCE(SUM(CASE WHEN NOT (${outSql}) AND (v.release_date IS NULL OR v.release_date > ?) THEN COALESCE(v.price, 0) ELSE 0 END), 0) AS wishLater,
       COUNT(*) AS wishCount,
       COUNT(DISTINCT e.id) AS wishEditions
     ${WISH_FROM}`,
    today, monthEnd, monthEnd
  );

  const topPublishers = await db.getAllAsync<{ name: string; count: number }>(
    `SELECT e.publisher AS name, COUNT(*) AS count
     FROM volumes v
     JOIN user_volume_state s ON s.volume_id = v.id
     JOIN editions e ON e.id = v.edition_id
     WHERE s.owned = 1 AND v.is_pack = 0 AND e.publisher IS NOT NULL AND e.publisher != ''
     GROUP BY e.publisher
     ORDER BY count DESC
     LIMIT 5`
  );

  return {
    owned: coll?.owned ?? 0,
    read: coll?.read ?? 0,
    value: coll?.value ?? 0,
    started: coll?.started ?? 0,
    completed: coll?.completed ?? 0,
    wishNow: wish?.wishNow ?? 0,
    wishMonth: wish?.wishMonth ?? 0,
    wishLater: wish?.wishLater ?? 0,
    wishCount: wish?.wishCount ?? 0,
    wishEditions: wish?.wishEditions ?? 0,
    topPublishers,
  };
}

// ---------- backup (v1 & v2 compatible) ----------
export async function exportAll(): Promise<string> {
  const db = await getDb();
  const out: Record<string, unknown[]> = {};
  for (const t of BACKUP_TABLES_V2) {
    out[t] = await db.getAllAsync(`SELECT * FROM ${t}`);
  }
  return JSON.stringify({ app: 'repomangas', version: 2, exported_at: now(), tables: out });
}

export async function importAll(json: string) {
  const parsed = parseAndNormalizeBackup(json);
  const db = await getDb();
  // Inspect real columns of each table so older/newer backups never fail on schema mismatch
  const tableCols = new Map<string, Set<string>>();
  for (const t of ALL_RESTORE_TABLES) {
    const info = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${t})`);
    tableCols.set(t, new Set(info.map((c) => c.name)));
  }

  await db.withTransactionAsync(async () => {
    for (const t of [...ALL_RESTORE_TABLES].reverse()) {
      await db.runAsync(`DELETE FROM ${t}`);
    }
    for (const t of ALL_RESTORE_TABLES) {
      const allowed = tableCols.get(t)!;
      const rows = parsed.tables[t] ?? [];
      for (const r of rows) {
        const cols = Object.keys(r).filter((c) => allowed.has(c));
        if (!cols.length) continue;
        await db.runAsync(
          `INSERT OR REPLACE INTO ${t} (${cols.join(',')}) VALUES (${placeholders(cols.length)})`,
          ...cols.map((c) => r[c])
        );
      }
    }
  });
  // Copias de seguridad con ediciones de la web antigua (sin código): regenerar cachés con los ids nuevos
  const legacy = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) n FROM editions WHERE code IS NULL');
  if (legacy && legacy.n > 0) await db.execAsync(LEGACY_RESET_SQL);
  bump('all');
}

export async function listContinue(): Promise<ContinueItem[]> {
  const db = await getDb();
  return db.getAllAsync<ContinueItem>(
    `SELECT v.edition_id, e.name, v.number, v.id AS volume_id, v.cover_url
     FROM volumes v JOIN editions e ON e.id = v.edition_id JOIN user_volume_state s ON s.volume_id = v.id
     WHERE s.owned = 1 AND s.read = 0 AND v.is_pack = 0
       AND v.number = (SELECT MIN(v2.number) FROM volumes v2 JOIN user_volume_state s2 ON s2.volume_id = v2.id
                       WHERE v2.is_pack = 0 AND v2.edition_id = v.edition_id AND s2.owned = 1 AND s2.read = 0)
     ORDER BY s.updated_at DESC`
  );
}

export async function findVolumeId(editionId: number, number: number | null, title: string): Promise<number | null> {
  const db = await getDb();
  let r = number != null
    ? await db.getFirstAsync<{ id: number }>('SELECT id FROM volumes WHERE is_pack = 0 AND edition_id = ? AND number = ?', editionId, number)
    : await db.getFirstAsync<{ id: number }>('SELECT id FROM volumes WHERE edition_id = ? AND title = ?', editionId, title);
  if (!r && number == null) {
    r = await db.getFirstAsync<{ id: number }>('SELECT id FROM volumes WHERE edition_id = ? ORDER BY number DESC', editionId);
  }
  return r?.id ?? null;
}

export async function listPublishers(): Promise<{ id: number; name: string }[]> {
  const db = await getDb();
  return db.getAllAsync('SELECT id, name FROM publishers ORDER BY name COLLATE NOCASE');
}

export async function listAuthors(): Promise<{ id: number; name: string }[]> {
  const db = await getDb();
  return db.getAllAsync('SELECT id, name FROM authors ORDER BY name COLLATE NOCASE');
}

export async function activeEditionIds(): Promise<number[]> {
  const db = await getDb();
  return (await db.getAllAsync<{ id: number }>(
    `SELECT e.id FROM editions e
     WHERE e.status IN ('Abierta', 'Desconocido', 'Pausada')
       AND (e.followed = 1 OR EXISTS (
         SELECT 1 FROM volumes v JOIN user_volume_state s ON s.volume_id = v.id
         WHERE v.edition_id = e.id AND s.owned = 1
       ))`
  )).map((r) => r.id);
}
