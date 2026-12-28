### Follow a promising link without leaving your draft

Your draft links to a planning note from last month. Which other notes belong in the same discussion? Right-click the link and choose **View connections**. The related notes appear in Connections while your draft stays open.

You can do the same from a search result, the Quick Switcher, a row in Bases, or a file card on a Canvas. And if you start from an item in Context Builder, Connections keeps that item in focus even when it has to open a new view.

### Keep the map where you want it

Want a map in the sidebar and just the list at the bottom of each note? Choose **2D similarity map (Classic)** under **Graph style** in Connections. Turn on **Show footer connections** and set the footer graph to **None**.

![The same note explored through an in-note list, a similarity map, and ranked matches](https://smartconnections.app/assets/connections-list-mini-graph-ranked-results-editorial-hero-reviewed-1280x720-2026-07-29.png)

If you moved Connections into an editor tab, it stays there. Your **Default Connections sidebar** preference applies only to new views.

### Full release notes

#### Finding related notes

- Choose **View connections** from search results, the Quick Switcher, or Bases.
- Right-click an internal link or a Canvas file card to explore the note's connections without opening it first. Menus hide actions that don't apply to the selected file.
- Opening Connections from another Smart Plugin keeps the source you chose, even when the view was closed.
- With auto-refresh enabled, a hidden Connections view catches up to the current note when you bring it back into view.
- Dragging an item from a Smart Plugin into Connections now identifies the intended note or block more reliably. ([#1367](https://github.com/brianpetro/obsidian-smart-connections/issues/1367))
- Connections returns results faster and uses its own scoring settings, even when Lookup uses the same scoring method.
- If a note is too short to find matches, the view suggests adding text or adjusting **Minimum length for sources**. Other empty lists suggest refreshing, checking filters, and reviewing embedding status. ([#1383](https://github.com/brianpetro/obsidian-smart-connections/issues/1383))
- In Pro, **Include filter** and **Exclude filter** now wait until you pause typing before refreshing results.
- Embedded Connections lists keep their own filters, settings, and results separate from the sidebar and from one another.
- Connections now applies local search options once, with specific search choices taking priority over defaults. Removed older, redundant options.

#### Display and workspace

- Open **Graph style** from the Connections settings menu or by right-clicking the graph. The familiar graph is now called the **2D similarity map (Classic)**.
- Choose **None** to hide the graph and keep the results. The view and embedded lists share a default graph style, with a separate choice for Footer Connections.
- Pinned and hidden connections are easier to tell apart on the map.
- Reorganized the Connections menus and simplified display settings. **Show formatted text** now explains how to switch between formatted results and plain text.
- The sidebar, embedded lists, and footer now use the same display rules.
- Opening Connections reuses the view where you placed it, including in an editor tab. Changing **Default Connections sidebar** affects new views only.
- Graph, footer, and result style preferences carry over through upgrades, including edits made while loading. Related controls update correctly after you reopen settings.

#### Startup and note footers

- Open Connections from the ribbon or command palette immediately and follow loading progress in the view. Restored tabs and embedded lists no longer require a full Smart Environment load at startup.
- Open and edit Connections settings before the full Smart Environment loads.
- Toggle Footer Connections from the ribbon or command palette before loading vault data. If needed, choose **Load Smart Environment** at the bottom of the note to see results.
- Footer Connections no longer takes the space reserved for Obsidian's backlinks. ([#1389](https://github.com/brianpetro/obsidian-smart-connections/issues/1389))
- On mobile, the footer waits for the editor to return before refreshing and cancels pending updates when the view closes.
- Connections commands now have icons. New startup checks help keep ribbon icons in the order you chose.
- Simplified startup and removed unused development dependencies.
- Improved ribbon icon registration resolves issues with missing or incorrectly ordered icons in the ribbon. ([#1390](https://github.com/brianpetro/obsidian-smart-connections/issues/1390))

#### Connected tools and saved requests

- Connected tools can choose **Sources** or **Blocks**, set a result limit, and apply filters. Results more closely match what you see in the Connections view.
- Tool guidance now explains when to request one ranked list for a known source and when to use Lookup for a question.
- **Update saved requests.** In `smart_connections_list`, replace `to` with `key` for the source. The response also identifies that source as `key`. The old selector is no longer accepted. Ranking, filters, pin and hide feedback, and optional content remain available.
