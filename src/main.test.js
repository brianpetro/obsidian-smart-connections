import test from 'node:test';
import assert from 'node:assert/strict';
import { SmartSettings } from 'smart-settings/smart_settings.js';
import { ConnectionsLists } from './collections/connections_lists.js';
import { create_plugin_fixture } from '../test/fixtures/plugin_initialization.js';

function create_env(saved_settings = {}) {
  const env = {
    config: { components: {} },
    settings: { connections_lists: saved_settings },
    create_env_getter(scope) { scope.env = this; },
  };
  // Match SmartEnv.init_collections: defaults are merged before construction.
  SmartSettings.apply_defaults(env.settings, { connections_lists: ConnectionsLists.default_settings });
  new ConnectionsLists(env);
  return env;
}

test('display settings are ready at collection init while hidden migration waits for loaded sources', async () => {
  const env = create_env({ connections_list_component_key: 'connections_list_v3' });
  await env.connections_lists.init();
  let release_env;
  const ready = new Promise(resolve => { release_env = resolve; });
  const { plugin, calls } = create_plugin_fixture(env, async conditions => {
    assert.deepEqual({ ...conditions }, { loaded: true });
    await ready;
  });
  const initializing = plugin.initialize();
  assert.deepEqual(calls, []);
  assert.equal(env.connections_lists.settings.connections_graph_component_key, 'none');
  assert.equal(env.connections_lists.settings.components.connections_list.connections_list_item_component_key, 'connections_list_item_v3');
  assert.equal('connections_list_component_key' in env.connections_lists.settings, false);
  release_env();
  await initializing;
  assert.deepEqual(calls, ['hidden_migration', 'footer']);
});

test('fresh and legacy display settings initialize silently and keep edits across loading and restart', async () => {
  for (const legacy of [false, true]) {
    const env = create_env(legacy ? { show_connections_graph: false, footer_show_connections_graph: false } : {});
    env.config.components.connections_list_item_v4 = {};
    const events = [];
    let saved;
    const settings = await SmartSettings.create(env, {
      load: async () => env.settings,
      save: async value => { saved = structuredClone(value); },
      emit: (key, event) => events.push(event.path_string),
    });
    await env.connections_lists.init();
    assert.equal(settings.save_timeout, null);
    assert.deepEqual(events, []);
    const display = env.connections_lists.settings;
    assert.equal(display.connections_graph_component_key, legacy ? 'none' : 'connections_graph_v1');
    assert.equal(display.components.connections_list.connections_list_item_component_key, 'connections_list_item_v4');
    display.connections_graph_component_key = 'chosen_graph';
    display.footer_connections_graph_component_key = 'chosen_footer';
    clearTimeout(settings.save_timeout);
    await create_plugin_fixture(env).plugin.initialize();
    assert.deepEqual(events, ['connections_lists.connections_graph_component_key', 'connections_lists.footer_connections_graph_component_key']);
    await settings.save();
    const reopened = create_env(saved.connections_lists);
    await reopened.connections_lists.init();
    assert.equal(reopened.connections_lists.settings.connections_graph_component_key, 'chosen_graph');
    assert.equal(reopened.connections_lists.settings.footer_connections_graph_component_key, 'chosen_footer');
  }
});

test('malformed display groups cannot abort shared initialization or discard named preferences', async () => {
  for (const group of ['invalid', [], { components: false }, { components: { connections_list: [] } }]) {
    const env = create_env();
    env.config.components.connections_list_item_v4 = {};
    const module = await SmartSettings.create(env, { load: async () => ({ connections_lists: group }) });
    await env.connections_lists.init();
    const saved = JSON.parse(JSON.stringify(env.connections_lists.settings));
    assert.equal(saved.components.connections_list.connections_list_item_component_key, 'connections_list_item_v4');
    assert.equal(module.save_timeout, null);
  }
});

test('collection construction does not migrate or prefill display defaults over saved layouts', async () => {
  const env = create_env({
    connections_list_component_key: 'connections_list_v3',
    footer_connections_list_component_key: 'connections_list_v4_2',
  });
  assert.equal(env.connections_lists.settings.show_connections_graph, undefined);
  assert.equal(env.connections_lists.settings.footer_show_connections_graph, undefined);
  assert.deepEqual(env.connections_lists.settings.components.connections_list, {});
  await env.connections_lists.init();
  assert.equal(env.connections_lists.settings.connections_graph_component_key, 'none');
  assert.equal(env.connections_lists.settings.footer_connections_graph_component_key, 'connections_graph_v1');
});

test('collection initialization retains explicit new preferences over legacy choices', async () => {
  const env = create_env({
    connections_list_component_key: 'connections_list_v3',
    footer_connections_list_component_key: 'connections_list_v4_2',
    show_connections_graph: true,
    footer_show_connections_graph: false,
    connections_graph_component_key: 'connections_graph_future',
    components: { connections_list: { connections_list_item_component_key: 'chosen_row' } },
  });
  await env.connections_lists.init();
  assert.equal('show_connections_graph' in env.connections_lists.settings, false);
  assert.equal(env.connections_lists.settings.footer_connections_graph_component_key, 'none');
  assert.equal(env.connections_lists.settings.connections_graph_component_key, 'connections_graph_future');
  assert.equal(env.connections_lists.settings.components.connections_list.connections_list_item_component_key, 'chosen_row');
});

