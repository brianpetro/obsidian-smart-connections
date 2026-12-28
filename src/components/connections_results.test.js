import test from 'node:test';
import assert from 'node:assert/strict';
import { create_feedback_fixture, result_keys } from '../../test/fixtures/connections_feedback.js';
import { create_node, install_components, load_component, presenter } from '../../test/fixtures/presentation_surface.js';
import { build_html, render as render_results } from './connections_results.js';
import { build_html as list_html, post_process as base_list, render as render_list } from './connections_list.js';

test('canonical graph and list receive one shared ranked snapshot', async () => {
  const fixture = create_feedback_fixture();
  const get_results = fixture.list.get_results.bind(fixture.list);
  let retrievals = 0;
  fixture.list.get_results = params => { retrievals++; return get_results(params); };
  const calls = install_components(fixture);
  let visible_results;
  await fixture.env.smart_components.render_component('connections_results', fixture.list, {
    connections_graph_component_key: 'connections_graph_v1',
    on_visible_results(results) { visible_results = results; },
  });
  const list_call = calls.find(call => call.key === 'connections_list');
  const graph_call = calls.find(call => call.key === 'connections_graph_v1');
  assert.equal(retrievals, 1);
  assert.equal(graph_call.options.results, list_call.options.results);
  assert.equal(graph_call.options.results, fixture.list.results);
  assert.notEqual(graph_call.options.results, visible_results);
  assert.deepEqual(result_keys(visible_results), ['Pinned.md', 'First.md']);
  assert.equal(graph_call.options.filter.exclude_keys.includes('Target.md'), true);
});

test('graph disabled still renders the canonical list with one retrieval', async () => {
  const fixture = create_feedback_fixture();
  const calls = install_components(fixture);
  const root = await fixture.env.smart_components.render_component('connections_results', fixture.list, { show_connections_graph: false });
  assert.equal(fixture.queries.length, 1);
  assert.equal(calls.filter(call => call.key === 'connections_list').length, 1);
  assert.equal(calls.some(call => call.key.startsWith('connections_graph_')), false);
  assert.deepEqual(root.querySelector('.connections-graph-container').children, []);
});

test('an explicitly supplied empty snapshot is not fetched again', async () => {
  const fixture = create_feedback_fixture();
  fixture.target.data.connections = {};
  fixture.list.get_results = () => { throw new Error('unexpected retrieval'); };
  const calls = install_components(fixture);
  const results = [];
  let visible;
  await fixture.env.smart_components.render_component('connections_results', fixture.list, {
    results, on_visible_results(rows) { visible = rows; },
  });
  assert.equal(calls.find(call => call.key === 'connections_list').options.results, results);
  assert.equal(calls.find(call => call.key === 'connections_graph_v1').options.results, results);
  assert.deepEqual(visible, []);
});

test('graph uses the captured snapshot even when another caller replaces the raw cache', async () => {
  const fixture = create_feedback_fixture();
  const calls = install_components(fixture, {
    async connections_list(scope, root, opts) {
      await base_list.call(this, scope, root, opts);
      scope.results = [{ item: fixture.second }];
    },
  });
  await fixture.env.smart_components.render_component('connections_results', fixture.list, {});
  const list_call = calls.find(call => call.key === 'connections_list');
  const graph_call = calls.find(call => call.key === 'connections_graph_v1');
  assert.equal(graph_call.options.results, list_call.options.results);
  assert.notEqual(graph_call.options.results, fixture.list.results);
  assert.deepEqual(result_keys(graph_call.options.results), ['Hidden.md', 'First.md']);
});

test('list markup has no graph slot; the shared presenter owns sibling slots', async () => {
  const fixture = create_feedback_fixture();
  assert.equal((await list_html(fixture.list)).includes('connections-graph-container'), false);
  const html = await build_html(fixture.list);
  assert.equal(html.includes('connections-graph-container'), true);
  assert.equal(html.includes('connections-results-list'), true);
});

