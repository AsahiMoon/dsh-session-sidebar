import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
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
const BASE = Date.now()

function resetDiagnostics() {
  for (const key of Object.keys(core.GROUP_DIAGNOSTICS)) core.GROUP_DIAGNOSTICS[key] = 0
}

function makeRows(count) {
  const rows = []
  for (let index = 0; index < count; index++) {
    const id = `s${String(index).padStart(4, '0')}`
    rows.push({
      id,
      title: `Session ${id}`,
      workspaceId: `w${String(Math.floor(index / 10)).padStart(2, '0')}`,
      workspaceName: 'Workspace',
      folderId: index % 17 === 0 ? 'f0' : index % 19 === 0 ? 'f1' : null,
      updatedAt: BASE - (index % 17) * 3_600_000 - Math.floor(index / 10) * 45_000,
      createdAt: BASE - (index % 23) * 86_400_000 - Math.floor(index / 10) * 60_000,
      visitedAt: BASE - (index % 13) * 3_600_000 - Math.floor(index / 10) * 30_000,
      pinnedSession: index % 29 === 0,
      pinRank: index % 29 === 0 ? Math.floor(index / 29) : -1,
      archived: false,
      favorite: index % 13 === 0,
      todo: index % 17 === 0,
      state: { primary: index % 9 === 0 ? 'running' : index % 11 === 0 ? 'unread' : 'idle' },
      branch: 'feature/test',
    })
  }
  return rows
}

function makeWorkspaces(rows) {
  const byWorkspace = new Map()
  for (const row of rows) {
    if (!row.workspaceId) continue
    const list = byWorkspace.get(row.workspaceId) || []
    list.push(row.id)
    byWorkspace.set(row.workspaceId, list)
  }
  return {
    items: Array.from(byWorkspace, ([workspaceId, sessionIds]) => ({
      workspaceId, title: `Workspace ${workspaceId}`, path: `C:/Projects/${workspaceId}`, sessionIds,
    })),
    pinnedSessionIds: rows.filter(row => row.pinnedSession).map(row => row.id),
    archivedSessionIds: [],
  }
}

function makeContext(rows, overrides = {}) {
  const workspaces = makeWorkspaces(rows)
  const pinnedOrder = workspaces.pinnedSessionIds
  return {
    workspaces,
    folders: {
      folders: [
        { id: 'f0', name: 'Folder zero', createdAt: BASE - 20 * 86_400_000 },
        { id: 'f1', name: 'Folder one', createdAt: BASE - 10 * 86_400_000 },
      ],
    },
    config: core.normalizeConfig({ pinSessions: true, pinWorkspaces: true, ...overrides.config }),
    view: {
      viewMode: 'grouped', workspaceId: null, filter: 'all', sortBy: 'updated',
      pinnedWorkspaces: [], manualWorkspaceOrder: [], manualSessionOrder: [],
      pinnedOrder,
      pinScopes: Object.fromEntries(pinnedOrder.map((id, index) => [id, index % 2 ? 'workspace' : 'global'])),
      collapsed: {},
      ...overrides.view,
    },
  }
}

