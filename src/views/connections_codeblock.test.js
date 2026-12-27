import { build_connections_codeblock } from '../utils/build_connections_codeblock.js';
import { build_connections_query_params } from '../utils/build_connections_query_params.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { create_feedback_fixture } from '../../test/fixtures/connections_feedback.js';
import { create_node, load_component } from '../../test/fixtures/presentation_surface.js';

test('builds empty connections codeblock', () => {
  assert.equal(build_connections_codeblock(), '```smart-connections\n\n```\n');
});

test('builds connections codeblock with settings', () => {
  const block = build_connections_codeblock({ limit: 5 });
  assert.equal(block, '```smart-connections\n{\n  "limit": 5\n}\n```\n');
});

async function register_codeblock(settings, wait_for_env_to_load) {
  const fixture = create_feedback_fixture();
  fixture.env.state = wait_for_env_to_load ? 'init' : 'loaded';
  fixture.target.connections = fixture.list;
  const calls = [];
  const callbacks = new Map();
  fixture.env.events.on = (key, callback) => { callbacks.set(key, callback); return () => {}; };
  fixture.env.smart_view = { attach_disposer() {} };
  fixture.env.smart_components = { async render_component(key, scope, opts) { calls.push({ key, scope, opts }); return create_node(); } };
  let processor;
  const plugin = {
    env: fixture.env,
    SmartEnv: { create_env_getter(child) { child.env = plugin.env; } },
    registerMarkdownCodeBlockProcessor(key, callback) { processor = callback; },
  };
  const container = create_node();
  container.createDiv = () => container.appendChild({ parentElement: container });
  container.empty = () => {
    for (const child of container.children) child.parentElement = null;
    container.children = [];
  };
  container.createEl = (_tag, opts = {}) => {
    const node = create_node();
    node.textContent = opts.text ?? '';
    return container.appendChild(node);
  };
  const { register_smart_connections_codeblock } = load_component(new URL('./connections_codeblock.js', import.meta.url), ['register_smart_connections_codeblock'], {
    JSON, // Parse settings in the same realm as the assertions.
    MarkdownRenderChild: class { constructor(el) { this.containerEl = el; } },
    wait_for_env_to_load,
  });
  await register_smart_connections_codeblock(plugin);
  const context = { sourcePath: fixture.target.key, addChild() {} };
  await processor(JSON.stringify(settings), container, context);
  await new Promise(resolve => setImmediate(resolve));
  return { ...fixture, calls, callbacks, processor, container, context };
}

test('a restored codeblock waits passively and only the current block renders on readiness', async () => {
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  const fixture = await register_codeblock({ results_limit: 1 }, child => {
    assert.equal(child.env, child.plugin.env);
    return ready;
  });
  assert.equal(fixture.calls.length, 0);
  await fixture.processor('{"results_limit":3}', fixture.container, fixture.context);
  assert.equal(fixture.calls.length, 0);
  fixture.env.state = 'loaded';
  release(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(fixture.calls.map(call => call.opts.connections_settings), [{ results_limit: 3 }]);
});

test('a closed codeblock does not query the index after loading', async () => {
  const fixture = await register_codeblock({}, async () => false);
  assert.equal(fixture.calls.length, 0);
});

test('current and empty codeblock settings pass through without merging global query defaults', async () => {
  for (const settings of [
    {},
    { results_limit: 3, actions: { similarity: { weight: 0.4 } } },
    { components: { connections_list: { connections_list_item_component_key: 'connections_list_item_v3' } } },
  ]) {
    const fixture = await register_codeblock(settings);
    assert.deepEqual(fixture.calls[0].opts.connections_settings, settings);
  }
});

test('link and sidebar location changes do not rebuild codeblocks; ordinary query settings still do', async () => {
  const fixture = await register_codeblock({});
  const on_change = fixture.callbacks.get('settings:changed');
  on_change({ path: ['connections_lists', 'connections_view_location'], path_string: 'connections_lists.connections_view_location' });
  on_change({ path: ['connections_lists', 'components', 'connections_graph_v1', 'render_links'], path_string: 'connections_lists.components.connections_graph_v1.render_links' });
  assert.equal(fixture.calls.length, 1);
  on_change({ path: ['connections_lists', 'results_limit'], path_string: 'connections_lists.results_limit' });
  assert.equal(fixture.calls.length, 2);
});


test('reused codeblock containers rerender the current configuration on settings changes', async () => {
  const fixture = await register_codeblock({ results_limit: 1 });
  await fixture.processor(
    JSON.stringify({ results_limit: 3 }),
    fixture.container,
    { sourcePath: fixture.target.key },
  );
  fixture.callbacks.get('settings:changed')({
    path: ['connections_lists', 'results_limit'],
    path_string: 'connections_lists.results_limit',
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(fixture.calls.at(-1).opts.connections_settings, { results_limit: 3 });
});

test('codeblock render failures are shown at the Core view boundary', async () => {
  const fixture = await register_codeblock({});
  fixture.env.smart_components.render_component = async () => {
    throw new Error('retrieval failed');
  };
  await fixture.processor('{}', fixture.container, { sourcePath: fixture.target.key });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(fixture.container.children.length, 1);
  assert.equal(fixture.container.children[0].textContent, 'Unable to load connections: retrieval failed');
});

test('codeblock renders use unregistered list scopes instead of the sidebar list', async () => {
  const fixture = await register_codeblock({ results_limit: 1 });
  const first_scope = fixture.calls[0].scope;
  assert.notEqual(first_scope, fixture.list);
  assert.equal(first_scope.item, fixture.target);
  assert.equal(fixture.target.connections, fixture.list);
  assert.deepEqual(fixture.collection.items, {});

  fixture.callbacks.get('settings:changed')({ path: ['connections_lists', 'results_limit'] });
  assert.notEqual(fixture.calls[1].scope, first_scope);
  assert.equal(fixture.calls[1].scope.item, fixture.target);
  assert.equal(fixture.target.connections, fixture.list);
});

test('same-note codeblocks and the sidebar keep different concurrent retrieval limits', async () => {
  const fixture = await register_codeblock({ results_limit: 1 });
  const container = create_node();
  container.empty = () => { container.children = []; };
  container.createEl = () => container.appendChild(create_node());
  await fixture.processor(JSON.stringify({ results_limit: 3 }), container, { sourcePath: fixture.target.key });
  const [first, second] = fixture.calls;
  assert.notEqual(first.scope, second.scope);
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  for (const scope of [first.scope, second.scope, fixture.list]) {
    scope.post_process = async results => { await blocked; return results; };
  }
  const requests = [first, second].map(({ scope, opts }) => scope.get_results(build_connections_query_params(scope, opts)));
  requests.push(fixture.list.get_results());
  release();
  const [first_results, second_results, sidebar_results] = await Promise.all(requests);
  assert.equal(first_results.length, 1);
  assert.equal(second_results.length, 3);
  assert.equal(sidebar_results.length, 2);
  assert.equal(first.scope._result_params.get(first_results).limit, 1);
  assert.equal(second.scope._result_params.get(second_results).limit, 3);
  assert.equal(fixture.collection.settings.results_limit, 2);
});
