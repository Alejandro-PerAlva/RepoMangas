import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FILTERS,
  applyFilters,
  formatOriginRegion,
  hasActiveFilters,
  hasGaps,
  isComplete,
  isOut,
  upToDate,
} from '../lib/filters.ts';
import type { EditionSummary } from '../types.ts';

function mkEdition(overrides: Partial<EditionSummary> = {}): EditionSummary {
  return {
    id: 1,
    work_id: 1,
    name: 'Test Manga',
    work_title: 'Test Manga',
    publisher_id: 1,
    publisher: 'Norma',
    format: 'Rústica con sobrecubierta',
    size: '115x170',
    genre: 'Shonen',
    status: 'Abierta',
    authors: 'Tite Kubo',
    cover_url: null,
    followed: 1,
    total_es: 10,
    total_jp: 12,
    status_jp: 'Abierta',
    origin_lang: 'japonés',
    vol_count: 10,
    preparing_count: 0,
    unreleased_count: 0,
    owned_count: 10,
    read_count: 8,
    wish_count: 0,
    wish_price: 0,
    price_owned: 85,
    last_added: 1000,
    next_unread: 9,
    ...overrides,
  };
}

describe('collection state predicates', () => {
  it('distinguishes Al día (ongoing) from Completas (closed)', () => {
    const ongoingUpToDate = mkEdition({ status: 'Abierta', vol_count: 10, owned_count: 10 });
    assert.equal(isComplete(ongoingUpToDate), false);
    assert.equal(upToDate(ongoingUpToDate), true);
    assert.equal(hasGaps(ongoingUpToDate), false);

    const closedComplete = mkEdition({ status: 'Cerrada', vol_count: 10, owned_count: 10, preparing_count: 0, unreleased_count: 0 });
    assert.equal(isComplete(closedComplete), true);
    assert.equal(upToDate(closedComplete), false);

    const closedWithPreparing = mkEdition({ status: 'Cerrada', vol_count: 10, owned_count: 10, preparing_count: 1 });
    assert.equal(isComplete(closedWithPreparing), false);
    assert.equal(upToDate(closedWithPreparing), true);

    const withGaps = mkEdition({ status: 'Abierta', vol_count: 10, owned_count: 6 });
    assert.equal(hasGaps(withGaps), true);
    assert.equal(upToDate(withGaps), false);
    assert.equal(isComplete(withGaps), false);
  });
});

describe('applyFilters', () => {
  it('uses exact author match rather than substring includes', () => {
    const kubo = mkEdition({ id: 1, name: 'Bleach', work_title: 'Bleach', authors: 'Tite Kubo' });
    const kubota = mkEdition({ id: 2, name: 'Otra', work_title: 'Otra', authors: 'Tite Kubota' });
    const res = applyFilters([kubo, kubota], { ...DEFAULT_FILTERS, author: 'Tite Kubo' });
    assert.deepEqual(res.map((e) => e.id), [1]);
  });

  it('sorts by wish_price when priceField is wish_price', () => {
    const a = mkEdition({ id: 1, wish_price: 20, price_owned: 100 });
    const b = mkEdition({ id: 2, wish_price: 55, price_owned: 10 });
    const res = applyFilters([a, b], { ...DEFAULT_FILTERS, sort: 'price' }, '', { priceField: 'wish_price' });
    assert.deepEqual(res.map((e) => e.id), [2, 1]);
  });
});

describe('isOut', () => {
  it('allows phase=0 volumes with past or approx dates, blocks phase>0 and future exact dates', () => {
    assert.equal(isOut({ phase: 0, release_date: '2026-10-01', release_date_approx: 0 }, '2026-10-15'), true);
    assert.equal(isOut({ phase: 0, release_date: '2026-10-20', release_date_approx: 0 }, '2026-10-15'), false);
    assert.equal(isOut({ phase: 0, release_date: '2026-10-01', release_date_approx: 1 }, '2026-10-15'), true);
    assert.equal(isOut({ phase: 1, release_date: '2026-10-01', release_date_approx: 0 }, '2026-10-15'), false);
    assert.equal(isOut({ phase: 2, release_date: null, release_date_approx: 0 }, '2026-10-15'), false);
  });
});

describe('hasActiveFilters & formatOriginRegion', () => {
  it('detects active state or facet filters and ignores sort changes', () => {
    assert.equal(hasActiveFilters(DEFAULT_FILTERS), false);
    assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, sort: 'price' }), false);
    assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, state: 'gaps' }), true);
    assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, publisher: 'Norma' }), true);
    assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, author: 'Kentaro Miura' }), true);
    assert.equal(hasActiveFilters({ ...DEFAULT_FILTERS, format: 'Cartoné' }), true);
  });

  it('formats origin region with Japón fallback and capitalization', () => {
    assert.equal(formatOriginRegion(null), 'Japón');
    assert.equal(formatOriginRegion(undefined), 'Japón');
    assert.equal(formatOriginRegion('japonés'), 'Japón');
    assert.equal(formatOriginRegion('coreano'), 'Coreano');
    assert.equal(formatOriginRegion('español'), 'Español');
  });
});
