import {
  BASE, parseCalendar, parseCollectionLinks, parseEdition, parseSearchAuthors,
} from './parser';
import { codeFrom, codeToId, idToCode } from './ids';
import * as repo from '../../db/repo';
import type { LinkItem, ParsedEdition } from '../../types';

const DEFAULT_TIMEOUT_MS = 15_000;
const USER_AGENT = 'RepoMangas/2.1 (Android)';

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
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'es', ...(init.headers ?? {}) },
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
    if (extSignal) extSignal.removeEventListener('abort', onAbort);
  }
}

async function get(path: string, retries = 2, signal?: AbortSignal, headers?: Record<string, string>): Promise<string> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetchWithTimeout(BASE + path, { headers: { Accept: 'text/html', ...headers }, signal });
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

/** Código de la ficha a partir de <link rel="canonical"> (válido también tras redirigir una URL antigua). */
function canonicalCode(html: string): string | null {
  const m = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i)
    ?? html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i);
  return codeFrom(m?.[1]);
}

/** La web acepta `/coleccion/x-<código>`; los ids antiguos (aún sin código) siguen redirigiendo desde /coleccion.php. */
async function editionPath(id: number): Promise<{ path: string; code: string | null }> {
  const row = await repo.getEditionKey(id);
  if (row && !row.code) return { path: `/coleccion.php?id=${id}`, code: null };
  const code = row?.code ?? idToCode(id);
  return { path: `/coleccion/x-${code}`, code };
}

/** Scrape + persist one edition. Returns ids of newly discovered volumes. */
export async function scrapeEdition(id: number): Promise<number[]> {
  if (!Number.isInteger(id) || id <= 0) throw new Error('ID de colección no válido');
  const { path, code: known } = await editionPath(id);
  const html = await get(path);
  const code = known ?? canonicalCode(html);
  if (!code) throw new Error('No se pudo identificar la ficha');
  const parsed = parseEdition(html, code);
  if (!parsed) throw new Error('No se pudo leer la ficha');
  return repo.saveEdition(parsed, id);
}

export async function ensureEdition(id: number, force = false) {
  if (force || !(await repo.editionIsCached(id))) await scrapeEdition(id);
}

/** Ids de la BD para una lista de colecciones de la web: reutiliza el id guardado (ids antiguos) o deriva el nuevo. */
async function withStoredIds(items: LinkItem[]): Promise<LinkItem[]> {
  const stored = await repo.idsForCodes(items.map((i) => i.code).filter((c): c is string => !!c));
  return items.map((i) => ({ ...i, id: (i.code && stored.get(i.code)) || i.id }));
}

export async function ensureAuthor(id: number, force = false): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) return;
  if (!force && (await repo.listAuthorEditions(id)).length) return;
  const { title, items } = parseCollectionLinks(await get(`/autor/x-${idToCode(id)}`));
  await repo.saveAuthorEditions(id, title ?? (await repo.getAuthorName(id)) ?? `Autor ${id}`, await withStoredIds(items));
}

export async function ensurePublisher(id: number, force = false): Promise<void> {
  if (!Number.isInteger(id) || id <= 0) return;
  if (!force && (await repo.listPublisherEditions(id)).length) return;
  const { title, items } = parseCollectionLinks(await get(`/editorial/x-${idToCode(id)}`));
  await repo.savePublisherEditions(id, title, await withStoredIds(items));
}

export interface SearchResult { editions: LinkItem[]; authors: LinkItem[] }

/** Búsqueda del sitio nuevo: /buscar?handler=Resultados&q=… (colecciones) y …&seccion=autores. */
export async function search(q: string, signal?: AbortSignal): Promise<SearchResult> {
  const enc = encodeURIComponent(q);
  const hx = { 'HX-Request': 'true' };
  const [colHtml, autHtml] = await Promise.all([
    get(`/buscar?handler=Resultados&q=${enc}`, 1, signal, hx),
    get(`/buscar?handler=Resultados&q=${enc}&seccion=autores`, 1, signal, hx).catch((e) => {
      if (signal?.aborted) throw e;
      return '';
    }),
  ]);
  return {
    editions: await withStoredIds(parseCollectionLinks(colHtml).items),
    authors: autHtml ? parseSearchAuthors(autHtml) : [],
  };
}

const pfx = (ano: number, mes: number) => `${ano}-${String(mes).padStart(2, '0')}`;

/** Fetch one calendar month (exact release dates) and store it. */
export async function syncMonth(ano: number, mes: number, force = false): Promise<void> {
  const key = `rel_${pfx(ano, mes)}`;
  const d = new Date();
  const isPast = ano * 12 + mes < d.getFullYear() * 12 + d.getMonth() + 1;
  const last = Number(await repo.getMeta(key)) || 0;
  if (!force && last && (isPast || Date.now() - last < 3600_000)) return;
  const html = await get(`/calendario/${ano}/${String(mes).padStart(2, '0')}`);
  const releases = parseCalendar(html);
  if (!releases.length && !/bloque-dia|calendario/i.test(html)) throw new Error('Calendario no reconocido');
  const stored = await repo.idsForCodes(releases.map((r) => r.edition_code));
  releases.forEach((r) => { r.edition_id = stored.get(r.edition_code) ?? codeToId(r.edition_code); });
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

/**
 * Tras el rediseño de la web, las ediciones guardadas con id antiguo se re-descargan una vez
 * (por /coleccion.php?id=N, que redirige) para fijar su código. Conservan id y progreso.
 */
export async function resolveLegacyEditions(): Promise<number> {
  const ids = await repo.legacyEditionIds();
  let ok = 0;
  await runPool(ids, 3, async (id) => {
    try {
      await scrapeEdition(id);
      ok++;
    } catch {
      /* se reintenta en el próximo arranque */
    }
  });
  return ok;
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

export type { ParsedEdition };
