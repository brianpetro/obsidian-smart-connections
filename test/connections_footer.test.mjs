import test from 'node:test';
import assert from 'node:assert/strict';
import { deferred, flush, load_module } from './helpers/connections_view_fixture.mjs';

test('the footer leaves the embedded backlinks grid row to Obsidian (#1389)', async () => {
  const { build_html } = load_module('src/components/connections_footer_view.js', ['build_html']);
  const html = await build_html.call({ get_icon_html: () => '' });
  const root_classes = html.match(/class="([^"]+)"/)[1].split(/\s+/);
  assert.ok(!root_classes.includes('embedded-backlinks'));
  assert.ok(root_classes.includes('sc-connections-footer'));
});

test('checking the footer command is passive and execution shares the ribbon setting', async () => {
  const { commands, ribbon_icons, connections_list_toggle_footer_connections: action } = await import('../src/actions/connections-list/toggle_footer_connections.js');
  const action_entry = load_module('../jsbrains/smart-environment/utils/action_entry.js', [
    'is_action_scope_compatible', 'resolve_action_scope', 'run_action_entry',
  ]);
  const native = load_module('../obsidian-smart-env/src/utils/native_placement.js', ['register_native_placements'], action_entry);
  const { register_command_actions } = load_module('../obsidian-smart-env/src/utils/command_actions.js', ['register_command_actions'], native);
  const { register_ribbon_actions } = load_module('../obsidian-smart-env/src/utils/ribbon_actions.js', ['register_ribbon_actions'], native);
  const env = {
    state: 'init', settings: {},
    config: { actions: { connections_list_toggle_footer_connections: { action, commands, ribbon_icons } } },
    async init() { this.connections_lists = { env, settings: { footer_connections: false } }; },
  };
  let loads = 0;
  const plugin = {
    env, app: { workspace: { layoutReady: true } }, manifest: { id: 'smart-connections' },
    is_registered: true, register_actions_onload: true,
    async ensure_loaded() { loads++; },
    addCommand(command) { this.command = command; },
    addRibbonIcon(icon, description, callback) { this.ribbon_icon = icon; this.ribbon = callback; },
  };
  register_command_actions(plugin);
  register_ribbon_actions(plugin);
  assert.equal(plugin.command.id, 'toggle-footer-connections');
  assert.equal(plugin.command.icon, 'smart-footer-connections');
  assert.equal(plugin.command.icon, plugin.ribbon_icon);
  assert.equal(plugin.command.callback, undefined);
  assert.equal(plugin.command.checkCallback(true), true);
  assert.equal(loads, 0);
  assert.equal(env.connections_lists, undefined);
  assert.equal(plugin.command.checkCallback(false), true);
  await flush();
  assert.equal(loads, 0);
  assert.equal(env.connections_lists.settings.footer_connections, true);
  plugin.ribbon();
  assert.equal(env.connections_lists.settings.footer_connections, false);
  assert.deepEqual(env.settings, {});
  env.state = 'loaded';
  assert.equal(plugin.command.checkCallback(true), true);
  assert.equal(env.connections_lists.settings.footer_connections, false);
  assert.equal(plugin.command.checkCallback(false), true);
  assert.equal(env.connections_lists.settings.footer_connections, true);
  assert.equal(plugin.command.checkCallback(false), true);
  assert.equal(env.connections_lists.settings.footer_connections, false);
  assert.equal(loads, 0);
});

test('a stale editor cannot hide or replace a prompt moved to another editor', () => {
  const { connections_footer_plugin: Footer } = load_module('src/views/connections_footer_deco.js', ['connections_footer_plugin'], {
    ViewPlugin: { fromClass: cls => cls },
    StateEffect: { define: () => ({}) },
  });
  let owns_prompt = true;
  const prompt = {
    isConnected: true,
    remove() { assert.fail('removed a moved prompt'); },
    classList: { toggle() { assert.ok(owns_prompt); } },
  };
  const footer = new Footer({ dom: { contains: el => owns_prompt && el === prompt } });
  const dispatch = value => footer.update({ transactions: [{ effects: [{ is: () => true, value }] }] });
  dispatch(prompt);
  owns_prompt = false;
  dispatch(null);
  dispatch({ isConnected: true });
});

