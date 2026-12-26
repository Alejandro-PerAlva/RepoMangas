import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizeFormat,
  parseCalendar,
  parseCollectionLinks,
  parseEdition,
  parseSearchAuthors,
  parseSpanishDateInfo,
  volumeNumber,
} from '../services/scraper/parser.ts';
import { codeFrom, codeToId, idToCode } from '../services/scraper/ids.ts';

// HTML REAL de listadomanga.es (rediseño 2026) guardado como fixture.
const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');

describe('ids (códigos de listadomanga)', () => {
  it('convierte código <-> id numérico de forma estable', () => {
    assert.equal(idToCode(codeToId('ww39g')), 'ww39g');
    assert.equal(idToCode(codeToId('0abcd')), '0abcd');
    assert.ok(codeToId('zzzzz') < 2 ** 31);
  });
  it('extrae el código de URLs', () => {
    assert.equal(codeFrom('/coleccion/naruto-edt-glenat-castellano-ww39g'), 'ww39g');
    assert.equal(codeFrom('/calendario?editorial=rba-9xn4a'), '9xn4a');
    assert.equal(codeFrom('/autor/x-gqumr/'), 'gqumr');
    assert.equal(codeFrom('/calendario'), null);
  });
});

describe('volumeNumber', () => {
  it('maneja series con nº en el propio título (Kaiju Nº8)', () => {
    assert.equal(volumeNumber('Kaiju Nº8 nº1'), 1);
    assert.equal(volumeNumber('Kaiju Nº8 nº12'), 12);
    assert.equal(volumeNumber('Kaiju Nº8 n.º 3'), 3);
    assert.equal(volumeNumber('Tomo único'), null);
  });
});

describe('parseSpanishDateInfo / normalizeFormat', () => {
  it('distingue día exacto y mes aproximado', () => {
    assert.deepEqual(parseSpanishDateInfo('15 Octubre 2024'), { iso: '2024-10-15', approx: false });
    assert.deepEqual(parseSpanishDateInfo('Octubre 2025'), { iso: '2025-10-01', approx: true });
  });
  it('normaliza formatos del sitio nuevo y antiguos', () => {
    assert.equal(normalizeFormat('Tomo (115x170) rústica (tapa blanda) con sobrecubierta'), 'Rústica con sobrecubierta');
    assert.equal(normalizeFormat('Tomo (150x210) cartoné (tapa dura)'), 'Cartoné');
    assert.equal(normalizeFormat('Rústica con sobrecubierta (115 x 170)'), 'Rústica con sobrecubierta');
    assert.equal(normalizeFormat('Libro (170x240) rústica (tapa blanda) con solapas'), 'Rústica con solapas');
  });
});

describe('parseEdition (HTML real)', () => {
  const p = parseEdition(fx('coleccion.html'), 'ww39g');
  it('lee cabecera y metadatos de Naruto (EDT/Glénat)', () => {
    assert.ok(p);
    assert.equal(p.name, 'Naruto (EDT/Glénat) (Castellano)');
    assert.equal(p.work_title, 'Naruto');
    assert.equal(p.code, 'ww39g');
    assert.equal(p.id, codeToId('ww39g'));
    assert.equal(p.publisher, 'EDT Editores de Tebeos / Ediciones Glénat');
    assert.equal(p.publisher_id, codeToId('jn9cz'));
    assert.equal(p.size, '115x170');
    assert.equal(p.format, 'Rústica con sobrecubierta');
    assert.equal(p.reading_dir, 'Oriental');
    assert.equal(p.authors[0].name, 'Masashi Kishimoto');
    assert.equal(p.authors[0].id, codeToId('bnj5a'));
  });
  it('respeta serie cancelada en España y completa en Japón', () => {
    assert.equal(p!.status, 'Cancelada');
    assert.equal(p!.status_jp, 'Cerrada');
    assert.equal(p!.total_jp, 72);
  });
  it('lee tomos con número, portada, páginas, precio y fecha', () => {
    const v2 = p!.volumes.find((v) => v.number === 2)!;
    assert.equal(v2.phase, 0);
    assert.equal(v2.price, 7.5);
    assert.equal(v2.pages, 192);
    assert.equal(v2.release_date, '2002-12-01');
    assert.equal(v2.release_date_approx, 1);
    assert.match(v2.cover_url!, /^https:\/\/cdn\.listadomanga\.es\//);
    assert.ok(p!.volumes.some((v) => v.phase === 2 && v.number === 61), 'no editados (fase 2)');
    assert.ok(p!.volumes.filter((v) => v.phase === 0).length >= 40);
    assert.ok(p!.synopsis && p!.synopsis.length > 20);
  });
  it('detecta tomos en preparación', () => {
    const q = parseEdition(fx('coleccion_abierta.html'), 'vtne9')!;
    assert.ok(q.volumes.some((v) => v.phase === 1));
    assert.equal(q.status, 'Abierta');
  });
});

describe('parseCalendar (HTML real)', () => {
  const rel = parseCalendar(fx('calendario.html'));
  it('extrae lanzamientos con editorial, fecha exacta y código', () => {
    assert.ok(rel.length > 20);
    const first = rel.find((r) => r.edition_code === 'vtne9')!;
    assert.equal(first.publisher, 'RBA');
    assert.equal(first.date, '2026-12-01');
    assert.equal(first.date_approx, 0, 'fecha exacta tiene date_approx = 0');
    assert.equal(first.number, 8);
    assert.equal(first.publisher_id, codeToId('9xn4a'));
    assert.match(first.cover_url!, /^https:\/\//);
    assert.ok(rel.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.edition_id > 0));
    const approx = rel.find((r) => r.edition_code === 'mcf4p')!;
    assert.ok(approx, 'fecha solo de mes existe');
    assert.equal(approx.date, '2026-12-01');
    assert.equal(approx.date_approx, 1, 'fecha solo mes YYYY-MM marca date_approx = 1');
  });
});

describe('listas de colecciones y buscador (HTML real)', () => {
  it('autor y editorial listan colecciones con portada', () => {
    const a = parseCollectionLinks(fx('autor.html'));
    assert.equal(a.title, 'Akira Toriyama');
    assert.ok(a.items.length > 5);
    const e = parseCollectionLinks(fx('editorial.html'));
    assert.ok(e.items.length > 50);
    assert.ok(e.items.some((i) => i.code === 'tr7na' && i.name === '666 Satan (Maximum)'));
  });
  it('resultados de búsqueda: colecciones y autores', () => {
    const c = parseCollectionLinks(fx('buscar.html'));
    assert.ok(c.items.some((i) => i.code === 'x5zr4' && i.name === 'Berserk (Panini)'));
    const au = parseSearchAuthors(fx('buscar_autores.html'));
    assert.ok(au.some((i) => i.code === 'gqumr' && i.name === 'Akira Toriyama'));
  });
});
