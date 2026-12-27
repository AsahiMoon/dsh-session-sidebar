# dsh-session-sidebar

A compact daily sidebar for DeepSeek Harness sessions, with native-sidebar switching, quick local search, unified status filters, optional time grouping, global and workspace pins, folders, collapsible regions, an in-progress dock, and one native plugin settings page.

The plugin targets DSH `0.3.x` (verified against `0.3.0-rc.3`). It is a normal DSH bundle: one Host row, one browser bundle, no model calls, no network polling, and no extra agent scheduling.

### Demo screenshots

![All workspaces with synthetic demo data](docs/screenshots/sidebar-demo-workspaces.png)

![Recent view time groups with synthetic demo data](docs/screenshots/sidebar-demo-recent.png)

![Single-workspace layout with synthetic demo data](docs/screenshots/sidebar-demo-workspace.png)

These screenshots were rendered from isolated, generated demo data — `demo-storefront`, `sample-docs`, and `example-api` workspaces with synthetic session titles and a neutral demo backdrop. They compare the default All views (top-level time headings separate folders while each folder keeps one flat session list), Recent view, and single-workspace view: 13 px semibold time headings with light trailing rules, compact single-line rows inside folders and single-workspace time groups, Recent rows with the owning workspace on a small second-line subtitle, and exact times available on hover. No real session history, workspace names, account information, or personal theme images are included.

The sidebar itself is deliberately flat and low-distraction: plugin content and dock roots add no scrim, so custom wallpapers stay visible through the session region; ordinary rows have no resting background, border, round outline, or shadow. Hover uses `--dsw-alias-interactive-bg-hover`, while current and multi-selected rows share one `--dsw-alias-interactive-bg-active` background with no extra border or shadow. The Workspaces/Recent switch and dock use light theme-token surfaces without gradients or elevation shadows. The active Workspaces/Recent tab uses a theme-accent blend, primary label, accent-colored icon, and a single hairline inset highlight so the selected view is immediately obvious while staying flat and equal-width. All colors come from host tokens, so light, dark, transparent, and custom-wallpaper themes remain compatible.

## What it does

### Daily sidebar

The enhanced daily sidebar is shown by default while the plugin is enabled and the sidebar is wide. The original native workspace browser stays mounted and can be restored from **Settings → Session Control → Sidebar mode** (also available as **More → Session sidebar settings** in the enhanced sidebar), or by turning the plugin off. **Restore enhanced sidebar** brings the enhanced view back; the native-mode footer prompt keeps that return action visible. If the enhanced tree fails to render, the native browser is shown instead, the failure is isolated in an error boundary, and a retry action is offered. In native mode the plugin does not add its own headers, dock, or global animation attributes.

- compact workspace toolbar: fold arrow left of the workspace name, workspace switcher (with **Add workspace…** in its own menu), and on the right **Locate current session → Search → More** in that order. In single-workspace mode the current workspace's New Session plus sits before the locate button;
- a full-width, equal-half **Workspaces / Recent** segmented view switch beneath the toolbar, with folder/clock icons and a light theme-token selected background;
- the native **New Session** control above the region;
- borderless **All / Running / Pending / Unread** status tabs with equal-width counts, text emphasis plus a short bottom indicator for the active tab, zero-count de-emphasis, emphasis for non-zero pending/unread counts, and compact labels plus abbreviated large counts at narrow sidebar widths (full values stay in tooltips and accessible names);
- the session list, grouped by workspace or shown as one global flat list;
- a dedicated **single-workspace layout** when a specific workspace is selected: the Workspaces / Recent switch and repeated workspace group heading disappear, the current workspace's rows sit directly under the filter bar with its project pins first, its New Session button moves into the toolbar, and the workspace subtitle is omitted; the Global pins area stays above the toolbar. Its top fold arrow remains in place and collapses only the filters and list for that workspace, with its own persisted state;
- an optional **Global pins** area above the workspace switcher, or workspace-scoped pins at the top of each workspace list;
- an optional in-progress dock above the sidebar footer with visible status names next to the counts; it hides itself when there is no running, pending, or unread work.

