import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const repo_root = process.env.CONNECTIONS_REPO_ROOT
  || fileURLToPath(new URL('../../', import.meta.url));

/** Run the actual module body with explicit Obsidian host boundaries. */
export function load_module(relative_path, names, globals = {}) {
  const source = fs.readFileSync(path.resolve(repo_root, relative_path), 'utf8')
    .replaceAll('\r\n', '\n')
    .replace(/^import[\s\S]*?;\n/gm, '')
    .replace(/^export (?:default )?/gm, '');
  const context = vm.createContext({ console, module: { exports: {} }, ...globals });
  new vm.Script(`${source}\nmodule.exports = { ${names.join(', ')} };`, {
    filename: relative_path,
  }).runInContext(context);
  return context.module.exports;
}

export function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

export async function flush() {
  await new Promise(resolve => setImmediate(resolve));
}

export function create_node() {
  const attrs = {};
  return {
    children: [], selectors: {}, dataset: {}, visible: true, isConnected: true,
    classList: { remove() {}, toggle() {} },
    ownerDocument: { createElement: create_node, addEventListener() {} },
    checkVisibility() { return this.visible; },
    empty() { this.children = []; },
    appendChild(child) { this.children.push(child); return child; },
    querySelector(selector) { return this.selectors[selector]; },
    addEventListener() {},
    setAttribute(key, value) { attrs[key] = value; },
    getAttribute(key) { return attrs[key]; },
  };
}

export function create_fixture({ loaded = true, delayed_open = false } = {}) {
  const listeners = new Map();
  const timers = new Map();
  const renders = [];
  const events = [];
  const load_gate = deferred();
  const open_gate = delayed_open ? deferred() : null;
  let timer_id = 0;
  const schedule = (callback, delay) => {
    timers.set(++timer_id, { callback, delay });
    return timer_id;
  };
  const globals = {
    setTimeout: schedule,
    window: { setTimeout: schedule, clearTimeout: id => timers.delete(id) },
    Platform: { isMobile: false },
    ItemView: class {
      constructor(leaf) {
        this.leaf = leaf;
        this.containerEl = {
          children: [create_node(), create_node()],
          ownerDocument: { addEventListener() {}, removeEventListener() {} },
          onWindowMigrated() { return () => {}; },
        };
        this.disposers = [];
      }
      register(dispose) { this.disposers.push(dispose); }
      onResize() {}
    },
    async wait_for_env_to_load(view) {
      if (view.env.state === 'loaded') return;
      view.container.loading = true;
      await load_gate.promise;
      view.container.loading = false;
    },
  };
  const { SmartItemView } = load_module('../obsidian-smart-env/views/smart_item_view.js', ['SmartItemView'], globals);
  const { ConnectionsItemView } = load_module('src/views/connections_item_view.js', ['ConnectionsItemView'], { ...globals, SmartItemView });
  const { source_view_connections } = load_module('src/actions/source/view_connections.js', ['source_view_connections'], { ConnectionsItemView });
  const env = {
    state: loaded ? 'loaded' : 'init',
    events: {
      on(key, callback) {
        if (!listeners.has(key)) listeners.set(key, new Set());
        listeners.get(key).add(callback);
        return () => listeners.get(key).delete(callback);
      },
      emit(key, event = {}) {
        events.push({ key, event });
        for (const callback of listeners.get(key) || []) callback(event);
      },
    },
    smart_components: {
      async render_component(key, view, params) {
        renders.push(params.connections_item?.key);
        return { target: params.connections_item?.key };
      },
    },
  };
  const items = Object.fromEntries(['A.md', 'B.md', 'C.md'].map(key => [key, { key, env, collection_key: 'smart_sources' }]));
  env.smart_sources = { get: key => items[key] };
  const leaf = {
    parent: { setCollapsed() {}, expand() {} },
    async setViewState() {
      if (open_gate) await open_gate.promise;
      if (!this.view) this.view = new ConnectionsItemView(this, plugin);
      this.initializing = this.view.initialize();
    },
  };
  const workspace = {
    active_path: 'A.md',
    getActiveFile() { return this.active_path ? { path: this.active_path } : null; },
    getLeavesOfType() { return leaf.view ? [leaf] : []; },
    getRightLeaf() { return leaf; },
    async revealLeaf() {},
    registerHoverLinkSource() {},
  };
  const plugin = { env, app: { workspace }, manifest: { id: 'smart-connections' } };
  env.obsidian_app = plugin.app;
  return {
    ConnectionsItemView, source_view_connections, env, plugin, workspace, leaf,
    items, renders, events, timers, listeners, load_gate, open_gate,
    async create_view() {
      leaf.view = new ConnectionsItemView(leaf, plugin);
      leaf.initializing = leaf.view.initialize();
      if (loaded) await leaf.initializing;
      await flush();
      return leaf.view;
    },
    async run_timers(delay) {
      for (const [id, timer] of [...timers]) {
        if (timer.delay !== delay) continue;
        timers.delete(id);
        await timer.callback();
      }
      await flush();
    },
    async finish_load() {
      env.state = 'loaded';
      load_gate.resolve();
      await leaf.initializing;
      await flush();
    },
  };
}

/** The real async v3 post-process with only its DOM and host dependencies supplied. */
export function create_component_fixture() {
  const { post_process } = load_module('src/components/connections-view/v3.js', ['post_process'], {
    get_context_lines: item => [item.key, ''],
  });
  const container = create_node();
  container._has_listeners = true;
  for (const selector of ['.connections-list-container', '.sc-top-bar .sc-context', '[data-action="toggle-pause"]']) {
    container.selectors[selector] = create_node();
  }
  const presenter = {
    empty: node => node.empty(), safe_inner_html() {}, get_icon_html: () => '',
  };
  return { post_process, container, presenter };
}
