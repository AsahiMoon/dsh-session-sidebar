# dsh-session-sidebar

[中文](README.md) | **English**

A compact session sidebar for DeepSeek Harness (DSH). It organizes workspaces, time groups, status filters, pins, search, folders, activity, and context actions in one place. Current version: **0.33.0**.

> For DSH 0.3.x. Screenshots use synthetic demo data.

| Workspaces | Recent | Single workspace |
| --- | --- | --- |
| ![Workspaces view grouped by time and folder, with global pins and status filters](docs/screenshots/sidebar-demo-workspaces.png) | ![Recent view with a flat session list and collapsible time groups](docs/screenshots/sidebar-demo-recent.png) | ![Single-workspace view showing only that workspace and its time groups](docs/screenshots/sidebar-demo-workspace.png) |

## Highlights

- **Independent browse views** — Keep the single toolbar toggle between Workspaces and Recent. Each view remembers its status filter, ordinary-list/workspace folds, and scroll position; only the global session pinned region shares its fold across views. Opening a Recent session never exits Recent; returning to the previous workspace view restores its position.
- **Three independent pin mechanisms** — Global session pins alone populate the separate top area. Workspace pins only move workspace folders to priority positions in the ordinary folder list. Workspace-scoped session pins only sort sessions inside their owning folder. Changing one never rewrites another; one session can be both globally and workspace-scoped pinned and then appears in both places.
- **Direct, explicit, confirmation-free controls** — Session rows keep separate Workspace pin (workspace-tree glyph) and Global pin (pin glyph) buttons, and workspace folder rows keep a direct pin button. Inactive buttons appear on hover or keyboard focus; active buttons stay visible in the theme accent and reserve space so titles, times, and branches do not jump. Tooltips name the exact scope. Clicks toggle immediately. Stop session and Stop subagents remain context-menu actions only.
- **Global pins show sessions only** — The top region is the only separate pin area. It contains no workspace folder, uses no mixed workspace tokens, and is independent of current workspace/view, status/archive filters, search, time grouping, and ordinary sorting. Global sessions stay in their manual pin order without time grouping, and always show their owning workspace as weakened right-side text. The region starts expanded, remembers only explicit folds, and keeps that fold across views and workspaces. Search only filters the ordinary area below and never hides these sessions.
- **A pinned workspace is just a priority folder** — Pinned workspaces appear as the first ordinary folder rows, before every regular time group, with no “Pinned workspaces” heading, separate region, wrapper style, or duplicate folder. They use the exact same row component, fold, session count, live status hints, new-session button, Show more, and drag behavior as other folders; only the active pin glyph differs. They leave their normal time group to avoid duplicates and return to the appropriate bucket when unpinned. Multiple pinned workspaces keep a stable custom priority independent of session timestamps and can be reordered by dragging their folder rows. They remain first with time grouping off; Recent shows no workspace folders, and single-workspace views show no other pinned workspaces.
- **Workspace-scoped pins only sort inside their folder** — Workspace-pinned sessions lead the rows inside their own folder, with no “Pinned sessions” subgroup, heading, or special style; the existing pin glyph and accent distinguish them. In a single-workspace view they sit at the top of that workspace's list before time headings, unaffected by updated-time sorting. In grouped folders they precede ordinary siblings and ordinary siblings are not time-partitioned. Recent has no workspace folder, so it gets no workspace-pinned top area and these rows remain ordinary time/sort members. A dual-pinned session appears once in the top global area and once inside its owning folder.
- **Folds, deduplication, and legacy data** — The global session region starts expanded and changes only on explicit user folding. Ordinary workspaces (including priority folders), time groups, activity, Functions, and Plugins retain per-view/scoped folds. Workspace-scoped pins no longer use a cross-view special fold key. Only global-only session pins follow Keep duplicate pinned objects in ordinary lists. Native context menus remain backup pin entry points and share state/undo with buttons and More. Failed native writes never look successful, and undoing a second session pin removes only the newly added scope. Legacy globally pinned workspace records migrate automatically: membership and priority become folder sorting, an existing `pinned-workspace:<id>` fold merges into the ordinary `workspace:<id>` key when present, original records are retained, and no folder remains in the global area.
- **Context menus share pin logic and undo** — The native session menu offers two independent scope actions with active states. More menu, bulk pinning, and direct buttons share the same transitions and undo. Failed native writes no longer look successful. Undoing a second pin removes only the newly added scope while preserving the original pin.
- **Time and folds** — Today / This week / Earlier by default, with optional Yesterday and This month. Ordinary folders (including priority folders outside time buckets), time groups, and activity fold per view; the global session pinned region shares its fold across views. Search, status, archive filters, and locating apply to priority folders as ordinary list members: locating expands the needed time bucket, folder ancestry, and Show more controls. A global pinned session target is always located from the top region without clearing search below. Legacy settings migrate, and new views use ordinary-region defaults instead of inheriting another view's temporary folds.
- **Optional recent-answer preview** — Off by default; choose hover or inline in Recent. Only the last valid existing assistant text is shown, with reasoning, tool calls, code fences, and formatting noise removed. No model call, summary generation, polling, or local preview storage. Entries are keyed by session ID and invalidated by `updatedAt`; the in-memory cache holds at most 120 entries with at most 3 concurrent reads.
- **Workspace Emoji** — Right-click a workspace to change its icon, search the built-in Emoji set or pick a recent one, and restore the default folder. Icons are stored by workspace ID, stay independent for duplicate titles, and are shared by workspace rows, pinned workspaces, and the selector. The expand/collapse arrow is never replaced. The feature can be disabled in settings.
- **Activity component and display modes** — Recognizes approval, plan review, answer waits, running main sessions, running subagents, completed-unread, and idle. Pending beats running, running beats unread; subagents aggregate into their parent. Pending is amber, running green, completed-unread blue. Compact counts sit on the right; folding keeps title, counts, and arrow. The default Auto mode shows the component only while something is active. Always keeps one title line while idle without a “nothing in progress” message. Hidden renders no component, no footer placeholder, and no narrow-rail badge. Hiding never affects top status filters, counts, or task state; returning activity respects manual collapse.
- **Unified region headers and folding** — Functions, global pins, all workspaces, activity, and plugins share a `SectionHeader` / common region style: a left arrow, region icon, 14px title, and right-aligned counts or actions in a 32px transparent row with a light divider. Clicking the title toggles folding; internal actions do not. Only the global session pinned region shares folds across views, while ordinary workspaces (pinned or not), time groups, activity, Functions and Plugins remain independent and old keys stay compatible. Time groups keep their distinct calendar, rule, and right arrow. Host-owned Functions/Plugins are adapted locally without replacing host components.
- **Native context actions** — Rename, mark unread, fork, and archive stay in DSH's native session menu rather than being duplicated. The plugin adds pin actions and runtime-only Stop session / Stop all subagents (the latter interrupts only that parent's running children). Its workspace contribution adds global pin, change icon, new session, expand all, and collapse all.
- **Native fallback** — Return to the original sidebar in settings. The narrow icon rail keeps native behavior with only an activity badge; render failures fall back and offer Retry.

