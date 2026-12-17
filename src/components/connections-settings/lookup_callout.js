import { setIcon } from 'obsidian';
import { run_action_entry } from 'smart-environment'; // this should be replaced by actions getter implemented on smart_env instance similar to collection/item usage

export const version = '3.1.8';

export function build_html(plugin, opts={}) {
  return `<div class="wrapper">
    <div id="footer-callout" data-callout-metadata="" data-callout-fold="" data-callout="info" class="callout" style="mix-blend-mode: unset;">
      <div class="callout-title" style="align-items: center;">
        <div class="callout-icon">
        </div>
        <div class="callout-title-inner"><strong>Smart Lookup</strong></div>
      </div>
      <div class="callout-content">
        <p></p>
        <button></button>
      </div>
    </div>
  </div>`;
}

export function render(plugin, params={}) {
  const html = build_html.call(this, plugin, params);
  const frag = this.create_doc_fragment(html);
  const container = frag.firstElementChild;
  post_process.call(this, plugin, container, params);
  return container;
}

function post_process(plugin, container) {
  const icon_container = container.querySelector('.callout-icon');
  setIcon(icon_container, 'smart-lookup');
  const can_open_settings = () => {
    const lookup = plugin.app.plugins.plugins['smart-lookup'];
    return plugin.app.plugins.enabledPlugins.has('smart-lookup')
      && lookup && lookup._loaded !== false && plugin.env.plugin_states?.['smart-lookup'] !== 'deferred';
  };
  const content_container = container.querySelector('.callout-content');
  const callout_text = content_container.querySelector('p');
  const callout_btn = content_container.querySelector('button');
  if (can_open_settings()) {
    callout_text.textContent = 'Lookup now has its own settings tab.';
    callout_btn.textContent = 'Open lookup settings';
  } else {
    callout_text.textContent = 'Install or enable Smart Lookup in the Smart Plugins Store.';
    callout_btn.textContent = 'Open Smart Plugins Store';
  }

  callout_btn.addEventListener('click', () => {
    if (can_open_settings()) {
      plugin.app.setting.openTabById('smart-lookup');
      return;
    }
    return run_action_entry(plugin.env, 'env_browse_smart_plugins', {}, {
      event_source: 'connections_settings_lookup_callout',
    });
  });
}