test('selectRows reuses only the validated natural permutation and still rebuilds counts, pins and row refs', () => {
  const rows = makeRows(240)
  const context = makeContext(rows)
  const cache = {}
  const options = { unique: true, cache }
  const first = core.selectRows(rows, context.view, context.config, context.view.pinnedOrder, options)
  assert.deepEqual(first.rows.map(row => row.id), core.sortRows(rows, 'updated', context.config).map(row => row.id),
    'the warm result is the same natural updated order')

  resetDiagnostics()
  const statusIds = new Set([rows[5].id, rows[7].id, rows[53].id])
  const statusRows = rows.map(row => statusIds.has(row.id)
    ? { ...row, state: { primary: row.id === rows[5].id ? 'pending' : row.id === rows[7].id ? 'unread' : 'running' } }
    : row)
  statusRows[17] = { ...statusRows[17], favorite: true, todo: true }
  const next = core.selectRows(statusRows, context.view, context.config, context.view.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, 0, 'a state-only update does not materialize a full sort')
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsReuses, statusRows.length)
  assert.deepEqual(next.rows.map(row => row.id), first.rows.map(row => row.id), 'natural order is unchanged')
  assert.notEqual(next.rows, first.rows)
  assert.notEqual(next.pinnedRows, first.pinnedRows)
  assert.notEqual(next.rest, first.rest)
  for (const row of next.rows) {
    assert.equal(row, statusRows.find(candidate => candidate.id === row.id), 'every output row is the newly supplied object')
  }
  const fresh = core.selectRows(statusRows, context.view, context.config, context.view.pinnedOrder, { unique: true, cache: false })
  assert.deepEqual(next.counts, fresh.counts)
  assert.deepEqual(next.markCounts, fresh.markCounts)
  assert.deepEqual(next.rows.map(row => row.id), fresh.rows.map(row => row.id))
  assert.deepEqual(next.pinnedRows.map(row => row.id), fresh.pinnedRows.map(row => row.id))
  assert.deepEqual(next.rest.map(row => row.id), fresh.rest.map(row => row.id))
  assert.equal(next.counts.pending, 1)
  assert.equal(next.counts.running, fresh.counts.running)
  assert.equal(next.counts.unread, fresh.counts.unread)
  assert.ok(next.markCounts.favorite >= 2)
  assert.ok(next.markCounts.todo >= 2)
  assert.ok(next.pinnedRows.every(row => row.pinnedSession === true))
  assert.ok(next.rest.every(row => row.pinnedSession !== true))

  // Pinning and native pin-rank changes keep the natural time order cache but
  // must rebuild the pinned/rest partitions from the new row values.
  const pinnedId = rows.find(row => row.pinnedSession).id
  const newlyPinned = rows.find(row => !row.pinnedSession).id
  const rankId = rows.filter(row => row.pinnedSession)[1].id
  const pinRows = rows.map(row => row.id === pinnedId ? { ...row, pinnedSession: false }
    : row.id === newlyPinned ? { ...row, pinnedSession: true, pinRank: 1000 }
      : row.id === rankId ? { ...row, pinRank: 9999 } : row)
  resetDiagnostics()
  const pinResult = core.selectRows(pinRows, context.view, context.config, context.view.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, 0)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsReuses, rows.length)
  const freshPin = core.selectRows(pinRows, context.view, context.config, context.view.pinnedOrder, { unique: true, cache: false })
  assert.deepEqual(pinResult.pinnedRows.map(row => row.id), freshPin.pinnedRows.map(row => row.id),
    'native pin rank and pinned membership changes are not frozen by the order cache')
  assert.deepEqual(pinResult.rest.map(row => row.id), freshPin.rest.map(row => row.id))
  assert.ok(pinResult.pinnedRows.some(row => row === pinRows.find(candidate => candidate.id === newlyPinned)))
  assert.ok(pinResult.rest.some(row => row === pinRows.find(candidate => candidate.id === pinnedId)))

  // Reordering the pin list invalidates the conservative pin-sort identity;
  // pinned rows follow the new order while natural row order stays correct.
  const reorderedView = { ...context.view, pinnedOrder: [...context.view.pinnedOrder].reverse() }
  resetDiagnostics()
  const repinned = core.selectRows(pinRows, reorderedView, context.config, reorderedView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, rows.length, 'changed pin sorting falls back to a full natural sort')
  const freshRepinned = core.selectRows(pinRows, reorderedView, context.config, reorderedView.pinnedOrder, { unique: true, cache: false })
  assert.deepEqual(repinned.pinnedRows.map(row => row.id), freshRepinned.pinnedRows.map(row => row.id))
  assert.deepEqual(repinned.rows.map(row => row.id), freshRepinned.rows.map(row => row.id))
  assert.notEqual(repinned.pinnedRows[0], pinResult.pinnedRows[0])
})