test('local graph visibility overrides the persisted display preference', async () => {
  const fixture = create_feedback_fixture();
  fixture.collection.settings.connections_graph_component_key = 'connections_graph_v1';
  const calls = install_components(fixture);
  const local_settings = Object.freeze({ show_connections_graph: false });
  await fixture.env.smart_components.render_component('connections_results', fixture.list, { connections_settings: local_settings });
  assert.equal(calls.some(call => call.key.startsWith('connections_graph_')), false);
  assert.equal(fixture.collection.settings.connections_graph_component_key, 'connections_graph_v1');
  assert.equal(calls.find(call => call.key === 'connections_list').options.connections_settings, local_settings);
});

test('footer graph settings are independent from view settings', async () => {
  const fixture = create_feedback_fixture();
  Object.assign(fixture.collection.settings, {
    connections_graph_component_key: 'none',
    footer_connections_graph_component_key: 'connections_graph_v1',
  });
  const calls = install_components(fixture);
  await fixture.env.smart_components.render_component('connections_results', fixture.list, { footer: true });
  assert.equal(calls.filter(call => call.key === 'connections_graph_v1').length, 1);
  assert.equal(calls.filter(call => call.key === 'connections_list').length, 1);
});

test('a saved unavailable graph implementation falls back to the base graph', async () => {
  const fixture = create_feedback_fixture();
  const calls = install_components(fixture);
  await fixture.env.smart_components.render_component('connections_results', fixture.list, { connections_graph_component_key: 'connections_graph_future' });
  assert.equal(calls.filter(call => call.key === 'connections_graph_v1').length, 1);
  assert.equal(calls.some(call => call.key === 'connections_graph_future'), false);
});

test('graph failure does not discard the rendered list or its visible result handoff', async () => {
  const fixture = create_feedback_fixture();
  const message = 'graph <b>unavailable</b> & offline';
  const calls = install_components(fixture, {
    connections_graph_v1() { throw new Error(message); },
  });
  let visible;
  const root = await fixture.env.smart_components.render_component('connections_results', fixture.list, {
    on_visible_results(results) { visible = results; },
  });
  assert.deepEqual(result_keys(visible), ['Pinned.md', 'First.md']);
  assert.equal(root.querySelector('.connections-list').children.length, 2);
  assert.equal(calls.filter(call => call.key === 'connections_list').length, 1);
  const error_message = root.querySelector('.connections-graph-container').querySelector('.sc-graph-error');
  assert.equal(error_message.textContent, `Unable to load graph visualization: ${message}`);
  assert.equal(error_message.children.length, 0);
});

test('graph selection expands and focuses the matching sibling list row', async t => {
  const original_window = globalThis.window;
  const timeouts = [];
  globalThis.window = { setTimeout(callback, delay) { timeouts.push({ callback, delay }); } };
  t.after(() => { if (original_window === undefined) delete globalThis.window; else globalThis.window = original_window; });
  const fixture = create_feedback_fixture();
  install_components(fixture);
  const root = await fixture.env.smart_components.render_component('connections_results', fixture.list, {});
  const row = root.querySelector('.sc-result');
  row.classList.add('sc-collapsed');
  let scroll_options;
  row.scrollIntoView = options => { scroll_options = options; };
  const graph = root.querySelector('.connections-graph-container').children[0];
  graph.listeners['connections:result']({ detail: { collection_key: row.dataset.collection, item_key: row.dataset.key } });
  assert.equal(row.classList.contains('sc-collapsed'), false);
  assert.equal(row.classList.contains('sc-result-graph-focus'), true);
  assert.deepEqual(scroll_options, { block: 'center', behavior: 'smooth' });
  assert.equal(timeouts[0].delay, 2400);
  timeouts[0].callback();
  assert.equal(row.classList.contains('sc-result-graph-focus'), false);
  assert.doesNotThrow(() => graph.listeners['connections:result']());
});

