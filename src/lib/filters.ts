import type { EditionSummary } from '../types';
import { score } from './search';

export type CollState = 'all' | 'gaps' | 'uptodate' | 'complete' | 'unread';
export type SortKey = 'alpha' | 'progress' | 'recent' | 'price';

export interface Filters {
  state: CollState;
  publisher: string | null;
  author: string | null;
  genre: string | null;
  format: string | null;
  status: string | null;
  sort: SortKey;
}

export const DEFAULT_FILTERS: Filters = {
  state: 'all',
  publisher: null,
  author: null,
  genre: null,
  format: null,
  status: null,
  sort: 'alpha',
};

export const STATE_LABELS: Record<CollState, string> = {
  all: 'Todas',
  gaps: 'Con huecos',
  uptodate: 'Al día',
  complete: 'Completas',
  unread: 'Pendientes de leer',
};

export const SORT_LABELS: Record<SortKey, string> = {
  alpha: 'A-Z',
  progress: 'Progreso',
  recent: 'Últimos añadidos',
  price: 'Precio',
};

const total = (e: EditionSummary) => Math.max(e.vol_count, e.total_es ?? 0);

/** Completa: serie cerrada en España, con al menos 1 tomo editado, todos tenidos y sin tomos pendientes. */
export const isComplete = (e: EditionSummary) =>
  e.status === 'Cerrada' &&
  e.vol_count > 0 &&
  e.owned_count >= e.vol_count &&
  e.preparing_count === 0 &&
  e.unreleased_count === 0;

/** Con huecos: tienes algún tomo pero te faltan tomos ya editados. */
export const hasGaps = (e: EditionSummary) => e.owned_count > 0 && e.owned_count < e.vol_count;

/** Al día: tienes todos los tomos editados hasta hoy, pero la serie sigue abierta o con tomos pendientes. */
export const upToDate = (e: EditionSummary) =>
  e.owned_count > 0 && e.vol_count > 0 && e.owned_count >= e.vol_count && !isComplete(e);

export const progress = (e: EditionSummary) => (total(e) ? Math.min(1, e.owned_count / total(e)) : 0);

export interface ApplyFilterOptions {
  priceField?: 'price_owned' | 'wish_price';
}

export function applyFilters(
  list: EditionSummary[],
  f: Filters,
  q = '',
  opts: ApplyFilterOptions = {},
): EditionSummary[] {
  const s = q.trim();
  const sc = new Map<number, number>();
  const priceField = opts.priceField ?? 'price_owned';

  const out = list.filter((e) => {
    if (s) {
      const v = Math.max(score(e.name, s) * 3, score(`${e.name} ${e.authors ?? ''} ${e.publisher ?? ''}`, s));
      if (!v) return false;
      sc.set(e.id, v);
    }
    if (f.publisher && e.publisher !== f.publisher) return false;
    if (f.author) {
      const listAuthors = (e.authors ?? '').split(', ').map((a) => a.trim());
      if (!listAuthors.includes(f.author)) return false;
    }
    if (f.genre && e.genre !== f.genre) return false;
    if (f.format && e.format !== f.format) return false;
    if (f.status && e.status !== f.status) return false;
    switch (f.state) {
      case 'gaps': return hasGaps(e);
      case 'uptodate': return upToDate(e);
      case 'complete': return isComplete(e);
      case 'unread': return e.owned_count > e.read_count;
    }
    return true;
  });

  const cmp: Record<SortKey, (a: EditionSummary, b: EditionSummary) => number> = {
    alpha: (a, b) => a.work_title.localeCompare(b.work_title, 'es'),
    progress: (a, b) => progress(b) - progress(a),
    recent: (a, b) => b.last_added - a.last_added,
    price: (a, b) => b[priceField] - a[priceField],
  };

  return out.sort(
    s ? (a, b) => (sc.get(b.id) ?? 0) - (sc.get(a.id) ?? 0) || cmp[f.sort](a, b) : cmp[f.sort]
  );
}

export function distinct(list: EditionSummary[]) {
  const set = (fn: (e: EditionSummary) => string | null | undefined) =>
    [...new Set(list.map(fn).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'es'));
  return {
    publisher: set((e) => e.publisher),
    author: [...new Set(list.flatMap((e) => (e.authors ?? '').split(', ').map((a) => a.trim())).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, 'es')
    ),
    genre: set((e) => e.genre),
    format: set((e) => e.format),
    status: set((e) => e.status),
  };
}

/** A volume can be marked owned/read only once it is published (phase === 0) and on sale. */
export const isOut = (
  v: { phase: number; release_date: string | null; release_date_approx?: number },
  today: string,
) => v.phase === 0 && (!v.release_date || v.release_date_approx === 1 || v.release_date <= today);

export const eur = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

/** Devuelve true si hay algún filtro de estado o faceta activo (excluye ordenación). */
export const hasActiveFilters = (f: Filters) =>
  f.state !== 'all' || !!(f.publisher || f.author || f.genre || f.format || f.status);

/** Etiqueta legible del país/idioma de origen de la obra ("Japón" por defecto para japonés). */
export const formatOriginRegion = (originLang: string | null | undefined): string => {
  const clean = originLang?.trim();
  if (!clean || clean.toLowerCase() === 'japonés' || clean.toLowerCase() === 'japones') return 'Japón';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
};

export const fmtDate = (iso: string | null, approx?: number) => {
  if (!iso) return 'Sin fecha';
  const d = new Date(iso + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return 'Sin fecha';
  if (approx === 1) {
    return d.toLocaleDateString('es-ES', { month: 'short', year: 'numeric' });
  }
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
};
