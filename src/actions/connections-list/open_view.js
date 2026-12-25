/**
 * Open the Smart Connections view.
 *
 * @this {object}
 * @param {object} [params={}]
 * @returns {Promise<boolean>}
 */
export async function connections_list_open_view(params = {}) {
  const plugin = params.plugin || this?.env?.smart_connections_plugin;
  if (typeof plugin?.open_connections_view !== 'function') return false;

  await plugin.open_connections_view();
  return true;
}

export const ribbon_icons = {
  connections: {
    before_load: true,
    icon_name: 'smart-connections',
    description: 'Smart Connections: Open connections view',

    register_when({ plugin }) {
      return plugin.manifest.id === 'smart-connections';
    },

    params({ plugin }) {
      return { plugin };
    },

    get_scope({ env }) {
      return env.connections_lists;
    },
  },
};

export const commands = {
  'smart-connections-view': {
    before_load: true,
    name: 'Open: Connections view',
    icon: 'smart-connections',

    register_when({ plugin }) {
      return plugin.manifest.id === 'smart-connections';
    },

    params({ plugin }) {
      return { plugin };
    },

    get_scope({ env }) {
      return env.connections_lists;
    },
  },
};