test('mobile footer refresh waits for the editor to return and skips unloaded views', () => {
  const frames = [];
  const timers = new Set();
  const events = new Map();
  const { ConnectionsFooterView } = load_module('src/views/connections_footer_view.js', ['ConnectionsFooterView'], {
    Platform: { isMobile: true },
    window: {
      requestAnimationFrame: fn => frames.push(fn),
      setTimeout(fn) { timers.add(fn); return fn; },
      clearTimeout(fn) { timers.delete(fn); },
    },
  });
  const env = {
    state: 'loaded',
    events: { on(key, fn) { events.set(key, fn); return () => events.delete(key); } },
  };
  let editor = null;
  const view = new ConnectionsFooterView({ env, get_editor_view: () => editor });
  const rendered = [];
  view.render_view = () => rendered.push(view.plugin.get_editor_view());
  events.get('settings:changed')({
    path: ['connections_lists', 'connections_view_location'], path_string: 'connections_lists.connections_view_location',
  });
  assert.deepEqual(rendered, []);
  assert.equal(frames.length, 0);
  const refresh = () => events.get('settings:changed')({
    path: ['connections_lists', 'footer_connections'], path_string: 'connections_lists.footer_connections',
  });
  refresh();
  assert.deepEqual(rendered, []);
  editor = {};
  frames.shift()();
  assert.deepEqual(rendered, [editor]);
  refresh();
  events.get('sources:opened')();
  assert.equal(timers.size, 1);
  view.unload();
  assert.equal(timers.size, 0);
  frames.shift()();
  assert.equal(rendered.length, 1);
});

test('the last line shows one passive load button and no results until readiness', async () => {
  const gate = deferred();
  const disposers = [];
  const events = new Map();
  const on = (key, fn) => { events.set(key, fn); return () => events.delete(key); };
  const env = {
    state: 'init', events: { on }, connections_lists: { settings: { footer_connections: true } },
    smart_sources: { get() { assert.fail('read the index before loading'); } },
  };
  let button;
  const prompt = { empty() {}, createEl(tag, opts) { return button = { tag, ...opts }; } };
  const shell = { querySelector: () => ({ appendChild() {} }), remove() { this.removed = true; } };
  const editor = {
    dom: { contains: () => false, addEventListener: on, removeEventListener: key => events.delete(key) },
    state: { doc: { lines: 2, line: () => ({ from: 10, to: 12 }) } }, visibleRanges: [{ from: 0, to: 4 }],
    dispatch({ effects }) { this.footer = effects[0]; },
  };
  const { wait_for_env_to_load } = load_module('../obsidian-smart-env/utils/wait_for_env_to_load.js', ['wait_for_env_to_load'], { AbortController });
  const { ConnectionsFooterView } = load_module('src/views/connections_footer_view.js', ['ConnectionsFooterView'], {
    window: { requestAnimationFrame: setImmediate, addEventListener: on, removeEventListener: key => events.delete(key) },
    createDiv: () => prompt,
    MarkdownRenderChild: class {
      constructor(el) { this.containerEl = el; }
      register(fn) { disposers.push(fn); }
      registerEvent(off) { this.register(off); }
    },
    wait_for_env_to_load, render_connections_footer_view_component: async () => shell,
    set_connections_footer_dom_effect: { of: value => value },
  });
  let loads = 0;
  const view = new ConnectionsFooterView({
    env, app: { workspace: { on } }, get_editor_view: () => editor,
    SmartEnv: { wait_for: () => gate.promise, create_env_getter(child) { child.env = env; } },
    addChild() {}, removeChild() { disposers.forEach(fn => fn()); },
    async ensure_loaded() { loads++; },
  });
  const waiting = view.wait_for_env();
  await flush();
  assert.equal(button, undefined);
  editor.visibleRanges = [{ from: 8, to: 12 }];
  events.get('scroll')();
  await flush();
  assert.equal(editor.footer, shell);
  assert.equal(button.text, 'Load Smart Environment');
  assert.equal(loads, 0);
  button.onclick();
  assert.equal(loads, 1);
  env.state = 'loaded';
  gate.resolve();
  await waiting;
  assert.equal(shell.removed, true);
  assert.equal(events.size, 0);
});
