import test from 'node:test';
import assert from 'node:assert/strict';
import { is_hover_preview_eligible, resolve_drag_item } from './v1.util.js';

test('resolve_drag_item returns null when node is missing', () => {
  assert.equal(resolve_drag_item(null), null);
  assert.equal(resolve_drag_item(undefined), null);
});

test('resolve_drag_item returns null when item is incomplete', () => {
  const base_item = { env: { obsidian_app: {} } };
  assert.equal(resolve_drag_item({ item: base_item }), null);
  assert.equal(resolve_drag_item({ item: { ...base_item, collection_key: 'smart_sources' } }), null);
  assert.equal(resolve_drag_item({ item: { ...base_item, key: 'note.md' } }), null);
  assert.equal(resolve_drag_item({ item: { collection_key: 'smart_sources', key: 'note.md' } }), null);
});

test('resolve_drag_item returns item when required fields exist', () => {
  const item = {
    collection_key: 'smart_sources',
    key: 'note.md',
    env: { obsidian_app: {} },
  };
  assert.equal(resolve_drag_item({ item }), item);
});

test('is_hover_preview_eligible returns false when node is missing or incomplete', () => {
  assert.equal(is_hover_preview_eligible(), false);
  assert.equal(is_hover_preview_eligible(null), false);
  assert.equal(is_hover_preview_eligible({}), false);
  assert.equal(is_hover_preview_eligible({ item: {} }), false);
  assert.equal(is_hover_preview_eligible({ item: { collection_key: 'smart_sources' } }), false);
  assert.equal(is_hover_preview_eligible({ item: { key: 'note.md' } }), false);
});

test('is_hover_preview_eligible returns false for center nodes', () => {
  const item = { collection_key: 'smart_sources', key: 'note.md' };
  assert.equal(is_hover_preview_eligible({ item, isCenter: true }), false);
});

test('is_hover_preview_eligible returns true for non-center nodes with item keys', () => {
  const item = { collection_key: 'smart_sources', key: 'note.md' };
  assert.equal(is_hover_preview_eligible({ item }), true);
  assert.equal(is_hover_preview_eligible({ item, isCenter: false }), true);
});

test('is_hover_preview_eligible returns true for block keys', () => {
  const item = { collection_key: 'smart_blocks', key: 'note.md#h1{1}' };
  assert.equal(is_hover_preview_eligible({ item }), true);
});
