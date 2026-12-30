import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
let definition
vm.runInNewContext(fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8'), {
  window: { __ModuleLoader__: { load(value) { definition = value } } },
  console, Date, setTimeout, clearTimeout, setInterval, clearInterval,
}, { filename: 'client.js' })
const noop = () => null
const plugin = definition.factory(id => id === 'react' ? new Proxy({}, { get: () => noop })
  : id === 'react-dom' ? { createPortal: noop } : new Proxy({}, { get: () => noop }))
const core = plugin.__test
const t = (key, vars) => core.translate(key, vars)
const now = Date.now()

function fixture(workspaceCount, sessionsPerWorkspace) {
  const items = []
  const ids = []
  const byId = {}
  const statuses = new Map()
  let seq = 0
  for (let w = 0; w < workspaceCount; w++) {
    const workspaceId = `workspace-${w}`
    const sessionIds = []
    for (let j = 0; j < sessionsPerWorkspace; j++) {
      const id = `session-${seq++}`
      ids.push(id)
      sessionIds.push(id)
      const updatedAt = now - (seq % 60) * 3_600_000 - (w % 13) * 60_000
      byId[id] = { id, displayTitle: `Session ${seq} ${w}`, updatedAt, gitBranch: `feature/topic-${w % 7}`, blank: false, retainedBy: {}, running: seq % 37 === 0 }
      statuses.set(id, { running: seq % 37 === 0, completionUnread: seq % 23 === 0, pendingInteraction: seq % 53 === 0 ? { kind: 'approval' } : undefined })
    }
    items.push({ workspaceId, title: `Workspace ${w}`, path: `C:/Projects/${workspaceId}`, sessionIds })
  }
  const workspaces = { items, pinnedSessionIds: ids.filter((_, index) => index % 41 === 0), archivedSessionIds: [] }
  const list = { phase: 'ready', ids, byId, projectionsBySession: {} }
  const config = core.normalizeConfig({ sessionTimeDisplay: 'always', timeGroupsMode: 'all' })
  const view = {
    viewMode: 'grouped', workspaceId: null, filter: 'all', sortBy: 'updated', pinnedWorkspaces: [],
    pinnedOrder: workspaces.pinnedSessionIds,
    pinScopes: Object.fromEntries(workspaces.pinnedSessionIds.map((id, index) => [id, index % 2 ? 'workspace' : 'global'])),
    pinnedMixedOrder: workspaces.pinnedSessionIds.map(id => core.globalPinToken('session', id)),
    collapsed: {},
  }
  return { workspaces, list, statuses, config, view, firstSeen: { seen: {} }, visited: { seen: {} } }
}

function pipeline(f, rows) {
  const selected = core.selectRows(rows, f.view, f.config, f.view.pinnedOrder, { unique: true })
  const pins = core.buildPinView(rows, selected, f.view, f.config, { unique: true })
  const groups = core.groupRows(pins.listRows, f.workspaces, { sortBy: 'updated', pinnedWorkspaces: [] }, f.config, { folders: [] }, t, { unique: true })
  return { selected, pins, groups }
}

test('cached row derivation reuses unaffected rows and instances across status-only updates', () => {
  const f = fixture(50, 20)
  const cache = { rows: new Map(), meta: null, result: null }
  const files = { folders: { folders: [] }, rememberedUnread: new Set(), t }
  const first = core.buildAllRows({ ...f, ...files, cache })
  assert.equal(first.length, 1000)
  assert.equal(core.buildAllRows({ ...f, ...files, cache }), first, 'identical inputs return the cached array instance')

  const changed = new Map(f.statuses)
  const hot = f.list.ids[10]
  changed.set(hot, { running: true, completionUnread: true, pendingInteraction: { kind: 'approval' } })
  const next = core.buildAllRows({ ...f, ...files, statuses: changed, cache })
  assert.notEqual(next, first, 'a real status change produces a fresh snapshot')
  assert.equal(next.length, first.length)
  let rebuilt = 0
  for (let index = 0; index < next.length; index++) {
    if (next[index].id === hot) {
      assert.notEqual(next[index], first[index])
      assert.equal(next[index].state.primary, 'pending')
      rebuilt++
    }
    else if (next[index] !== first[index]) rebuilt++
  }
  assert.equal(rebuilt, 1, 'only the changed session row gets a new object')
  assert.equal(core.buildAllRows({ ...f, ...files, statuses: changed, cache }), next)

  const narrower = core.buildAllRows({ ...f, ...files, statuses: changed, cache, includeArchived: true })
  assert.equal(narrower.length, 1000, 'an includeArchived toggle forces a fresh full derivation')
  const shorter = { ...f, list: { ...f.list, ids: f.list.ids.slice(0, 900) } }
  assert.equal(core.buildAllRows({ ...shorter, ...files, statuses: changed, cache }).length, 900)
  assert.equal(cache.rows.size, 900, 'removed sessions are pruned from the row cache')
})

