const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const cacheManager = require('../src/storage/cacheManager');
const documentStore = require('../src/storage/documentStore');

describe('Polyglot Storage Tier Unit Tests', () => {
  beforeEach(() => {
    cacheManager.clear();
    documentStore.reset();
  });

  test('CacheManager stores values, tracks hit/miss stats, and respects TTL expiration', async () => {
    assert.equal(cacheManager.get('tasks:list:all'), null);
    cacheManager.set('tasks:list:all', [{ id: 'tsk-1' }], 5000);

    const hit = cacheManager.get('tasks:list:all');
    assert.deepEqual(hit, [{ id: 'tsk-1' }]);

    const stats = cacheManager.getStats();
    assert.equal(stats.hits, 1);
    assert.equal(stats.misses, 1);
    assert.equal(stats.activeKeys, 1);

    // Expire immediately with 5ms TTL
    cacheManager.set('tasks:short', { ok: true }, 5);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(cacheManager.get('tasks:short'), null);
  });

  test('CacheManager invalidates entries matching prefix', () => {
    cacheManager.set('tasks:list:s=DONE', [1]);
    cacheManager.set('tasks:item:tsk-1', { id: 'tsk-1' });
    cacheManager.set('users:1', { id: 'usr-1' });

    const removed = cacheManager.invalidatePrefix('tasks:');
    assert.equal(removed, 2);
    assert.equal(cacheManager.get('tasks:list:s=DONE'), null);
    assert.deepEqual(cacheManager.get('users:1'), { id: 'usr-1' });
  });

  test('DocumentStore upserts schema-flexible task metadata and deletes cleanly', () => {
    const empty = documentStore.getMetadata('tsk-new');
    assert.equal(empty.taskId, 'tsk-new');
    assert.deepEqual(empty.checklist, []);

    const created = documentStore.upsertMetadata('tsk-new', {
      labels: ['storage', 'mongodb'],
      customFields: { sprint: 4, storyPoints: 5 },
      checklist: [{ item: 'Verify TTL', done: false }],
      notes: 'Initial notes'
    });
    assert.deepEqual(created.labels, ['storage', 'mongodb']);
    assert.equal(created.customFields.storyPoints, 5);

    // Partial customFields merge preserves earlier keys
    const merged = documentStore.upsertMetadata('tsk-new', {
      customFields: { reviewer: 'ali' }
    });
    assert.equal(merged.customFields.sprint, 4);
    assert.equal(merged.customFields.reviewer, 'ali');

    assert.equal(documentStore.deleteMetadata('tsk-new'), true);
    assert.equal(documentStore.deleteMetadata('tsk-new'), false);
  });
});