test('selectRows invalidates by active sort key, mode, filter and manual order instead of freezing natural order', () => {
  const rows = makeRows(48).map((row, index) => index % 7 === 0 || index % 19 === 0
    ? { ...row, state: { primary: index % 11 === 0 ? 'pending' : 'running' } } : row)
  const context = makeContext(rows)
  const cache = {}
  const options = { unique: true, cache }
  const baseView = context.view
  core.selectRows(rows, baseView, context.config, baseView.pinnedOrder, options)

  resetDiagnostics()
  const updatedRows = rows.map((row, index) => index === 4 ? { ...row, updatedAt: BASE + 90_000_000 } : row)
  const updatedResult = core.selectRows(updatedRows, baseView, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, rows.length, 'a changed active updatedAt key forces a real sort')
  assert.equal(updatedResult.rows[0].id, updatedRows[4].id)
  assert.equal(updatedResult.rows.find(row => row.id === updatedRows[4].id), updatedRows[4])

  resetDiagnostics()
  const createdRows = updatedRows.map((row, index) => index === 6 ? { ...row, createdAt: BASE + 100_000_000 } : row)
  const createdIgnored = core.selectRows(createdRows, baseView, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, 0, 'createdAt is not a dependency of updated sorting')
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsReuses, rows.length)
  assert.equal(createdIgnored.rows.find(row => row.id === createdRows[6].id), createdRows[6])

  const byCreated = { ...baseView, sortBy: 'created' }
  resetDiagnostics()
  const createdFirst = core.selectRows(createdRows, byCreated, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, rows.length, 'switching sort mode always computes its natural order')
  assert.equal(createdFirst.rows[0].id, createdRows[6].id)
  resetDiagnostics()
  const updatedIgnored = createdRows.map((row, index) => index === 2 ? { ...row, updatedAt: BASE - 500_000_000 } : row)
  const byCreatedAgain = core.selectRows(updatedIgnored, byCreated, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, 0, 'updatedAt is not a dependency of created sorting')
  assert.equal(byCreatedAgain.rows.find(row => row.id === updatedIgnored[2].id), updatedIgnored[2])
  resetDiagnostics()
  const createdChanged = updatedIgnored.map((row, index) => index === 9 ? { ...row, createdAt: BASE + 200_000_000 } : row)
  const createdSorted = core.selectRows(createdChanged, byCreated, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, rows.length)
  assert.equal(createdSorted.rows[0].id, createdChanged[9].id)

  const byVisited = { ...baseView, sortBy: 'visited' }
  resetDiagnostics()
  core.selectRows(createdChanged, byVisited, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, rows.length)
  resetDiagnostics()
  const visitedIgnored = createdChanged.map((row, index) => index === 3 ? { ...row, updatedAt: BASE - 700_000_000 } : row)
  core.selectRows(visitedIgnored, byVisited, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, 0)
  resetDiagnostics()
  const visitedChanged = visitedIgnored.map((row, index) => index === 10 ? { ...row, visitedAt: BASE + 100_000_000 } : row)
  const visitedSorted = core.selectRows(visitedChanged, byVisited, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, rows.length, 'a changed active visitedAt key forces sorting')
  assert.equal(visitedSorted.rows[0].id, visitedChanged[10].id)

  const manualOrder = rows.map(row => row.id).filter((_, index) => index % 3 !== 0).reverse()
  const manualView = { ...baseView, sortBy: 'manual', manualSessionOrder: manualOrder }
  resetDiagnostics()
  const manualFirst = core.selectRows(rows, manualView, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, rows.length)
  assert.deepEqual(manualFirst.rows.map(row => row.id), core.sortRows(rows, 'manual', context.config, manualOrder).map(row => row.id))
  resetDiagnostics()
  const manualState = rows.map((row, index) => index === 1 ? { ...row, state: { primary: 'pending' } } : row)
  const sameManualValues = { ...manualView, manualSessionOrder: [...manualOrder] }
  const manualStateResult = core.selectRows(manualState, sameManualValues, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, 0, 'state-only updates reuse manual order with equal values')
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsReuses, rows.length)
  assert.deepEqual(manualStateResult.rows.map(row => row.id), manualFirst.rows.map(row => row.id))
  resetDiagnostics()
  const reorderedManual = [manualOrder.at(-1), ...manualOrder.slice(0, -1)]
  const manualReorderedView = { ...manualView, manualSessionOrder: reorderedManual }
  const manualReordered = core.selectRows(manualState, manualReorderedView, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, rows.length, 'changed manualOrder recomputes rather than reusing positions')
  assert.equal(manualReordered.rows[0].id, reorderedManual[0])
  assert.deepEqual(manualReordered.rows.map(row => row.id),
    core.sortRows(manualState, 'manual', context.config, reorderedManual).map(row => row.id))

  const pendingView = { ...baseView, filter: 'pending' }
  resetDiagnostics()
  const pendingFirst = core.selectRows(rows, pendingView, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, pendingFirst.rows.length)
  assert.ok(pendingFirst.rows.length > 0 && pendingFirst.rows.length < rows.length)
  assert.ok(pendingFirst.rows.every(row => row.state.primary === 'pending'))
  resetDiagnostics()
  const idleState = rows.map((row, index) => index === 1 ? { ...row, favorite: true } : row)
  const pendingSame = core.selectRows(idleState, pendingView, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, 0, 'non-filter fields may change while the filtered ID set stays identical')
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsReuses, pendingFirst.rows.length)
  assert.deepEqual(pendingSame.counts, pendingFirst.counts)
  assert.equal(pendingSame.markCounts.favorite, pendingFirst.markCounts.favorite + 1)
  resetDiagnostics()
  const leaveIndex = rows.findIndex(row => row.state.primary === 'pending')
  const leftPending = idleState.map((row, index) => index === leaveIndex ? { ...row, state: { primary: 'idle' } } : row)
  const afterLeave = core.selectRows(leftPending, pendingView, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, pendingFirst.rows.length - 1,
    'a filtered-out row invalidates the cached permutation')
  assert.equal(afterLeave.counts.pending, pendingFirst.counts.pending - 1)
  assert.equal(afterLeave.rows.some(row => row.id === rows[leaveIndex].id), false)
  resetDiagnostics()
  const shown = core.selectRows(leftPending, { ...pendingView, filter: 'all' }, context.config, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, rows.length, 'switching the filter always establishes the new scope')
  assert.equal(shown.rows.length, rows.length)
  resetDiagnostics()
  core.selectRows(leftPending, { ...pendingView, filter: 'running' }, { ...context.config, showFilters: false }, baseView.pinnedOrder, options)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, rows.length)
})

