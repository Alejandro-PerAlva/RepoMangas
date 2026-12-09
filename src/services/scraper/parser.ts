import { parseDocument } from 'htmlparser2';
import { findAll, getChildren, textContent } from 'domutils';
import type { AnyNode, Element } from 'domhandler';
import type { LinkItem, ParsedEdition, ParsedRelease, ParsedVolume, PubStatus } from '../../types';

export const BASE = 'https://www.listadomanga.es';

// listadomanga pone una imagen "Portada censurada" en src y la real en data-portada (la cambia con JS).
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
    const all = [...t.matchAll(/n\.?[\u00ba\u00b0o]\.?\s*(\d+)/gi)];
    if (all.length) return parseInt(all[all.length - 1][1], 10);
  }
  return null;
}

const MONTHS: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};

const isEl = (n: AnyNode): n is Element => n.type === 'tag' || n.type === 'script' || n.type === 'style';
const hasClass = (e: Element, c: string) => (e.attribs.class ?? '').split(/\s+/).includes(c);
const clean = (s: string) => s.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const text = (n: AnyNode | AnyNode[]) => clean(textContent(n as AnyNode));
const idFrom = (href: string | undefined, re: RegExp) => {
  const m = href?.match(re);
  return m ? parseInt(m[1], 10) : null;
};
const pad = (n: number) => String(n).padStart(2, '0');

export interface ParsedDateInfo {
  iso: string;
  approx: boolean;
}

/** "Octubre 2002" (approx=true) | "15 Octubre 2002" (approx=false) | "Lunes, 2 Noviembre 2026" -> { iso, approx } */
export function parseSpanishDateInfo(s: string): ParsedDateInfo | null {
  const m = s.toLowerCase().match(/(?:(\d{1,2})\s+(?:de\s+)?)?([a-záéíóú]+)\s+(?:de\s+)?(\d{4})/);
  if (!m) return null;
  const mo = MONTHS[m[2]];
  if (!mo) return null;
  const approx = !m[1];
  const day = m[1] ? parseInt(m[1], 10) : 1;
  return { iso: `${m[3]}-${pad(mo)}-${pad(day)}`, approx };
}

export function parseSpanishDate(s: string): string | null {
  return parseSpanishDateInfo(s)?.iso ?? null;
}

function parseStatus(s: string): PubStatus {
  const t = s.toLowerCase();
  if (t.includes('cancel')) return 'Cancelada';
  if (t.includes('paus') || t.includes('suspend') || t.includes('parad')) return 'Pausada';
  if (t.includes('complet') || t.includes('finaliz') || t.includes('cerrad')) return 'Cerrada';
  if (t.includes('abiert') || t.includes('curso') || t.includes('public')) return 'Abierta';
  return 'Desconocido';
}

