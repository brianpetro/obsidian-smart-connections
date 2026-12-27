import test from 'node:test';
import assert from 'node:assert/strict';
import { SmartSource } from 'smart-sources/smart_source.js';
import { FileSourceContentAdapter } from 'smart-sources/adapters/_file.js';
import { create_feedback_fixture } from '../../test/fixtures/connections_feedback.js';
import { create_node, presenter } from '../../test/fixtures/presentation_surface.js';
import { post_process } from './connections_list.js';

async function render_empty_results(overrides = {}) {
  const fixture = create_feedback_fixture();
  Object.assign(fixture.target, {
    vec: [],
    file: { stat: { size: 199 } },
    settings: { min_chars: 200 },
    source_adapter: new FileSourceContentAdapter(fixture.target),
    ...overrides,
  });
  fixture.target.data.connections = {};
  for (const key of ['size', 'should_embed', 'is_gone']) {
    Object.defineProperty(fixture.target, key,
      Object.getOwnPropertyDescriptor(SmartSource.prototype, key));
  }
  const container = create_node();
  await post_process.call(presenter, fixture.list, container, { results: [] });
  return container.children[0].markdown;
}

test('empty results render the minimum-length warning for a known empty file', async () => {
  const markdown = await render_empty_results({ file: { stat: { size: 0 } } });
  assert.match(markdown, /^> \[!warning\] Note too short to embed/);
  assert.match(markdown, /Add more text/);
});

test('an adapter without size support gets general guidance even when SmartSource.size returns zero', async () => {
  const markdown = await render_empty_results({ source_adapter: {} });
  assert.match(markdown, /^> \[!info\] No results found/);
  assert.doesNotMatch(markdown, /too short to embed/);
});

test('source eligibility uses the configured minimum and falls back to 300 for zero', async () => {
  for (const [min_chars, limit] of [[200, 200], [0, 300]]) {
    for (const size of [limit, limit + 1]) {
      const markdown = await render_empty_results({ file: { stat: { size } }, settings: { min_chars } });
      assert.match(markdown, size === limit ? /too short to embed/ : /Connections filters/);
    }
  }
});
