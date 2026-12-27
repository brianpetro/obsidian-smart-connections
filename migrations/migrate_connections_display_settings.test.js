import test from 'node:test';
import assert from 'node:assert/strict';
import { migrate_connections_display_settings } from './migrate_connections_display_settings.js';

for (const [legacy_key, show_graph, item_key] of [
  ['connections_list_v3', false, 'connections_list_item_v3'],
  ['connections_list_v4', true, 'connections_list_item_v3'],
  ['connections_list_v4_2', true, 'connections_list_item_v4'],
]) {
  test(`migrate ${legacy_key} into independent graph settings and its original result style`, () => {
    const settings = {
      connections_list_component_key: legacy_key,
      footer_connections_list_component_key: legacy_key,
    };
    migrate_connections_display_settings(settings, 'connections_list_item_v4');
    assert.equal('show_connections_graph' in settings, false);
    assert.equal('footer_show_connections_graph' in settings, false);
    assert.equal(settings.connections_graph_component_key, show_graph ? 'connections_graph_v1' : 'none');
    assert.equal(settings.footer_connections_graph_component_key, show_graph ? 'connections_graph_v1' : 'none');
    assert.equal(settings.components.connections_list.connections_list_item_component_key, item_key);
    assert.equal('connections_list_component_key' in settings, false);
    assert.equal('footer_connections_list_component_key' in settings, false);
    const migrated = structuredClone(settings);
    migrate_connections_display_settings(settings, 'connections_list_item_v4');
    assert.deepEqual(settings, migrated);
  });
}

for (const legacy_key of ['connections_list_v3', 'connections_list_v4']) {
  test(`${legacy_key} retains Classic instead of an unused v4.2 result preference`, () => {
    const settings = {
      connections_list_component_key: legacy_key,
      connections_list_item_component_key: 'top_level_row',
      components: { connections_list_v4_2: { connections_list_item_component_key: 'unused_row' } },
    };
    migrate_connections_display_settings(settings, 'connections_list_item_v4');
    assert.equal(settings.components.connections_list.connections_list_item_component_key, 'connections_list_item_v3');
  });
}

for (const main_key of ['connections_list_v3', 'connections_list_v4', 'connections_list_v4_2']) {
  for (const footer_key of ['connections_list_v3', 'connections_list_v4', 'connections_list_v4_2']) {
    test(`main ${main_key} determines result style independently of footer ${footer_key}`, () => {
      const settings = {
        connections_list_component_key: main_key,
        footer_connections_list_component_key: footer_key,
      };
      migrate_connections_display_settings(settings);
      assert.equal(settings.connections_graph_component_key, main_key === 'connections_list_v3' ? 'none' : 'connections_graph_v1');
      assert.equal(settings.footer_connections_graph_component_key, footer_key === 'connections_list_v3' ? 'none' : 'connections_graph_v1');
      assert.equal(settings.components.connections_list.connections_list_item_component_key,
        main_key === 'connections_list_v4_2' ? 'connections_list_item_v4' : 'connections_list_item_v3');
    });
  }
}

test('new graph preferences take precedence over legacy layouts and removed graph keys migrate', () => {
  const settings = {
    connections_list_component_key: 'connections_list_v4',
    footer_connections_list_component_key: 'connections_list_v3',
    show_connections_graph: false,
    footer_show_connections_graph: true,
    connections_graph_component_key: 'custom_graph',
    footer_connections_graph_component_key: 'connections_graph_v2',
  };
  migrate_connections_display_settings(settings);
  assert.equal('show_connections_graph' in settings, false);
  assert.equal('footer_show_connections_graph' in settings, false);
  assert.equal(settings.connections_graph_component_key, 'none');
  assert.equal(settings.footer_connections_graph_component_key, 'connections_graph_v1');
  assert.equal(settings.components.connections_list.connections_list_item_component_key, 'connections_list_item_v3');
});

test('fresh settings receive graph defaults and only Pro supplies a result default', () => {
  for (const default_item_key of [undefined, 'connections_list_item_v4']) {
    const settings = { results_limit: 5 };
    migrate_connections_display_settings(settings, default_item_key);
    assert.equal('show_connections_graph' in settings, false);
    assert.equal(settings.footer_connections_graph_component_key, 'none');
    assert.equal(settings.connections_graph_component_key, 'connections_graph_v1');
    assert.equal('footer_show_connections_graph' in settings, false);
    assert.equal(settings.components?.connections_list?.connections_list_item_component_key, default_item_key);
    assert.equal(settings.results_limit, 5);
  }
});

test('migrate legacy result style into the canonical list settings', () => {
  const settings = { connections_list_item_component_key: 'connections_list_item_v3' };
  migrate_connections_display_settings(settings, 'connections_list_item_v4');
  assert.equal(settings.components.connections_list.connections_list_item_component_key, 'connections_list_item_v3');
  assert.equal('connections_list_item_component_key' in settings, false);
});

