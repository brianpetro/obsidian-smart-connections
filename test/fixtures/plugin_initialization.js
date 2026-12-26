import { load_component } from './presentation_surface.js';
import { migrate_hidden_connections_collection } from '../../migrations/migrate_hidden_connections.js';

/** Real Base plugin initialization with explicit simulated Obsidian capabilities. */
export function create_plugin_fixture(env, wait_for = async () => {}) {
  const calls = [];
  const { SmartItemView } = load_component(new URL(import.meta.resolve('obsidian-smart-env/views/smart_item_view.js')),
    ['SmartItemView'], { ItemView: class {} });
  const { ConnectionsItemView } = load_component(new URL('../../src/views/connections_item_view.js', import.meta.url),
    ['ConnectionsItemView'], { SmartItemView });
  const { SmartConnectionsPlugin } = load_component(new URL('../../src/main.js', import.meta.url), ['SmartConnectionsPlugin'], {
    Obsidian: {},
    SmartPlugin: load_component(new URL(import.meta.resolve('obsidian-smart-env/smart_plugin.js')), ['SmartPlugin'], {
      Plugin: class {}, SmartEnv: { wait_for },
    }).SmartPlugin,
    SmartEnv: { wait_for, create_env_getter: scope => env.create_env_getter(scope) },
    ReleaseNotesView: class {},
    ScEarlySettingsTab: class {},
    ConnectionsFooterView: class {},
    ConnectionsItemView,
    connections_footer_plugin: {},
    add_smart_dice_icon() { calls.push('icons'); },
    register_smart_connections_codeblock() { calls.push('codeblock'); },
    migrate_hidden_connections_collection(...args) {
      calls.push('hidden_migration');
      migrate_hidden_connections_collection(...args);
    },
  });
  const plugin = new SmartConnectionsPlugin();
  Object.assign(plugin, {
    env,
    is_new_user: async () => false,
    register_ribbon_actions() {},
    register_command_actions() { calls.push('commands'); },
    registerEditorExtension() {},
    toggled_footer_connections() { calls.push('footer'); },
    check_for_updates: async () => {},
  });
  return { plugin, calls };
}
