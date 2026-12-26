import { parseDocument } from 'htmlparser2';
import { findAll, getChildren, textContent } from 'domutils';
import type { AnyNode, Element } from 'domhandler';
import type { LinkItem, ParsedEdition, ParsedRelease, ParsedVolume, PubStatus } from '../../types';
import { codeFrom, codeToId } from './ids';

export const BASE = 'https://www.listadomanga.es';

const isEl = (n: AnyNode): n is Element => n.type === 'tag' || n.type === 'script' || n.type === 'style';
const hasClass = (e: Element, c: string) => (e.attribs.class ?? '').split(/\s+/).includes(c);
const clean = (s: string) => s.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const text = (n: AnyNode | AnyNode[]) => clean(textContent(n as AnyNode));
const pad = (n: number) => String(n).padStart(2, '0');
const all = (pred: (e: Element) => boolean, root: AnyNode[]) => findAll(pred, root);

function coverOf(img: Element | undefined): string | null {
  if (!img) return null;
  const real = img.attribs['data-portada'];
  if (real) return /^https?:/.test(real) ? real : 'https://static.listadomanga.com/' + real.replace(/^\//, '');
  return img.attribs.src ?? null;
}

/**
 * Número de tomo a partir del título/alt. El nombre de la serie puede llevar su propio "nº"
 * (p. ej. "Kaiju Nº8 nº1"), así que se prefiere el que cierra el texto y, si no, el último.
 */
export function volumeNumber(...texts: (string | undefined)[]): number | null {
  const cands = texts.map((t) => clean(t ?? '')).filter(Boolean);
  for (const t of cands) {
    const m = t.match(/n\.?[\u00ba\u00b0o]\.?\s*(\d+)\s*$/i);
    if (m) return parseInt(m[1], 10);
  }
  for (const t of cands) {
    const found = [...t.matchAll(/n\.?[\u00ba\u00b0o]\.?\s*(\d+)/gi)];
    if (found.length) return parseInt(found[found.length - 1][1], 10);
  }
  return null;
}

const MONTHS: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};

export interface ParsedDateInfo {
  iso: string;
  approx: boolean;
}

/** "Octubre 2002" (approx) | "15 Octubre 2002" | "Lunes, 2 de Noviembre de 2026" -> { iso, approx } */
export function parseSpanishDateInfo(s: string): ParsedDateInfo | null {
  const m = s.toLowerCase().match(/(?:(\d{1,2})\s+(?:de\s+)?)?([a-záéíóú]+)\s+(?:de\s+)?(\d{4})/);
  if (!m) return null;
  const mo = MONTHS[m[2]];
  if (!mo) return null;
  const approx = !m[1];
  return { iso: `${m[3]}-${pad(mo)}-${pad(m[1] ? parseInt(m[1], 10) : 1)}`, approx };
}

function parseStatus(s: string): PubStatus {
  const t = s.toLowerCase();
  if (t.includes('cancel')) return 'Cancelada';
  if (t.includes('paus') || t.includes('suspend') || t.includes('parad')) return 'Pausada';
  if (t.includes('complet') || t.includes('finaliz') || t.includes('cerrad')) return 'Cerrada';
  if (t.includes('abiert') || t.includes('curso') || t.includes('public')) return 'Abierta';
  return 'Desconocido';
}

/** "Tomo (115x170) rústica (tapa blanda) con sobrecubierta" -> "Rústica con sobrecubierta". */
export function normalizeFormat(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const base = clean(
    raw
      .replace(/\([^)]*\)/g, ' ')
      .replace(/^\s*(tomos?|volumen(es)?)\b/i, ' ')
      .replace(/[,;].*$/, ''),
  );
  if (!base) return null;
  const l = base.toLowerCase().replace(/\u00fa/g, 'u');
  if (l.includes('rustica con sobrecubierta')) return 'Rústica con sobrecubierta';
  if (l.includes('rustica sin sobrecubierta')) return 'Rústica sin sobrecubierta';
  if (l.includes('rustica con solapas')) return 'Rústica con solapas';
  if (l.includes('cartone') || l.includes('tapa dura')) return 'Cartoné';
  if (l.includes('rustica') || l.includes('tapa blanda')) return 'Rústica';
  if (l.includes('grapa')) return 'Grapa';
  if (l.includes('flexibook')) return 'Flexibook';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

