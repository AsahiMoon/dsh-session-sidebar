import z from '@deepseek-ai/schemastery'

/**
 * Every field is volatile: the browser settings page writes through the
 * native config form, and the client reads the accepted value live. No field
 * needs a plugin restart.
 */
const bool = (defaultValue, description) => z.boolean()
  .default(defaultValue)
  .description(description)
  .volatile()
const text = (defaultValue, description) => z.string()
  .default(defaultValue)
  .description(description)
  .volatile()

export const Config = z.object({
  enabled: bool(true, 'Show the Session Control sidebar and dock instead of the native workspace browser.'),
  compact: bool(true, 'Legacy compact-display preference kept for migration; superseded by displayDensity.'),
  displayDensity: text('compact', 'Display density: compact (default, 28px session rows), standard (34px session rows), or relaxed (42px session rows). Legacy compact and comfortable values migrate unless displayDensity is explicitly set.'),
  showSessionBranch: bool(true, 'Show the current git branch on the right side of session rows when branch metadata is available.'),
  animations: bool(true, 'Allow interface transitions and motion in Session Control surfaces.'),

  showFilters: bool(true, 'Show the status filter bar above the session list.'),
  showCounts: bool(true, 'Show status counts beside filters and in the dock.'),
  showViewSwitch: bool(true, 'Offer grouped-by-workspace and flat session views in the More menu.'),
  showSortMenu: bool(true, 'Offer recent-activity, recent-visit, created-time, and manual sorting in the More menu.'),
  defaultViewMode: text('grouped', 'Default all-workspaces view for fresh or reset local state: grouped workspaces or flat recent sessions.'),
  defaultFilter: text('all', 'Default filter for fresh local state: all, running, pending, unread, favorite, or todo.'),
  workspaceIcons: bool(true, 'Allow custom Emoji icons for workspaces, keyed by workspace ID. Right-click a workspace to choose one or restore the default folder icon.'),
  providerIcons: bool(true, 'Show provider and model brand marks before session titles when DSH exposes a model selection or provider projection. Purely informational; no network lookup or selection writes.'),
  replyPreviewMode: text('none', 'Recent-answer preview: none (default), hover, or inline. Only the last existing assistant text is shown, loaded on demand without model calls.'),
  previewSessionLimit: text('5', 'Number of ordinary sessions initially shown inside an expanded workspace or folder: 3, 5, 8, or 10.'),
  timeGroupsMode: text('all', 'Local time grouping mode: off, recent, recent-single, or all views (default). Explicit legacy timeGroupsRecent/timeGroupsSingle preferences remain honored until this field is explicitly set.'),
  sessionTimeDisplay: text('smart', 'Session row time display: smart (hide repeated time inside time groups), always, never, or hover. Legacy showUpdatedAt/timeGroupsHideRowTime preferences are honored until this field is explicitly set.'),
  sessionSearch: bool(true, 'Offer the local session search button and field in the sidebar toolbar.'),
  stableOrder: bool(true, 'Keep established row order stable when timestamps change in the background; sort changes, filters, search, workspace switches, and main-view navigation establish a new order.'),
  rememberScroll: bool(true, 'Remember each list scope scroll position while the plugin stays mounted.'),
  sessionTabs: bool(true, 'Collect opened, non-archived sessions as local tabs, up to 100 ordinary tabs. New profiles use a vertical list inside the enhanced sidebar above the workspace list; top keeps the horizontal strip above the conversation, and off removes ordinary tabs. Turning this off hides the tab controls but keeps saved tabs, layout, close history, and shortcuts.'),
  showSubagentTabs: bool(false, 'Show subagent tabs. Hidden subagents are parked and never counted against the ordinary tab capacity. Saved subagent tabs return when space permits without replacing other tabs.'),
  tabsLayout: text('left', 'Session tab layout: left (vertical sidebar tabs, default for new profiles), top (horizontal strip above the conversation), or off. Existing profiles without this field keep their legacy top layout and floating coordinates.'),
  tabsPresentation: text('merged', 'Vertical tab presentation: merged (global pins form the pinned group first, then other open tabs, one entry per session, replacing the separate global pinned region) or separate (a pinned group and open tabs are shown independently, while the separate global pinned region remains).'),
  tabsSort: text('open', 'Order of ordinary vertical tabs: open (opening order, default), mru (most recently visited), or updated (most recent session update).'),
  tabsMaxVisible: text('5', 'Number of ordinary vertical tabs visible without scrolling: 2 to 100, default 5. Extra tabs scroll inside the region; this is not the total tab capacity.'),
  restoreClosedTabs: bool(true, 'Keep the last 30 closed ordinary tabs and allow restoring them in their original position.'),
  tabShortcuts: bool(true, 'Enable the plugin-owned tab shortcut layer. Rebinding is stored per device; Ctrl+W starts disabled on Windows desktop because the native page.close keeps priority.'),
  tabsShowRunning: bool(true, 'Show running and pending state marks on vertical tabs.'),
  tabsShowWorkspace: bool(true, 'Show the owning workspace name on vertical tabs when space permits.'),
  tabsShowModel: bool(false, 'Show provider/model badges on vertical tabs when the host exposes selection metadata.'),
  backgroundEnhancement: text('follow', 'Plugin-local background surface: follow (host default), light, medium, or custom. Only this plugin region uses a translucent theme background; wallpapers stay untouched.'),
  backgroundOpacity: text('72', 'Custom local background opacity from 0 to 100 percent. Used only when backgroundEnhancement is custom.'),
  // Legacy time-group toggles remain accepted for lossless normalization/migration, but the settings page uses timeGroupsMode.
  timeGroupsRecent: bool(true, 'Group sessions by Today, Yesterday, This week, This month, and Earlier in the all-workspaces Recent view.'),
  timeGroupsSingle: bool(true, 'Group sessions by Today, Yesterday, This week, This month, and Earlier in the single-workspace list.'),
  timeGroupsCollapsible: bool(true, 'Show a lightweight fold control on time group headings while time grouping is enabled.'),
  timeGroupToday: bool(true, 'Include the Today bucket in time-grouped lists.'),
  timeGroupYesterday: bool(false, 'Include the Yesterday bucket in time-grouped lists. Off by default to match the curated client bucket set.'),
  timeGroupWeek: bool(true, 'Include the This week bucket in time-grouped lists.'),
  timeGroupMonth: bool(false, 'Include the This month bucket in time-grouped lists. Off by default to match the curated client bucket set.'),
  timeGroupEarlier: bool(true, 'Include the Earlier bucket in time-grouped lists.'),
  // Legacy time-display toggle; sessionTimeDisplay supersedes it after explicit selection.
  timeGroupsHideRowTime: bool(true, 'Legacy hide-repeated-row-times preference; superseded by sessionTimeDisplay when explicitly set.'),
  locateCurrentSession: bool(true, 'Show the locate-current-session button in the workspace toolbar.'),
  locateSwitchWorkspace: bool(true, 'Allow locating the current session to switch to its workspace when it is not currently shown.'),
  locateExpandCollapsed: bool(true, 'Allow locating the current session to expand collapsed groups, the workspace list, or the pinned area.'),
  showWorkspaceName: bool(true, 'Show the workspace name on session rows and dock rows.'),
  nestSubfolderWorkspaces: bool(true, 'When one workspace directory is inside another workspace directory, nest the child workspace beneath its parent. Turn off to keep workspaces flat.'),
  showUpdatedAt: bool(true, 'Legacy always-hidden time preference; superseded by sessionTimeDisplay when explicitly set.'),
  completionUnread: bool(true, 'Keep completed-but-unread sessions visible as reminders.'),

  pinSessions: bool(true, 'Enable session pinning. Disabling hides pin UI while keeping existing pin records.'),
  pinMode: text('global', 'Default pin scope for a new pin action: global, workspace, or auto (recommended from the current view). It only sets the initial choice and never restricts manual scope selection.'),
  pinShowWorkspace: bool(true, 'Legacy compatibility field. The separate global pinned rows always show their owning workspace as weakened right-side text; the visible setting was removed. Vertical tabs use tabsShowWorkspace separately.'),
  pinDragSort: bool(true, 'Allow dragging pinned sessions to change pin order independently of ordinary sorting.'),
  pinPersistCollapsed: bool(true, 'Remember whether the separate global pinned area is collapsed across reloads.'),
  pinHideDuplicates: bool(true, 'Legacy hide-global-pin-duplicates preference retained for lossless migration; superseded by pinKeepGlobalDuplicates.'),
  pinKeepGlobalDuplicates: bool(false, 'Keep globally pinned sessions in ordinary workspace, Recent and single-workspace lists in addition to their globally pinned rows. Off by default so global pins are shown only once.'),
  pinMaxHeight: text('auto', 'Maximum height of the separate global pinned area: auto, 120, 180, or 260 (pixels).'),
  pinWorkspaces: bool(true, 'Enable pinning workspace folders to priority positions at the top of the ordinary workspace list. Pinned workspaces remain ordinary folders.'),

  collapseWorkspaces: bool(true, 'Enable collapsing the whole workspace list under a Workspaces header.'),
  collapseIndividualWorkspaces: bool(true, 'Allow collapsing each workspace or folder group independently.'),
  collapseFunctions: bool(true, 'Enable collapsing the native global navigation panel list.'),
  collapsePlugins: bool(true, 'Enable collapsing the native plugin action area. Third-party plugin components stay mounted.'),
  collapsePinned: bool(true, 'Enable independently collapsing the separate global pinned region (shown under separate tab presentation or top/off tab layouts).'),
  collapseDock: bool(true, 'Enable independently collapsing the Active sessions dock.'),
  rememberCollapsed: bool(true, 'Automatically save region and per-workspace collapse state and restore it across reloads and restarts.'),

  dockEnabled: bool(true, 'Show the Active sessions dock above the sidebar footer.'),
  dockDisplayMode: text('auto', 'Active sessions display mode: auto (default, shown only while sessions are active), always (a compact title row even when idle), or hidden (never rendered).'),
  dockHideWhenEmpty: bool(false, 'Legacy empty-state switch kept for migration. Explicit dockDisplayMode supersedes it.'),
  dockNarrowBadge: bool(true, 'Show a compact active-session count badge when the main sidebar is in narrow icon mode.'),
  dockCounts: bool(true, 'Show running, pending, and unread counts in the dock header.'),
  dockPersistCollapsed: bool(true, 'Remember whether the dock is collapsed across reloads.'),

  stopSession: bool(true, 'Offer Stop session in the session context menu. Stopping a session stops its main task and all of its subagents.'),
  confirmStop: bool(true, 'Ask for confirmation before any stop action.'),
  hideUnavailableStop: bool(true, 'Hide stop actions that are unavailable in the current run state.'),
})

export function apply() {}
