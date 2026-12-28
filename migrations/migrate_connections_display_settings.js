/**
 * Replace legacy layouts and graph visibility toggles with graph and result settings.
 * Run during collection initialization, before the first settings edit.
 * Apply display defaults here because earlier collection defaults would mask
 * saved legacy choices.
 * @param {Record<string, unknown> & {components?: Record<string, Record<string, unknown>>}} settings - Persisted connections_lists settings.
 * @param {string} [default_item_key] - Default result style supplied by Pro.
 */
export function migrate_connections_display_settings(settings, default_item_key) {
  const legacy_list_key = settings.connections_list_component_key;
  let legacy_item_key = settings.components?.connections_list_v4_2?.connections_list_item_component_key
    ?? settings.connections_list_item_component_key;
  // The main layout determines result style; footers now share that preference.
  if (legacy_list_key === 'connections_list_v3' || legacy_list_key === 'connections_list_v4') {
    legacy_item_key = 'connections_list_item_v3';
  } else if (legacy_list_key === 'connections_list_v4_2') {
    legacy_item_key ??= 'connections_list_item_v4';
  }

  /** @satisfies {Array<[string, string, string, boolean]>} */
  const display_settings = [
    ['connections_list_component_key', 'show_connections_graph', 'connections_graph_component_key', true],
    ['footer_connections_list_component_key', 'footer_show_connections_graph', 'footer_connections_graph_component_key', false],
  ];
  for (const [list_key, show_key, graph_key, default_show_graph] of display_settings) {
    const legacy_key = settings[list_key];
    const show_graph = settings[show_key] ?? (legacy_key ? legacy_key !== 'connections_list_v3' : default_show_graph);
    // A saved visibility toggle wins when migrating the former two-setting model.
    if (settings[show_key] === false) settings[graph_key] = 'none';
    settings[graph_key] ??= show_graph ? 'connections_graph_v1' : 'none';
    if (settings[graph_key] === 'connections_graph_v2') settings[graph_key] = 'connections_graph_v1';
    delete settings[list_key];
    delete settings[show_key];
  }

  const item_key = legacy_item_key ?? default_item_key;
  if (item_key) {
    // Malformed display containers must not abort shared initialization.
    /** @returns {value is Record<string, unknown>} */
    const is_group = value => value && typeof value === 'object' && !Array.isArray(value);
    if (!is_group(settings.components)) settings.components = {};
    if (!is_group(settings.components.connections_list)) settings.components.connections_list = {};
    settings.components.connections_list.connections_list_item_component_key ??= item_key;
  }
  delete settings.connections_list_item_component_key;

  // Retired list components have no remaining settings consumers.
  for (const component_key of ['connections_list_v3', 'connections_list_v4', 'connections_list_v4_2']) {
    delete settings.components?.[component_key];
  }
}
