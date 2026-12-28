import fs from 'node:fs'
import vm from 'node:vm'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'

const clientPath = process.env.DSH_CLIENT || fileURLToPath(new URL('../client.js', import.meta.url))
const source = fs.readFileSync(clientPath, 'utf8')
let definition
vm.runInNewContext(source, {
  window: { __ModuleLoader__: { load(value) { definition = value } } },
  console, Date, setInterval, clearInterval, setTimeout, clearTimeout,
})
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
  const firstSeen = {}
  const visited = {}
  let seq = 0
  for (let w = 0; w < workspaceCount; w++) {
    const workspaceId = `workspace-${w}`
    const path = w === 0 ? 'C:/Projects/root' : `C:/Projects/root/packages/${workspaceId}`
    const sessionIds = []
    for (let j = 0; j < sessionsPerWorkspace; j++) {
      const id = `session-${seq++}`
      ids.push(id)
      sessionIds.push(id)
      const updatedAt = now - (seq % 60) * 3_600_000 - (w % 13) * 60_000
      byId[id] = { id, displayTitle: `Session ${seq} ${w}`, updatedAt, gitBranch: `feature/topic-${w % 7}`, blank: false, retainedBy: {}, running: seq % 37 === 0 }
      statuses.set(id, { running: seq % 37 === 0, completionUnread: seq % 23 === 0, pendingInteraction: seq % 53 === 0 ? { kind: 'approval' } : undefined })
      firstSeen[id] = updatedAt - 86400000
      visited[id] = updatedAt
    }
    items.push({ workspaceId, title: `Workspace ${w}`, path, sessionIds })
  }
  const workspaces = { items, pinnedSessionIds: ids.filter((_, i) => i % 41 === 0), archivedSessionIds: [] }
  const list = { phase: 'ready', ids, byId, projectionsBySession: {} }
  const config = core.normalizeConfig({ sessionTimeDisplay: 'always' })
  const view = {
    viewMode: 'grouped', workspaceId: null, filter: 'all', sortBy: 'updated', pinnedWorkspaces: [],
    pinnedOrder: workspaces.pinnedSessionIds,
    pinScopes: Object.fromEntries(workspaces.pinnedSessionIds.map((id, i) => [id, i % 2 ? 'workspace' : 'global'])),
    collapsed: {},
  }
  return { workspaces, list, statuses, firstSeen, visited, config, view }
}

function time(label, fn, rounds = 9) {
  for (let i = 0; i < 2; i++) fn()
  const samples = []
  for (let i = 0; i < rounds; i++) {
    if (typeof globalThis.gc === 'function') globalThis.gc()
    const t0 = performance.now()
    fn()
    samples.push(performance.now() - t0)
  }
  samples.sort((a, b) => a - b)
  console.log(label.padEnd(36), 'median', samples[Math.floor(samples.length / 2)].toFixed(2), 'ms', 'min', samples[0].toFixed(2))
}

const cases = [[10, 10], [50, 20], [60, 30], [100, 50], [120, 30], [180, 30]]
for (const [workspaceCount, sessionsPerWorkspace] of cases) {
  const f = fixture(workspaceCount, sessionsPerWorkspace)
  console.log(`\n--- ${workspaceCount} workspaces, ${workspaceCount * sessionsPerWorkspace} sessions ---`)
  const files = { folders: { folders: [] }, rememberedUnread: new Set(), t }
  let rows
  time('buildAllRows (cold-stable)', () => { rows = core.buildAllRows({ ...f, ...files }) })
  let derived
  time('selectRows', () => { derived = core.selectRows(rows, f.view, f.config, f.view.pinnedOrder) })
  let pinView
  time('buildPinView', () => { pinView = core.buildPinView(rows, derived, f.view, f.config) })
  let groups
  time('groupRows', () => {
    groups = core.groupRows(pinView.listRows, f.workspaces, { sortBy: 'updated', pinnedWorkspaces: [] }, f.config, { folders: [] }, t)
  })
  time('sortRows', () => { core.sortRows(rows, 'updated', f.config) })
  time('buildTimeGroups', () => { core.buildTimeGroups(derived.rows, 'updated', now) })
  time('countRowStates', () => { core.countRowStates(rows) })
  time('selectRows+pinView+groups', () => {
    const d = core.selectRows(rows, f.view, f.config, f.view.pinnedOrder)
    const p = core.buildPinView(rows, d, f.view, f.config)
    core.groupRows(p.listRows, f.workspaces, { sortBy: 'updated', pinnedWorkspaces: [] }, f.config, { folders: [] }, t)
  }, 7)

  // Runtime path: one status publication creates a new Map and flips one row.
  // buildAllRows keeps every unaffected row object and returns the previous
  // result array when no visible field changed.
  let statuses = f.statuses
  const hotId = f.list.ids[1]
  const cache = { rows: new Map(), meta: null, result: null }
  const initial = core.buildAllRows({ ...f, ...files, statuses, cache })
  // Prepare immutable host-style snapshots before the timer: the host creates
  // a new Map on a status publication, while this benchmark measures only the
  // plugin derivation and UI-facing pipeline that follows.
  const variants = Array.from({ length: 30 }, (_, index) => {
    const next = new Map(statuses)
    const active = index % 2 === 0
    next.set(hotId, { running: active, completionUnread: active, pendingInteraction: undefined })
    return next
  })
  let variantIndex = 0
  let incrementalRows = initial
  time('buildAllRows incremental one-row', () => {
    statuses = variants[variantIndex++]
    incrementalRows = core.buildAllRows({ ...f, ...files, statuses, cache })
  })
  if (incrementalRows === initial) throw new Error('benchmark fixture did not exercise a changed row')
  let reusedRows = initial
  time('buildAllRows cached no-op', () => {
    reusedRows = core.buildAllRows({ ...f, ...files, statuses, cache })
  })
  if (reusedRows !== incrementalRows) throw new Error('cached buildAllRows should reuse the unchanged result')

  time('cached rows + optimized pipeline', () => {
    statuses = variants[variantIndex++]
    const nextRows = core.buildAllRows({ ...f, ...files, statuses, cache })
    const d = core.selectRows(nextRows, f.view, f.config, f.view.pinnedOrder, { unique: true })
    const p = core.buildPinView(nextRows, d, f.view, f.config, { unique: true })
    core.groupRows(p.listRows, f.workspaces, { sortBy: 'updated', pinnedWorkspaces: [] }, f.config, { folders: [] }, t, { unique: true })
  }, 7)

  const dockView = { ...f.view, filter: 'all', workspaceId: null, archivedFilter: 'hide' }
  time('dock legacy full selectRows', () => {
    core.selectRows(rows, dockView, f.config, f.view.pinnedOrder)
  })
  time('dock active filter then sort', () => {
    const active = rows.filter(row => row.archived !== true && core.primaryState(row.state) !== 'idle')
    core.sortRows(active, 'updated', f.config, f.view.manualSessionOrder)
  }, 7)
}