test('selectRows refuses unsafe permutations for duplicate IDs or missing IDs and always matches sortRows', () => {
  const base = makeRows(12)
  const context = makeContext(base)
  const cache = {}
  const duplicated = [...base.slice(0, 6), ...base.slice(0, 6)]
  resetDiagnostics()
  const first = core.selectRows(duplicated, context.view, context.config, context.view.pinnedOrder, { unique: true, cache })
  assert.equal(first.rows.length, duplicated.length)
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, duplicated.length, 'duplicate IDs cannot be placed by a unique-ID cache')
  resetDiagnostics()
  const second = core.selectRows(duplicated, context.view, context.config, context.view.pinnedOrder, { unique: true, cache })
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, duplicated.length)
  assert.deepEqual(second.rows, first.rows, 'stable tie order for equal IDs remains identical')
  const withMissing = [...base, { ...base[0], id: undefined }]
  resetDiagnostics()
  const missing = core.selectRows(withMissing, { ...context.view, filter: 'all' }, context.config, context.view.pinnedOrder, { unique: true, cache })
  assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, withMissing.length)
  assert.deepEqual(missing.rows.map(row => row.id), core.sortRows(withMissing, 'updated', context.config).map(row => row.id))
})

function groupIndex(groups) {
  const index = new Map()
  const visit = group => {
    index.set(group.key, group)
    for (const child of group.children || []) visit(child)
  }
  for (const group of groups) visit(group)
  return index
}

function shape(groups) {
  return groups.map(group => ({
    key: group.key,
    type: group.type,
    title: group.title,
    count: group.count,
    pinned: group.pinned === true,
    parent: group.parentWorkspaceId ?? null,
    sortValue: group.sortValue,
    rows: group.rows.map(row => row.id),
    children: shape(group.children || []),
  }))
}

function makeGroupFixture() {
  const rows = []
  const add = (id, workspaceId, folderId, updatedAt, extra = {}) => {
    rows.push({
      id, title: `Row ${id}`, workspaceId, workspaceName: workspaceId || '', folderId,
      updatedAt, createdAt: updatedAt - 86_400_000, visitedAt: updatedAt + 20_000,
      pinnedSession: false, pinRank: -1, archived: false, favorite: false, todo: false,
      state: { primary: 'idle' }, branch: 'feature/cache', ...extra,
    })
  }
  for (let i = 0; i < 12; i++) add(`a${i}`, 'childA', null, BASE - i * 3_600_000 - 3_000_000)
  for (let i = 0; i < 12; i++) add(`c${i}`, 'childC', null, BASE - i * 4_000_000 - 8_000_000)
  for (let i = 0; i < 8; i++) add(`d${i}`, 'childD', null, BASE - i * 5_000_000 - 9_000_000)
  for (let i = 0; i < 10; i++) add(`o${i}`, 'other', null, BASE - i * 2_500_000 - 1_000_000)
  for (let i = 0; i < 6; i++) add(`f${i}`, null, 'f0', BASE - i * 7_000_000 - 2_000_000)
  for (let i = 0; i < 4; i++) add(`g${i}`, null, 'f1', BASE - i * 9_000_000 - 11_000_000)
  for (let i = 0; i < 4; i++) add(`u${i}`, null, null, BASE - i * 6_000_000 - 4_000_000)
  const workspaces = {
    items: [
      { workspaceId: 'root', title: 'Root', path: 'C:/work/root', sessionIds: [] },
      { workspaceId: 'childA', title: 'Child A', path: 'C:/work/root/alpha', sessionIds: rows.filter(row => row.workspaceId === 'childA').map(row => row.id) },
      { workspaceId: 'childB', title: 'Child B', path: 'C:/work/root/beta', sessionIds: [] },
      { workspaceId: 'childC', title: 'Child C', path: 'C:/work/root/beta/deep', sessionIds: rows.filter(row => row.workspaceId === 'childC').map(row => row.id) },
      { workspaceId: 'childD', title: 'Child D', path: 'C:/work/root/beta/deep/leaf', sessionIds: rows.filter(row => row.workspaceId === 'childD').map(row => row.id) },
      { workspaceId: 'other', title: 'Other', path: 'C:/work/other', sessionIds: rows.filter(row => row.workspaceId === 'other').map(row => row.id) },
      { workspaceId: 'emptyPin', title: 'Empty pinned', path: 'C:/work/empty', sessionIds: [] },
      { workspaceId: 'emptyHidden', title: 'Empty hidden', path: 'C:/work/hidden', sessionIds: [] },
    ],
    pinnedSessionIds: [],
    archivedSessionIds: [],
  }
  const folders = {
    folders: [
      { id: 'f0', name: 'Folder zero', createdAt: BASE - 30 * 86_400_000 },
      { id: 'f1', name: 'Folder one', createdAt: BASE - 10 * 86_400_000 },
    ],
  }
  const config = core.normalizeConfig({ pinSessions: true, pinWorkspaces: true, nestSubfolderWorkspaces: true })
  const view = {
    sortBy: 'updated', pinnedWorkspaces: ['other'], showEmptyPinned: true,
    manualWorkspaceOrder: [], forceVisibleWorkspaces: [],
  }
  return { rows, workspaces, folders, config, view }
}

