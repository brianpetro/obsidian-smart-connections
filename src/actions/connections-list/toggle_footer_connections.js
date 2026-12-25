/**
 * Toggle footer Connections for the current environment.
 *
 * @this {import('../../collections/connections_lists.js').ConnectionsLists|object}
 * @param {object} [params={}]
 * @returns {boolean|Promise<boolean>}
 */
export function connections_list_toggle_footer_connections(params = {}) {
  // Before loading, native controls run on SmartEnv instead of ConnectionsLists.
  if (params.plugin && this === params.plugin.env) return toggle_after_init(params.plugin);
  return toggle_footer(this?.settings);
}

async function toggle_after_init(plugin) {
  const { workspace } = plugin.app;
  if (workspace.layoutReady === false) {
    await new Promise(resolve => workspace.onLayoutReady(resolve));
  }
  if (!plugin.is_registered) return false;
  const env = plugin.env;
  if (!env.connections_lists) {
    if (env.init) await env.init();
    else await plugin.ensure_loaded(); // Older hosts have no settings-only initialization.
  }
  if (!plugin.is_registered || plugin.env !== env) return false;
  return toggle_footer(env.connections_lists?.settings);
}

function toggle_footer(settings) {
  if (!settings) return false;

  settings.footer_connections = !settings.footer_connections;
  return true;
}

const footer_icon = 'smart-footer-connections';

const placement = {
  before_load: true,
  register_when({ plugin }) {
    return plugin.manifest.id === 'smart-connections';
  },
  params({ plugin }) {
    return { plugin };
  },
  get_scope({ env }) {
    return env.connections_lists;
  },
};

export const commands = {
  'toggle-footer-connections': {
    ...placement,
    name: 'Toggle: Footer connections',
    icon: footer_icon,
  },
};

export const ribbon_icons = {
  footer_connections: {
    ...placement,
    icon_name: footer_icon,
    description: 'Toggle Footer Connections',
  },
};