interface Field {
  text: string;
  links: { href: string; text: string }[];
}

/** Fichas nuevas: <div><dt>Etiqueta</dt><dd>Valor</dd></div>. */
function readFields(root: AnyNode[]): Record<string, Field> {
  const fields: Record<string, Field> = {};
  for (const dt of all((e) => e.name === 'dt', root)) {
    const parent = dt.parent as Element | null;
    const dd = parent ? getChildren(parent).find((c): c is Element => isEl(c) && c.name === 'dd') : undefined;
    if (!dd) continue;
    const links = all((e) => e.name === 'a' && !!e.attribs.href, [dd]).map((a) => ({ href: a.attribs.href, text: text(a) }));
    fields[text(dt)] = { text: text(dd), links };
  }
  return fields;
}

export function parseEdition(html: string, code: string): ParsedEdition | null {
  const doc = parseDocument(html);
  const article = all((e) => e.name === 'article' && hasClass(e, 'ficha-coleccion'), doc.children)[0];
  const scope: AnyNode[] = article ? [article] : doc.children;
  const h1 = all((e) => e.name === 'h1', scope).find((h) => text(h) !== '');
  if (!h1) return null;
  const name = text(h1);
  const work_title = name.replace(/\s*\(.*$/, '').trim() || name;

  const fields = readFields(scope);
  const f = (k: string): Field | null => {
    const key = Object.keys(fields).find((x) => x.toLowerCase().startsWith(k.toLowerCase()));
    return key ? fields[key] : null;
  };

  const authors: ParsedEdition['authors'] = [];
  for (const role of ['Guion', 'Dibujo', 'Autor']) {
    f(role)?.links.forEach((l) => {
      const ac = l.href.includes('/autor/') ? codeFrom(l.href) : null;
      if (ac && !authors.some((a) => a.code === ac && a.role === role)) {
        authors.push({ id: codeToId(ac), code: ac, name: l.text, role });
      }
    });
  }
  const pub = f('Editorial espa');
  const pubLink = pub?.links.find((l) => l.href.includes('/editorial/'));
  const pubCode = pubLink ? codeFrom(pubLink.href) : null;
  const sello = f('Sello editorial') ?? f('Colecci');
  const fmt = f('Formato');
  const sizeM = fmt?.text.match(/\((\d+\s*x\s*\d+)\)/i);
  const numFields = Object.keys(fields).filter((k) => /^números en /i.test(k));
  const isLocal = (k: string) => /castellano|catal|gallego|euskera|valenci/i.test(k);
  const esKey = numFields.find(isLocal);
  const jpKey = numFields.find((k) => !isLocal(k));
  const esF = esKey ? fields[esKey] : null;
  const jpF = jpKey ? fields[jpKey] : null;
  const jp = jpF?.text.match(/\d+/);
  const es = esF?.text.match(/\d+/);

  // ---- tomos: h2 de sección + li.tarjeta-numero ----
  const volumes: ParsedVolume[] = [];
  type Sec = 'regular' | 'pack' | 'skip';
  let sec: Sec = 'skip';
  let phase = 0; // 0 editado · 1 en preparación · 2 no editado
  let idx = 0;
  const nodes = all((e) => e.name === 'h2' || (e.name === 'li' && hasClass(e, 'tarjeta-numero')), doc.children);
  for (const n of nodes) {
    if (n.name === 'h2') {
      const h = text(n).toLowerCase();
      if (h.startsWith('números editados') || h.startsWith('números en preparaci') || h.startsWith('números no editados')) {
        phase = h.startsWith('números editados') ? 0 : h.startsWith('números en preparaci') ? 1 : 2;
        sec = /\((ediciones especiales|packs?|portadas alternativas)/.test(h) ? 'pack' : 'regular';
      } else sec = 'skip';
      continue;
    }
    if (sec !== 'regular') continue;
    const img = all((x) => x.name === 'img' && hasClass(x, 'portada'), [n])[0];
    if (!img) continue;
    const title = clean(img.attribs.alt ?? '');
    const badge = all((x) => x.name === 'span' && hasClass(x, 'insignia-numero'), [n])[0];
    const badgeNum = badge ? parseInt(text(badge), 10) : NaN;
    let pages: number | null = null;
    let price: number | null = null;
    let date: string | null = null;
    let approx = 0;
    for (const p of all((x) => x.name === 'p', [n])) {
      const t = text(p);
      const pm = t.match(/(\d+)\s*p[aá]g/i);
      const pr = t.match(/([\d.]+,\d{1,2}|\d+\.\d{1,2}|\d+)\s*€/);
      const fp = all((x) => x.name === 'a' && hasClass(x, 'fecha-periodo'), [p])[0];
      const tm = all((x) => x.name === 'time' && !!x.attribs.datetime, [p])[0];
      if (pm) pages = parseInt(pm[1], 10);
      else if (pr) price = parseFloat(pr[1].includes(',') ? pr[1].replace(/\./g, '').replace(',', '.') : pr[1]);
      else if (fp?.attribs['data-anio'] && fp.attribs['data-mes']) {
        date = `${fp.attribs['data-anio']}-${pad(parseInt(fp.attribs['data-mes'], 10))}-01`;
        approx = 1;
      } else if (tm) {
        date = tm.attribs.datetime.slice(0, 10);
      } else {
        const di = parseSpanishDateInfo(t);
        if (di) { date = di.iso; approx = di.approx ? 1 : 0; }
      }
    }
    if (/\b(pack|cofre|estuche|box\s?set)\b/i.test(title)) continue;
    const number = Number.isFinite(badgeNum) ? badgeNum : (volumeNumber(title) ?? ++idx);
    idx = Math.max(idx, number);
    volumes.push({
      number, title: title || `${work_title} nº ${number}`, release_date: date, release_date_approx: approx,
      price, pages, cover_url: coverOf(img), is_pack: 0, phase,
    });
  }
  if (volumes.length > 2 && new Set(volumes.map((v) => v.number)).size * 2 < volumes.length) {
    volumes.forEach((v, i) => { v.number = i + 1; });
  }
  const seen = new Set<number>();
  const vols = volumes.filter((v) => (seen.has(v.number) ? false : (seen.add(v.number), true)));

  // ---- sinopsis: contenido tras el h2 "Sinopsis de ..." hasta el siguiente h2 ----
  let synText = '';
  const synH = all((e) => e.name === 'h2' && text(e).startsWith('Sinopsis de'), doc.children)[0];
  if (synH) {
    const parts: string[] = [];
    for (let s = synH.next; s && !(isEl(s) && s.name === 'h2'); s = s.next) parts.push(text(s));
    synText = clean(parts.join(' '));
  }

  const edited = vols.filter((v) => v.phase === 0).length;
  const pending = vols.filter((v) => v.phase > 0).length;
  const total_jp = jp ? parseInt(jp[0], 10) : null;
  const siteEs = esF ? parseStatus(esF.text) : 'Desconocido';
  const status_jp = jpF ? parseStatus(jpF.text) : null;

  let status: PubStatus = siteEs;
  if (siteEs !== 'Cancelada' && siteEs !== 'Pausada' && (edited > 0 || pending > 0)) {
    if (pending > 0) status = 'Abierta';
    else if (siteEs === 'Cerrada') status = 'Cerrada';
    else if (total_jp != null && edited < total_jp) status = 'Abierta';
    else if (siteEs === 'Desconocido' || siteEs === 'Abierta') status = status_jp === 'Abierta' ? 'Abierta' : 'Cerrada';
  }

  return {
    id: codeToId(code),
    code,
    name,
    work_title,
    original_title: f('Título original')?.text ?? null,
    authors,
    publisher_id: pubCode ? codeToId(pubCode) : null,
    publisher: pub ? (pubLink?.text ?? pub.text) : null,
    genre: sello ? (sello.links[0]?.text ?? sello.text) || null : null,
    format: normalizeFormat(fmt?.text),
    size: sizeM ? sizeM[1].replace(/\s/g, '') : null,
    reading_dir: f('Sentido')?.text ?? null,
    total_jp,
    total_es: edited > 0 || pending > 0 ? edited : es ? parseInt(es[0], 10) : null,
    status,
    status_jp,
    origin_lang: jpKey ? jpKey.replace(/^números en /i, '').toLowerCase() : null,
    synopsis: synText || null,
    volumes: vols,
  };
}

/** /calendario/AAAA/MM -> lanzamientos con fecha exacta agrupados por editorial. */
export function parseCalendar(html: string): ParsedRelease[] {
  const doc = parseDocument(html);
  const out: ParsedRelease[] = [];
  for (const section of all((e) => e.name === 'section' && hasClass(e, 'bloque-editorial'), doc.children)) {
    const h2 = all((e) => e.name === 'h2', [section])[0];
    const pubA = h2 ? all((e) => e.name === 'a', [h2])[0] : undefined;
    const publisher = h2 ? text(h2) : '';
    const pubCode = codeFrom(pubA?.attribs.href);
    const dateEl = all((e) => e.name === 'time' && !!e.attribs.datetime, [section])[0];
    const rawDate = dateEl?.attribs.datetime.trim() ?? '';
    // Algunas editoriales solo publican mes ("2026-12"): se normaliza al día 1 con date_approx = 1.
    const isExact = /^\d{4}-\d{2}-\d{2}/.test(rawDate);
    const isMonthOnly = !isExact && /^\d{4}-\d{2}$/.test(rawDate);
    const date = isExact ? rawDate.slice(0, 10) : isMonthOnly ? `${rawDate}-01` : null;
    const date_approx = isMonthOnly ? 1 : 0;
    if (!date) continue;
    for (const li of all((e) => e.name === 'li' && hasClass(e, 'tarjeta-numero'), [section])) {
      const a = all((e) => e.name === 'a' && (e.attribs.href ?? '').startsWith('/coleccion/'), [li])[0];
      const code = codeFrom(a?.attribs.href);
      const img = all((e) => e.name === 'img', [li])[0];
      if (!code || !img) continue;
      const title = clean(img.attribs.alt ?? a?.attribs['aria-label'] ?? '');
      const badge = all((e) => e.name === 'span' && hasClass(e, 'insignia-numero'), [li])[0];
      const bn = badge ? parseInt(text(badge), 10) : NaN;
      out.push({
        edition_code: code,
        edition_id: codeToId(code),
        title,
        number: Number.isFinite(bn) ? bn : volumeNumber(title),
        date,
        date_approx,
        publisher,
        publisher_id: pubCode ? codeToId(pubCode) : null,
        cover_url: coverOf(img),
      });
    }
  }
  return out;
}

/** autor / editorial / resultados de colecciones -> lista de colecciones. */
export function parseCollectionLinks(html: string): { title: string | null; items: LinkItem[] } {
  const doc = parseDocument(html);
  const title = all((e) => e.name === 'h1', doc.children).map(text).find(Boolean) ?? null;
  const items = new Map<string, LinkItem>();
  for (const a of all((e) => e.name === 'a' && /^\/coleccion\/[^/?#]+$/.test(e.attribs.href ?? ''), doc.children)) {
    const code = codeFrom(a.attribs.href);
    if (!code) continue;
    const img = all((x) => x.name === 'img', getChildren(a))[0];
    const name = clean(text(a) || img?.attribs.alt || a.attribs['aria-label'] || '');
    const prev = items.get(code);
    if (!prev) {
      items.set(code, { id: codeToId(code), code, name, cover_url: coverOf(img) });
    } else {
      if (!prev.name && name) prev.name = name;
      if (!prev.cover_url && img) prev.cover_url = coverOf(img);
    }
  }
  return { title, items: [...items.values()].filter((i) => i.name) };
}

/** Resultados de búsqueda de autores (`seccion=autores`). */
export function parseSearchAuthors(html: string): LinkItem[] {
  const doc = parseDocument(html);
  const out = new Map<string, LinkItem>();
  for (const a of all((e) => e.name === 'a' && /^\/autor\/[^/?#]+$/.test(e.attribs.href ?? ''), doc.children)) {
    const code = codeFrom(a.attribs.href);
    if (!code || out.has(code)) continue;
    const nm = all((e) => e.name === 'span' && hasClass(e, 'fila-resultado-nombre'), [a])[0];
    const img = all((e) => e.name === 'img', [a])[0];
    const name = clean(nm ? text(nm) : img?.attribs.alt ?? text(a));
    if (name) out.set(code, { id: codeToId(code), code, name, cover_url: null });
  }
  return [...out.values()];
}