for (const [surface, relative_path] of [
  ['view', './connections-view/v3.js'],
  ['codeblock', './connections_codeblock.js'],
  ['footer', './connections_footer_view.js'],
]) {
  test(`${surface} delegates graph and list composition to the shared presenter`, async () => {
    const fixture = create_feedback_fixture();
    fixture.target.connections = fixture.list;
    fixture.collection.settings.footer_connections_graph_component_key = 'connections_graph_v1';
    const calls = install_components(fixture);
    const root = create_node();
    root.appendChild(create_node(['connections-list-container']));
    root.selectors['.sc-top-bar .sc-context'] = create_node();
    const { post_process } = load_component(new URL(relative_path, import.meta.url));
    const view = { env: fixture.env, plugin: { app: {} }, app: { loadLocalStorage() {} }, render_view() {} };
    await post_process.call(presenter, surface === 'codeblock' ? fixture.list : view, root, { connections_item: fixture.target });
    // Codeblocks start their initial list without waiting for its contents.
    if (surface === 'codeblock') await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.filter(call => call.key === 'connections_results').length, 1);
    assert.equal(calls.filter(call => call.key === 'connections_list').length, 1);
    assert.equal(calls.filter(call => call.key === 'connections_graph_v1').length, 1);
    assert.equal(fixture.queries.length, 1);
  });
}

test('graph component events refresh settings so conditional graph controls update immediately', () => {
  const { ScEarlySettingsTab } = load_component(new URL('../views/settings_tab.js', import.meta.url), ['ScEarlySettingsTab'], {
    SmartPluginSettingsTab: class {},
  });
  const tab = new ScEarlySettingsTab({}, {});
  let handle_change;
  let rerenders = 0;
  tab.env = { events: { on(event_key, callback) {
    assert.equal(event_key, 'settings:changed');
    handle_change = callback;
    return () => { handle_change = null; };
  } } };
  tab.render_plugin_settings = () => { rerenders++; };
  tab.register_env_events();
  handle_change({ path: ['connections_lists', 'show_connections_graph'] });
  handle_change({ path: ['connections_lists', 'footer_show_connections_graph'] });
  assert.equal(rerenders, 0);
  handle_change({ path: ['connections_lists', 'connections_graph_component_key'] });
  handle_change({ path: ['connections_lists', 'footer_connections_graph_component_key'] });
  assert.equal(rerenders, 2);
  handle_change({ path: ['connections_lists', 'results_limit'] });
  assert.equal(rerenders, 2);
  tab.hide();
  assert.equal(handle_change, null);
  tab.register_env_events();
  handle_change({ path: ['connections_lists', 'score_algo_key'] });
  assert.equal(rerenders, 3);
});

test('an installed future graph receives the same snapshot as the canonical list', async () => {
  const fixture = create_feedback_fixture();
  fixture.env.config.components = { connections_graph_future: {} };
  const calls = install_components(fixture);
  await fixture.env.smart_components.render_component('connections_results', fixture.list, {
    connections_graph_component_key: 'connections_graph_future',
  });
  assert.equal(calls.find(call => call.key === 'connections_graph_future').options.results, calls.find(call => call.key === 'connections_list').options.results);
  assert.equal(fixture.queries.length, 1);
});

test('local query settings are not merged with global query settings', async () => {
  const fixture = create_feedback_fixture();
  fixture.target.data.connections = {};
  Object.assign(fixture.collection.settings, {
    results_limit: 7, score_algo_key: 'global_score', exclude_inlinks: true,
    connections_graph_component_key: 'none',
  });
  let received;
  fixture.list.get_results = async params => { received = params; return []; };
  const calls = install_components(fixture);
  const local_settings = Object.freeze({});
  await fixture.env.smart_components.render_component('connections_results', fixture.list, { connections_settings: local_settings });
  assert.equal(received.limit, undefined);
  assert.equal(received.score_algo_key, undefined);
  assert.equal(received.exclude_inlinks, undefined);
  assert.equal(calls.find(call => call.key === 'connections_list').options.connections_settings, local_settings);
  assert.equal(calls.some(call => call.key.startsWith('connections_graph_')), false);
});

