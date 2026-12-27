import test from 'node:test';
import assert from 'node:assert/strict';

import {
  format_connections_as_links,
} from './format_connections_as_links.js';

test('format_connections_as_links returns bullet list with display names', () => {
  const results = [
    {item: {key: 'Folder/Note.md'}},
    {item: {key: 'Folder/Sub/Block.md#heading1#h3'}},
  ];

  const formatted = format_connections_as_links(results);

  assert.equal(
    formatted,
    ['- [[Note]]', '- [[Block#h3]]'].join('\n')
  );
});

test('format_connections_as_links skips missing items', () => {
  const results = [
    {},
    {item: null},
    {item: {key: 'Folder/Note.md'}},
  ];

  const formatted = format_connections_as_links(results);

  assert.equal(formatted, '- [[Note]]');
});

test('format_connections_as_links omits line info when missing', () => {
  const results = [
    {item: {key: 'Folder/Block.md#{"id"}'}},
  ];

  const formatted = format_connections_as_links(results);

  assert.equal(formatted, '- [[Block#{"id"}]]');
});

test('format_connections_as_links includes line info when available', () => {
  const results = [
    {item: {key: 'Folder/Block.md#{123}', lines: [3, 7]}},
  ];

  const formatted = format_connections_as_links(results);

  assert.equal(formatted, '- [[Block]] (Lines: 3-7)');
});