test('cached groupRows shares unchanged groups and rows, rebuilds only changed subtrees and matches the pure function', () => {
  const fixture = makeGroupFixture()
  const cache = {}
  const run = (rows, view = fixture.view, config = fixture.config, folders = fixture.folders) => core.groupRows(
    rows, fixture.workspaces, view, config, folders, t, { unique: true, cache },
  )
  const pure = (rows, view = fixture.view, config = fixture.config, folders = fixture.folders) => core.groupRows(
    rows, fixture.workspaces, view, config, folders, t, { unique: true },
  )
  const previous = run(fixture.rows)
  assert.deepEqual(shape(previous), shape(pure(fixture.rows)))
  const before = groupIndex(previous)
  const repeated = run(fixture.rows)
  assert.notEqual(repeated, previous)
  assert.deepEqual(shape(repeated), shape(previous))
  const repeatedIndex = groupIndex(repeated)
  for (const [key, group] of before) {
    assert.equal(repeatedIndex.get(key), group, `${key} reuses its group object for identical inputs`)
    assert.equal(repeatedIndex.get(key).rows, group.rows, `${key} reuses its member array`)
  }
  assert.equal(repeatedIndex.get('workspace:root').rows, before.get('workspace:root').rows,
    'an empty parent keeps its own shared rows array')
  assert.equal(repeatedIndex.get('workspace:childB').rows, before.get('workspace:childB').rows,
    'an empty intermediate parent keeps its own shared rows array')
  assert.equal(before.get('workspace:root').sortValue, Math.max(before.get('workspace:childA').sortValue, before.get('workspace:childB').sortValue),
    'an empty parent derives its value from children, which can themselves be empty parents')
  assert.equal(before.get('workspace:childB').sortValue, before.get('workspace:childC').sortValue)
  assert.equal(previous[0].key, 'workspace:other')
  assert.equal(previous[0].pinned, true)

  // A status-only row replacement changes one leaf and its required ancestor
  // wrappers; siblings, folders, ungrouped rows, and their arrays stay shared.
  const target = fixture.rows.find(row => row.id === 'a3')
  const statusRows = fixture.rows.map(row => row === target ? { ...row, state: { primary: 'pending' } } : row)
  const afterStatus = run(statusRows)
  assert.deepEqual(shape(afterStatus), shape(pure(statusRows)))
  const statusIndex = groupIndex(afterStatus)
  for (const [key, group] of repeatedIndex) {
    const changed = key === 'workspace:childA' || key === 'workspace:root'
    if (changed) assert.notEqual(statusIndex.get(key), group, `${key} is rebuilt when its member/child changed`)
    else assert.equal(statusIndex.get(key), group, `${key} stays shared after a sibling status change`)
  }
  assert.notEqual(statusIndex.get('workspace:childA').rows, repeatedIndex.get('workspace:childA').rows)
  assert.equal(statusIndex.get('workspace:root').rows, repeatedIndex.get('workspace:root').rows,
    'an ancestor keeps its stable own-rows array even when its children wrapper is new')
  assert.equal(statusIndex.get('workspace:childA').rows.find(row => row.id === 'a3'), statusRows.find(row => row.id === 'a3'))
  assert.equal(statusIndex.get('workspace:childA').rows.find(row => row.id === 'a0'), repeatedIndex.get('workspace:childA').rows.find(row => row.id === 'a0'))

  // A real timestamp change in a nested leaf updates its value and every empty
  // ancestor value/order; unaffected branches keep their object identity.
  const stampTarget = statusRows.find(row => row.id === 'c2')
  const stampRows = statusRows.map(row => row === stampTarget ? { ...row, updatedAt: BASE + 90_000_000 } : row)
  const afterStamp = run(stampRows)
  assert.deepEqual(shape(afterStamp), shape(pure(stampRows)))
  const stampIndex = groupIndex(afterStamp)
  for (const [key, group] of statusIndex) {
    const changed = ['workspace:childC', 'workspace:childB', 'workspace:root'].includes(key)
    if (changed) assert.notEqual(stampIndex.get(key), group, `${key} reflects the real descendant timestamp`)
    else assert.equal(stampIndex.get(key), group, `${key} remains shared through a timestamp update elsewhere`)
  }
  assert.ok(stampIndex.get('workspace:childC').sortValue > statusIndex.get('workspace:childC').sortValue)
  assert.ok(stampIndex.get('workspace:childB').sortValue > statusIndex.get('workspace:childB').sortValue)
  assert.ok(stampIndex.get('workspace:root').sortValue > statusIndex.get('workspace:root').sortValue)
  assert.equal(stampIndex.get('workspace:childC').children[0], statusIndex.get('workspace:childD'))
  assert.equal(stampIndex.get('workspace:childD'), statusIndex.get('workspace:childD'))
  assert.equal(stampIndex.get('workspace:root').rows, statusIndex.get('workspace:root').rows)
  assert.equal(stampIndex.get('workspace:childB').rows, statusIndex.get('workspace:childB').rows)

  // Moving a session to another workspace rebuilds only source, destination,
  // and the source ancestor wrappers. No old group/count remains cached.
  const moved = stampRows.find(row => row.id === 'a8')
  const movedRows = stampRows.map(row => row === moved ? { ...row, workspaceId: 'other', workspaceName: 'Other' } : row)
  const afterMove = run(movedRows)
  assert.deepEqual(shape(afterMove), shape(pure(movedRows)))
  const moveIndex = groupIndex(afterMove)
  for (const [key, group] of stampIndex) {
    const changed = ['workspace:childA', 'workspace:root', 'workspace:other'].includes(key)
    if (changed) assert.notEqual(moveIndex.get(key), group, `${key} changes when a session moves in/out`)
    else assert.equal(moveIndex.get(key), group, `${key} is untouched by an unrelated move`)
  }
  assert.equal(moveIndex.get('workspace:childA').count, stampIndex.get('workspace:childA').count - 1)
  assert.equal(moveIndex.get('workspace:other').count, stampIndex.get('workspace:other').count + 1)
  assert.equal(moveIndex.get('workspace:childA').rows.some(row => row.id === 'a8'), false)
  assert.ok(moveIndex.get('workspace:other').rows.some(row => row.id === 'a8' && row.workspaceId === 'other'))
  assert.equal(moveIndex.get('workspace:root').sortValue, Math.max(
    moveIndex.get('workspace:childA').sortValue, moveIndex.get('workspace:childB').sortValue,
  ))

  // Search/filter membership changes are real rows changes: drop one leaf row,
  // rebuild its wrappers, then restore it without reviving stale cached groups.
  const filteredRows = movedRows.filter(row => row.id !== 'd6')
  const afterFilter = run(filteredRows)
  assert.deepEqual(shape(afterFilter), shape(pure(filteredRows)))
  const filterIndex = groupIndex(afterFilter)
  for (const key of ['workspace:childD', 'workspace:childC', 'workspace:childB', 'workspace:root']) {
    assert.notEqual(filterIndex.get(key), moveIndex.get(key), `${key} updates when search removes a descendant row`)
  }
  assert.equal(filterIndex.get('workspace:childD').count, moveIndex.get('workspace:childD').count - 1)
  for (const [key, group] of moveIndex) {
    if (!['workspace:childD', 'workspace:childC', 'workspace:childB', 'workspace:root'].includes(key)) {
      assert.equal(filterIndex.get(key), group, `${key} is not rebuilt for another group's filtered membership`)
    }
  }
  const afterRestore = run(movedRows)
  assert.deepEqual(shape(afterRestore), shape(pure(movedRows)))
  assert.equal(groupIndex(afterRestore).get('workspace:childD').count, moveIndex.get('workspace:childD').count,
    'restoring the complete membership restores the complete count with no stale filtered rows')
})

