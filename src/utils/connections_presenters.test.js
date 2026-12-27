import { get_visible_connections_results } from './get_visible_connections_results.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { connections_list_item_hide } from '../actions/connections-list-item/hide.js';
import { connections_list_item_toggle_pinned } from '../actions/connections-list-item/toggle_pinned.js';
import { connections_list_unpin_all } from '../actions/connections-list/unpin_all.js';
import { filter_hidden_results } from './filter_hidden_results.js';
import { CollectionItem } from 'smart-collections';
import { create_feedback_fixture, result_keys } from '../../test/fixtures/connections_feedback.js';
import { create_node, load_component, presenter, install_components } from '../../test/fixtures/presentation_surface.js';
import { connections_list_copy_as_links } from '../actions/connections-list/copy_as_links.js';
import { resolve_connection_feedback, build_prefixed_connection_key } from './connections_list_item_state.js';
import { post_process as list_v3 } from '../components/connections_list.js';
import { process_for_rendering } from './process_for_rendering.js';

test('Core result previews neutralize nested Smart Connections codeblocks', () => {
  const rendered = process_for_rendering('Before\n```smart-connections\n{}\n```\nAfter');
  assert.equal(rendered.includes('```\\smart-connections'), true);
  assert.equal(rendered.includes('```smart-connections'), false);
});

test('Core lazy result previews own detached render failures', async () => {
  const fixture = create_feedback_fixture();
  const observers = [];
  const errors = [];
  fixture.env.smart_connections_plugin = { app: {}, registerDomEvent() {} };
  fixture.first.read = async () => { throw new Error('preview failed'); };
  const row = create_node(['sc-collapsed']);
  row.dataset.collection = 'smart_sources';
  row.dataset.path = fixture.first.path;
  row.selectors['li'] = create_node();
  row.selectors['.header .svg-icon.right-triangle'] = create_node();
  const { post_process } = load_component(new URL('../components/connections-list-item/v3.js', import.meta.url), ['post_process'], {
    resolve_connection_feedback, build_prefixed_connection_key,
    get_item_display_name: item => item.key,
    register_item_drag() {}, register_item_hover_popover() {}, open_source() {},
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe() { observers.push(this.callback); }
    },
  });
  const previous_error = console.error;
  console.error = (...args) => errors.push(args);
  try {
    await post_process.call(presenter, { item: fixture.first, connections_list: fixture.list }, row);
    row.classList.remove('sc-collapsed');
    observers[0]([{ attributeName: 'class', oldValue: 'sc-collapsed', target: row }]);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(errors.length, 1);
    assert.equal(errors[0][0], '[Smart Connections] Result preview render failed');
  } finally {
    console.error = previous_error;
  }
});

for (const [key, processor] of [['connections_list', list_v3]]) {
  test(`${key} publishes the exact visible rows without owning a graph`, async () => {
    const fixture = create_feedback_fixture();
    const calls = install_components(fixture, { [key]: processor });
    let visible_results;
    const container = await fixture.env.smart_components.render_component(key, fixture.list, {
      on_visible_results(results) { visible_results = results; },
    });
    const list = container;
    assert.deepEqual(result_keys(visible_results), ['Pinned.md', 'First.md']);
    assert.equal('_connections_visible_results' in list, false);
    const rows = calls.filter(call => call.key === 'connections_list_item_v3');
    assert.deepEqual(rows.map(call => call.scope.item.key), result_keys(visible_results));
    assert.equal(rows.every(call => call.options.visible_results === visible_results), true);
    assert.equal(calls.some(call => call.key.startsWith('connections_graph_')), false);
  });
}

test('failed row rendering does not publish an unrendered handoff set', async () => {
  const fixture = create_feedback_fixture();
  const container = create_node(['connections-list']);
  fixture.env.smart_components = { render_component() { throw new Error('row failed'); } };
  const published = [];
  await assert.rejects(() => list_v3.call(presenter, fixture.list, container, {
    on_visible_results(results) { published.push(results); },
  }), { message: 'row failed' });
  assert.deepEqual(published, [[]]);
  assert.equal('_connections_visible_results' in container, false);
});