test('a codeblock inherits only display preferences when its query settings are local', async () => {
  const fixture = create_feedback_fixture();
  fixture.env.config.components = { connections_graph_future: {} };
  Object.assign(fixture.collection.settings, {
    connections_graph_component_key: 'connections_graph_future',
  });
  const calls = install_components(fixture);
  await fixture.env.smart_components.render_component('connections_results', fixture.list, { connections_settings: {} });
  assert.equal(calls.filter(call => call.key === 'connections_graph_future').length, 1);
  assert.equal(fixture.queries.length, 1);
});

test('the list owns the visible-result reset, without a duplicate reset from the presenter', async () => {
  const fixture = create_feedback_fixture();
  install_components(fixture);
  const published = [];
  await fixture.env.smart_components.render_component('connections_results', fixture.list, {
    on_visible_results(results) { published.push(results); },
  });
  assert.equal(published.length, 2);
  assert.deepEqual(published[0], []);
  assert.deepEqual(result_keys(published[1]), ['Pinned.md', 'First.md']);
});

for (const [component_key, render] of [
  ['connections_results', render_results],
  ['connections_list', render_list],
]) {
  test(`${component_key} returns its shell before blocked result retrieval completes`, async () => {
    const fixture = create_feedback_fixture();
    install_components(fixture);
    const root = create_node(['connections-list']);
    root.appendChild(create_node(['connections-graph-container']));
    root.appendChild(create_node(['connections-results-list']));
    const view = {
      ...presenter,
      create_doc_fragment() { return { firstElementChild: root, querySelector() { return root; } }; },
    };
    let release_results;
    const blocked_results = new Promise(resolve => { release_results = resolve; });
    const get_results = fixture.list.get_results.bind(fixture.list);
    fixture.list.get_results = async params => { await blocked_results; return get_results(params); };
    let finish_rows;
    const rows_ready = new Promise(resolve => { finish_rows = resolve; });
    let render_resolved = false;
    const rendered = render.call(view, fixture.list, {
      show_connections_graph: false,
      on_visible_results(results) { if (results.length) finish_rows(results); },
    }).then(node => { render_resolved = true; return node; });
    try {
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(render_resolved, true);
      assert.equal(fixture.queries.length, 0);
    } finally {
      release_results();
      await rendered;
      await rows_ready;
    }
    assert.equal(await rendered, root);
    assert.equal(fixture.queries.length, 1);
  });

  test(`${component_key} renders retrieval failures as plain text after returning its shell`, async t => {
    t.mock.method(console, 'error', () => {});
    const fixture = create_feedback_fixture();
    const root = create_node(['connections-list']);
    root.appendChild(create_node(['connections-graph-container']));
    root.appendChild(create_node(['connections-results-list']));
    const view = {
      ...presenter,
      create_doc_fragment() { return { firstElementChild: root, querySelector() { return root; } }; },
    };
    const message = 'retrieval <b>failed</b> & offline';
    fixture.list.get_results = async () => { throw new Error(message); };
    const rendered = await render.call(view, fixture.list, { show_connections_graph: false });
    assert.equal(rendered, root);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(root.children.length, 1);
    const error_message = root.querySelector('.sc-connections-error');
    assert.equal(error_message.textContent, `Unable to load connections: ${message}`);
    assert.equal(error_message.children.length, 0);
  });
}

test('codeblock renders child failures as plain text inside the list container', async t => {
  t.mock.method(console, 'error', () => {});
  const fixture = create_feedback_fixture();
  const root = create_node();
  const list_container = root.appendChild(create_node(['connections-list-container']));
  list_container.appendChild(create_node());
  const message = 'render <b>failed</b> & offline';
  fixture.env.smart_components = { async render_component() { throw new Error(message); } };
  const { post_process } = load_component(new URL('./connections_codeblock.js', import.meta.url));
  await post_process.call(presenter, fixture.list, root);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(list_container.children.length, 1);
  const error_message = list_container.querySelector('.sc-connections-error');
  assert.equal(error_message.textContent, `Unable to load connections: ${message}`);
  assert.equal(error_message.children.length, 0);
});