Sidebar regions can be folded independently without redesigning the interface:

- the whole workspace region in All workspaces, or the single workspace's filter/list region, plus each workspace or folder group;
- the native **Functions** panel list (`nav.panelList`);
- the native **Plugins** action area (`sidebar.footer.action`);
- the **Pinned** section;
- the in-progress dock when enabled.

Each region keeps a compact chevron beside its title; clicking the title or chevron toggles it. Region chevrons share one left edge, icons (pin/folder) share the next column, and all region title texts share one aligned label column. The top fold arrow sits immediately to the left of the workspace name in both modes: in **All workspaces** it controls the whole grouped/recent list; in **single-workspace mode** it controls that workspace's own region, hiding the status filter bar and list while keeping the toolbar, Global pins, Functions, Plugins, and dock untouched. The arrow and every toolbar control keep their positions while folded; the repeated workspace folder header stays removed. The Plugins header wraps the native footer action area without unmounting it: third-party plugin components and their slots stay registered, and the dock is mounted as its own sibling region so folding Plugins never hides the dock. The native Settings seat is left untouched.

The enhanced tree is hidden until it has rendered successfully; only then is the native workspace slot hidden. Narrow sidebars and the native/drawer layout keep the original browser without hidden plugin chrome.

Collapse uses short native-style easing (about 180–240 ms): grid-row and max-height transitions for the region body, a small opacity fade, and a rotating chevron. Rows stay mounted while folded so expanding is smooth. The **Interface motion** setting and `prefers-reduced-motion` disable these transitions.

The top **···** menu contains list-management actions and one shortcut to this plugin's settings:

- group by workspace or flat global list;
- sort by last updated, last visited, or created time;
- new folder;
- archived sessions;
- multi-select mode;
- **Manage workspace…** in single-workspace mode, which opens DSH's native workspace menu (rename, reveal in folder, archive all, delete) for the selected workspace;
- **Session sidebar settings** (localized), which opens the existing settings component inside a DSH `Modal`; the native `settings.section` entry remains registered and is not replaced.

There is no feature-toggle list or separate configuration panel embedded in the sidebar.

### Local quick search

The toolbar magnifier expands a compact local search field without permanently using vertical space. It matches session titles and workspace names (multiple space-separated terms are ANDed), combines with the active status filter, and never persists its query or open state. `Escape` clears and closes it; when no rows match, an empty state offers **Clear filters** to reset the active filter, workspace scope (in workspace view), and search together. The field returns focus to its toolbar toggle when closed. Native search remains available in native mode, and the plugin temporarily reveals the native browser if DSH's own search shortcut opens it while the enhanced view is active.

### Current session locator

The workspace toolbar's crosshair button (before Search and More, with the tooltip **Locate current session**) finds the session actually open in the chat area using the existing session ID snapshot; it never reopens the chat or requests session contents. It is disabled when no valid current session exists and is hidden when **Enable locate-current button** is off.

On click it resolves the target's current display region in this order:

1. **Global pins first**: a globally pinned current session targets the Global pins area even in single-workspace mode, without changing the selected lower workspace. Only a search query hiding that pin is cleared; the ordinary status filter is left alone because it does not affect Global pins.
2. Otherwise the current workspace/list region: in single-workspace mode an offscreen session in another workspace switches to that workspace when allowed; in All workspaces collapsed groups (or an Ungrouped/folder group), the whole-list fold, and a collapsed target time group in Recent/single-workspace views are expanded when allowed. Other collapsed time groups are left untouched.
3. Only a status filter or search query that actually hides the target is cleared; a matching search term or irrelevant filter is preserved. In Recent view it stays in Recent rather than switching views.

After state changes settle, the locator queries the live DOM by `data-session-id` (waiting through a bounded mutation observer for async/virtualized remounts), checks whether the row is already fully visible in every relevant scroll container, scrolls only when needed, and applies a short lightweight highlight through the existing row. Normal selected styling remains intact. It does not run in the background or react to task state changes.

### Time groups

