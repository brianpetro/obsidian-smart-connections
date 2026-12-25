import Obsidian from "obsidian";
const {
  requestUrl,
} = Obsidian;

import { SmartEnv } from 'obsidian-smart-env';
import { smart_env_config } from "../smart_env.config.js";
import { open_note } from "obsidian-smart-env/utils/open_note.js";

import { ScEarlySettingsTab } from "./views/settings_tab.js";

import { ReleaseNotesView } from "./views/release_notes_view.js";

// DEPRECATED 2026-05-14: Smart Lookup fallback disabled because Smart Lookup is available in plugin index.
// import { ConnectionsLookupItemView } from './views/lookup_item_view.js';

import { StoryModal } from 'obsidian-smart-env/src/modals/story.js';
import { add_smart_dice_icon } from "./utils/add_icons.js";
import { should_relocate_leaf } from "./utils/view_leaf_location.js";

import { SmartPlugin } from "obsidian-smart-env/smart_plugin.js";
import { ConnectionsItemView } from "./views/connections_item_view.js";
import { connections_footer_plugin } from './views/connections_footer_deco.js';
import { ConnectionsFooterView } from './views/connections_footer_view.js';
import { register_smart_connections_codeblock } from "./views/connections_codeblock.js";
import { migrate_hidden_connections_collection } from '../migrations/migrate_hidden_connections.js';
import { migrate_connections_display_settings } from '../migrations/migrate_connections_display_settings.js';

export default class SmartConnectionsPlugin extends SmartPlugin {
  SmartEnv = SmartEnv;
  ReleaseNotesView = ReleaseNotesView;

  get smart_env_config() {
    if (!this._smart_env_config) {
      this._smart_env_config = { ...smart_env_config };
    }
    return this._smart_env_config;
  }

  ConnectionsSettingsTab = ScEarlySettingsTab;

  get item_views() {
    return {
      ConnectionsItemView,
      ReleaseNotesView: this.ReleaseNotesView,
      // DEPRECATED 2026-05-14: Smart Lookup is a standalone plugin available in plugin index.
      // Keep the legacy Connections-hosted Lookup view disabled to avoid importing smart-lookup-obsidian here.
      // ...(!this.app.plugins.enabledPlugins.has('smart-lookup') ? { ConnectionsLookupItemView } : {}),
    };
  }

  get obsidian() { return Obsidian; }
  get api() { return this._api; }

  onload() {
    this.SmartEnv.create(this, this.smart_env_config);
    if (!this.is_registered) return;
    this.addSettingTab(new this.ConnectionsSettingsTab(this.app, this));
    add_smart_dice_icon();
    this.register_item_views({skip_command_registration: true});
    this.wrap_connections_view_open();
    register_smart_connections_codeblock(this);
    this.initialize_on_layout_ready();
  }

  onunload() {
    // console.log("Unloading Smart Connections plugin");
    this.connections_footer_view?.unload();
    this._notices?.unload(); // The environment owns shared notices.
  }

  async initialize() {
    this.is_new_user().then((is_new) => {
      if (!is_new || !this.is_registered) return;
      window.setTimeout(() => {
        if (!this.is_registered) return;
        if (!ConnectionsItemView.get_leaf(this.app.workspace)) this.open_connections_view();
        StoryModal.open(this, {
          title: 'Getting Started With Smart Connections',
          url: 'https://smartconnections.app/story/smart-connections-getting-started/?utm_source=sc-op-new-user',
        });
      }, 1000);
      return this.add_to_gitignore("\n\n# Ignore Smart Environment folder\n.smart-env");
    }).catch(console.error);
    // Share deferred settings initialization without requesting the index.
    if (this.env.state === 'init' && this.env.init && (this.env.defer_loading || Obsidian.Platform.isMobile)) {
      await this.env.init().catch(() => this.SmartEnv.wait_for({ loaded: true }));
      if (!this.is_registered) return;
    }
    if (this.env.state === 'init' && this.env.connections_lists) {
      this.register_connections_footer();
      await this.connections_footer_view.wait_for_env();
      if (!this.is_registered) return;
    } else {
      await this.SmartEnv.wait_for({ loaded: true });
    }
    if (this._loaded === false) return;
    migrate_connections_display_settings(
      this.env.connections_lists.settings,
      this.env.config.components.connections_list_item_v4 ? 'connections_list_item_v4' : undefined,
    );
    migrate_hidden_connections_collection(this.env.smart_sources);
    // A restored or newly opened leaf can already be displaying load progress.
    this.apply_connections_view_location();
    this.register_connections_view_location_listener();
    this.register_connections_footer();
    this.toggled_footer_connections();
    await this.check_for_updates();
  }

