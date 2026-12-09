import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeFormat,
  parseCalendar,
  parseCollectionLinks,
  parseEdition,
  parseSpanishDateInfo,
  volumeNumber,
} from '../services/scraper/parser.ts';

describe('volumeNumber', () => {
  it('handles series whose title contains its own nº (Kaiju Nº8)', () => {
    assert.equal(volumeNumber('Kaiju Nº8 nº1'), 1);
    assert.equal(volumeNumber('Kaiju Nº8 nº12'), 12);
    assert.equal(volumeNumber('Kaiju Nº8 n.º 3'), 3);
  });

  it('extracts last nº when trailing text exists', () => {
    assert.equal(volumeNumber('Kaiju Nº8 nº5 (Ed. especial)'), 5);
  });

  it('returns null when no volume number exists', () => {
    assert.equal(volumeNumber('Tomo único'), null);
  });
});

describe('parseSpanishDateInfo', () => {
  it('parses exact day dates with approx=false', () => {
    assert.deepEqual(parseSpanishDateInfo('15 Octubre 2024'), { iso: '2024-10-15', approx: false });
    assert.deepEqual(parseSpanishDateInfo('Lunes, 2 de Noviembre de 2026'), { iso: '2026-11-02', approx: false });
  });

  it('parses month-only dates with approx=true', () => {
    assert.deepEqual(parseSpanishDateInfo('Octubre 2025'), { iso: '2025-10-01', approx: true });
    assert.deepEqual(parseSpanishDateInfo('Setiembre 2023'), { iso: '2023-09-01', approx: true });
  });
});

describe('normalizeFormat', () => {
  it('preserves full descriptive Spanish formats without truncating to one word', () => {
    assert.equal(normalizeFormat('Rústica con sobrecubierta (115 x 170)'), 'Rústica con sobrecubierta');
    assert.equal(normalizeFormat('Rústica sin sobrecubierta (130x180)'), 'Rústica sin sobrecubierta');
    assert.equal(normalizeFormat('Cartoné (150 x 210)'), 'Cartoné');
    assert.equal(normalizeFormat('Tapa dura (170x240)'), 'Cartoné');
    assert.equal(normalizeFormat('Rústica con solapas (148x210)'), 'Rústica con solapas');
  });
});