The **Time groups** dropdown (`timeGroupsMode`) in **Session list** chooses where ordinary sessions are grouped:

- **Off** — no time groups.
- **Recent view only** (`recent`) — All workspaces → Recent.
- **Recent and single workspace** (`recent-single`) — Recent plus a single workspace's list.
- **All views** (`all`, default) — Recent and single-workspace lists group sessions by time; All workspaces → Workspaces uses time at the topmost folder level: `Today / Yesterday / …` sections separate workspace/folder groups according to each group's existing time value (latest activity, latest visit, or created value), while every folder contains one flat, compact session list with no inner time buckets.

The buckets are **Today**, **Yesterday**, **This week**, **This month**, and **Earlier**. They are mutually exclusive and computed from the viewer's local timezone: the week begins on local Monday, this month begins on the local first day, and a week that spans a month boundary takes precedence over the month bucket. Empty buckets are not rendered. Grouping follows the active sort basis: **Last updated** uses the session's updated time, **Last visited** uses the local visit timestamp, and **Created time** uses the created timestamp. Sorting still orders rows inside each bucket, including per-workspace sort preferences.

- **Last visited** is tracked locally when the main-view session changes, seeded from its updated time for sessions not visited since the plugin first observed them. Sorting and grouping by it do not depend on background task status changes.
- **Time dimensions** (`timeGroupToday`, `timeGroupYesterday`, `timeGroupWeek`, `timeGroupMonth`, `timeGroupEarlier`) are five independent chips in **Session list → Time dimensions**, all on by default. In Recent and single-workspace lists, turning one off hides ordinary sessions in that bucket. In All workspaces → Workspaces, the same switches filter whole top-level folders/workspaces by their group time bucket: a disabled bucket hides its folders as a unit, while every session inside an included folder remains together even if its own timestamp belongs to another bucket. Empty buckets disappear, and at least one dimension must remain on. Pinned workspace groups stay fixed above time sections and are not hidden by folder time dimensions; global pins remain independent. The chip row hides when Time groups is Off, and state persists while hidden. Selected dimension changes recompute immediately; status filter counts remain scoped-session totals.
- **Pinned rows stay separate**: Global pins remain in their independent area above the toolbar. Workspace pins sit at the top of their folder's flat session list (and above session time groups in Recent/single-workspace). Pinned workspace groups remain above the top-level time sections and keep their group order and collapse state. Global-pin duplicates (when explicitly kept in ordinary lists) remain ordinary rows and follow the surrounding scope.
- In All workspaces the topmost folder layer is bucketed using the existing group time value, so a folder appears under exactly one enabled time section; folders within a section retain their existing order and each folder's sessions stay in one contiguous list with no inner headings. Recent computes global session buckets; single-workspace computes one workspace's session buckets. The same time-heading markup and CSS are used at every level: clear high-contrast 13 px/600 text (mostly primary mixed with secondary), 12 px above, 4 px below, a thin low-contrast trailing rule, and no card, background block, or heavy border. Session rows inside a folder are indented 20 px under their group header so the time → folder → session hierarchy is clear.
- **Allow collapsing time groups** (`timeGroupsCollapsible`) is on by default: time headings are buttons with a lightweight chevron. The switch stays visible only while grouping is enabled; turning it off leaves static headings without arrows. Each heading folds independently using `time-group:<bucket>` keys in the existing `view.collapsed` map, surviving sort, filter, workspace, view, and reload changes. In All workspaces a heading collapses all folders in that top-level bucket; in Recent and single-workspace lists it collapses the session rows for that bucket. A collapsed heading displays its grouped session count beside the title (for a top-level folder bucket this is the sum of sessions across all its folders); expanding removes the count and restores content. Explicit stored off preferences are preserved.
- **Session time** (`sessionTimeDisplay`) is independent of time grouping: **Smart** (default) hides repeated time inside active time groups and on pinned rows, hides concrete times inside compact folder rows, keeps an exact hover tooltip, and shows ordinary ungrouped times; **Always show** keeps concrete times visible everywhere, including time-group and pinned rows; **Always hide** removes row, pin, and dock times with no tooltip; **Show on hover** hides visible times everywhere but exposes the exact local updated date and time through the native hover tooltip. In Smart/Hover/Never, All-workspaces folder rows and single-workspace time-group rows use a compact 34 px (32 px in compact display) single-line layout with only dot, title, and state; workspace name and concrete time are not repeated. Recent rows always stay two-line (about 46 px, 44 px compact): the title owns the first line and the owning workspace is a small second-line subtitle, with time hidden while grouped and shown only when the user's time strategy requests it. Workspace/global pinned rows keep a compact two-line presentation; with Always show, ordinary grouped rows return to the two-line layout with concrete time. Status dots/labels, shared current/selected background, unread reminders, right-click menus, hover-only pin/menu actions, and located-state ring stay intact.
- Status filters and local search are applied before grouping. In Recent/single-workspace, emptied session buckets disappear immediately. In All workspaces, group membership uses the already filtered/sorted rows, so a folder whose remaining rows fall into a disabled bucket disappears while other folders remain. Locating the current session expands its target time bucket and any collapsed folder when automatic expansion is allowed; in All workspaces this means the folder's top-level time bucket plus the folder itself. If that folder bucket is disabled by time dimensions, the locator does not force the setting and shows the blocked-dimension toast; pinned workspace groups remain visible above time sections. In Recent/single-workspace, workspace pins remain locatable regardless of disabled session dimensions.
- `timeGroupsMode`, **Time dimensions**, **Allow collapsing time groups**, and `sessionTimeDisplay` live in the redesigned **Session list** tab. Legacy `timeGroupsRecent`, `timeGroupsSingle`, `timeGroupsHideRowTime`, and `showUpdatedAt` fields remain accepted and are preserved when explicitly stored; fresh configurations default to All views and foldable time headings. There is no new panel, sidebar button, right-click entry, subscription, polling, dependency, or model call.

