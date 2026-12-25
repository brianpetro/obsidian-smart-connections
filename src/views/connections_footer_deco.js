import { ViewPlugin } from '@codemirror/view';
import { StateEffect } from '@codemirror/state';

export const set_connections_footer_dom_effect = StateEffect.define();

const FOOTER_HIDDEN_CLASS = 'sc-connections-footer-hidden';

/* ------------------------------------------------------------------ plugin */
export const connections_footer_plugin = ViewPlugin.fromClass(
  class {
    /* ------------------------------------------------------ lifecycle ---- */
    constructor(view) {
      this.view = view;
      this.container_el = null;
    }

    destroy() {
      if (this.#owns_footer()) this.container_el.remove();
    }

    /* ----------------------------------------------------- view updates -- */
    update(update) {
      for (const tr of update.transactions) {
        for (const ef of tr.effects) {
          if (ef.is(set_connections_footer_dom_effect)) this.render_footer(ef.value);
        }
      }
    }

    render_footer(container = this.container_el) {
      if (container) {
        if (this.container_el !== container && this.#owns_footer()) this.container_el.remove();
        this.container_el = container;
        this.#ensure_dom_inserted();
      }
      if (this.#owns_footer()) this.container_el.classList.toggle(FOOTER_HIDDEN_CLASS, !container);
    }

    #owns_footer() {
      // The deferred prompt may have moved to another editor.
      return this.container_el && this.view.dom.contains(this.container_el);
    }

    #ensure_dom_inserted() {
      if (!this.container_el || this.container_el.isConnected) return;
      const cm_container = this.view.dom.querySelector('.cm-contentContainer');
      cm_container?.parentNode?.insertBefore(
        this.container_el,
        cm_container.nextSibling
      );
    }
  }
);

export default connections_footer_plugin;

