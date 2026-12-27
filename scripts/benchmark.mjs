import fs from 'node:fs'
import vm from 'node:vm'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'

const clientPath = process.env.DSH_CLIENT || fileURLToPath(new URL('../client.js', import.meta.url))
const source = fs.readFileSync(clientPath, 'utf8')
let definition
vm.runInNewContext(source, { window: { __ModuleLoader__: { load(value) { definition = value } } }, console, Date, setInterval, clearInterval, setTimeout, clearTimeout })
const noop = () => null
const plugin = definition.factory(id => id === 'react' ? new Proxy({}, { get: () => noop }) : id === 'react-dom' ? { createPortal: noop } : new Proxy({}, { get: () => noop }))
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
  const view = { viewMode: 'grouped', workspaceId: null, filter: 'all', sortBy: 'updated', pinnedWorkspaces: [], pinnedOrder: workspaces.pinnedSessionIds, pinScopes: Object.fromEntries(workspaces.pinnedSessionIds.map((id, i) => [id, i % 2 ? 'workspace' : 'global'])), collapsed: {} }
  return { workspaces, list, statuses, firstSeen, visited, config, view }
}

function time(label, fn, rounds = 5) {
  fn()
  const samples = []
  for (let i = 0; i < rounds; i++) {
    const t0 = performance.now()
    fn()
    samples.push(performance.now() - t0)
  }
  samples.sort((a, b) => a - b)
  console.log(label.padEnd(34), 'median', samples[Math.floor(samples.length / 2)].toFixed(2), 'ms', 'min', samples[0].toFixed(2))
}

for (const [wc, spw] of [[60, 30], [120, 30], [180, 30]]) {
  const f = fixture(wc, spw)
  console.log(`\n--- ${wc} workspaces, ${wc * spw} sessions ---`)
  let rows
  time('buildAllRows', () => { rows = core.buildAllRows({ ...f, rememberedUnread: new Set(), folders: { folders: [] }, t }) })
  let derived
  time('selectRows', () => { derived = core.selectRows(rows, f.view, f.config, f.view.pinnedOrder) })
  let pinView
  time('buildPinView', () => { pinView = core.buildPinView(rows, derived, f.view, f.config) })
  let groups
  time('groupRows', () => { groups = core.groupRows(pinView.listRows, f.workspaces, { sortBy: 'updated', pinnedWorkspaces: [] }, f.config, { folders: [] }, t) })
  time('sortRows', () => { core.sortRows(rows, 'updated', f.config) })
  time('buildTimeGroups', () => { core.buildTimeGroups(derived.rows, 'updated', now) })
  time('countRowStates', () => { core.countRowStates(rows) })
  time('selectRows+pinView+groups', () => {
    const d = core.selectRows(rows, f.view, f.config, f.view.pinnedOrder)
    const p = core.buildPinView(rows, d, f.view, f.config)
    core.groupRows(p.listRows, f.workspaces, { sortBy: 'updated', pinnedWorkspaces: [] }, f.config, { folders: [] }, t)
  })
}