test('dedicated-view menu reads rendered rows even after another caller replaces raw cache', async () => {
  const fixture = create_feedback_fixture();
  install_components(fixture, { connections_list: list_v3 });
  const menu_calls = [];
  fixture.env.build_menu = (key, menu, scope, params) => { menu_calls.push({ key, scope, params }); };
  const root = create_node();
  const slot = root.appendChild(create_node(['connections-list-container']));
  const menu_button = create_node();
  root.selectors['[data-action="open-menu"]'] = menu_button;
  root.selectors['.sc-top-bar .sc-context'] = create_node();
  const view = { env: fixture.env, plugin: { app: {} }, render_view() {} };
  const { post_process } = load_component(new URL('../components/connections-view/v3.js', import.meta.url));
  await post_process.call(presenter, view, root, { connections_item: fixture.target, connections_list_component_key: 'connections_list_v3' });
  const list = slot.querySelector('.connections-list');
  root._connections_menu_state.connections_list.results = [{ item: fixture.hidden }];
  menu_button.listeners.click({});
  const call = menu_calls.find(call => call.key === 'connections:list_menu');
  assert.deepEqual(result_keys(call.params.visible_results), ['Pinned.md', 'First.md']);
  assert.equal(call.scope, root._connections_menu_state.connections_list);
});

test('codeblock copy and Context actions receive its exact rendered set, not raw cache', async () => {
  const fixture = create_feedback_fixture();
  install_components(fixture, { connections_list: list_v3 });
  const calls = [];
  for (const key of ['connections_list_copy_as_links', 'connections_list_send_to_context']) {
    fixture.env.config.actions[key] = { action(params) { calls.push({ key, params, scope: this }); return true; } };
  }
  const root = create_node();
  const slot = root.appendChild(create_node(['connections-list-container']));
  const copy = create_node(); const context = create_node();
  root.selectors['[data-action="copy-as-links"]'] = copy;
  root.selectors['[data-action="send-to-smart-context"]'] = context;
  const { post_process } = load_component(new URL('../components/connections_codeblock.js', import.meta.url));
  await post_process.call(presenter, fixture.list, root, { connections_list_component_key: 'connections_list_v3' });
  await new Promise(resolve => setImmediate(resolve));
  const presented_keys = ['Pinned.md', 'First.md'];
  fixture.list.results = [{ item: fixture.hidden }];
  await copy.listeners.click({}); await context.listeners.click({});
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.deepEqual(result_keys(call.params.visible_results), presented_keys);
    assert.equal(call.scope, fixture.list);
  }
});