test('v4.2 scoped result style wins over its top-level style and Previews default', () => {
  for (const scoped_key of [undefined, 'scoped_row']) {
    const settings = {
      connections_list_component_key: 'connections_list_v4_2',
      connections_list_item_component_key: 'top_level_row',
      components: { connections_list_v4_2: { connections_list_item_component_key: scoped_key } },
    };
    migrate_connections_display_settings(settings);
    assert.equal(settings.components.connections_list.connections_list_item_component_key, scoped_key ?? 'top_level_row');
  }
});

test('canonical result style wins over every legacy layout and result preference', () => {
  for (const legacy_key of ['connections_list_v3', 'connections_list_v4', 'connections_list_v4_2']) {
    const settings = {
      connections_list_component_key: legacy_key,
      connections_list_item_component_key: 'top_level_row',
      components: {
        connections_list_v4_2: { connections_list_item_component_key: 'scoped_row' },
        connections_list: { connections_list_item_component_key: 'chosen_row', other_setting: true },
      },
    };
    migrate_connections_display_settings(settings, 'connections_list_item_v4');
    assert.deepEqual(settings.components.connections_list, { connections_list_item_component_key: 'chosen_row', other_setting: true });
  }
});

test('retired list settings are consumed once without replacing unrelated settings objects', () => {
  const row_settings = { render_markdown: false, show_full_path: true };
  const other_settings = { enabled: true };
  const settings = {
    components: {
      connections_list_v3: {},
      connections_list_v4: {},
      connections_list_v4_2: { connections_list_item_component_key: 'connections_list_item_v3' },
      connections_list_item_v3: row_settings,
      other_component: other_settings,
    },
  };
  const components = settings.components;
  migrate_connections_display_settings(settings);
  assert.deepEqual(Object.keys(settings.components).sort(), ['connections_list', 'connections_list_item_v3', 'other_component']);
  assert.equal(settings.components, components);
  assert.equal(settings.components.connections_list.connections_list_item_component_key, 'connections_list_item_v3');
  assert.equal(settings.components.connections_list_item_v3, row_settings);
  assert.equal(settings.components.other_component, other_settings);
  const list_settings = components.connections_list;
  migrate_connections_display_settings(settings);
  assert.equal(settings.components, components);
  assert.equal(settings.components.connections_list, list_settings);
});

test('v2 graph selections normalize without changing explicit visibility', () => {
  const settings = {
    show_connections_graph: false,
    footer_show_connections_graph: true,
    connections_graph_component_key: 'connections_graph_v2',
    footer_connections_graph_component_key: 'connections_graph_v2',
  };
  migrate_connections_display_settings(settings);
  assert.deepEqual(settings, {
    connections_graph_component_key: 'none',
    footer_connections_graph_component_key: 'connections_graph_v1',
  });
});

test('a footer-only legacy selection does not set the shared result style', () => {
  const settings = { footer_connections_list_component_key: 'connections_list_v3' };
  migrate_connections_display_settings(settings, 'connections_list_item_v4');
  assert.equal(settings.footer_connections_graph_component_key, 'none');
  assert.equal(settings.components.connections_list.connections_list_item_component_key, 'connections_list_item_v4');
});

for (const footer of [false, true]) {
  test(`saved visibility migrates once into the ${footer ? 'footer' : 'sidebar'} component key`, () => {
    const graph_key = footer ? 'footer_connections_graph_component_key' : 'connections_graph_component_key';
    const show_key = footer ? 'footer_show_connections_graph' : 'show_connections_graph';
    for (const enabled of [false, true]) {
      const settings = { [graph_key]: 'connections_graph_future', [show_key]: enabled };
      migrate_connections_display_settings(settings);
      assert.equal(settings[graph_key], enabled ? 'connections_graph_future' : 'none');
      assert.equal(show_key in settings, false);
      const saved = structuredClone(settings);
      migrate_connections_display_settings(settings);
      assert.deepEqual(settings, saved);
    }
  });
}

test('canonical None and graph selections survive defaults, stale legacy layouts, and reloads', () => {
  for (const graph_key of ['none', 'connections_graph_future']) {
    const settings = {
      connections_graph_component_key: graph_key,
      footer_connections_graph_component_key: graph_key,
      connections_list_component_key: 'connections_list_v3',
      footer_connections_list_component_key: 'connections_list_v4',
    };
    migrate_connections_display_settings(settings);
    assert.equal(settings.connections_graph_component_key, graph_key);
    assert.equal(settings.footer_connections_graph_component_key, graph_key);
    const saved = structuredClone(settings);
    migrate_connections_display_settings(settings);
    assert.deepEqual(settings, saved);
  }
});

test('explicit None is not overwritten by an old enabled toggle', () => {
  const settings = { connections_graph_component_key: 'none', show_connections_graph: true };
  migrate_connections_display_settings(settings);
  assert.equal(settings.connections_graph_component_key, 'none');
  assert.equal('show_connections_graph' in settings, false);
});
