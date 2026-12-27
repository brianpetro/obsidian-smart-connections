import test from 'node:test';
import assert from 'node:assert/strict';
import { migrate_hidden_connections } from './migrate_hidden_connections.js';

function create_source(overrides = {}) {
  return {
    data: {
      connections: {},
      ...overrides.data,
    },
    ...overrides,
  };
}

test('migrates legacy hidden_connections to connections map with prefixed keys', () => {
  const hidden_at = 1700000000000;
  const block_hidden_at = 1700000100000;
  const source = create_source({
    data: {
      hidden_connections: {
        'Folder/Note.md': hidden_at,
        'Folder/Note.md#^block': block_hidden_at,
      },
    },
  });

  const migrated = migrate_hidden_connections(source);

  assert.equal(migrated, true);
  assert.deepEqual(source.data.connections, {
    'smart_sources:Folder/Note.md': { hidden: hidden_at },
    'smart_blocks:Folder/Note.md#^block': { hidden: block_hidden_at },
  });
  assert.equal('hidden_connections' in source.data, false);
});

test('colons in legacy hidden paths and headings do not count as collection prefixes', () => {
  const source = create_source({ data: { hidden_connections: {
    'Note.md#Plan: A': 1,
    'Part: Two.md': 2,
    'smart_sources:Note.md': 3,
    'smart_blocks:Note.md#Plan: B': 4,
  } } });

  migrate_hidden_connections(source);

  assert.deepEqual(source.data.connections, {
    'smart_blocks:Note.md#Plan: A': { hidden: 1 },
    'smart_sources:Part: Two.md': { hidden: 2 },
    'smart_sources:Note.md': { hidden: 3 },
    'smart_blocks:Note.md#Plan: B': { hidden: 4 },
  });
});

test('merges with existing connections and preserves other fields', () => {
  const hidden_at = 1700000200000;
  const source = create_source({
    data: {
      connections: {
        'smart_sources:Existing.md': { pinned: 1700000000000 },
        'smart_blocks:Folder/Note.md#^block': { pinned: 1, hidden: 42 },
      },
      hidden_connections: {
        'Folder/Note.md#^block': hidden_at,
        'Another.md': hidden_at,
      },
    },
  });

  migrate_hidden_connections(source);

  assert.deepEqual(source.data.connections, {
    'smart_sources:Existing.md': { pinned: 1700000000000 },
    'smart_blocks:Folder/Note.md#^block': { pinned: 1, hidden: 42 },
    'smart_sources:Another.md': { hidden: hidden_at },
  });
});

test('returns false when there is nothing to migrate', () => {
  assert.equal(migrate_hidden_connections(create_source()), false);
});