test('cached groupRows invalidates sort modes, workspace pins, folder changes and nesting configuration', () => {
  const fixture = makeGroupFixture()
  const cache = {}
  const run = (rows, view = fixture.view, config = fixture.config, folders = fixture.folders) => core.groupRows(
    rows, fixture.workspaces, view, config, folders, t, { unique: true, cache },
  )
  const pure = (rows, view = fixture.view, config = fixture.config, folders = fixture.folders) => core.groupRows(
    rows, fixture.workspaces, view, config, folders, t, { unique: true },
  )
  const first = run(fixture.rows)
  const firstIndex = groupIndex(first)
  for (const sortBy of ['created', 'visited', 'manual']) {
    const view = { ...fixture.view, sortBy, manualWorkspaceOrder: ['childC', 'other', 'root'] }
    const sorted = run(fixture.rows, view)
    assert.deepEqual(shape(sorted), shape(pure(fixture.rows, view)), `${sortBy} ordering matches the uncached function`)
    const sortedIndex = groupIndex(sorted)
    for (const [key, group] of firstIndex) {
      assert.notEqual(sortedIndex.get(key), group, `${sortBy} rebuilds stale sortValue/children/order state`)
    }
    const again = run(fixture.rows, { ...view, manualWorkspaceOrder: [...view.manualWorkspaceOrder] })
    assert.deepEqual(shape(again), shape(sorted))
    for (const [key, group] of sortedIndex) assert.equal(groupIndex(again).get(key), group, `${sortBy} repeats reuse equal values`)
  }
  // Seed the updated-sort cache again before testing within-mode changes.
  run(fixture.rows)
  const baseline = run(fixture.rows)
  const baseIndex = groupIndex(baseline)

  const pinnedOrder = ['emptyPin', 'other']
  const pinnedView = { ...fixture.view, pinnedWorkspaces: pinnedOrder, showEmptyPinned: true }
  const pinned = run(fixture.rows, pinnedView)
  assert.deepEqual(shape(pinned), shape(pure(fixture.rows, pinnedView)))
  const pinnedIndex = groupIndex(pinned)
  assert.deepEqual(pinned.filter(group => group.pinned === true).map(group => group.workspaceId), pinnedOrder)
  assert.ok(pinnedIndex.get('workspace:other'))
  assert.equal(pinnedIndex.get('workspace:emptyPin').count, 0)
  assert.equal(pinnedIndex.get('workspace:emptyHidden'), undefined)
  for (const [key, group] of baseIndex) {
    if (key === 'workspace:other') {
      assert.equal(pinnedIndex.get(key), group, 'a still-pinned workspace can share its object while the roots array reorders it')
    }
    else assert.equal(pinnedIndex.get(key), group, `${key} is not rebuilt when another workspace pin scope changes`)
  }
  const unpinnedView = { ...fixture.view, pinnedWorkspaces: [], showEmptyPinned: true }
  const unpinned = run(fixture.rows, unpinnedView)
  assert.deepEqual(shape(unpinned), shape(pure(fixture.rows, unpinnedView)))
  assert.equal(unpinned.some(group => group.workspaceId === 'emptyPin'), false)
  assert.equal(unpinned.find(group => group.workspaceId === 'other').pinned, false)
  assert.notEqual(groupIndex(unpinned).get('workspace:other'), pinnedIndex.get('workspace:other'))

  const renamedFolders = { folders: fixture.folders.folders.map(folder => folder.id === 'f0' ? { ...folder, name: 'Renamed zero' } : folder) }
  const renamed = run(fixture.rows, fixture.view, fixture.config, renamedFolders)
  assert.deepEqual(shape(renamed), shape(pure(fixture.rows, fixture.view, fixture.config, renamedFolders)))
  assert.equal(groupIndex(renamed).get('folder:f0').title, 'Renamed zero')
  assert.notEqual(groupIndex(renamed).get('folder:f0'), groupIndex(unpinned).get('folder:f0'))
  assert.equal(groupIndex(renamed).get('folder:f1'), groupIndex(unpinned).get('folder:f1'))
  const folderRows = fixture.rows.map(row => row.id === 'u0' ? { ...row, folderId: 'f0', workspaceId: null } : row)
  const inFolder = run(folderRows, fixture.view, fixture.config, fixture.folders)
  assert.deepEqual(shape(inFolder), shape(pure(folderRows, fixture.view, fixture.config, fixture.folders)))
  assert.equal(groupIndex(inFolder).get('folder:f0').count, groupIndex(renamed).get('folder:f0').count + 1)
  assert.equal(groupIndex(inFolder).get('ungrouped').count, groupIndex(renamed).get('ungrouped').count - 1)
  assert.notEqual(groupIndex(inFolder).get('folder:f0'), groupIndex(renamed).get('folder:f0'))
  assert.notEqual(groupIndex(inFolder).get('ungrouped'), groupIndex(renamed).get('ungrouped'))

  const flatNesting = { ...fixture.config, nestSubfolderWorkspaces: false }
  run(fixture.rows, fixture.view, flatNesting)
  const unnested = run(fixture.rows, fixture.view, flatNesting)
  assert.deepEqual(shape(unnested), shape(pure(fixture.rows, fixture.view, flatNesting)))
  for (const group of unnested.flatMap(group => [group, ...(group.children || [])])) {
    if (group.type === 'workspace') {
      assert.equal(group.parentWorkspaceId, null)
      assert.deepEqual(group.children, [])
    }
  }
  assert.ok(unnested.some(group => group.key === 'workspace:childD'), 'nesting off surfaces descendants at root instead of under parents')

  // A corrupted/outdated cache entry is ignored in favour of the fresh inputs.
  const staleCache = { last: { sortBy: 'updated', byKey: new Map() } }
  const oldGroup = firstIndex.get('workspace:childA')
  staleCache.last.byKey.set('workspace:childA', { ...oldGroup, title: 'stale title', rows: fixture.rows.filter(row => row.workspaceId === 'childA').reverse() })
  const afterStale = core.groupRows(fixture.rows, fixture.workspaces, fixture.view, fixture.config, fixture.folders, t, { unique: true, cache: staleCache })
  assert.deepEqual(shape(afterStale), shape(pure(fixture.rows)))
  assert.equal(groupIndex(afterStale).get('workspace:childA').title, 'Child A')
})

