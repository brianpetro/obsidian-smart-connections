import { filter_hidden_results } from '../../utils/filter_hidden_results.js';
import styles from './v3.css';
import { Menu, Notice } from 'obsidian';
import { run_action_entry } from 'smart-environment';
import { get_context_lines } from '../../utils/context_lines.js';
import { resolve_dropped_connections_targets } from '../../utils/resolve_dropped_connections_targets.js';

const CONNECTIONS_TARGET_HISTORY_LIMIT = 10;

/**
 * Build the main HTML structure for 'Smart Connections Pro' view.
 * @param {object} view
 * @param {object} opts
 * @returns {Promise<string>}
 */
export async function build_html(view, opts = {}) {
  const is_paused = Boolean(view.paused);
  const pause_title = is_paused ? 'Resume auto-refresh' : 'Pause auto-refresh';
  const top_bar_buttons = [
    {
      title: pause_title,
      icon: is_paused ? 'play-circle' : 'pause-circle',
      attrs: `data-action="toggle-pause" aria-pressed="${is_paused}"`
    },
    {
      title: 'More actions',
      icon: 'menu',
      attrs: 'data-action="open-menu"'
    }
  ].map((btn) => `
    <button
      aria-label="${btn.title}"
      ${btn.attrs ?? ''}
    >
      ${this.get_icon_html(btn.icon)}
    </button>
  `).join('');

  const empty_state_class = opts.connections_item ? '' : ' sc-connections-view-empty';
  const html = `<div class="sc-connections-view-wrapper${empty_state_class}"><div class="connections-view connections-item-view sc-connections-view connections-view-early">
    <div class="sc-top-bar connections-top-bar">
      <div class="connections-actions">
        ${top_bar_buttons}
      </div>
      <p
        class="sc-context"
        data-key=""
        data-action="open-target-menu"
        role="button"
        tabindex="0"
        aria-label="Change connections target"
      >
        Loading...
      </p>
    </div>
    <div class="connections-list-container"></div>
    <div class="connections-bottom-bar"></div>
  </div></div>`;

  return html;
}

/**
 * Render the 'Smart Connections Pro' fragment, including optional ranking.
 * @param {object} view
 * @param {object} opts
 * @returns {Promise<DocumentFragment>}
 */
export async function render(view, opts = {}) {
  const html = await build_html.call(this, view, opts);
  const frag = this.create_doc_fragment(html);
  this.apply_style_sheet(styles);
  const container = frag.querySelector('.sc-connections-view');
  post_process.call(this, view, container, opts);
  return frag;
}

/**
 * Post-process DOM fragment for advanced overlays or shared behavior.
 * @param {object} view
 * @param {DocumentFragment|HTMLElement} container
 * @param {object} opts
 * @returns {Promise<DocumentFragment|HTMLElement>}
 */
