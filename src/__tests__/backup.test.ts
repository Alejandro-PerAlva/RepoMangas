import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inspectBackup, parseAndNormalizeBackup } from '../db/backup.ts';

describe('backup v1 (Mangas 1.2) backwards compatibility and v2 validation', () => {
  it('normalizes a v1.2 backup: maps statuses, migrates wishlisted volumes to followed editions, fills defaults', () => {
    const v1Json = JSON.stringify({
      app: 'repomangas',
      version: 1,
      exported_at: 1700000000000,
      tables: {
        publishers: [{ id: 5, name: 'Norma Editorial' }],
        works: [{ id: 1, key: 'berserk', title: 'Berserk', original_title: null, genre: 'Seinen', synopsis: null }],
        authors: [{ id: 10, name: 'Kentaro Miura' }],
        work_authors: [{ work_id: 1, author_id: 10, role: 'Autor' }],
        editions: [
          { id: 100, work_id: 1, name: 'Berserk Maximum', status: 'En curso', followed: 0 },
          { id: 101, work_id: 1, name: 'Berserk Regular', status: 'Finalizada', followed: 0 },
        ],
        volumes: [
          { id: 1, edition_id: 100, number: 1, title: 'Berserk nº1', release_date: '2017-06-01', price: 15 },
          { id: 2, edition_id: 100, number: 2, title: 'Berserk nº2', release_date: '2017-08-01', price: 15 },
        ],
        user_volume_state: [
          { volume_id: 1, owned: 1, wishlisted: 0, read: 1, tag: null, updated_at: 1700000000000 },
          { volume_id: 2, owned: 0, wishlisted: 1, read: 0, tag: 'pronto', updated_at: 1700000000000 },
        ],
        releases: [],
        author_editions: [],
        publisher_editions: [],
        meta: [],
      },
    });

    const parsed = parseAndNormalizeBackup(v1Json);
    assert.equal(parsed.version, 1);
    assert.equal(parsed.tables.editions[0].status, 'Abierta');
    assert.equal(parsed.tables.editions[0].followed, 1); // migrated from wishlisted volume
    assert.equal(parsed.tables.editions[1].status, 'Cerrada');
    assert.equal(parsed.tables.volumes[0].release_date_approx, 0);
    assert.equal(parsed.tables.volumes[0].is_pack, 0);
    assert.equal(parsed.tables.volumes[0].phase, 0);
    assert.equal(parsed.tables.user_volume_state[1].wishlisted, 0);
    assert.equal(parsed.tables.user_volume_state[1].tag, null);

    assert.deepEqual(parsed.preview, {
      version: 1,
      exportedAt: 1700000000000,
      editions: 2,
      ownedVolumes: 1,
      readVolumes: 1,
      followedEditions: 1,
    });
  });

  it('rejects invalid JSON or non-repomangas backups', () => {
    assert.throws(() => inspectBackup('not json'), /JSON válido/);
    assert.throws(() => inspectBackup(JSON.stringify({ app: 'other', tables: {} })), /Mangas/);
    assert.throws(() => inspectBackup(JSON.stringify({ app: 'repomangas', version: 99, tables: {} })), /no soportada/);
  });
});
