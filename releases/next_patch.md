#### Faster, more predictable Connections

Connections results are more responsive, and Connections now keeps its own scoring configuration instead of falling back to Lookup settings when both products use the same scoring method.

Connected tools can choose Sources or Blocks, cap the number of results, and apply filters. Those requests now follow the same Connections behavior as the interface, making results more consistent wherever you request them.

Dragging Smart items into Connections is also more reliable.

#### Full release notes

- Improved Connections-results performance.
- Improved drag-and-drop recognition of Smart items and their identities, including the Connections drag issue reported in #1367.
- Connections requests now accept a result limit, a Sources or Blocks selection, and filters.
- Connections now applies its own scoring settings to each request, so Lookup settings do not change Connections ranking when both products use the same scoring method.
- Improved consistency between Connections shown in the interface and Connections requested through connected tools by sharing more of the same retrieval logic.
- Clarified when and how to use the `smart_connections_list` tool.


#### Improved Connections display

- Connections graphs can now be shown or hidden independently from connection results.
- Renamed the existing graph to "2D similarity map" in preparation for additional graph styles.
- Improved graph styling so pinned and hidden connections are easier to distinguish.
- Simplified Connections display settings and clarified the "Show formatted text" option.
- Improved the underlying Connections display architecture for more consistent behavior across views, code blocks, and note footers.

---

#### Connections tool selector

- The `smart_connections_list` tool now requires `key` instead of `to` and returns its root identity as `key`. Update saved requests and clients; the legacy selector is no longer accepted. Ranked retrieval, filters, feedback, and optional content are unchanged.


Added: graph component selection as menu action
Improved: connections/settings menu organization


Improved: drag-and-drop handling in connections view


Improved:  connections list handling and improve query parameter building (remove legacy parameters, merge redundant and canonicalize respective logic)
Improved: debounce settings for include and exclude filters to prevent excessive render triggers
Improved: Simplified codeblock by removing redundant filter handling and ensuring local settings are isolated and separate retrieval contexts for sidebar and inline codeblocks.


Improved: register ribbon actions during onload and added tests for layout readiness (resolved: preserve ribbon icon ordering)


Improved: empty state handling for Connections results view (re https://github.com/brianpetro/obsidian-smart-connections/issues/1383)


Improved/fixed: Opening connections for a target source should maintain that target even when the Connections view is not already open (ex. when opening connections view for a target context item from the context builder)


Improved: Connections view should update to current note when going from hidden to visible state.


- View connections for any note directly from search results, Quick Switcher, and Bases.
- Right-click internal links and Canvas file cards to explore connections without opening the linked note.
- Smarter menus hide actions that aren't available for the selected file.


Refactor initialization logic and enhance environment setup in SmartConnectionsPlugin


- Faster Obsidian startup with on-demand loading of Smart Connections.
- Open the Connections view immediately from the ribbon or command palette and follow loading progress directly in the view.
- Restored Connections tabs and embedded codeblocks no longer require loading the entire Smart Environment at startup.


Addresses issue #1389


Enhance footer connections functionality with deferred loading and improved initialization


Add icons to connection commands and enhance footer functionality


Refactor footer connection commands and improve cleanup logic in footer view


- Open and edit Connections settings without loading the full environment.
- Preserve graph, footer and result-style preferences across upgrades, including changes made before loading completes.
- Fixed dependent settings failing to update after reopening the settings tab.


- Changing the default Connections sidebar no longer moves or closes existing views.
- Opening Connections respects your current workspace layout, including views positioned in editor tabs.
- New Connections views consistently use your preferred sidebar setting


Removed extraneous development dependencies