function resetDiagnostics() {
  for (const key of Object.keys(core.GROUP_DIAGNOSTICS)) core.GROUP_DIAGNOSTICS[key] = 0
}

test('row cache fast path refreshes state without skipping title, unread, visit or annotation changes', () => {
  const f = fixture(4, 5)
  const files = { folders: { folders: [] }, rememberedUnread: new Set(), t }
  const cache = { rows: new Map(), meta: null, result: null }
  const first = core.buildAllRows({ ...f, ...files, cache })
  const total = first.length
  const hot = f.list.ids[0]
  const idle = f.list.ids[1]

  const statuses = new Map(f.statuses)
  statuses.set(hot, { running: true, completionUnread: false, pendingInteraction: undefined })
  resetDiagnostics()
  const running = core.buildAllRows({ ...f, ...files, statuses, cache })
  assert.notEqual(running, first)
  assert.equal(running.find(row => row.id === hot).state.primary, 'running')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, total)
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 0, 'a status-only publication uses cached structural fields')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheStateRebuilds, 1, 'only the session whose state signature changed rebuilds state')
  assert.equal(running.filter((row, index) => row !== first[index]).length, 1)

  // A fresh status object with identical values must not churn the row array.
  resetDiagnostics()
  const sameValueStatuses = new Map(statuses)
  sameValueStatuses.set(hot, { ...statuses.get(hot) })
  assert.equal(core.buildAllRows({ ...f, ...files, statuses: sameValueStatuses, cache }), running)
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheStateRebuilds, 0)
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 0)

  // A real title update after a fast-path publication still rebuilds that row.
  const titledList = {
    ...f.list,
    byId: { ...f.list.byId, [hot]: { ...f.list.byId[hot], displayTitle: 'Renamed after status' } },
  }
  resetDiagnostics()
  const titled = core.buildAllRows({ ...f, ...files, list: titledList, statuses: sameValueStatuses, cache })
  assert.equal(titled.find(row => row.id === hot).title, 'Renamed after status')
  assert.equal(titled.find(row => row.id === hot).state.primary, 'running')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1, 'the changed summary goes through the full row path')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, total - 1)

  // Remembered unread changes the same session state inputs without changing statuses.
  resetDiagnostics()
  const unreadSet = new Set([idle])
  const unread = core.buildAllRows({
    ...f, ...files, list: titledList, statuses: sameValueStatuses, rememberedUnread: unreadSet, cache,
  })
  assert.equal(unread.find(row => row.id === idle).state.primary, 'unread')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheStateRebuilds, 1)
  resetDiagnostics()
  const readAgain = core.buildAllRows({
    ...f, ...files, list: titledList, statuses: sameValueStatuses, rememberedUnread: new Set(), cache,
  })
  assert.notEqual(readAgain, unread)
  assert.notEqual(readAgain.find(row => row.id === idle).state.primary, 'unread')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheStateRebuilds, 1)

  // Annotations invalidate presentation independently of status.
  resetDiagnostics()
  const annotations = { items: { [hot]: { tags: ['urgent'], note: 'review', favorite: true, todo: true } } }
  const annotated = core.buildAllRows({
    ...f, ...files, list: titledList, statuses: sameValueStatuses, annotations, cache,
  })
  const marked = annotated.find(row => row.id === hot)
  assert.equal(marked.favorite, true)
  assert.equal(marked.todo, true)
  assert.deepEqual(marked.tags, ['urgent'])
  assert.equal(marked.note, 'review')
  assert.equal(marked.state.primary, 'running')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 0, 'a new annotation snapshot takes the full comparison path')
})