test('cached groupRows deduplicates repeated input rows exactly like the pure function', () => {
  const fixture = makeGroupFixture()
  const duplicateRows = [...fixture.rows, fixture.rows[0], { ...fixture.rows[1] }, { ...fixture.rows[0], updatedAt: BASE + 500_000 }]
  const cache = {}
  const run = (rows, options = { cache }) => core.groupRows(
    rows, fixture.workspaces, fixture.view, fixture.config, fixture.folders, t, options,
  )
  const first = run(duplicateRows)
  assert.deepEqual(shape(first), shape(core.groupRows(
    duplicateRows, fixture.workspaces, fixture.view, fixture.config, fixture.folders, t,
  )))
  const seen = new Set()
  let duplicates = 0
  for (const group of groupIndex(first).values()) {
    for (const row of group.rows) {
      if (seen.has(row.id)) duplicates++
      seen.add(row.id)
    }
  }
  assert.equal(duplicates, 0, 'non-unique mode keeps one row per session ID and first occurrence wins')
  assert.equal(seen.size, fixture.rows.length)
  const repeated = run(duplicateRows)
  assert.deepEqual(shape(repeated), shape(first))
  for (const [key, group] of groupIndex(first)) assert.equal(groupIndex(repeated).get(key), group)

  const changedDuplicate = run([...duplicateRows, { ...fixture.rows[3], state: { primary: 'running' } }])
  assert.deepEqual(shape(changedDuplicate), shape(core.groupRows(
    [...duplicateRows, { ...fixture.rows[3], state: { primary: 'running' } }],
    fixture.workspaces, fixture.view, fixture.config, fixture.folders, t,
  )))
  assert.equal(groupIndex(changedDuplicate).get('workspace:childA'), groupIndex(first).get('workspace:childA'),
    'a later duplicate with the same ID is deduplicated away before grouping and cannot invalidate the winner')

  // options.unique=true explicitly trusts the caller's already-unique rows.
  // If a caller breaks that contract with duplicate IDs, grouping still counts
  // every supplied row and the cache uses row identity, not the ID alone.
  const trusting = { unique: true, cache: {} }
  const duplicatesKept = run(duplicateRows, trusting)
  assert.deepEqual(shape(duplicatesKept), shape(core.groupRows(
    duplicateRows, fixture.workspaces, fixture.view, fixture.config, fixture.folders, t, { unique: true },
  )))
  assert.equal(groupIndex(duplicatesKept).get('workspace:childA').count, groupIndex(first).get('workspace:childA').count + 3)
  const duplicatesAgain = run(duplicateRows, trusting)
  for (const [key, group] of groupIndex(duplicatesKept)) assert.equal(groupIndex(duplicatesAgain).get(key), group)
  const oneDuplicateChanged = duplicateRows.map((row, index) => index === duplicateRows.length - 1 ? { ...row, state: { primary: 'pending' } } : row)
  const duplicatesUpdated = run(oneDuplicateChanged, trusting)
  assert.deepEqual(shape(duplicatesUpdated), shape(core.groupRows(
    oneDuplicateChanged, fixture.workspaces, fixture.view, fixture.config, fixture.folders, t, { unique: true },
  )))
  assert.notEqual(groupIndex(duplicatesUpdated).get('workspace:childA'), groupIndex(duplicatesKept).get('workspace:childA'),
    'a changed later duplicate still changes the rows array and cannot reuse the old group')
})