  get settings() { return this.env?.settings || {}; }

  /**
   * Sync connections view location with settings.
   * @returns {void}
   */
  apply_connections_view_location() {
    const connections_view_location = this.settings.connections_lists?.connections_view_location ?? 'right';
    ConnectionsItemView.default_open_location = connections_view_location === 'left' ? 'left' : 'right';
  }

  wrap_connections_view_open() {
    if (this._open_connections_view_base || typeof this.open_connections_view !== 'function') {
      return;
    }
    this._open_connections_view_base = this.open_connections_view.bind(this); // added on register by SmartItemView
    this.open_connections_view = (...args) => {
      this.apply_connections_view_location();
      if (this.env.state === 'loaded') this.ensure_connections_view_leaf_location();
      return this._open_connections_view_base(...args);
    };
  }

  ensure_connections_view_leaf_location() {
    const workspace = this.app?.workspace;
    if (!workspace) {
      return;
    }
    const desired_location = ConnectionsItemView.default_open_location;
    const connections_leaf = ConnectionsItemView.get_leaf(workspace);
    if (!should_relocate_leaf({ workspace, leaf: connections_leaf, desired_location })) {
      return;
    }
    connections_leaf.detach();
  }

  register_connections_view_location_listener() {
    if (this.connections_view_location_listener || !this.env?.events) return;
    this.connections_view_location_listener = this.env.events.on('settings:changed', (event) => {
      if (!event?.path?.includes?.('connections_view_location')) return;
      this.apply_connections_view_location();
      this.ensure_connections_view_leaf_location();
    });
  }

  async check_for_updates() {
    if (await this.is_new_plugin_version(this.manifest.version)) {
      // console.log("opening release notes modal");
      try {
        this.ReleaseNotesView.open(this.app.workspace, this.manifest.version);
      } catch (error) {
        console.error('Failed to open ReleaseNotesView', error);
      }
      await this.set_last_known_version(this.manifest.version);
    }
    window.setTimeout(this.check_for_update.bind(this), 3000);
  }

  async check_for_update() {
    try {
      const { json: response } = await requestUrl({
        url: "https://api.github.com/repos/brianpetro/obsidian-smart-connections/releases/latest",
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
        contentType: "application/json",
      });
      const latest_release = response.tag_name;
      if (latest_release !== this.manifest.version) {
        if (!this.update_available || this.latest_release_version !== latest_release) {
          this.env?.events?.emit('plugin:new_version_available', {
            level: 'attention',
            message: `Smart Connections ${latest_release} is available.`,
            version: latest_release,
            event_source: 'check_for_update',
          });
        }
        this.latest_release_version = latest_release;
        this.update_available = true;
      }
    } catch (error) {
      console.error(error);
    }
  }

  /**
   * Attempts to retrieve the CodeMirror 6 EditorView for the active markdown file.
   * @returns {EditorView|null}
   */
  get_editor_view() {
    const file = this.app.workspace.getActiveFile();
    if (!file) {
      // console.log("Smart Connections: No active file found");
      return null;
    }
    const markdown_view = this.app.workspace.getActiveFileView();
    if (!markdown_view) {
      // console.log("Smart Connections: No active file view found");
      return null;
    }
    return markdown_view.editor?.cm || null;
  }

  register_connections_footer() {
    if (this.connections_footer_view) return this.connections_footer_view.register_env_listeners();
    this.registerEditorExtension(connections_footer_plugin);
    this.connections_footer_view = new ConnectionsFooterView(this);
  }

  toggled_footer_connections() {
    const view = this.get_editor_view();
    if (view && this.env.connections_lists.settings.footer_connections) {
      this.connections_footer_view?.render_view();
    } else {
      this.connections_footer_view?.remove();
    }
  }

  async open_note(target_path, event = null) { await open_note(this, target_path, event); }

  /**
   * @deprecated extract into utility
   */
  async add_to_gitignore(ignore, message = null) {
    if (!(await this.app.vault.adapter.exists(".gitignore"))) return;
    let gitignore_file = await this.app.vault.adapter.read(".gitignore");
    if (gitignore_file.indexOf(ignore) < 0) {
      await this.app.vault.adapter.append(".gitignore", `\n\n${message ? "# " + message + "\n" : ""}${ignore}`);
      // console.log("Added to .gitignore: " + ignore);
    }
  }
}

