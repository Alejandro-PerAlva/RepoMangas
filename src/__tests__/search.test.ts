import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { matches, norm, rank, score } from '../lib/search.ts';

describe('search utilities', () => {
  it('normalizes accents, ñ and punctuation consistently', () => {
    assert.equal(norm('España: Edición Especial'), 'espana edicion especial');
    assert.equal(matches('Planeta Cómic', 'planeta comic'), true);
    assert.equal(matches('Kaiju Nº8', 'kaiju n 8'), true);
  });

  it('ranks exact > prefix > substring matches', () => {
    const items = ['Super Dragon Ball Heroes', 'Dragon Ball', 'Dragon Ball Z'];
    const ranked = rank(items, 'dragon ball', (x) => x);
    assert.equal(ranked[0], 'Dragon Ball');
    assert.equal(ranked[1], 'Dragon Ball Z');
    assert.equal(ranked[2], 'Super Dragon Ball Heroes');
    assert.ok(score('Dragon Ball', 'dragon ball') > score('Dragon Ball Z', 'dragon ball'));
  });
});