for (const lifecycle of ['render', 'post_process']) {
  test(`codeblock ${lifecycle} does not await its initial child rendering`, async () => {
    const fixture = create_feedback_fixture();
    const root = create_node();
    const list_container = root.appendChild(create_node(['connections-list-container']));
    const fragment = { firstElementChild: root };
    const view = { ...presenter, create_doc_fragment() { return fragment; }, apply_style_sheet() {} };
    let release_child;
    const child = create_node();
    const blocked_child = new Promise(resolve => { release_child = () => resolve(child); });
    fixture.env.smart_components = { render_component() { return blocked_child; } };
    const component = load_component(new URL('./connections_codeblock.js', import.meta.url), [lifecycle], { styles: '' });
    let resolved = false;
    const processing = (lifecycle === 'render'
      ? component.render.call(view, fixture.list, {})
      : component.post_process.call(view, fixture.list, root, {})
    ).then(node => { resolved = true; return node; });
    try {
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(resolved, true);
      assert.equal(root._has_listeners, true);
      assert.equal(list_container.children.length, 0);
    } finally {
      release_child();
      await processing;
      await new Promise(resolve => setImmediate(resolve));
    }
    assert.equal(list_container.children[0], child);
  });
}

test('link-only settings changes do not rebuild Connections views or footers', () => {
  const callbacks = [];
  const env = { events: { on(key, callback) {
    if (key === 'settings:changed') callbacks.push(callback);
    return () => {};
  } } };
  const { ConnectionsItemView } = load_component(new URL('../views/connections_item_view.js', import.meta.url), ['ConnectionsItemView'], {
    SmartItemView: class {},
  });
  const { ConnectionsFooterView } = load_component(new URL('../views/connections_footer_view.js', import.meta.url), ['ConnectionsFooterView']);
  let view_renders = 0;
  let footer_renders = 0;
  const view = new ConnectionsItemView();
  view.env = env;
  view.container = { isConnected: true };
  view.render_target = () => { view_renders++; };
  view.register_env_listeners();
  const footer = new ConnectionsFooterView({ env });
  footer.render_view = () => { footer_renders++; };
  for (const callback of callbacks) {
    callback({ path: ['connections_lists', 'components', 'connections_graph_v1', 'render_links'], path_string: 'connections_lists.components.connections_graph_v1.render_links' });
  }
  assert.equal(view_renders, 0);
  assert.equal(footer_renders, 0);
  for (const callback of callbacks) callback({ path: ['connections_lists', 'results_limit'], path_string: 'connections_lists.results_limit' });
  assert.equal(view_renders, 1);
  assert.equal(footer_renders, 1);
});

for (const footer of [false, true]) {
  test(`None omits the ${footer ? 'footer' : 'sidebar'} graph without falling back or skipping the list`, async () => {
    const fixture = create_feedback_fixture();
    const graph_key = footer ? 'footer_connections_graph_component_key' : 'connections_graph_component_key';
    fixture.collection.settings[graph_key] = 'none';
    const calls = install_components(fixture);
    const root = await fixture.env.smart_components.render_component('connections_results', fixture.list, { footer });
    assert.equal(calls.some(call => call.key.startsWith('connections_graph_') || call.key === 'none'), false);
    assert.equal(calls.filter(call => call.key === 'connections_list').length, 1);
    assert.equal(fixture.queries.length, 1);
    assert.deepEqual(root.querySelector('.connections-graph-container').children, []);
  });
}

test('footer defaults to None without changing the default sidebar graph', async () => {
  const fixture = create_feedback_fixture();
  const calls = install_components(fixture);
  await fixture.env.smart_components.render_component('connections_results', fixture.list, { footer: true });
  assert.equal(calls.some(call => call.key.startsWith('connections_graph_')), false);
  await fixture.env.smart_components.render_component('connections_results', fixture.list, {});
  assert.equal(calls.filter(call => call.key === 'connections_graph_v1').length, 1);
});