export async function post_process(view, container, opts = {}) {
  if (opts.render_id !== undefined && opts.render_id !== view.render_id) return container;
  const list_container = container.querySelector('.connections-list-container');
  const sc_top_bar_context = container.querySelector('.sc-top-bar .sc-context');
  const env = view.env;
  let connections_item = opts.connections_item;
  let connections_list = connections_item
    ? connections_item.connections || env.connections_lists.new_item(connections_item)
    : null
  ;
  container.classList.remove('is-drag-over');
  const connections_settings = opts.connections_settings
    ?? connections_list?.settings
  ;

  record_connections_target_history(view, connections_item);
  const menu_state = container._connections_menu_state = {
    view,
    container,
    connections_list,
    connections_settings,
    visible_results: [],
  };

  // Keep one listener set per container, including when no target is selected.
  // post_process refreshes the state above without accumulating listeners.
  if (!container._has_listeners) {
    container._has_listeners = true;

    const pause_button = container.querySelector('[data-action="toggle-pause"]');
    const on_toggle_pause = async () => {
      const state = container._connections_menu_state;
      const action = env.config?.actions?.connections_list_toggle_paused?.action;
      if (typeof action === 'function') {
        await action.call(state.view, {
          event_source: 'connections_view.toggle_pause',
        });
      }
    };
    pause_button?.addEventListener('click', on_toggle_pause);

    const menu_button = container.querySelector('[data-action="open-menu"]');
    const on_open_menu = (event) => {
      const menu = new Menu(view.plugin.app);
      const state = container._connections_menu_state;

      env.build_menu?.(
        'connections:item_view_list_menu',
        menu,
        state.view,
      );
      if (menu.items?.length) menu.addSeparator();

      if (state.connections_list) {
        env.build_menu?.(
          'connections:list_menu',
          menu,
          state.connections_list,
          {
            container: state.container,
            connections_settings: state.connections_settings,
            visible_results: filter_hidden_results(state.visible_results, state.connections_list.item),
            render_connections: state.view.render_view.bind(state.view),
          },
        );
      }
      menu.showAtMouseEvent(event);
    };
    menu_button?.addEventListener('click', on_open_menu);

    const open_target_menu = (event) => {
      event.preventDefault();
      event.stopPropagation();

      const state = container._connections_menu_state;
      const menu = new Menu(view.plugin.app);
      env.build_menu?.('connections:target_menu', menu, state.view);
      if (!(menu.items?.length > 0)) return;

      show_menu(menu, event, sc_top_bar_context);
    };

    sc_top_bar_context?.addEventListener('click', open_target_menu);
    const on_target_keydown = (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      open_target_menu(event);
    };
    sc_top_bar_context?.addEventListener('keydown', on_target_keydown);

    const set_target_drag_over = (active) => {
      container.classList.toggle('is-drag-over', Boolean(active));
    };
    const clear_target_drag_over = () => set_target_drag_over(false);
    const on_target_dragenter = (event) => {
      event.preventDefault();
      set_target_drag_over(true);
    };
    const on_target_dragover = (event) => {
      event.preventDefault();
      set_target_drag_over(true);
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const on_target_dragleave = (event) => {
      if (event.relatedTarget && container.contains(event.relatedTarget)) return;
      set_target_drag_over(false);
    };
    const on_target_drop = async (event) => {
      event.preventDefault();
      event.stopPropagation();
      set_target_drag_over(false);
      view.plugin.app.dragManager.onDragEnd();

      const targets = resolve_dropped_connections_targets(env, event.dataTransfer);
      if (!targets.length) {
        new Notice('Drop one indexed note or block into Connections.');
        return;
      }
      if (targets.length > 1) {
        new Notice('Drop one Connections target at a time.');
        return;
      }

      const state = container._connections_menu_state;
      await run_action_entry(state.view, 'connections_list_select_target', {
        target_item: targets[0],
        event_source: 'connections_view.drop_target',
      });
    };

    container.addEventListener('dragenter', on_target_dragenter);
    container.addEventListener('dragover', on_target_dragover);
    container.addEventListener('dragleave', on_target_dragleave);
    container.addEventListener('drop', on_target_drop);
    const owner_document = container.ownerDocument;
    owner_document.addEventListener('dragend', clear_target_drag_over);
    owner_document.defaultView?.addEventListener('blur', clear_target_drag_over);

    this.attach_disposer(container, () => {
      pause_button?.removeEventListener('click', on_toggle_pause);
      menu_button?.removeEventListener('click', on_open_menu);
      sc_top_bar_context?.removeEventListener('click', open_target_menu);
      sc_top_bar_context?.removeEventListener('keydown', on_target_keydown);
      container.removeEventListener('dragenter', on_target_dragenter);
      container.removeEventListener('dragover', on_target_dragover);
      container.removeEventListener('dragleave', on_target_dragleave);
      container.removeEventListener('drop', on_target_drop);
      owner_document.removeEventListener('dragend', clear_target_drag_over);
      owner_document.defaultView?.removeEventListener('blur', clear_target_drag_over);
      clear_target_drag_over();
      container._has_listeners = false;
      container._connections_menu_state = null;
    });
  }

  if (!connections_item) {
    list_container.textContent = 'No source item detected for current active view.';
    sc_top_bar_context.textContent = 'No target selected';
    sc_top_bar_context.dataset.key = '';
    return container;
  }

  const list = await env.smart_components.render_component('connections_results', connections_list, {
    ...opts,
    container,
    on_visible_results(results) {
      if (container._connections_menu_state === menu_state) menu_state.visible_results = results;
    },
    render_connections: view.render_view.bind(view),
  });
  if (container._connections_menu_state !== menu_state) return container;
  if (opts.render_id !== undefined && opts.render_id !== view.render_id) return container;
  this.empty(list_container);
  list_container.appendChild(list);

  const entity = connections_list?.item || connections_item;
  const [top_line, bottom_line] = get_context_lines(entity);
  this.empty(sc_top_bar_context);
  const doc = sc_top_bar_context.ownerDocument;
  const context_spans = [
    { text: top_line, class_name: 'sc-context-line sc-context-line--parent' },
    { text: bottom_line, class_name: 'sc-context-line sc-context-line--focus' }
  ];
  context_spans.forEach((line) => {
    const span = doc.createElement('span');
    span.className = line.class_name;
    span.textContent = line.text || '\u00a0';
    sc_top_bar_context.appendChild(span);
  });
  sc_top_bar_context.dataset.key = entity?.key || connections_item.key;
  sc_top_bar_context.title = 'Change connections target';

  // Keep pause button in sync with view.paused
  const pause_btn = container.querySelector('[data-action="toggle-pause"]');
  if (pause_btn) {
    const update_pause_button = (paused) => {
      const next_title = paused ? 'Resume auto-refresh' : 'Pause auto-refresh';
      pause_btn.title = next_title;
      pause_btn.setAttribute('aria-label', `${next_title}`);
      pause_btn.setAttribute('aria-pressed', String(paused));
      this.safe_inner_html(
        pause_btn,
        this.get_icon_html(paused ? 'play-circle' : 'pause-circle')
      );
    };
    update_pause_button(Boolean(view.paused));
    view.register_pause_controls({ update: update_pause_button });
  }

  return container;
}

function record_connections_target_history(view, target_item) {
  const source_key = String(target_item?.key || '').split('#')[0];
  if (!view || !source_key) return;

  const history = Array.isArray(view.connections_target_history)
    ? view.connections_target_history
    : []
  ;
  view.connections_target_history = [
    source_key,
    ...history.filter((key) => key !== source_key),
  ].slice(0, CONNECTIONS_TARGET_HISTORY_LIMIT);
}

function show_menu(menu, event, anchor_el) {
  if (typeof MouseEvent !== 'undefined' && event instanceof MouseEvent) {
    menu.showAtMouseEvent(event);
    return;
  }

  const rect = anchor_el.getBoundingClientRect();
  if (typeof menu.showAtPosition === 'function') {
    menu.showAtPosition({ x: rect.left, y: rect.bottom });
    return;
  }

  menu.showAtMouseEvent(new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: rect.left,
    clientY: rect.bottom,
  }));
}