### Session pins

Every pin has its own scope: **Project** (within its owning workspace) or **Global**. The two scopes coexist, and one session belongs to exactly one scope at a time. The settings page's **Pin scope** is only the default selected when the pin action opens; it is `Global`, `Within workspace`, or `Auto recommend`. Auto recommends Project when a specific workspace is selected or the grouped view is shown, and Global in the flat/recent all-workspaces view. The user can always choose the other scope in the pin row.

- **Global pins**: a separate **Global pins** area sits above the workspace switcher. It is independent of workspace scope, status filters, and ordinary sort, and remains visible when its workspace group is collapsed. Its rows use the same 46 px two-line layout as ordinary sessions: a 13 px title, an 11 px subtitle joining the owning workspace and updated time with a dot, a 7 px status dot and a subdued pin. **Show workspace name on pinned sessions** is on by default and can be turned off. Global pins are hidden from ordinary lists by default (`pinHideDuplicates` on) to avoid duplicate rows; turn it off if the original list should show them too.
- **Project pins**: pinned sessions appear at the top of their owning workspace/folder group in **All workspaces → Workspaces**, in manual pin order, and fold with that group. In **single-workspace mode** they sit directly at the top of that workspace's list under the status filters. In **All workspaces → Recent** with time grouping enabled, they sit at the top of the global list above any time groups and never participate in time grouping; disabling Recent time grouping restores the prior flat sorted list. No global pinned area is created for project pins.

The right-click session menu contains one pin action row: the pin label plus a compact **Project / Global** selector when the session is not pinned; a pinned session shows **Unpin** instead. The plugin supplies this row through DSH's legacy `sidebar.workspaces.session.menu.item` slot and suppresses the built-in duplicate only when enabled, wide, in enhanced mode, pinning is turned on, and the original permission source allows the action for this non-archived session. Native mode, narrow layout, fallback, turning pinning off, or turning the plugin off restores the native pin entry. Pin operations are gated by the original permission source and archived state.