for (const connections_settings of [{ connections_graph_component_key: 'none' }, { show_connections_graph: false }]) {
  test(`codeblock ${JSON.stringify(connections_settings)} hides its graph without changing the sidebar preference`, async () => {
    const fixture = create_feedback_fixture();
    fixture.collection.settings.connections_graph_component_key = 'connections_graph_v1';
    const calls = install_components(fixture);
    await fixture.env.smart_components.render_component('connections_results', fixture.list, { connections_settings: Object.freeze(connections_settings) });
    assert.equal(calls.some(call => call.key.startsWith('connections_graph_') || call.key === 'none'), false);
    assert.equal(fixture.collection.settings.connections_graph_component_key, 'connections_graph_v1');
  });
}

for (const opts of [
  { connections_graph_component_key: 'connections_graph_v1' },
  { show_connections_graph: true },
  { connections_settings: { connections_graph_component_key: 'connections_graph_v1' } },
  { connections_settings: { show_connections_graph: true } },
]) {
  test(`local ${JSON.stringify(opts)} can show a graph while the saved preference is None`, async () => {
    const fixture = create_feedback_fixture();
    fixture.collection.settings.connections_graph_component_key = 'none';
    const calls = install_components(fixture);
    await fixture.env.smart_components.render_component('connections_results', fixture.list, opts);
    assert.equal(calls.filter(call => call.key === 'connections_graph_v1').length, 1);
    assert.equal(fixture.collection.settings.connections_graph_component_key, 'none');
    assert.equal('show_connections_graph' in fixture.collection.settings, false);
  });
}

test('an explicit None component overrides a visible saved preference', async () => {
  const fixture = create_feedback_fixture();
  fixture.collection.settings.connections_graph_component_key = 'connections_graph_v1';
  const calls = install_components(fixture);
  await fixture.env.smart_components.render_component('connections_results', fixture.list, { connections_graph_component_key: 'none' });
  assert.equal(calls.some(call => call.key.startsWith('connections_graph_') || call.key === 'none'), false);
  assert.equal(fixture.collection.settings.connections_graph_component_key, 'connections_graph_v1');
});


for (const [component_key, post_process] of [
  ['connections_results', null],
  ['connections_list', base_list],
]) {
  test(`${component_key} submits sparse overrides instead of copied saved query defaults`, async () => {
    const fixture = create_feedback_fixture();
    fixture.target.data.connections = {};
    fixture.collection.settings.connections_graph_component_key = 'none';
    const requests = [];
    fixture.list.get_results = async params => { requests.push({ ...params }); return []; };
    install_components(fixture);
    if (post_process) await post_process.call(presenter, fixture.list, create_node(), {});
    else await fixture.env.smart_components.render_component(component_key, fixture.list, {});
    assert.deepEqual(requests, [{}]);
  });
}

test('codeblock expansion changes only its local display settings', async () => {
  const fixture = create_feedback_fixture();
  fixture.collection.settings.expanded_view = false;
  const local_settings = {};
  const root = create_node();
  root.appendChild(create_node(['connections-list-container']));
  const expand = root.selectors['[data-action="expand-all"]'] = create_node();
  const collapse = root.selectors['[data-action="collapse-all"]'] = create_node();
  const captured = [];
  fixture.list.actions.connections_list_toggle_expanded = params => {
    captured.push(params.connections_settings);
    params.connections_settings.expanded_view = params.expanded;
  };
  install_components(fixture);
  const { post_process } = load_component(new URL('./connections_codeblock.js', import.meta.url));
  await post_process.call(presenter, fixture.list, root, { connections_settings: local_settings });
  await expand.listeners.click();
  assert.equal(local_settings.expanded_view, true);
  assert.equal(fixture.collection.settings.expanded_view, false);
  await collapse.listeners.click();
  assert.equal(local_settings.expanded_view, false);
  assert.equal(captured.every(settings => settings === local_settings), true);
  await new Promise(resolve => setImmediate(resolve));
});
