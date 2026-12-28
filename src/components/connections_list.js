import { build_connections_query_params } from '../utils/build_connections_query_params.js';
import { get_visible_connections_results } from '../utils/get_visible_connections_results.js';
import { get_connections_empty_state_markdown } from '../utils/get_connections_empty_state_markdown.js';
// Base list-only renderer used by the canonical Connections list.
/**
 * @returns {Promise<string>} A promise that resolves to the .sc-list HTML string.
 */
export async function build_html(connections_list, opts = {}) {
  return `<div><div class="connections-list sc-list" data-key="${connections_list.item.key}"></div></div>`;
}

/**
 * @param {Array} connections_list - The results array.
 * @param {Object} [opts={}] - Optional parameters, including `opts.results`.
 * @returns {Promise<DocumentFragment>} A promise that resolves to the .sc-list fragment with appended children.
 */
export async function render(connections_list, opts = {}) {
  const html = await build_html.call(this, connections_list, opts);
  const frag = this.create_doc_fragment(html);
  const container = frag.querySelector('.connections-list');
  post_process.call(this, connections_list, container, opts).catch((err) => {
    console.error(err);
    this.empty(container);
    const error_message = container.ownerDocument.createElement('p');
    error_message.classList.add('sc-connections-error');
    error_message.textContent = `Unable to load connections: ${typeof err?.message === 'string' ? err.message : 'Unknown error'}`;
    container.appendChild(error_message);
  });
  return container;
}

export async function post_process(connections_list, container, opts = {}) {
  container.dataset.key = connections_list.item.key;
  opts.on_visible_results?.([]);
  const query_params = build_connections_query_params(connections_list, opts);
  const ranked_results = opts.results ?? await connections_list.get_results(query_params);
  const results = await get_visible_connections_results(connections_list, query_params, ranked_results);
  if(!results || !Array.isArray(results) || results.length === 0) {
    const no_results = await this.render_markdown(get_connections_empty_state_markdown(connections_list.item), connections_list.item);
    container.appendChild(no_results);
    return container;
  }
  const smart_components = connections_list.env.smart_components;
  const result_frags = await Promise.all(results.map(result => {
    return smart_components.render_component('connections_list_item_v3', result, { ...opts, visible_results: results });
  }));
  result_frags.forEach(result_frag => container.appendChild(result_frag));
  opts.on_visible_results?.(results);
  // Add any necessary post-processing here
  return container;
}

export const display_name = "List only";
