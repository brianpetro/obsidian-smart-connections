import test from 'node:test';
import assert from 'node:assert/strict';

import {
  apply_hidden_state,
  apply_pinned_state,
  build_prefixed_connection_key,
  count_hidden_connections,
  count_pinned_connections,
  remove_all_hidden_states,
  remove_all_pinned_states,
  remove_hidden_state,
  remove_pinned_state,
  is_connection_hidden,
  is_connection_pinned,
  resolve_connection_feedback,
} from './connections_list_item_state.js';

test('build_prefixed_connection_key builds collection-qualified identity', () => {
  const key = build_prefixed_connection_key('smart_sources', 'Folder/Note.md');
  assert.equal(key, 'smart_sources:Folder/Note.md');
});

test('build_prefixed_connection_key prefixes raw source keys containing colons', () => {
  const key = build_prefixed_connection_key(
    'smart_sources',
    'Notes/Meeting: Follow-up.md',
  );
  assert.equal(key, 'smart_sources:Notes/Meeting: Follow-up.md');
});

test('build_prefixed_connection_key prefixes raw block keys containing colons', () => {
  const key = build_prefixed_connection_key(
    'smart_blocks',
    'Notes/Project.md#Decision: API',
  );
  assert.equal(key, 'smart_blocks:Notes/Project.md#Decision: API');
});

test('colon-containing feedback identity round-trips through mutation and resolution', () => {
  const connections = {};
  const candidate = {
    key: 'Notes/Project.md#Decision: API',
    collection_key: 'smart_blocks',
  };
  const prefixed_key = build_prefixed_connection_key(
    candidate.collection_key,
    candidate.key,
  );

  apply_pinned_state(connections, prefixed_key, 123);

  assert.deepEqual(connections, {
    'smart_blocks:Notes/Project.md#Decision: API': { pinned: 123 },
  });
  assert.deepEqual(
    resolve_connection_feedback({ data: { connections } }, candidate),
    { state: 'pinned' },
  );
});

test('apply_hidden_state sets hidden timestamp without mutating pinned state', () => {
  const connections = {
    'smart_sources:Other.md': { pinned: 1 },
  };

  const updated = apply_hidden_state(connections, 'smart_sources:Other.md', 123);

  assert.equal(updated, connections);
  assert.deepEqual(updated['smart_sources:Other.md'], { pinned: 1, hidden: 123 });
});

test('remove_hidden_state clears hidden flag and preserves pinned flag', () => {
  const connections = {
    'smart_sources:Other.md': { hidden: 456, pinned: 1 },
  };

  const updated = remove_hidden_state(connections, 'smart_sources:Other.md');

  assert.equal(updated, connections);
  assert.deepEqual(updated['smart_sources:Other.md'], { pinned: 1 });
});

test('apply_pinned_state sets pinned timestamp without disturbing hidden state', () => {
  const connections = {
    'smart_sources:Hidden.md': { hidden: 123 },
  };

  const updated = apply_pinned_state(connections, 'smart_sources:Hidden.md', 555);

  assert.equal(updated, connections);
  assert.deepEqual(updated['smart_sources:Hidden.md'], { hidden: 123, pinned: 555 });
});

test('remove_pinned_state clears pinned flag and retains hidden', () => {
  const connections = {
    'smart_sources:Hidden.md': { hidden: 222, pinned: 333 },
  };

  const updated = remove_pinned_state(connections, 'smart_sources:Hidden.md');

  assert.equal(updated, connections);
  assert.deepEqual(updated['smart_sources:Hidden.md'], { hidden: 222 });
});

test('remove_pinned_state deletes empty records', () => {
  const connections = {
    'smart_sources:Pinned.md': { pinned: 444 },
  };

  const updated = remove_pinned_state(connections, 'smart_sources:Pinned.md');

  assert.equal(Object.prototype.hasOwnProperty.call(updated, 'smart_sources:Pinned.md'), false);
});

test('remove_hidden_state deletes empty entries', () => {
  const connections = {
    'smart_sources:Other.md': { hidden: 789 },
  };

  const updated = remove_hidden_state(connections, 'smart_sources:Other.md');

  assert.equal(updated, connections);
  assert.equal(Object.prototype.hasOwnProperty.call(updated, 'smart_sources:Other.md'), false);
});

test('remove_all_hidden_states clears hidden flags and reports if changes applied', () => {
  const connections = {
    'smart_sources:Hidden.md': { hidden: 1 },
    'smart_sources:Pinned.md': { pinned: 2 },
    'smart_sources:Both.md': { hidden: 3, pinned: 4 },
  };

  const changed = remove_all_hidden_states(connections);

  assert.equal(changed, true);
  assert.deepEqual(connections, {
    'smart_sources:Pinned.md': { pinned: 2 },
    'smart_sources:Both.md': { pinned: 4 },
  });
});

test('remove_all_pinned_states clears pinned flags and reports if changes applied', () => {
  const connections = {
    'smart_sources:Hidden.md': { hidden: 1 },
    'smart_sources:Pinned.md': { pinned: 2 },
    'smart_sources:Both.md': { hidden: 3, pinned: 4 },
  };

  const changed = remove_all_pinned_states(connections);

  assert.equal(changed, true);
  assert.deepEqual(connections, {
    'smart_sources:Hidden.md': { hidden: 1 },
    'smart_sources:Both.md': { hidden: 3 },
  });
});

test('count_hidden_connections tallies connections with hidden flag', () => {
  const connections = {
    'smart_sources:Hidden.md': { hidden: 1 },
    'smart_sources:Pinned.md': { pinned: 2 },
    'smart_sources:Both.md': { hidden: 3, pinned: 4 },
    'smart_sources:NullHidden.md': { hidden: null },
  };

  assert.equal(count_hidden_connections(connections), 2);
});

test('count_pinned_connections tallies connections with pinned flag', () => {
  const connections = {
    'smart_sources:Hidden.md': { hidden: 1 },
    'smart_sources:Pinned.md': { pinned: 2 },
    'smart_sources:Both.md': { hidden: 3, pinned: 4 },
    'smart_sources:NullPinned.md': { pinned: null },
  };

  assert.equal(count_pinned_connections(connections), 2);
});

test('is_connection_pinned returns true only for entries with pinned flag', () => {
  const connections = {
    'smart_sources:Pinned.md': { pinned: 123 },
    'smart_sources:Hidden.md': { hidden: 456 },
  };

  assert.equal(is_connection_pinned(connections, 'smart_sources:Pinned.md'), true);
  assert.equal(is_connection_pinned(connections, 'smart_sources:Hidden.md'), false);
  assert.equal(is_connection_pinned(connections, 'smart_sources:Missing.md'), false);
});

test('is_connection_hidden returns true only for entries with hidden flag', () => {
  const connections = {
    'smart_sources:Pinned.md': { pinned: 123 },
    'smart_sources:Hidden.md': { hidden: 456 },
  };

  assert.equal(is_connection_hidden(connections, 'smart_sources:Hidden.md'), true);
  assert.equal(is_connection_hidden(connections, 'smart_sources:Pinned.md'), false);
  assert.equal(is_connection_hidden(connections, 'smart_sources:Missing.md'), false);
});
