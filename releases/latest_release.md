# Smart Connections Core v4.7

> [!NOTE] What's new in `v4.7.3`
> ### Follow a promising link without leaving your draft
>
> Your draft links to a planning note from last month. Which other notes belong in the same discussion? Right-click the link and choose **View connections**. The related notes appear in Connections while your draft stays open.
>
> You can do the same from a search result, the Quick Switcher, a row in Bases, or a file card on a Canvas. And if you start from an item in Context Builder, Connections keeps that item in focus even when it has to open a new view.
>
> ### Keep the map where you want it
>
> Want a map in the sidebar and just the list at the bottom of each note? Choose **2D similarity map (Classic)** under **Graph style** in Connections. Turn on **Show footer connections** and set the footer graph to **None**.
>
> ![The same note explored through an in-note list, a similarity map, and ranked matches](https://smartconnections.app/assets/connections-list-mini-graph-ranked-results-editorial-hero-reviewed-1280x720-2026-07-29.png)
>
> If you moved Connections into an editor tab, it stays there. Your **Default Connections sidebar** preference applies only to new views.
>
> ### Full release notes
>
> #### Finding related notes
>
> - Choose **View connections** from search results, the Quick Switcher, or Bases.
> - Right-click an internal link or a Canvas file card to explore the note's connections without opening it first. Menus hide actions that don't apply to the selected file.
> - Opening Connections from another Smart Plugin keeps the source you chose, even when the view was closed.
> - With auto-refresh enabled, a hidden Connections view catches up to the current note when you bring it back into view.
> - Dragging an item from a Smart Plugin into Connections now identifies the intended note or block more reliably. ([#1367](https://github.com/brianpetro/obsidian-smart-connections/issues/1367?utm_source=smart-connections-release))
> - Connections returns results faster and uses its own scoring settings, even when Lookup uses the same scoring method.
> - If a note is too short to find matches, the view suggests adding text or adjusting **Minimum length for sources**. Other empty lists suggest refreshing, checking filters, and reviewing embedding status. ([#1383](https://github.com/brianpetro/obsidian-smart-connections/issues/1383?utm_source=smart-connections-release))
> - In Pro, **Include filter** and **Exclude filter** now wait until you pause typing before refreshing results.
> - Embedded Connections lists keep their own filters, settings, and results separate from the sidebar and from one another.
> - Connections now applies local search options once, with specific search choices taking priority over defaults. Removed older, redundant options.
>
> #### Display and workspace
>
> - Open **Graph style** from the Connections settings menu or by right-clicking the graph. The familiar graph is now called the **2D similarity map (Classic)**.
> - Choose **None** to hide the graph and keep the results. The view and embedded lists share a default graph style, with a separate choice for Footer Connections.
> - Pinned and hidden connections are easier to tell apart on the map.
> - Reorganized the Connections menus and simplified display settings. **Show formatted text** now explains how to switch between formatted results and plain text.
> - The sidebar, embedded lists, and footer now use the same display rules.
> - Opening Connections reuses the view where you placed it, including in an editor tab. Changing **Default Connections sidebar** affects new views only.
> - Graph, footer, and result style preferences carry over through upgrades, including edits made while loading. Related controls update correctly after you reopen settings.
>
> #### Startup and note footers
>
> - Open Connections from the ribbon or command palette immediately and follow loading progress in the view. Restored tabs and embedded lists no longer require a full Smart Environment load at startup.
> - Open and edit Connections settings before the full Smart Environment loads.
> - Toggle Footer Connections from the ribbon or command palette before loading vault data. If needed, choose **Load Smart Environment** at the bottom of the note to see results.
> - Footer Connections no longer takes the space reserved for Obsidian's backlinks. ([#1389](https://github.com/brianpetro/obsidian-smart-connections/issues/1389?utm_source=smart-connections-release))
> - On mobile, the footer waits for the editor to return before refreshing and cancels pending updates when the view closes.
> - Connections commands now have icons. New startup checks help keep ribbon icons in the order you chose.
> - Simplified startup and removed unused development dependencies.
> - Improved ribbon icon registration resolves issues with missing or incorrectly ordered icons in the ribbon. ([#1390](https://github.com/brianpetro/obsidian-smart-connections/issues/1390?utm_source=smart-connections-release))
>
> #### Connected tools and saved requests
>
> - Connected tools can choose **Sources** or **Blocks**, set a result limit, and apply filters. Results more closely match what you see in the Connections view.
> - Tool guidance now explains when to request one ranked list for a known source and when to use Lookup for a question.
> - **Update saved requests.** In `smart_connections_list`, replace `to` with `key` for the source. The response also identifies that source as `key`. The old selector is no longer accepted. Ranking, filters, pin and hide feedback, and optional content remain available.

## Related notes show up sooner. Change the anchor in place.

Smart Connections still starts from the note in front of you. v4.7 removes the detour when another source should take over: choose a recent note, focus on one block, or drop a vault file onto Connections and let the list update in place.

The larger upgrade is underneath the list. Smart Environment v3 gets Connections ready sooner, adds more built-in local embedding models, and lets you switch models without restarting Obsidian or deleting the embeddings you may want to return to.

![](https://smartconnections.app/assets/connections-target-menu-target-choices-crop-source-dark-v4.7.2.png)

> Update all installed Smart Plugins together, then restart Obsidian. Smart Connections Core v4.7 requires Smart Environment v3.

## A stronger semantic engine before the first result

Connections depends on the embedding model that turns your notes into semantic signals. v3 makes that choice less permanent and more useful:

- Start using Connections sooner after opening Obsidian.
- Choose from a broader built-in catalog, including more lightweight and multilingual local models.
- Change the active model without deleting another model's stored embeddings.
- Use the improved Environment Stats and source inspector when a note appears stale, skipped, or unexpectedly absent from results.

![](https://smartconnections.app/assets/environment-settings-model-and-embedding-controls-embedding-chat-models-focused-crop-publication-srgb-2982b4f688a4-2026-07-29.png)

Learn more about the release of [Smart Environment v3](https://smartconnections.app/smart-environment/releases/3-0/?utm_source=smart-connections-release).

## Change the target without changing your workspace

The active note remains the calm default. When it is not the source you want, the target menu now gives you three direct alternatives:

- Pick a recent Connections target.
- Focus on a specific block inside the current note.
- Drop another vault file onto the Connections view.

The related-note list updates around that source without making you navigate away first.

![](https://smartconnections.app/assets/connections-target-menu-blocks-populated-core-crop-desktop-2026-07-27.png)

## Keep a useful result set moving

The list menu now follows the same shared action system used across Smart Environment v3. Pause or refresh discovery, open a random connection, copy the list, or continue with the reviewed sources in [Context](https://smartconnections.app/docs/context/?utm_source=smart-connections-release#smart-context-builder) or [Graph](https://smartconnections.app/docs/graph/?utm_source=smart-connections-release) without rebuilding the set by hand.

Source menus elsewhere in the suite can also open Connections for the item you are already looking at. The workflow begins from the source, not from hunting down the right plugin command.

![](https://smartconnections.app/assets/connections-list-menu-core-crop-desktop-2026-07-27.png)

## Put Connections where it helps

Footer Connections now uses a configurable display component instead of a single graph on/off switch. Choose the supported presentation that fits the note surface and screen size. Scores also follow the final displayed ranking score when another ranking step provides one, so the number beside a result better matches the order you see.

![](https://smartconnections.app/assets/connections-settings-display-controls-display-components-focused-crop-publication-srgb-78a34afa1fca-2026-07-29.png)


## Before / After

| Before | With Smart Connections Core v4.7 |
| --- | --- |
| Connections could take longer to become ready after startup. | Smart Environment v3 reduces blocking and repeated startup work. |
| Trying another embedding model felt like committing to a rebuild. | Switch models without deleting the previous model's stored embeddings. |
| Retargeting often meant navigating to another note first. | Choose a recent note, a current-note block, or drop a file onto the view. |
| A useful result list could become a dead end. | Continue the reviewed sources through consistent Context and Graph actions. |
| Footer display was controlled by one graph toggle. | Choose the supported Connections component that fits the surface. |

## Supporting improvements

- More consistent list, result, command, ribbon, pause, and random-connection actions.
- A shared source action for opening Connections from supported Smart Plugin menus.
- Better score display after optional ranking.
- Improved vector compatibility and performance reporting through Smart Environment v3.

## Learn more

- [Smart Connections overview](https://smartconnections.app/smart-connections/?utm_source=smart-connections-release)
- [Smart Connections documentation](https://smartconnections.app/docs/connections/?utm_source=smart-connections-release)
- [Smart Connections getting started](https://smartconnections.app/smart-connections/getting-started/?utm_source=smart-connections-release)
- [Smart Connections FAQ](https://smartconnections.app/smart-connections/faq/?utm_source=smart-connections-release)

Updated: 2026-12-28

[More details about the latest releases](https://smartconnections.app/smart-connections/releases/4-7/?utm_source=smart-connections-release)
