import { BASE, parseCalendar, parseCollectionLinks, parseEdition } from './parser';
import * as repo from '../../db/repo';
import type { LinkItem } from '../../types';

const DEFAULT_TIMEOUT_MS = 12_000;
const USER_AGENT = 'RepoMangas/2.0 (Android)';

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
  const ctrl = new AbortController();
  const extSignal = init.signal;
  const onAbort = () => ctrl.abort();
  if (extSignal) {
    if (extSignal.aborted) ctrl.abort();
    else extSignal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      headers: { 'User-Agent': USER_AGENT, ...(init.headers ?? {}) },
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
    if (extSignal) extSignal.removeEventListener('abort', onAbort);
  }
}

async function get(path: string, retries = 2, signal?: AbortSignal): Promise<string> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetchWithTimeout(BASE + path, { headers: { Accept: 'text/html' }, signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) {
      if (signal?.aborted || i >= retries) throw e;
      await new Promise((res) => setTimeout(res, 600 * (i + 1)));
    }
  }
}

async function runPool<T>(items: T[], concurrency: number, fn: (item: T, idx: number) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const idx = next++;
      await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
}

/** Scrape + persist one edition. Returns ids of newly discovered volumes. */
export async function scrapeEdition(id: number): Promise<number[]> {
  if (!Number.isInteger(id) || id <= 0) throw new Error('ID de colección no válido');
  const parsed = parseEdition(await get(`/coleccion.php?id=${id}`), id);
  if (!parsed) throw new Error('No se pudo leer la ficha');
  return repo.saveEdition(parsed);
}

export async function ensureEdition(id: number, force = false) {
  if (force || !(await repo.editionIsCached(id))) await scrapeEdition(id);
}

export async function ensureAuthor(id: number, force = false): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) return;
  if (!force && (await repo.listAuthorEditions(id)).length) return;
  const { title, items } = parseCollectionLinks(await get(`/autor.php?id=${id}`));
  await repo.saveAuthorEditions(id, title ?? (await repo.getAuthorName(id)) ?? `Autor ${id}`, items);
}

export async function ensurePublisher(id: number, force = false): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) return;
  if (!force && (await repo.listPublisherEditions(id)).length) return;
  const { title, items } = parseCollectionLinks(await get(`/editorial.php?id=${id}`));
  await repo.savePublisherEditions(id, title, items);
}

export interface SearchResult { editions: LinkItem[]; authors: LinkItem[] }
export async function search(q: string, signal?: AbortSignal): Promise<SearchResult> {
  const r = await fetchWithTimeout(`${BASE}/buscar.php?b=${encodeURIComponent(q)}`, { signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as {
    colecciones?: { nombre: string; id: string }[];
    autores?: { nombre: string; id: string }[];
  };
  const mapValid = (arr?: { nombre: string; id: string }[]): LinkItem[] =>
    (arr ?? [])
      .map((x) => ({ id: parseInt(x.id, 10), name: x.nombre, cover_url: null }))
      .filter((x) => Number.isInteger(x.id) && x.id > 0 && !!x.name);
  return { editions: mapValid(j.colecciones), authors: mapValid(j.autores) };
}

const pfx = (ano: number, mes: number) => `${ano}-${String(mes).padStart(2, '0')}`;

/** Fetch one calendar month (exact release dates) and store it. */
export async function syncMonth(ano: number, mes: number, force = false): Promise<void> {
  const key = `rel_${pfx(ano, mes)}`;
  const d = new Date();
  const isPast = ano * 12 + mes < d.getFullYear() * 12 + d.getMonth() + 1;
  const last = Number(await repo.getMeta(key)) || 0;
  if (!force && last && (isPast || Date.now() - last < 3600_000)) return;
  const releases = parseCalendar(await get(`/calendario.php?mes=${mes}&ano=${ano}`));
  await repo.replaceReleases(releases, [pfx(ano, mes)]);
  await repo.setMeta(key, String(Date.now()));
  if (isPast) return;
  const tracked = await repo.editionsToTrack([...new Set(releases.map((r) => r.edition_id))]);
  await runPool(tracked, 3, async (eid) => {
    try {
      await scrapeEdition(eid);
    } catch {
      /* offline / transient */
    }
  });
}

/** App-start sync: current + next month. */
export async function syncNovedades(force = false): Promise<void> {
  const d = new Date();
  for (const o of [0, 1]) {
    const x = new Date(d.getFullYear(), d.getMonth() + o, 1);
    await syncMonth(x.getFullYear(), x.getMonth() + 1, force);
  }
  await repo.setMeta('novedades_sync', String(Date.now()));
}

/** Refreshes all ongoing/paused/unknown editions in the user's collection or wishlist with controlled concurrency. */
export async function syncActiveEditions(onProgress?: (done: number, total: number) => void): Promise<{ updated: number; failed: number }> {
  const ids = await repo.activeEditionIds();
  let done = 0;
  let updated = 0;
  let failed = 0;
  onProgress?.(0, ids.length);
  await runPool(ids, 3, async (eid) => {
    try {
      await scrapeEdition(eid);
      updated++;
    } catch {
      failed++;
    } finally {
      done++;
      onProgress?.(done, ids.length);
    }
  });
  return { updated, failed };
}