## Install

Requires DSH 0.3.x. Install `dsh-session-sidebar` from the DSH plugin manager, or select this repository as a local plugin. The enhanced sidebar is the default on wide sidebars.

```powershell
npm ci --ignore-scripts
npm run check
npm run benchmark
```

`npm run check` runs syntax checks and all tests, including 100 / 1000 / 5000-session cache and performance regressions. `npm run benchmark` reports cold, incremental status-update, activity, and cached-pipeline timings for 100–5400 sessions. Timings depend on the machine and are not hard assertions.

## Settings

The sidebar **More (…)** menu contains views, sorting, folders, archived sessions, multi-select, and **Session sidebar settings**. The same page is under **Settings → Session Control**:

| Section | Contents |
| --- | --- |
| General & layout | Sidebar mode, default session view and status filter, density, remembering views and scroll positions, fold memory |
| Sessions & workspaces | Global pinned area and its children (scope, pinned workspaces, dragging, height), hide duplicate pinned objects, workspace icons, recent-answer preview, default visible session count, subfolder nesting, time groups and dimensions, relative time, branch labels, status filters |
| Activity | Enable activity component, workspace names, completed-unread reminders, detailed status, in-progress display mode (Auto / Always / Hidden), narrow badge, folding and persistence |
| Advanced | Performance and compatibility options start folded (stable order, motion, region folds, locate/search/stop switches), followed by Restore defaults |

Dependent low-frequency options appear only while their parent is enabled, and hidden child preferences retain their values. View, sort, folder, Emoji, fold, and unread-reminder preferences stay in the local browser. Sessions, workspaces, archives, and native pin records remain managed by DSH.

## Limitations

- Time uses the local timezone and weeks start on Monday. Created time, last activity, last visit, and manual order keep distinct meanings.
- Previews rely on the DSH `sessions.using` / already-open session event window; they inspect only the last valid assistant text and never walk older history. Failed reads silently show no preview and are not retried for the same `updatedAt`; a changed timestamp tries again.
- Stop session still stops the whole task (main session, pending queues, running subagents). Stop all subagents is a separate child-only action for the selected parent. Native rename, unread, fork, and archive are not duplicated.
- The plugin makes no model calls and adds no polling or second status store. Search, rename, archive, and stop use DSH services; an unavailable content-search service is reported.

See [implementation notes](docs/IMPLEMENTATION.md) for architecture, reference-project differences, and benchmark results, and [CHANGELOG](CHANGELOG.md) for version notes.

## Files

| File | Purpose |
| --- | --- |
| `index.js` | Host entry and 59 volatile configuration fields |
| `client.js` | Sidebar, activity component, preview cache, settings, and context menus |
| `locale/` | Plugin title, description, and detail-page mapping |
| `docs/` | One-image plugin detail, implementation notes, and screenshots |
| `test/` | Pure, render, interaction, host-injection, and performance regressions |
| `scripts/benchmark.mjs` | Reproducible synthetic benchmark |