/** Normalizes edition format without truncating descriptive variants like "Rústica con sobrecubierta". */
export function normalizeFormat(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const base = clean(raw.replace(/\s*\(.*$/, '').replace(/[,;].*$/, ''));
  if (!base) return null;
  const lower = base.toLowerCase();
  if (lower.startsWith('rústica con sobrecubierta') || lower.startsWith('rustica con sobrecubierta')) return 'Rústica con sobrecubierta';
  if (lower.startsWith('rústica sin sobrecubierta') || lower.startsWith('rustica sin sobrecubierta')) return 'Rústica sin sobrecubierta';
  if (lower.startsWith('rústica con solapas') || lower.startsWith('rustica con solapas')) return 'Rústica con solapas';
  if (lower.startsWith('cartoné') || lower.startsWith('cartone') || lower.startsWith('tapa dura')) return 'Cartoné';
  if (lower.startsWith('rústica') || lower.startsWith('rustica') || lower.startsWith('tapa blanda')) return 'Rústica';
  if (lower.startsWith('grapa')) return 'Grapa';
  if (lower.startsWith('flexibook')) return 'Flexibook';
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/** Splits a td's children into segments separated by <br>. */
function segments(td: Element): AnyNode[][] {
  const segs: AnyNode[][] = [[]];
  for (const c of getChildren(td)) {
    if (isEl(c) && c.name === 'br') segs.push([]);
    else segs[segs.length - 1].push(c);
  }
  return segs;
}

export function parseEdition(html: string, id: number): ParsedEdition | null {
  const doc = parseDocument(html);
  const h1 = findAll((e) => e.name === 'h1', doc.children).find((h) => text(h) !== '' && !text(h).startsWith('Calendario'));
  if (!h1) return null;
  const name = text(h1);
  const work_title = name.replace(/\s*\(.*$/, '').trim() || name;

  // info cell = td.izq that contains h1
  const info = findAll((e) => e.name === 'td' && hasClass(e, 'izq'), doc.children).find(
    (td) => findAll((e) => e === h1, [td]).length > 0
  );
  const fields: Record<string, { text: string; links: { href: string; text: string }[] }> = {};
  if (info) {
    let cur: string | null = null;
    for (const c of getChildren(info)) {
      if (isEl(c) && c.name === 'b') {
        cur = text(c).replace(/:$/, '');
        fields[cur] = { text: '', links: [] };
      } else if (isEl(c) && c.name === 'br') cur = null;
      else if (cur) {
        fields[cur].text += isEl(c) ? textContent(c) : ((c as { data?: string }).data ?? '');
        if (isEl(c) && c.name === 'a' && c.attribs.href) fields[cur].links.push({ href: c.attribs.href, text: text(c) });
      }
    }
  }
  const f = (k: string) => {
    const key = Object.keys(fields).find((x) => x.toLowerCase().startsWith(k.toLowerCase()));
    return key ? { ...fields[key], text: clean(fields[key].text) } : null;
  };

  const authors: ParsedEdition['authors'] = [];
  for (const role of ['Guion', 'Dibujo', 'Autor']) {
    f(role)?.links.forEach((l) => {
      const aid = idFrom(l.href, /autor\.php\?id=(\d+)/);
      if (aid && !authors.some((a) => a.id === aid && a.role === role)) authors.push({ id: aid, name: l.text, role });
    });
  }
  const pub = f('Editorial espa');
  const pubLink = pub?.links.find((l) => /editorial\.php/.test(l.href));
  const col = f('Colecci');
  const fmt = f('Formato');
  const sizeM = fmt?.text.match(/\((\d+\s*x\s*\d+)\)/);
  const numFields = Object.keys(fields).filter((k) => /^números en /i.test(k));
  const isLocal = (k: string) => /castellano|catal|gallego|euskera|valenci/i.test(k);
  const esKey = numFields.find(isLocal);
  const jpKey = numFields.find((k) => !isLocal(k));
  const esF = esKey ? f(esKey) : null;
  const jpF = jpKey ? f(jpKey) : null;
  const jp = jpF?.text.match(/\d+/);
  const es = esF?.text.match(/\d+/);

  const volumes: ParsedVolume[] = [];
  type Sec = 'regular' | 'pack' | 'skip';
  let sec: Sec = 'skip';
  let phase = 0; // 0 editado · 1 en preparación · 2 no editado
  const nodes = findAll(
    (e) =>
      e.name === 'h2' ||
      (e.name === 'td' && hasClass(e, 'cen') && findAll((x) => x.name === 'img' && hasClass(x, 'portada'), getChildren(e)).length > 0),
    doc.children
  );
  let idx = 0;
  for (const td of nodes) {
    if (td.name === 'h2') {
      const h = text(td).toLowerCase();
      if (h.startsWith('n\u00fameros editados') || h.startsWith('n\u00fameros en preparaci') || h.startsWith('n\u00fameros no editados')) {
        phase = h.startsWith('n\u00fameros editados') ? 0 : h.startsWith('n\u00fameros en preparaci') ? 1 : 2;
        sec = /\((ediciones especiales|packs?|portadas alternativas)/.test(h) ? 'pack' : 'regular';
      } else sec = 'skip';
      continue;
    }
    if (sec === 'skip') continue;
    const img = findAll((x) => x.name === 'img' && hasClass(x, 'portada'), getChildren(td))[0];
    const lines = segments(td).map((sg) => clean(sg.map((n) => textContent(n)).join(''))).filter(Boolean);
    const title = lines[0] ?? (img.attribs.alt ?? '');
    const parsedNum = volumeNumber(title, img.attribs.alt);
    let pages: number | null = null;
    let price: number | null = null;
    let date: string | null = null;
    let dateApprox = 0;
    const extra: string[] = [];
    for (const l of lines.slice(1)) {
      const pm = l.match(/(\d+)\s*p[a\u00e1]g/i);
      const pr = l.match(/([\d.]+,\d{1,2}|\d+\.\d{1,2}|\d+)\s*\u20ac/);
      if (pm) pages = parseInt(pm[1], 10);
      else if (pr) {
        const rawPrice = pr[1].includes(',') ? pr[1].replace(/\./g, '').replace(',', '.') : pr[1];
        price = parseFloat(rawPrice);
      } else {
        const di = parseSpanishDateInfo(l);
        if (di) {
          date = di.iso;
          dateApprox = di.approx ? 1 : 0;
        } else {
          extra.push(l);
        }
      }
    }
    const isPack = sec === 'pack' || /\b(pack|cofre|estuche|box\s?set|pack de inicio)\b/i.test(title + ' ' + extra.join(' '));
    if (isPack) continue;
    const number = parsedNum ?? ++idx;
    idx = Math.max(idx, number);
    volumes.push({
      number,
      title,
      release_date: date,
      release_date_approx: dateApprox,
      price,
      pages,
      cover_url: coverOf(img),
      is_pack: 0,
      phase,
    });
  }
  // Red de seguridad: si casi todos los tomos comparten número, la extracción falló -> orden de la página.
  if (volumes.length > 2 && new Set(volumes.map((v) => v.number)).size * 2 < volumes.length) {
    volumes.forEach((v, i) => {
      v.number = i + 1;
    });
  }

  const synH = findAll((e) => e.name === 'h2' && text(e).startsWith('Sinopsis de'), doc.children)[0];
  const synText = synH?.parent ? text((synH.parent as Element).children.filter((c) => c !== synH)).trim() : '';

  const vols = dedupe(volumes);
  const edited = vols.filter((v) => !v.is_pack && v.phase === 0).length;
  const pending = vols.filter((v) => !v.is_pack && v.phase > 0).length;
  const total_jp = jp ? parseInt(jp[0], 10) : null;
  const siteEs = esF ? parseStatus(esF.text) : 'Desconocido';
  const status_jp = jpF ? parseStatus(jpF.text) : null;

  // Respetar siempre Cancelada y Pausada explícitas en España antes de aplicar heurísticas de Abierta/Cerrada
  let status: PubStatus = siteEs;
  if (siteEs !== 'Cancelada' && siteEs !== 'Pausada' && (edited > 0 || pending > 0)) {
    if (pending > 0) status = 'Abierta';
    else if (siteEs === 'Cerrada') status = 'Cerrada';
    else if (total_jp != null && edited < total_jp) status = 'Abierta';
    else if (siteEs === 'Desconocido' || siteEs === 'Abierta') status = status_jp === 'Abierta' ? 'Abierta' : 'Cerrada';
  }

  return {
    id,
    name,
    work_title,
    original_title: f('Título original')?.text ?? null,
    authors,
    publisher_id: pubLink ? idFrom(pubLink.href, /id=(\d+)/) : null,
    publisher: pub ? (pubLink?.text ?? pub.text) : null,
    genre: col ? (col.links[0]?.text ?? col.text) : null,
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

function dedupe(v: ParsedVolume[]): ParsedVolume[] {
  const seen = new Set<number>();
  return v.filter((x) => (seen.has(x.number) ? false : (seen.add(x.number), true)));
}

/** calendario.php?mes=&ano= -> exact release dates grouped by publisher */
export function parseCalendar(html: string): ParsedRelease[] {
  const doc = parseDocument(html);
  const nodes = findAll(
    (e) => e.name === 'h2' || (e.name === 'div' && hasClass(e, 'rotulo')) || e.name === 'a',
    doc.children
  );
  const out: ParsedRelease[] = [];
  let publisher = '';
  let publisherId: number | null = null;
  let date: string | null = null;
  for (const n of nodes) {
    if (n.name === 'h2') {
      publisher = text(n);
      date = null; // evitar fuga de fecha de la editorial anterior
      const pa = findAll((x) => x.name === 'a', getChildren(n))[0];
      publisherId = idFrom(pa?.attribs.href, /editorial=(\d+)/);
    } else if (n.name === 'div') {
      const t = text(n);
      if (/\d{1,2}\s+\p{L}+\s+\d{4}/u.test(t)) date = parseSpanishDate(t);
    } else if (date) {
      const eid = idFrom(n.attribs.href, /^\/coleccion\.php\?id=(\d+)/);
      const img = findAll((x) => x.name === 'img', getChildren(n))[0];
      if (eid && img) {
        const title = clean(img.attribs.alt ?? '');
        out.push({
          edition_id: eid,
          title,
          number: volumeNumber(title),
          date,
          publisher,
          publisher_id: publisherId,
          cover_url: coverOf(img),
        });
      }
    }
  }
  return out;
}

/** autor.php / editorial.php -> list of editions */
export function parseCollectionLinks(html: string): { title: string | null; items: LinkItem[] } {
  const doc = parseDocument(html);
  const h1 = findAll((e) => e.name === 'h1', doc.children).map(text).find((t) => t && !t.startsWith('Calendario')) ?? null;
  const items = new Map<number, LinkItem>();
  for (const a of findAll((e) => e.name === 'a', doc.children)) {
    const eid = idFrom(a.attribs.href, /^\/coleccion\.php\?id=(\d+)/);
    if (!eid) continue;
    const img = findAll((x) => x.name === 'img', getChildren(a))[0];
    const name = clean(text(a) || img?.attribs.alt || '');
    const prev = items.get(eid);
    if (!prev || (!prev.cover_url && img)) {
      items.set(eid, {
        id: eid,
        name: name || prev?.name || '',
        cover_url: coverOf(img) ?? prev?.cover_url ?? null,
      });
    }
  }
  return { title: h1, items: [...items.values()].filter((i) => i.name) };
}