for (const layout_ready of [false, true]) {
  test(`ribbons and commands register during onload when the layout is ${layout_ready ? 'already ready' : 'not yet restored'}`, () => {
    const { plugin, calls } = create_plugin_fixture(create_env());
    let layout_callback;
    plugin._smart_env_config = { actions: {} };
    plugin.env = undefined;
    plugin.SmartEnv.create = (received_plugin, config) => {
      assert.equal(received_plugin, plugin);
      assert.equal(config, plugin.smart_env_config);
      plugin.env = { state: 'init', smart_env_configs: { connections: { main: plugin } } };
      calls.push('env');
    };
    plugin.addSettingTab = () => calls.push('settings');
    plugin.register_item_views = () => calls.push('views');
    plugin.register_ribbon_actions = () => {
      assert.equal(plugin.env.state, 'init');
      calls.push('ribbons');
    };
    plugin.initialize = async () => {
      assert.equal(plugin.env.state, 'init');
      assert.equal(calls.includes('ribbons'), true);
      calls.push('initialize');
    };
    plugin.app = {
      workspace: {
        onLayoutReady(callback) {
          calls.push('layout');
          layout_callback = callback;
          if (layout_ready) callback();
        },
      },
    };

    plugin.onload();

    const startup_calls = ['env', 'settings', 'icons', 'views', 'codeblock', 'commands', 'ribbons', 'layout'];
    assert.deepEqual(calls, layout_ready ? [...startup_calls, 'initialize'] : startup_calls);
    if (!layout_ready) layout_callback();
    assert.deepEqual(calls, [...startup_calls, 'initialize']);
  });
}

for (const state of ['init', 'loading', 'loaded']) {
  test('Connections only chooses a sidebar for a new leaf during ' + state, async () => {
    const env = create_env({ connections_view_location: 'left' });
    const { plugin } = create_plugin_fixture(env);
    env.state = state;
    const listeners = new Map();
    env.events = { on(key, callback) { listeners.set(key, callback); } };
    env.smart_env_configs = { connections: { main: plugin } };
    const calls = [];
    const leaf = { detach() { calls.push('detach'); } };
    let current = leaf;
    const workspace = {
      leftSplit: { collapsed: true, toggle() { calls.push('expand left'); } },
      rightSplit: { collapsed: true, toggle() { calls.push('expand right'); } },
      getLeavesOfType: () => current ? [current] : [],
      getLeftLeaf() { calls.push('left'); return leaf; },
      getRightLeaf() { calls.push('right'); return leaf; },
      onLayoutReady() {},
    };
    plugin.app = { workspace, viewRegistry: { viewByType: {} } };
    plugin.registerView = (type, factory) => { plugin.app.viewRegistry.viewByType[type] = factory; };
    plugin.addSettingTab = () => {};
    plugin._smart_env_config = {};
    plugin.SmartEnv.create = () => {};
    plugin.onload();
    if (state === 'loaded') await plugin.initialize();
    const { ConnectionsItemView } = plugin.item_views;
    ConnectionsItemView.open_leaf = (workspace, target) => calls.push(target === leaf ? 'open' : 'wrong target');

    // A restored editor tab and a user-positioned sidebar both stay in place.
    plugin.open_connections_view();
    leaf.parent = workspace.leftSplit;
    env.settings.connections_lists.connections_view_location = 'right';
    listeners.get('settings:changed')?.({ path: ['connections_lists', 'connections_view_location'] });
    assert.deepEqual(calls, ['open']);
    plugin.open_connections_view();
    assert.deepEqual(calls, ['open', 'open']);

    current = null;
    plugin.open_connections_view();
    assert.deepEqual(calls.splice(2), ['right', 'expand right', 'open']);
    env.settings.connections_lists.connections_view_location = 'left';
    ConnectionsItemView.open(workspace, { active: true });
    assert.deepEqual(calls.splice(2), ['left', 'expand left', 'open']);
    assert.equal(env.state, state);
  });
}

test('a deferred Connections install waits for its own collections and preserves shared notices', () => {
  const { plugin, calls } = create_plugin_fixture(create_env());
  plugin.manifest = { id: 'smart-connections' };
  plugin._smart_env_config = { actions: {} };
  plugin.SmartEnv.create = () => {
    plugin.env = {
      plugin_states: { 'smart-connections': 'deferred' },
      notices: { unload() { assert.fail('shared notices dismissed'); } },
    };
  };
  plugin.addSettingTab = () => assert.fail('deferred settings registration');
  plugin.app = { workspace: { onLayoutReady() { assert.fail('deferred initialization'); } } };
  plugin.onload();
  plugin.onunload();
  assert.deepEqual(calls, []);
});
