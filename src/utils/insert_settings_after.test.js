import test from 'node:test';
import assert from 'node:assert/strict';
import { insert_settings_after } from './insert_settings_after.js';

test('insert_settings_after merges entries after anchor key', () => {
  const config = { a: 1, b: 2, c: 3 };
  const merged = insert_settings_after('b', config, { x: 9, y: 8 });
  assert.deepEqual(Object.keys(merged), ['a', 'b', 'x', 'y', 'c']);
  assert.equal(merged.x, 9);
  assert.equal(merged.y, 8);
});