describe('parseEdition', () => {
  it('parses edition metadata, real data-portada covers, prices, approx dates and skips packs', () => {
    const html = `
      <table><tr><td class="izq">
        <h1>Kaiju Nº8 (Edición Normal)</h1>
        <b>Título original:</b> Kaijuu 8-gou<br>
        <b>Guion:</b> <a href="/autor.php?id=101">Naoya Matsumoto</a><br>
        <b>Dibujo:</b> <a href="/autor.php?id=101">Naoya Matsumoto</a><br>
        <b>Editorial española:</b> <a href="/editorial.php?id=5">Planeta Cómic</a><br>
        <b>Colección:</b> <a href="/coleccion.php?col=1">Shonen</a><br>
        <b>Formato:</b> Rústica con sobrecubierta (115 x 170)<br>
        <b>Sentido de lectura:</b> Oriental<br>
        <b>Números en japonés:</b> 14 (serie abierta)<br>
        <b>Números en castellano:</b> 12 (serie abierta)<br>
      </td></tr></table>
      <h2>Números editados</h2>
      <table><tr>
        <td class="cen">
          <img class="portada" src="/img/censurada.jpg" data-portada="portadas/kaiju1.jpg" alt="Kaiju Nº8 nº1" />
          Kaiju Nº8 nº1<br>200 páginas<br>8,50 €<br>Octubre 2022
        </td>
        <td class="cen">
          <img class="portada" src="https://static.listadomanga.com/kaiju2.jpg" alt="Kaiju Nº8 nº2" />
          Kaiju Nº8 nº2<br>192 páginas<br>8.50 €<br>15 Noviembre 2022
        </td>
        <td class="cen">
          <img class="portada" src="/img/pack.jpg" alt="Pack de inicio Kaiju Nº8" />
          Pack de inicio Kaiju Nº8<br>15,00 €<br>Octubre 2022
        </td>
      </tr></table>
      <h2>Números en preparación</h2>
      <table><tr>
        <td class="cen">
          <img class="portada" src="/img/kaiju3.jpg" alt="Kaiju Nº8 nº3" />
          Kaiju Nº8 nº3<br>8,50 €<br>Diciembre 2026
        </td>
      </tr></table>
      <div><h2>Sinopsis de Kaiju Nº8</h2>Kafka Hibino trabaja limpiando restos de kaijus.</div>
    `;
    const parsed = parseEdition(html, 999);
    assert.ok(parsed);
    assert.equal(parsed.work_title, 'Kaiju Nº8');
    assert.equal(parsed.format, 'Rústica con sobrecubierta');
    assert.equal(parsed.size, '115x170');
    assert.equal(parsed.genre, 'Shonen');
    assert.equal(parsed.publisher_id, 5);
    assert.equal(parsed.status, 'Abierta');
    assert.equal(parsed.volumes.length, 3); // pack skipped
    assert.equal(parsed.volumes[0].number, 1);
    assert.equal(parsed.volumes[0].price, 8.5);
    assert.equal(parsed.volumes[0].pages, 200);
    assert.equal(parsed.volumes[0].release_date, '2022-10-01');
    assert.equal(parsed.volumes[0].release_date_approx, 1);
    assert.equal(parsed.volumes[0].cover_url, 'https://static.listadomanga.com/portadas/kaiju1.jpg');
    assert.equal(parsed.volumes[0].phase, 0);
    assert.equal(parsed.volumes[1].number, 2);
    assert.equal(parsed.volumes[1].price, 8.5);
    assert.equal(parsed.volumes[1].release_date, '2022-11-15');
    assert.equal(parsed.volumes[1].release_date_approx, 0);
    assert.equal(parsed.volumes[2].number, 3);
    assert.equal(parsed.volumes[2].phase, 1);
    assert.equal(parsed.volumes[2].release_date_approx, 1);
  });

  it('preserves Cancelada and Pausada statuses instead of overwriting them to Abierta', () => {
    const mk = (esStatus: string) => `
      <table><tr><td class="izq">
        <h1>Serie Test</h1>
        <b>Números en japonés:</b> 20 (serie completa)<br>
        <b>Números en castellano:</b> 5 (${esStatus})<br>
      </td></tr></table>
      <h2>Números editados</h2>
      <table><tr>
        <td class="cen"><img class="portada" src="/a.jpg" alt="Serie Test nº1" />Serie Test nº1<br>8,00 €</td>
      </tr></table>
    `;
    assert.equal(parseEdition(mk('cancelada'), 1)?.status, 'Cancelada');
    assert.equal(parseEdition(mk('en pausa'), 2)?.status, 'Pausada');
    assert.equal(parseEdition(mk('serie completa'), 3)?.status, 'Cerrada');
  });
});

describe('parseCalendar', () => {
  it('resets date when switching publisher h2 so links do not inherit previous publisher date', () => {
    const html = `
      <h2><a href="/novedades.php?editorial=1">Norma</a></h2>
      <div class="rotulo">Viernes, 10 Octubre 2026</div>
      <a href="/coleccion.php?id=10"><img src="/a.jpg" alt="Serie A nº1" /></a>
      <h2><a href="/novedades.php?editorial=2">Ivrea</a></h2>
      <a href="/coleccion.php?id=11"><img src="/b.jpg" alt="Enlace sin fecha" /></a>
      <div class="rotulo">Jueves, 16 Octubre 2026</div>
      <a href="/coleccion.php?id=12"><img src="/c.jpg" alt="Serie C nº4" /></a>
    `;
    const res = parseCalendar(html);
    assert.equal(res.length, 2);
    assert.equal(res[0].edition_id, 10);
    assert.equal(res[0].publisher, 'Norma');
    assert.equal(res[0].publisher_id, 1);
    assert.equal(res[0].date, '2026-10-10');
    assert.equal(res[0].number, 1);
    assert.equal(res[1].edition_id, 12);
    assert.equal(res[1].publisher, 'Ivrea');
    assert.equal(res[1].publisher_id, 2);
    assert.equal(res[1].date, '2026-10-16');
    assert.equal(res[1].number, 4);
  });
});

describe('parseCollectionLinks', () => {
  it('deduplicates editions and keeps cover_url', () => {
    const html = `
      <h1>Naoki Urasawa</h1>
      <a href="/coleccion.php?id=50">Monster</a>
      <a href="/coleccion.php?id=50"><img data-portada="monster.jpg" alt="Monster" /></a>
    `;
    const { title, items } = parseCollectionLinks(html);
    assert.equal(title, 'Naoki Urasawa');
    assert.deepEqual(items, [{ id: 50, name: 'Monster', cover_url: 'https://static.listadomanga.com/monster.jpg' }]);
  });
});