Pin IDs come from DSH's native `workspaces.pinnedSessionIds`; per-session scopes live in `view.pinScopes`, and manual pin order in `view.pinnedOrder`. Dragging a pinned row within its scope reorders it; dragging between the Global pins area and its own workspace's group header (or workspace-scoped pinned row) switches its scope without moving the session's workspace or touching files. `pinDragSort` can disable dragging. The row overflow menu and context menu keep the default-scope quick pin plus explicit global/workspace actions, up/down ordering, scope switching, and unpin for already-pinned sessions. A successful pin shows its destination and offers an eight-second undo; batch pinning skips already-pinned and disallowed sessions and only undoes sessions it actually pinned. Expired undo actions never run. Pinned rows stay mounted while the area is folded, and the global area uses an auto or fixed pixel max height with independent scrolling. Global pinned rows sit above the workspace switcher with reduced 40 px height and internal padding, a one-line title plus owning-workspace subtitle, no repeated row pin button beside the global section pin glyph, hidden time under Smart, and the same current/selected styling as ordinary rows; collapse, drag ordering, hover more menu, and right-click unpin remain intact.

Renaming, archiving, deleting, status changes, and view/filter/workspace switches are read from the existing session and workspace snapshots; no session content or live status is duplicated in plugin storage. Turning **Enable session pinning** off hides the plugin's pinned areas and pin entries while keeping existing native pin records and the plugin's order, so re-enabling restores the display.

### Native settings page

Open **Settings → Session Control**, or use **More → Session sidebar settings** from the sidebar. The same page is also claimed automatically on the plugin's bundle page under **Plugins**; the plugin does not register a second settings entry.

The page uses DSH's native `settings.section` slot, `Switch`, `Button`, `SegmentedControl` for the category tabs, native select controls styled with theme tokens, and a compact one-card layout with weak dividers rather than per-setting cards. Labels are left-aligned and controls right-aligned; descriptions are hover tooltips instead of always-visible helper paragraphs. The top keeps one **Plugin enabled** master switch. Four horizontal categories hold all visible settings:

