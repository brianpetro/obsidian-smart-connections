import test from 'node:test';
import assert from 'node:assert/strict';
import { get_connections_empty_state_markdown } from './get_connections_empty_state_markdown.js';

function make_source(size = 100, overrides = {}) {
  return {
    collection_key: 'smart_sources',
    file: { stat: { size } },
    source_adapter: { size },
    size,
    settings: { min_chars: 200 },
    should_embed: false,
    ...overrides,
  };
}

for (const [name, item] of [
  ['short note', make_source()],
  ['zero-byte note', make_source(0)],
  ['exact minimum', make_source(200)],
  ['default minimum', make_source(300, { settings: {} })],
]) {
  test(`${name} explains the minimum-length policy`, () => {
    const markdown = get_connections_empty_state_markdown(item);
    assert.equal(markdown.startsWith('> [!warning] Note too short to embed\n> '), true);
    assert.equal(markdown.includes('Minimum length for sources'), true);
    assert.doesNotMatch(markdown, /Clear sources data|Reload sources/);
  });
}

for (const [name, item] of [
  ['unknown target', undefined],
  ['missing file', make_source(0, { file: undefined })],
  ['unknown file size', make_source(0, { file: { stat: {} } })],
  ['unknown source size', make_source(0, { size: undefined })],
  ['missing adapter', make_source(0, { source_adapter: undefined })],
  ['adapter disables embedding', make_source(0, { source_adapter: { size: 0, should_embed: false } })],
  ['adapter enables embedding', make_source(0, { source_adapter: { size: 0, should_embed: true } })],
  ['block target', make_source(0, { collection_key: 'smart_blocks' })],
  ['already embedded', make_source(0, { vec: new Float32Array([1, 0]) })],
  ['eligible source', make_source(0, { should_embed: true })],
  ['long ineligible source', make_source(201)],
]) {
  test(`${name} uses general recovery guidance`, () => {
    const markdown = get_connections_empty_state_markdown(item);
    assert.equal(markdown.startsWith('> [!info] No results found\n> '), true);
    assert.equal(markdown.includes('too short to embed'), false);
    assert.equal(markdown.includes('Connections filters'), true);
    assert.equal(markdown.includes('embedding status'), true);
    assert.doesNotMatch(markdown, /Clear sources data|Reload sources/);
  });
}