test('row cache fast path never reuses a stale visited time when visit sorting is enabled', () => {
  const f = fixture(2, 4)
  const files = { folders: { folders: [] }, rememberedUnread: new Set(), t }
  const cache = { rows: new Map(), meta: null, result: null }
  const target = f.list.ids[2]
  const first = core.buildAllRows({ ...f, ...files, visited: { seen: {} }, trackVisitedAt: false, cache })
  const visited = { seen: { [target]: 123 } }
  assert.equal(core.buildAllRows({ ...f, ...files, visited, trackVisitedAt: false, cache }), first,
    'an irrelevant visit during updated sorting keeps the row snapshot')
  const ordered = core.buildAllRows({ ...f, ...files, visited, trackVisitedAt: true, cache })
  assert.equal(ordered.find(row => row.id === target).visitedAt, 123, 'visited sorting reads the fresh timestamp')
  assert.notEqual(ordered.find(row => row.id === target), first.find(row => row.id === target))
  const laterVisited = { seen: { [target]: 456 } }
  core.buildAllRows({ ...f, ...files, visited: laterVisited, trackVisitedAt: false, cache })
  const orderedAgain = core.buildAllRows({ ...f, ...files, visited: laterVisited, trackVisitedAt: true, cache })
  assert.equal(orderedAgain.find(row => row.id === target).visitedAt, 456,
    'leaving visited sorting must not let the fast path freeze the previous visit timestamp')
})

test('row cache fast path defers to the full state signature for subagent catalogs', () => {
  const f = fixture(1, 3)
  const parent = f.list.ids[0]
  const child = 'child-session'
  f.list.projectionsBySession = { [parent]: { values: { subagentCatalog: [{ id: child }] } } }
  f.statuses.set(child, { running: false, completionUnread: false, pendingInteraction: undefined })
  const files = { folders: { folders: [] }, rememberedUnread: new Set(), t }
  const cache = { rows: new Map(), meta: null, result: null }
  const first = core.buildAllRows({ ...f, ...files, cache })
  const statuses = new Map(f.statuses)
  statuses.set(child, { running: true, completionUnread: false, pendingInteraction: undefined })
  resetDiagnostics()
  const next = core.buildAllRows({ ...f, ...files, statuses, cache })
  assert.equal(next.find(row => row.id === parent).state.childRunning, true)
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1, 'catalog parents always recompute child running state')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 2)
})

test('100, 1000, and 5000-session pipelines remain bounded and preserve unique counts', () => {
  for (const [workspaces, perWorkspace] of [[10, 10], [50, 20], [100, 50]]) {
    const f = fixture(workspaces, perWorkspace)
    const total = workspaces * perWorkspace
    const cache = { rows: new Map(), meta: null, result: null }
    const files = { folders: { folders: [] }, rememberedUnread: new Set(), t }
    const rows = core.buildAllRows({ ...f, ...files, cache })
    assert.equal(rows.length, total)
    assert.equal(new Set(rows.map(row => row.id)).size, total)
    const started = performance.now()
    for (let round = 0; round < 4; round++) {
      const statuses = new Map(f.statuses)
      const hot = f.list.ids[round]
      statuses.set(hot, { running: false, completionUnread: false, pendingInteraction: round % 2 ? { kind: 'plan' } : undefined })
      const nextRows = core.buildAllRows({ ...f, ...files, statuses, cache })
      assert.equal(nextRows.length, total)
      const result = pipeline(f, nextRows)
      assert.equal(result.selected.counts.all, total)
      assert.equal(new Set(result.groups.flatMap(group => group.rows.map(row => row.id))).size, total - f.workspaces.pinnedSessionIds.filter(id => f.view.pinScopes[id] === 'global').length)
      assert.equal(result.pins.globalPinnedRows.length + result.pins.workspacePinnedRows.length, f.workspaces.pinnedSessionIds.length)
      const active = nextRows.filter(row => row.archived !== true && core.primaryState(row.state) !== 'idle')
      const dock = core.sortRows(active, 'updated', f.config, f.view.manualSessionOrder)
      assert.equal(dock.length, active.length)
    }
    const elapsed = performance.now() - started
    assert.ok(elapsed < 5000, `${total}-session warm pipeline should stay well under 5s; took ${elapsed.toFixed(1)}ms`)
  }
})