- **Session list** — sidebar mode (enhanced/native DSH browser switch, disabled while the plugin is off; switching from the sidebar's More dialog closes the dialog), compact display, quick view switch, quick sort menu, owning workspace display, status filter bar and its count child, the **Time groups** dropdown, the **Time dimensions** chip row (今天 / 昨天 / 本周 / 本月 / 更早), **Allow collapsing time groups**, and the independent **Session time** dropdown; the last three are visible only while grouping is on. Workspace/per-workspace/functions/plugins/pinned/dock region-fold switches and remember-collapsed-state follow. Region options tied to pins or the dock hide when that parent feature is off.
- **Pins** — enable pins, default pin scope, global workspace pins, drag sorting, workspace name on pinned rows, duplicate hiding, pinned maximum height, and pinned-area fold persistence. All child rows hide when pins are off and return with their previous values; pinned fold persistence also requires pinned-region folding and remember-collapsed to be on.
- **Quick actions** — locate-current button with automatic workspace-switch and collapsed-region-expansion children (hidden while locating is off), **Session search**, and right-click stop session with confirm-before-stop and hide-unavailable children (hidden while stop is off). Safety confirmation remains available.
- **Advanced** — in-progress dock and its counts/fold-persistence children (hidden while the dock is off), completion-unread reminders, **Stable list order** (`stableOrder`, default on), **Remember scroll positions** (`rememberScroll`, default on), interface motion, and **Restore defaults**.

`sessionSearch` defaults on and hides the local search button/field without affecting native search when off. `stableOrder` keeps established rows in place when background updates change timestamps; changing sort, view, filter, search, workspace, or current session establishes a fresh order. `rememberScroll` keeps the existing per-scope in-memory scroll map while on; turning it off clears saved positions and starts subsequent scope changes at the top.

Legacy configuration compatibility: explicit `timeGroupsMode` selections and stored legacy `timeGroupsRecent`/`timeGroupsSingle` overrides take precedence over the new All views default; all four legacy combinations are retained, including an internal single-workspace-only value shown as a legacy dropdown option when present. A configuration with no grouping preference uses the new default **All views**. `showUpdatedAt`/`timeGroupsHideRowTime` migrate to `sessionTimeDisplay` (`never` or `always` as appropriate, otherwise `smart`). Legacy fields remain in the Host schema and reset set, are hidden from the new page, and stay untouched until reset or a new explicit dropdown choice overrides them. `timeGroupsCollapsible` now defaults on for time headings, while any explicit on/off override is preserved; the five time dimensions default on and were not present in older versions. Restoring defaults clears all overrides via the existing config form, including hidden legacy fields, re-enables every time dimension, and leaves sidebar-mode view state unchanged.

Every field is a volatile Host config field. Changes are written through `ctx.configForms` and reach the open page without a restart. Turning the plugin off unmounts the custom sidebar and dock, restores the native workspace browser, and keeps every preference.

### Right-click actions

Right-clicking a session row opens the native DSH context menu. **Stop session** is a single action behind a separator. Stopping a session means stopping the whole task: it clears the target session's pending `queued` / `steering` queue items through `session.state` + `session.updateQueue(remove)`, cancels the main session through `session.cancel`, and interrupts every running child through `subagents.interruptByUser`.

Availability follows the live main-session and subagent state. If the main session has stopped but subagents are still running, **Stop session** remains available and stops those children. With **Hide unavailable stop actions** on, the row is omitted when nothing is running; with it off, it is shown disabled with a reason. With confirmation on, a native modal names the target session and the full stop scope before any request is sent. While a stop is in flight, a progress toast is shown and the menu action reads **Stopping…** and stays disabled; a per-session guard prevents duplicate pending or in-flight submissions.

Stop actions exist only in the session right-click menu. There are no stop buttons in session rows, the sidebar, or the dock, and no stop shortcuts.

## Install

From the workspace:

```powershell
cd F:\AI_workspace\dsh-session-deck
npm install --ignore-scripts
npm test
```

The published npm package name is `dsh-session-sidebar`; source and issues live at [AsahiMoon/dsh-session-sidebar](https://github.com/AsahiMoon/dsh-session-sidebar).

Then install the directory as a DSH bundle (for example with the plugin manager's local-directory install, or `dsh plugin --profile desktop add link:F:\AI_workspace\dsh-session-deck`). The package is a normal bundle with `cordis.patch.yml`; no profile file is edited by hand.

## Files

| File | Role |
| --- | --- |
| `index.js` | Host entry and volatile `Config` schema. |
| `client.js` | Browser bundle: daily sidebar, dock, settings page, context-menu contribution. |
| `cordis.patch.yml` | Inserts the `session-control` row. |
| `locale/*.json` | Plugin Manager title, description, and detail document. |
| `icon.svg` | Original plugin icon. |
| `test/core.test.mjs` | Pure aggregation, filtering, grouping, and config tests. |

## Behavior notes

- Session status comes from the standard `useSessions` and `useSessionStatus` hooks. Running includes a running subagent child; pending takes precedence over running; unread takes precedence over idle.
- Status labels, filters, counts, collapsed-region hints, and the dock share one primary state per session: pending (with kind), then running (including running subagents), then unread, otherwise idle. Raw main/subagent running flags remain available to stop controls. This keeps count buckets mutually exclusive.
- **All workspaces**: **Recent** is the global flat list; switching back to **Workspaces** restores the grouped view. Selecting a specific workspace while in Recent enters single-workspace mode and remembers that the prior all-workspaces view was Recent; choosing **All workspaces** again restores Recent. Per-workspace group collapse state and the whole-workspace collapse state are never mutated by entering or leaving a single workspace.
- **Single workspace**: selects one workspace into a flat list with no repeated workspace folder header or indentation, no Workspaces / Recent switch (also omitted from More), scoped filters/counts, and no workspace-name repetition in row subtitles. Time groups are enabled by default there. Workspace-pinned rows come first above the time groups; Global pins stay above the toolbar. The toolbar shows the current workspace, a hover/focus-revealed New Session action (subject to native `session/create` permission), uniform 24 px Locate, Search, and More buttons, and More keeps sort and adds **Manage workspace…**, reusing DSH's native workspace context menu without adding another standalone management button.
- **Single-workspace fold**: the top arrow is always present (while region collapsing is enabled) and is keyed separately per workspace (`single-workspace:<id>` in `view.collapsed`). It does not change the all-workspaces fold flag or group collapse map. Collapsing hides search, status filters, selection banner/list, and rows but keeps the toolbar and the independent Global pins, Functions, Plugins, and dock regions. The existing `rememberCollapsed` persistence rule applies to this new collapse key.
- **Locator settings**: `locateCurrentSession`, `locateSwitchWorkspace`, and `locateExpandCollapsed` default on and live in the existing Host config form under **Quick actions → Current session locator**. The two child switches hide while locating is off and restore with their values intact. Turning automatic switching or expansion off leaves the target untouched and shows a brief toast instead of forcing a state change.
- Each workspace keeps its own sort preference in `view.workspaceSortBy` (falling back to the all-workspaces sort); the all-workspaces sort is unchanged when sorting inside one workspace. Scroll positions are kept per scope (each workspace and each all-workspaces view) in an in-memory map and restored on switching, without extra store subscriptions or data requests.
- Normal rows use a real open button with a single-line ellipsis title and hover tooltip, plus a second metadata/subtitle line where that layout applies. Inside All-workspaces folders while time grouping is active, and inside single-workspace time groups, rows with time hidden (`smart`, `never`, or `hover`) switch to a 34 px (32 px compact) single-line layout: status dot, title, and shortened status on the right, with no second line and no inline workspace/folder context; the compact action rail reserves 50 px so hover buttons never overlay or shift the title. `always` keeps the two-line row with concrete time. Recent remains two-line in every mode: the title takes the full first line and the workspace subtitle sits alone on the second line (plus time only when the strategy shows it). Global pinned rows use a 40 px (38 px compact) two-line layout with title/workspace subtitle. Pin, overflow menu, and checkbox controls remain independent focus targets outside the open control. Ordinary-row and group-header actions are opacity-hidden but keep fixed hit slots; primary-fine-pointer desktops reveal them on hover/focus without layout movement. Only a device whose primary input is coarse and cannot hover keeps row/group actions persistently visible; compact rows also respect the global compact display mode.
- Only one animated chevron/collapse system is used; interface motion and `prefers-reduced-motion` disable transitions. Compact mode retains readable 13 px titles and 11 px metadata.
- The sort menu applies to ordinary sessions inside each group, folder group order, and unpinned workspace group order. Pinned workspaces stay first, above the time sections. Folder groups use their latest session activity for **Last updated**, their latest local visit for **Last visited**, and their creation time for **Created time**; empty folders sort last under **Last updated**, and this same group value determines the folder's top-level time bucket when `timeGroupsMode: 'all'`. Pinned sessions use their own `pinnedOrder` in global mode and in grouped workspace mode. Recent/single-workspace session buckets keep project pins above their time groups and sort ordinary rows within each bucket. In All workspaces, each top-level folder keeps its project pins first and its ordinary sessions in one flat sorted list, without inner time buckets; folders inside a time section keep their prior relative order. With grouping not active for a scope, the prior flat/sorted rendering is retained.
- The More menu shows the active view and sort in its parent labels and marks the selected submenu option with a check.
- **More → Multi-select** enters selection mode: a sticky banner shows the selected count, every session row gets a checkbox, clicking a row toggles it, and the bottom action bar archives, pins, moves to a folder, or exits. The menu row changes to **Exit multi-select** while the mode is active.
- Completion-unread reminders are persisted locally so a background completion survives a page reload. Opening the session or starting a new run clears the reminder.
- Created-time sorting uses the first time this browser observed a session, seeded from its last-updated time for sessions that predate the plugin. DSH's client summary does not expose a separate creation timestamp. Last-visited sorting uses a browser-local visit map (`STORAGE.visited`) updated only when the main-view session changes and seeded from the updated time for previously unobserved sessions; it does not add a data request or background subscription.
- Session time modes are resolved per row from `sessionTimeDisplay`, whether the row is inside a session time group or active All-workspaces folder time grouping, and whether it is pinned: `smart` hides grouped/folder repeated times and pinned-row times with an exact hover tooltip, `always` shows all, `never` hides all times and tooltips, and `hover` hides visible times everywhere with the exact tooltip. All-workspaces folder rows and single-workspace time-group rows are compact with title/status only; Recent stays two-line with the workspace as its small subtitle and hides concrete time while grouped. Pinned rows and the dock keep their independent two-line layout and follow the same time visibility mode; the dock has no grouping of its own, so smart shows dock times. Legacy `showUpdatedAt`/`timeGroupsHideRowTime` only feed migration.
- Folders, workspace pins, view mode, sort mode (including per-workspace sort preferences and the remembered all-workspaces view), filter, dock collapse, manual pin order, unread reminders, and local visit timestamps are browser-local preferences. Scroll positions are transient in-memory state retained per scope while `rememberScroll` is on. Multi-select selection is transient and is not written to storage. Native session pin IDs (`workspaces.pinnedSessionIds`), workspace names, titles, statuses, and archives remain Host-owned and are read live.
- Collapse state is stored in the existing browser-local view and dock stores. `rememberCollapsed` is the master switch: when off, collapse fields are excluded from storage while view mode, sort, filter, workspace scope, pinned order, and pins still persist. `pinPersistCollapsed` is the pinned-area-specific persistence switch. Each workspace/folder group, each single-workspace fold key, and each time-group fold key (`time-group:<bucket>`) is stored independently, so switching sessions, workspaces, sorting, filtering, or changing All workspaces' fold state does not reset it.
- The plugin never reads or rewrites the profile's `cordis.patch.yml`; configuration goes through the native config form.
- Stop results come from the native calls: success, partial failure, and failure reasons are reported in a toast. Stopping a session is composed from native endpoints because DSH has no single atomic "stop entire task" call; a small race window remains between queue removal, cancellation, and child interruption. Queue clearing runs when the main session is running; queue items with `context` placement are left untouched.

## Performance notes

- Session rows are built once per session/status/workspace change and shared by the sidebar and the dock; the dock no longer runs a second full aggregation pass.
- The normalized config object is memoized, so unrelated UI state changes (selection, toast, dialog) do not invalidate row and group memos.
- Folder and workspace grouping uses bucket maps instead of filtering the whole list once per group.
- The sidebar mount observer watches only the workspace region's child list, not the whole document subtree.
- Native region headers are plain DOM headers with a single scoped `MutationObserver` each; they only toggle CSS attributes and never re-render, move, or re-register third-party slot occupants. No polling or extra dependencies are added.
- Pinned rows are derived from the existing `allRows` memo; ordering is a small index map, duplicate filtering is a partition of the already filtered rows, and drag state is local to the sidebar. No extra session subscriptions, polling, or stored session content are added.
- Multi-select selection is transient and is not written to `localStorage` on every click.
- Stop requests use a small per-session guard and only subscribe to the existing session/status snapshots; no polling or extra model calls are added.

## Verification

```powershell
npm run check
```

The unit suite covers config defaults, unified primary-state counts, recent-view global scope and workspace restoration, local search combined with filters, compact counts, independent row controls, native/enhanced switching, render-failure fallback, native-search reveal and focus, native session/workspace menus, permissions, pin feedback and safe undo, settings dialog reuse, stop progress, plus the earlier pinning, grouping, collapse, and whole-task stop cases.

## Design references

The package is a fresh DSH 0.3.x bundle built around the session-deck idea. It follows the information hierarchy of DSH-Go, borrows the status aggregation and lightweight local-reminder approach from `running-sessions-float`, and keeps the session-deck focus on cross-workspace organization:

- [Timebro9999/dsh-session-deck](https://github.com/Timebro9999/dsh-session-deck)
- [yiliang114/dsh-session-deck](https://github.com/yiliang114/dsh-session-deck)
- [dongasai/running-sessions-float](https://github.com/dongasai/running-sessions-float)