test('codeblock translates local filter settings into semantic filter once', async () => {
  const fixture = create_feedback_fixture();
  fixture.target.data.connections = {};
  let received;
  fixture.list.get_results = async params => {
    received = params;
    const results = [];
    fixture.list._result_params.set(results, params);
    return results;
  };
  install_components(fixture, { connections_list: list_v3 });
  const root = create_node();
  root.appendChild(create_node(['connections-list-container']));
  const { post_process } = load_component(new URL('../components/connections_codeblock.js', import.meta.url));
  await post_process.call(presenter, fixture.list, root, {
    connections_list_component_key: 'connections_list_v3',
    connections_settings: {
      include_filter: 'Projects/, Notes/',
      exclude_filter: 'Archive/',
      frontmatter_filter_include: 'status:open',
      frontmatter_filter_exclude: 'type:draft',
    },
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(Array.from(received.filter.key_includes_any), ['Projects/', 'Notes/']);
  assert.deepEqual(Array.from(received.filter.exclude_key_includes_any), ['Archive/']);
  assert.deepEqual(JSON.parse(JSON.stringify(received.filter.frontmatter.include)), [{ key: 'status', value: 'open' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(received.filter.frontmatter.exclude)), [{ key: 'type', value: 'draft' }]);
  for (const key of [
    'include_filter',
    'exclude_filter',
    'frontmatter_filter_include',
    'frontmatter_filter_exclude',
  ]) {
    assert.equal(key in received, false);
  }
});

test('footer uses the canonical list presentation without a second projection', async () => {
  const fixture = create_feedback_fixture();
  const calls = install_components(fixture, { connections_list: list_v3 });
  const root = create_node();
  const slot = root.appendChild(create_node(['connections-list-container']));
  const view = { env: fixture.env, app: { loadLocalStorage() {} }, render_view() {} };
  const { post_process } = load_component(new URL('../components/connections_footer_view.js', import.meta.url));
  await post_process.call(presenter, view, root, { connections_item: fixture.target, connections_list_component_key: 'connections_list_v3' });
  assert.deepEqual(calls.filter(call => call.key === 'connections_list_item_v3').map(call => call.scope.item.key), ['Pinned.md', 'First.md']);
  assert.equal(calls.filter(call => call.key === 'connections_list').length, 1);
});

test('Core row uses normalized pinned precedence and keeps selected-result menu scope', async () => {
  const fixture = create_feedback_fixture();
  fixture.target.data.connections['smart_sources:Pinned.md'].hidden = 22;
  const calls = [];
  fixture.env.smart_connections_plugin = { app: {}, registerDomEvent(node, name, handler) { node.listeners[name] = handler; } };
  fixture.env.build_menu = (key, menu, scope, params) => { calls.push({ key, scope, params }); };
  const row = create_node(['sc-collapsed']);
  row.selectors['.header .svg-icon.right-triangle'] = create_node();
  const results = await get_visible_connections_results(fixture.list);
  const { post_process } = load_component(new URL('../components/connections-list-item/v3.js', import.meta.url), ['post_process'], {
    resolve_connection_feedback, build_prefixed_connection_key,
    get_item_display_name: item => item.key,
    register_item_drag() {}, register_item_hover_popover() {}, open_source() {},
    MutationObserver: class { observe() {} },
  });
  await post_process.call(presenter, results[0], row, { visible_results: results });
  assert.equal(row.classList.contains('sc-result-pinned'), true);
  assert.equal(row.classList.contains('sc-result-hidden-by-feedback'), false);
  row.listeners.contextmenu({ preventDefault() {}, stopPropagation() {} });
  const action = calls.find(call => call.key === 'connections:list_item_menu');
  assert.equal(action.scope, fixture.list);
  assert.equal(action.params.target_item, fixture.pinned);
});

test('Core graph state classes preserve muted hidden nodes and separate pin styling', () => {
  const { build_node_classname } = load_component(new URL('../components/connections-graph/v1.js', import.meta.url), ['build_node_classname']);
  assert.equal(build_node_classname({ is_hidden: true }).includes('sc-result-hidden'), true);
  assert.equal(build_node_classname({ is_pinned: true }).includes('sc-result-pinned'), true);
});

test('copy requires a visible operand and does not read shared raw cache', async () => {
  const fixture = create_feedback_fixture();
  const previous_window = globalThis.window;
  const writes = [];
  globalThis.window = { require: () => ({ clipboard: { writeText: text => writes.push(text) } }) };
  try {
    fixture.list.results = [{ item: fixture.hidden }];
    assert.equal(await connections_list_copy_as_links.call(fixture.list), false);
    assert.equal(writes.length, 0);
    assert.equal(await connections_list_copy_as_links.call(fixture.list, {
      visible_results: [{ item: fixture.pinned }, { item: fixture.first }],
    }), true);
    assert.equal(writes[0].includes('Pinned'), true);
    assert.equal(writes[0].includes('First'), true);
    assert.equal(writes[0].includes('Hidden'), false);
    assert.equal(await connections_list_copy_as_links.call(fixture.list, { visible_results: [] }), false);
    assert.equal(writes.length, 1);
  } finally {
    if (previous_window === undefined) delete globalThis.window;
    else globalThis.window = previous_window;
  }
});

test('dedicated-view rejects a late result callback from a superseded render', async () => {
  const fixture = create_feedback_fixture();
  const callbacks = [];
  fixture.env.smart_components = { async render_component(key, scope, opts) {
    callbacks.push(opts.on_visible_results);
    return create_node(['connections-list']);
  } };
  const root = create_node();
  root.appendChild(create_node(['connections-list-container']));
  root.selectors['.sc-top-bar .sc-context'] = create_node();
  const view = { env: fixture.env, plugin: { app: {} }, render_view() {} };
  const { post_process } = load_component(new URL('../components/connections-view/v3.js', import.meta.url));
  await post_process.call(presenter, view, root, { connections_item: fixture.target, connections_list_component_key: 'connections_list_v3' });
  await post_process.call(presenter, view, root, { connections_item: fixture.target, connections_list_component_key: 'connections_list_v3' });
  const current = [{ item: fixture.first }];
  callbacks[1](current);
  callbacks[0]([{ item: fixture.hidden }]);
  assert.equal(root._connections_menu_state.visible_results, current);
});

test('codeblock ignores old callbacks and excludes a newly hidden row from handoff', async () => {
  const fixture = create_feedback_fixture();
  const callbacks = [];
  let rerender;
  fixture.env.smart_components = { async render_component(key, scope, opts) {
    callbacks.push(opts.on_visible_results);
    rerender = opts.render_connections;
    return create_node(['connections-list']);
  } };
  const calls = [];
  fixture.env.config.actions.connections_list_copy_as_links = { action(params) { calls.push(params); return true; } };
  const root = create_node();
  root.appendChild(create_node(['connections-list-container']));
  const copy = create_node();
  root.selectors['[data-action="copy-as-links"]'] = copy;
  const { post_process } = load_component(new URL('../components/connections_codeblock.js', import.meta.url));
  await post_process.call(presenter, fixture.list, root, { connections_list_component_key: 'connections_list_v3' });
  await rerender();
  callbacks[1]([{ item: fixture.first }, { item: fixture.second }]);
  callbacks[0]([{ item: fixture.hidden }]);
  fixture.target.data.connections['smart_sources:First.md'] = { hidden: 4 };
  await copy.listeners.click({});
  assert.deepEqual(result_keys(calls[0].visible_results), ['Second.md']);
});


for (const [key, processor] of [['connections_list', list_v3]]) {
  test(`${key} coalesced renders share prepared scoring and one raw retrieval`, async () => {
    const fixture = create_feedback_fixture();
    fixture.pinned.actions = { similarity() { return { score: 0.2 }; } };
    fixture.pinned.score = CollectionItem.prototype.score;
    const calls = install_components(fixture, { [key]: processor });
    const published = [[], []];
    await Promise.all(published.map((snapshots) => fixture.env.smart_components.render_component(key, fixture.list, {
      on_visible_results(results) { snapshots.push(results); },
    })));
    for (const snapshots of published) {
      assert.deepEqual(result_keys(snapshots.at(-1)), ['Pinned.md', 'First.md']);
      assert.equal(snapshots.at(-1)[0].score, 0.2);
    }
    assert.equal(fixture.queries.length, 1);
    const graphs = calls.filter(call => call.key === 'connections_graph_v1');
    if (graphs.length) assert.equal(graphs[0].options.results, graphs[1].options.results);
  });
}

for (const pinned of [false, true]) {
  test(`Hide keeps row and handoff aligned when pinned=${pinned}`, () => {
    const fixture = create_feedback_fixture();
    const item = pinned ? fixture.pinned : fixture.first;
    const row = create_node(pinned ? ['sc-result-pinned'] : []);
    if (pinned) row.dataset.pinned = 'true';
    const raw_row = Object.freeze({ item, feedback: Object.freeze({ state: pinned ? 'pinned' : 'default' }) });
    const visible_results = Object.freeze([raw_row]);
    let queued = 0;
    let saved = 0;
    const events = [];
    fixture.target.queue_save = () => { queued++; };
    fixture.target.collection.save = () => { saved++; };
    fixture.target.emit_event = key => events.push(key);
    assert.equal(connections_list_item_hide.call(fixture.list, { target_item: item, container: row }), true);
    assert.equal(row.classList.contains('sc-result-hidden-by-feedback'), !pinned);
    assert.equal(row.dataset.hidden, pinned ? undefined : 'true');
    assert.equal(row.classList.contains('sc-result-pinned'), pinned);
    assert.equal(resolve_connection_feedback(fixture.target, item).state, pinned ? 'pinned' : 'hidden');
    assert.deepEqual(result_keys(filter_hidden_results(visible_results, fixture.target)), pinned ? [item.key] : []);
    assert.equal(queued, 1);
    assert.equal(saved, 1);
    assert.equal(events.includes('connections:hidden_item'), true);
    assert.equal(raw_row.feedback.state, pinned ? 'pinned' : 'default');
  });
}

test('Hide, unpin, and repin keep hidden CSS and effective feedback in agreement', () => {
  const { list, target, pinned } = create_feedback_fixture();
  const row = create_node(['sc-result-pinned']);
  row.dataset.pinned = 'true';
  assert.equal(connections_list_item_hide.call(list, { target_item: pinned, container: row }), true);
  assert.equal(row.classList.contains('sc-result-hidden-by-feedback'), false);
  assert.equal(connections_list_item_toggle_pinned.call(list, { target_item: pinned, container: row }), true);
  assert.equal(resolve_connection_feedback(target, pinned).state, 'hidden');
  assert.equal(row.classList.contains('sc-result-hidden-by-feedback'), true);
  assert.equal(row.dataset.hidden, 'true');
  assert.deepEqual(filter_hidden_results([{ item: pinned }], target), []);
  assert.equal(connections_list_item_toggle_pinned.call(list, { target_item: pinned, container: row }), true);
  assert.equal(resolve_connection_feedback(target, pinned).state, 'pinned');
  assert.equal(row.classList.contains('sc-result-hidden-by-feedback'), false);
  assert.equal(row.dataset.hidden, undefined);
  assert.equal(filter_hidden_results([{ item: pinned }], target).length, 1);
});

test('Unpin All hides only rows with retained hidden feedback', () => {
  const { list, target, pinned, first } = create_feedback_fixture();
  target.data.connections['smart_sources:Pinned.md'].hidden = 44;
  target.data.connections['smart_sources:First.md'] = { pinned: 55 };
  const rows = [pinned, first].map(item => {
    const row = create_node(['sc-result-pinned']);
    row.dataset.prefixedKey = `smart_sources:${item.key}`;
    row.dataset.pinned = 'true';
    return row;
  });
  assert.equal(connections_list_unpin_all.call(list, { container: { querySelectorAll: () => rows } }), true);
  assert.equal(rows[0].classList.contains('sc-result-hidden-by-feedback'), true);
  assert.equal(rows[1].classList.contains('sc-result-hidden-by-feedback'), false);
  assert.equal(rows.every(row => !row.classList.contains('sc-result-pinned')), true);
  assert.deepEqual(result_keys(filter_hidden_results([{ item: pinned }, { item: first }], target)), [first.key]);
});


for (const [key, processor] of [['connections_list', list_v3]]) {
  test(`${key} maps local settings to semantic retrieval params only`, async () => {
    const fixture = create_feedback_fixture();
    fixture.target.data.connections = {};
    let received;
    fixture.list.get_results = async params => {
      received = params;
      const results = [];
      fixture.list._result_params.set(results, params);
      return results;
    };
    install_components(fixture, { [key]: processor });
    const score_settings = { key_weights: { 'Projects/': 2 } };
    const filter = {
      key_includes_any: ['Projects/'],
      exclude_key_includes_any: ['Archive/'],
      frontmatter: {
        include: [{ key: 'status', value: 'open' }],
        exclude: [{ key: 'type', value: 'draft' }],
      },
    };
    await fixture.env.smart_components.render_component(key, fixture.list, {
      connections_settings: {
        results_limit: 5,
        results_collection_key: 'smart_blocks',
        score_algo_key: 'weighted',
        actions: { weighted: score_settings },
        connections_post_process: 'recency_rank',
        exclude_inlinks: true,
        exclude_outlinks: false,
        exclude_frontmatter_blocks: false,
      },
      filter,
      on_visible_results() {},
      render_connections() {},
      container: create_node(),
    });
    assert.equal(received.limit, 5);
    assert.equal(received.results_collection_key, 'smart_blocks');
    assert.equal(received.score_algo_key, 'weighted');
    assert.equal(received.score_settings, score_settings);
    assert.equal(received.connections_post_process, 'recency_rank');
    assert.notEqual(received.filter, filter);
    assert.deepEqual(received.filter, filter);
    assert.equal(received.exclude_inlinks, true);
    assert.equal(received.exclude_outlinks, false);
    assert.equal(received.exclude_frontmatter_blocks, false);
    assert.equal('connections_settings' in received, false);
    assert.equal('on_visible_results' in received, false);
    assert.equal('render_connections' in received, false);
    assert.equal('container' in received, false);
  });
}

test('Core list explicit retrieval params override local settings', async () => {
  const fixture = create_feedback_fixture();
  fixture.target.data.connections = {};
  let received;
  fixture.list.get_results = async params => {
    received = params;
    const results = [];
    fixture.list._result_params.set(results, params);
    return results;
  };
  install_components(fixture, { connections_list: list_v3 });
  const score_settings = { explicit: true };
  await fixture.env.smart_components.render_component('connections_list', fixture.list, {
    connections_settings: {
      results_limit: 5,
      results_collection_key: 'smart_blocks',
      score_algo_key: 'local_score',
      actions: { local_score: { local: true } },
      connections_post_process: 'local_rank',
      exclude_inlinks: false,
    },
    limit: 2,
    results_collection_key: 'smart_sources',
    score_algo_key: 'explicit_score',
    score_settings,
    connections_post_process: 'explicit_rank',
    filter: { key_includes_any: ['Explicit/'] },
    exclude_inlinks: true,
  });
  assert.equal(received.limit, 2);
  assert.equal(received.results_collection_key, 'smart_sources');
  assert.equal(received.score_algo_key, 'explicit_score');
  assert.equal(received.score_settings, score_settings);
  assert.equal(received.connections_post_process, 'explicit_rank');
  assert.deepEqual(received.filter.key_includes_any, ['Explicit/']);
  assert.equal(received.exclude_inlinks, true);
});


test('Core rows inherit saved expansion without overriding explicit local flags', async () => {
  const fixture = create_feedback_fixture();
  const { build_html } = load_component(new URL('../components/connections-list-item/v3.js', import.meta.url), ['build_html'], {
    DISPLAY_SEPARATOR: ' > ', get_item_display_name: item => item.key,
  });
  for (const saved_expanded of [true, false]) {
    fixture.collection.settings.expanded_view = saved_expanded;
    for (const local_settings of [undefined, {}, { results_limit: 1 }, { expanded_view: false }, { expanded_view: true }]) {
      const html = await build_html.call(presenter, { item: fixture.first, score: 0.9 }, { connections_settings: local_settings });
      assert.equal(html.includes('sc-collapsed'), !(local_settings?.expanded_view ?? saved_expanded));
    }
  }
});

test('Core row display settings inherit per component while menus retain the local write target', async () => {
  const fixture = create_feedback_fixture();
  const saved_component_settings = Object.freeze({ show_full_path: true, render_markdown: false });
  fixture.collection.settings.components = { connections_list_item_v3: saved_component_settings };
  fixture.env.smart_connections_plugin = { app: {}, registerDomEvent(node, name, callback) { node.listeners[name] = callback; } };
  const menu_calls = [];
  const display_settings = [];
  fixture.env.build_menu = (key, menu, scope, params) => { menu_calls.push({ key, scope, params }); };
  const { build_html, post_process } = load_component(new URL('../components/connections-list-item/v3.js', import.meta.url), ['build_html', 'post_process'], {
    resolve_connection_feedback, build_prefixed_connection_key,
    DISPLAY_SEPARATOR: ' > ',
    get_item_display_name(item, settings) { display_settings.push(settings); return item.key; },
    register_item_drag() {}, register_item_hover_popover() {}, open_source() {},
    MutationObserver: class { observe() {} },
  });
  const result = { item: fixture.first, score: 0.9, connections_list: fixture.list };
  for (const local_settings of [
    {},
    { results_limit: 1 },
    { components: { connections_list_item_v3: { render_markdown: true } } },
    { components: { connections_list_item_v3: { show_full_path: false } } },
  ]) {
    const before = JSON.stringify(local_settings);
    const params = { connections_settings: local_settings, visible_results: [result] };
    await build_html.call(presenter, result, params);
    const expected = { ...saved_component_settings, ...local_settings.components?.connections_list_item_v3 };
    assert.equal(display_settings.at(-1).show_full_path, expected.show_full_path);
    assert.equal(display_settings.at(-1).render_markdown, expected.render_markdown);
    const row = create_node(['sc-collapsed']);
    row.selectors['.header .svg-icon.right-triangle'] = create_node();
    await post_process.call(presenter, result, row, params);
    assert.equal(row.classList.contains('sc-result-plaintext'), !expected.render_markdown);
    row.listeners.contextmenu({ preventDefault() {}, stopPropagation() {} });
    assert.equal(display_settings.at(-1).show_full_path, expected.show_full_path);
    assert.equal(menu_calls.at(-1).key, 'connections:list_menu');
    assert.equal(menu_calls.at(-1).params.connections_settings, local_settings);
    assert.equal(JSON.stringify(local_settings), before);
  }
  assert.deepEqual(saved_component_settings, { show_full_path: true, render_markdown: false });
});
