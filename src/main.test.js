import test from 'ava';
import { ConnectionsLists } from './collections/connections_lists.js';
import { deep_merge_no_overwrite } from 'smart-environment/utils/deep_merge_no_overwrite.js';
import { create_plugin_fixture } from '../test/fixtures/plugin_initialization.js';

function create_env(saved_settings = {}) {
  const env = {
    config: { components: {} },
    settings: { connections_lists: saved_settings },
    create_env_getter(scope) { scope.env = this; },
  };
  // Match SmartEnv.init_collections: defaults are merged before construction.
  deep_merge_no_overwrite(env.settings, { connections_lists: ConnectionsLists.default_settings });
  new ConnectionsLists(env);
  return env;
}

test('display migration waits for SmartEnv and runs once before initializing the footer', async t => {
  const env = create_env({ connections_list_component_key: 'connections_list_v3' });
  let release_env;
  const ready = new Promise(resolve => { release_env = resolve; });
  const { plugin, calls } = create_plugin_fixture(env, async conditions => {
    t.deepEqual(conditions, { loaded: true });
    await ready;
  });
  const initializing = plugin.initialize();
  t.deepEqual(calls, []);
  t.is(env.connections_lists.settings.connections_list_component_key, 'connections_list_v3');
  release_env();
  await initializing;
  t.deepEqual(calls, ['display_migration', 'hidden_migration', 'view', 'footer']);
  t.is(env.connections_lists.settings.connections_graph_component_key, 'none');
  t.is(env.connections_lists.settings.components.connections_list.connections_list_item_component_key, 'connections_list_item_v3');
  t.false('connections_list_component_key' in env.connections_lists.settings);
});

test('collection construction does not migrate or prefill display defaults over saved layouts', async t => {
  const env = create_env({
    connections_list_component_key: 'connections_list_v3',
    footer_connections_list_component_key: 'connections_list_v4_2',
  });
  t.is(env.connections_lists.settings.show_connections_graph, undefined);
  t.is(env.connections_lists.settings.footer_show_connections_graph, undefined);
  t.deepEqual(env.connections_lists.settings.components.connections_list, {});
  await create_plugin_fixture(env).plugin.initialize();
  t.is(env.connections_lists.settings.connections_graph_component_key, 'none');
  t.is(env.connections_lists.settings.footer_connections_graph_component_key, 'connections_graph_v1');
});

test('plugin initialization retains explicit new preferences over legacy choices', async t => {
  const env = create_env({
    connections_list_component_key: 'connections_list_v3',
    footer_connections_list_component_key: 'connections_list_v4_2',
    show_connections_graph: true,
    footer_show_connections_graph: false,
    connections_graph_component_key: 'connections_graph_future',
    components: { connections_list: { connections_list_item_component_key: 'chosen_row' } },
  });
  await create_plugin_fixture(env).plugin.initialize();
  t.false('show_connections_graph' in env.connections_lists.settings);
  t.is(env.connections_lists.settings.footer_connections_graph_component_key, 'none');
  t.is(env.connections_lists.settings.connections_graph_component_key, 'connections_graph_future');
  t.is(env.connections_lists.settings.components.connections_list.connections_list_item_component_key, 'chosen_row');
});

for (const layout_ready of [false, true]) {
  test(`ribbons and commands register during onload when the layout is ${layout_ready ? 'already ready' : 'not yet restored'}`, (t) => {
    const { plugin, calls } = create_plugin_fixture(create_env());
    let layout_callback;
    plugin._smart_env_config = { actions: {} };
    plugin.env = undefined;
    plugin.SmartEnv.create = (received_plugin, config) => {
      t.is(received_plugin, plugin);
      t.is(config, plugin.smart_env_config);
      plugin.env = { state: 'init', smart_env_configs: { connections: { main: plugin } } };
      calls.push('env');
    };
    plugin.addSettingTab = () => calls.push('settings');
    plugin.register_item_views = () => calls.push('views');
    plugin.register_ribbon_actions = () => {
      t.is(plugin.env.state, 'init');
      calls.push('ribbons');
    };
    plugin.initialize = async () => {
      t.is(plugin.env.state, 'init');
      t.true(calls.includes('ribbons'));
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
    t.deepEqual(calls, layout_ready ? [...startup_calls, 'initialize'] : startup_calls);
    if (!layout_ready) layout_callback();
    t.deepEqual(calls, [...startup_calls, 'initialize']);
  });
}

test('explicit Open reconciles an existing leaf only after loading', t => {
  const env = create_env();
  const { plugin, calls } = create_plugin_fixture(env);
  plugin.open_connections_view = () => calls.push('open');
  plugin.ensure_connections_view_leaf_location = () => calls.push('relocate');
  Object.getPrototypeOf(plugin).wrap_connections_view_open.call(plugin);
  env.state = 'loading';
  plugin.open_connections_view();
  env.state = 'loaded';
  plugin.open_connections_view();
  t.deepEqual(calls, ['view', 'open', 'view', 'relocate', 'open']);
});

test('a deferred Connections install waits for its own collections and preserves shared notices', t => {
  const { plugin, calls } = create_plugin_fixture(create_env());
  plugin.manifest = { id: 'smart-connections' };
  plugin._smart_env_config = { actions: {} };
  plugin.SmartEnv.create = () => {
    plugin.env = {
      plugin_states: { 'smart-connections': 'deferred' },
      notices: { unload() { t.fail('shared notices dismissed'); } },
    };
  };
  plugin.addSettingTab = () => t.fail('deferred settings registration');
  plugin.app = { workspace: { onLayoutReady() { t.fail('deferred initialization'); } } };
  plugin.onload();
  plugin.onunload();
  t.deepEqual(calls, []);
});
