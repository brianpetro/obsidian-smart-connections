import test from 'ava';
import { SmartSettings } from 'smart-settings/smart_settings.js';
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

test('display settings are ready at collection init while hidden migration waits for loaded sources', async t => {
  const env = create_env({ connections_list_component_key: 'connections_list_v3' });
  await env.connections_lists.init();
  let release_env;
  const ready = new Promise(resolve => { release_env = resolve; });
  const { plugin, calls } = create_plugin_fixture(env, async conditions => {
    t.deepEqual(conditions, { loaded: true });
    await ready;
  });
  const initializing = plugin.initialize();
  t.deepEqual(calls, []);
  t.is(env.connections_lists.settings.connections_graph_component_key, 'none');
  t.is(env.connections_lists.settings.components.connections_list.connections_list_item_component_key, 'connections_list_item_v3');
  t.false('connections_list_component_key' in env.connections_lists.settings);
  release_env();
  await initializing;
  t.deepEqual(calls, ['hidden_migration', 'view', 'footer']);
});

test('fresh and legacy display settings initialize silently and keep edits across loading and restart', async t => {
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
    t.is(settings.save_timeout, null);
    t.deepEqual(events, []);
    const display = env.connections_lists.settings;
    t.is(display.connections_graph_component_key, legacy ? 'none' : 'connections_graph_v1');
    t.is(display.components.connections_list.connections_list_item_component_key, 'connections_list_item_v4');
    display.connections_graph_component_key = 'chosen_graph';
    display.footer_connections_graph_component_key = 'chosen_footer';
    clearTimeout(settings.save_timeout);
    await create_plugin_fixture(env).plugin.initialize();
    t.deepEqual(events, ['connections_lists.connections_graph_component_key', 'connections_lists.footer_connections_graph_component_key']);
    await settings.save();
    const reopened = create_env(saved.connections_lists);
    await reopened.connections_lists.init();
    t.is(reopened.connections_lists.settings.connections_graph_component_key, 'chosen_graph');
    t.is(reopened.connections_lists.settings.footer_connections_graph_component_key, 'chosen_footer');
  }
});

test('malformed display groups cannot abort shared initialization or discard named preferences', async t => {
  for (const group of ['invalid', [], { components: false }, { components: { connections_list: [] } }]) {
    const env = create_env();
    env.config.components.connections_list_item_v4 = {};
    const module = await SmartSettings.create(env, { load: async () => ({ connections_lists: group }) });
    await env.connections_lists.init();
    const saved = JSON.parse(JSON.stringify(env.connections_lists.settings));
    t.is(saved.components.connections_list.connections_list_item_component_key, 'connections_list_item_v4');
    t.is(module.save_timeout, null);
  }
});

test('collection construction does not migrate or prefill display defaults over saved layouts', async t => {
  const env = create_env({
    connections_list_component_key: 'connections_list_v3',
    footer_connections_list_component_key: 'connections_list_v4_2',
  });
  t.is(env.connections_lists.settings.show_connections_graph, undefined);
  t.is(env.connections_lists.settings.footer_show_connections_graph, undefined);
  t.deepEqual(env.connections_lists.settings.components.connections_list, {});
  await env.connections_lists.init();
  t.is(env.connections_lists.settings.connections_graph_component_key, 'none');
  t.is(env.connections_lists.settings.footer_connections_graph_component_key, 'connections_graph_v1');
});

test('collection initialization retains explicit new preferences over legacy choices', async t => {
  const env = create_env({
    connections_list_component_key: 'connections_list_v3',
    footer_connections_list_component_key: 'connections_list_v4_2',
    show_connections_graph: true,
    footer_show_connections_graph: false,
    connections_graph_component_key: 'connections_graph_future',
    components: { connections_list: { connections_list_item_component_key: 'chosen_row' } },
  });
  await env.connections_lists.init();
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

test('explicit Open honors a sidebar change after settings init without loading', async t => {
  const env = create_env();
  env.state = 'init';
  const { plugin } = create_plugin_fixture(env);
  const workspace = { leftSplit: {}, rightSplit: {} };
  const leaf = { parent: workspace.rightSplit, detach() { workspace.leaf = null; } };
  workspace.leaf = leaf;
  plugin.app = { workspace };
  delete plugin.apply_connections_view_location;
  plugin.open_connections_view = () => workspace.leaf;
  Object.getPrototypeOf(plugin).wrap_connections_view_open.call(plugin);
  await env.connections_lists.init();
  t.is(plugin.open_connections_view(), leaf);
  env.connections_lists.settings.connections_view_location = 'left';
  t.is(workspace.leaf, leaf);
  t.is(plugin.open_connections_view(), null);
  t.is(env.state, 'init');
});

test('explicit Open leaves a loading leaf alone until loading completes', t => {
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
