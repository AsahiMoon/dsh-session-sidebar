# dsh-session-sidebar

[中文](README.md) | **English**

A compact session sidebar for DeepSeek Harness (DSH). It brings workspaces, time groups, status filters, search, pins, folders, and current-session lookup together in one place.

> For DSH 0.3.x. Screenshots use synthetic demo data.

| Workspaces | Recent | Single workspace |
| --- | --- | --- |
| ![Workspaces view grouped by time and folder, with global pins and status filters](docs/screenshots/sidebar-demo-workspaces.png) | ![Recent view with a flat session list and collapsible time groups](docs/screenshots/sidebar-demo-recent.png) | ![Single-workspace view showing only that workspace and its time groups](docs/screenshots/sidebar-demo-workspace.png) |

## What it does

- **Browse sessions** — Switch between Workspaces and Recent in one click. Filter by All, Running, Pending, or Unread with live counts, and use the in-progress dock at the bottom to keep active work close.
- **Group by time** — Start with Today, This week, and Earlier in local time. Enable Yesterday and This month when useful, or turn grouping off for selected views. Time headings can be folded.
- **Pin what matters** — Global pins stay at the top; workspace pins stay with their workspace or at the top of its list. Drag to reorder, pin in bulk, and undo.
- **Search and locate** — Search session titles, workspace names, and chat content through DSH. Locate current session expands what is needed and scrolls to the open chat without reopening or reloading it.
- **Folders and manual order** — Create folders, drag sessions or workspaces into order, archive, pin, or move a multi-selection, view and restore archived sessions, and rename by double-clicking a title.
- **Less clutter** — Collapse workspaces, time groups, global pins, Functions, Plugins, and the dock independently. A folded workspace still shows live status counts.
- **Stop the whole task** — Stop session in the right-click menu cancels the main session and interrupts its subagents. Confirmation is on by default.
- **Return to the native sidebar anytime** — Switch back in settings. Narrow sidebars keep the native layout; if the enhanced view fails to render, the plugin falls back and offers a retry.

## Install

Requires DSH 0.3.x.

Install `dsh-session-sidebar` from the DSH plugin manager, or select this repository as a local plugin. Once enabled, the enhanced view is used by default when the sidebar is wide.

For local development and checks:

```powershell
npm ci --ignore-scripts
npm run check
npm run benchmark
```

`npm run check` runs syntax checks and the full unit test suite. `npm run benchmark` is an optional multi-session performance benchmark.

## Usage

The sidebar's **More (…)** menu gathers views, sorting, new folder, archived sessions, multi-select, and **Session sidebar settings**. The same settings page is available under **Settings → Session Control**:

| Section | What you can change |
| --- | --- |
| Session list | Enhanced / native sidebar, display density, subfolder workspace nesting, status filters, time groups and dimensions, session time, branch labels, and folding |
| Pins | Enable pins, default scope, workspace pins, drag ordering, global pin height, and whether global pins also remain in ordinary lists |
| Quick actions | Locate current session with automatic switching / expansion, session search, and right-click stop with confirmation |
| Advanced | In-progress dock, completion unread reminders, stable list order, scroll memory, motion, and restore defaults |

View, sort, folder, and collapse preferences are stored in the local browser. Turning the plugin off or returning to the native sidebar keeps them. Sessions, workspaces, archives, and native pin records remain managed by DSH.

## Notes

- Time uses the local timezone, with weeks starting on Monday. Sorting can use last activity, last visit, created time, or manual order.
- Global pins and ordinary lists are separate. By default a global pin appears only at the top; **Keep global pins in ordinary lists** also retains its copy in the owning list.
- When locating the current session, the plugin changes only what actually hides it: filters, collapsed regions, or workspace scope. It respects the automatic switch and expand switches.
- The plugin makes no model calls and does no network polling. Search, rename, archive, and stop use existing DSH services. If DSH content search is unavailable, the sidebar reports it.

## Files

| File | Purpose |
| --- | --- |
| `index.js` | Host entry and configuration definition |
| `client.js` | Sidebar, dock, settings page, and context-menu UI |
| `locale/` | Localized plugin title, description, and detail-page mapping |
| `docs/` | Concise detail page and demo screenshots |
| `test/`, `scripts/` | Tests and performance benchmark |
