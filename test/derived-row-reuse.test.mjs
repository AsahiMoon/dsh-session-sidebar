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
const t = key => key

function fixture() {
  const ids = ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7']
  const byId = {}
  for (const [index, id] of ids.entries()) {
    byId[id] = {
      id,
      displayTitle: `Session ${index}`,
      updatedAt: 1_800_000_000_000 - index * 60_000,
      blank: false,
      running: false,
    }
  }
  byId.s6 = { ...byId.s6, origin: 'subagent' }
  byId.s7 = { ...byId.s7, origin: 'side' }
  const statuses = new Map([
    ['s0', { running: false, completionUnread: false }],
    ['s1', { running: true, completionUnread: false }],
    ['s2', { running: false, completionUnread: false, pendingInteraction: { kind: 'approval' } }],
    ['s3', { running: false, completionUnread: true }],
    ['s4', { running: true, completionUnread: false }],
    ['s5', { running: false, completionUnread: false }],
    ['s6', { running: false, completionUnread: false }],
    ['s7', { running: false, completionUnread: false }],
  ])
  const list = { phase: 'ready', ids, byId, projectionsBySession: {} }
  const workspaces = {
    items: [
      { workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ids.slice(0, 5) },
      { workspaceId: 'w2', title: 'Two', path: '/two', sessionIds: ids.slice(5) },
    ],
    pinnedSessionIds: ['s1', 's2', 's3'],
    archivedSessionIds: ['s4'],
  }
  const annotations = { items: { s0: { favorite: true }, s2: { todo: true }, s3: { favorite: true, todo: true } } }
  const config = core.normalizeConfig({
    pinSessions: true,
    timeGroupsMode: 'off',
    animations: false,
    dockDisplayMode: 'auto',
  })
  const files = { folders: { folders: [] }, rememberedUnread: new Set(), t, firstSeen: { seen: {} }, visited: { seen: {} } }
  const buildRows = ({ includeArchived = false, cache = null } = {}) => core.buildAllRows({
    list, statuses, workspaces, config, annotations, includeArchived, cache, ...files,
  })
  const view = {
    viewMode: 'flat',
    workspaceId: null,
    filter: 'all',
    sortBy: 'updated',
    archivedFilter: 'show',
    manualSessionOrder: [],
    pinnedOrder: ['s3', 's1', 's2'],
    pinScopes: { s1: 'global', s2: 'workspace', s3: 'both' },
  }
  return { ids, list, statuses, workspaces, annotations, config, files, buildRows, view }
}

function referenceTabRows(allRows, fullIds, existenceIds) {
  const matched = []
  const seen = new Set()
  const presentExistenceIds = existenceIds.size > 0 ? new Set() : null
  for (const row of allRows) {
    const id = row?.id
    if (id === undefined || id === null) continue
    if (fullIds.has(id)) {
      if (seen.has(id)) continue
      seen.add(id)
      matched.push(row)
    } else if (presentExistenceIds && existenceIds.has(id)) {
      presentExistenceIds.add(id)
    }
  }
  return { matched, presentExistenceIds }
}

test('activeRows aliases the already-filtered snapshot and only filters when archives are included', () => {
  const f = fixture()
  const hidden = f.buildRows({ includeArchived: false })
  assert.ok(hidden.every(row => row.archived !== true), 'the false derivation excludes archived rows')
  core.GROUP_DIAGNOSTICS.activeRowsFilters = 0
  assert.equal(core.activeRowsFor(hidden, false), hidden, 'hidden mode reuses allRows without a second filter')
  assert.equal(core.GROUP_DIAGNOSTICS.activeRowsFilters, 0)

  const shown = f.buildRows({ includeArchived: true })
  const active = core.activeRowsFor(shown, true)
  assert.notEqual(active, shown)
  assert.deepEqual(active, shown.filter(row => row.archived !== true))
  assert.ok(active.every(row => row.archived !== true))
  assert.equal(core.GROUP_DIAGNOSTICS.activeRowsFilters, 1, 'archived-inclusive mode filters once')
  assert.ok(active.some(row => row.id === 's4') === false)
})

test('single active-row lookup reuses the row cache without reviving archived targets', () => {
  const f = fixture()
  const cache = { rows: new Map(), meta: null, result: null }
  const hidden = f.buildRows({ includeArchived: false, cache })
  const shown = f.buildRows({ includeArchived: true, cache })
  const expected = shown.find(row => row.id === 's1')
  assert.equal(core.activeRowById(shown, cache.rows, 's1'), expected)
  assert.equal(core.activeRowById(shown, null, 's1'), expected)
  assert.equal(core.activeRowById(shown, cache.rows, 's4'), null, 'an archived row is not a locate target')
  assert.equal(core.activeRowById(shown, null, 's4'), null)
  assert.equal(core.activeRowById(hidden, cache.rows, 's4'), null)
  assert.equal(core.activeRowById(shown, cache.rows, 'missing'), null)
  assert.equal(core.activeRowById(shown, cache.rows, ''), null)
})

test('tab row lookup reuses synchronized row cache entries and matches the allRows scan', () => {
  const f = fixture()
  const cache = { rows: new Map(), meta: null, result: null }
  const fullIds = new Set(['s0', 's1', 's4', 'missing'])
  const existenceIds = new Set(['s3', 's8'])

  const hidden = f.buildRows({ includeArchived: false, cache })
  assert.equal(hidden.some(row => row.id === 's4'), false)
  assert.equal(cache.rows.has('s4'), false, 'an archived-hidden id is pruned from the shared row cache')
  core.TAB_DIAGNOSTICS.tabRowRowsScanned = 0
  let result = core.resolveTabRows(hidden, cache.rows, fullIds, existenceIds)
  let reference = referenceTabRows(hidden, fullIds, existenceIds)
  assert.deepEqual(result.matched, reference.matched)
  assert.deepEqual(result.presentExistenceIds, reference.presentExistenceIds)
  assert.equal(core.TAB_DIAGNOSTICS.tabRowRowsScanned, fullIds.size + existenceIds.size,
    'lookup cost follows requested ids, never allRows')
  assert.equal(result.matched.some(row => row.id === 's4'), false)

  const shown = f.buildRows({ includeArchived: true, cache })
  assert.equal(cache.rows.has('s4'), true, 'an archived-shown id is published in the shared row cache')
  result = core.resolveTabRows(shown, cache.rows, fullIds, existenceIds)
  reference = referenceTabRows(shown, fullIds, existenceIds)
  assert.deepEqual(result.matched, reference.matched)
  assert.deepEqual(result.presentExistenceIds, reference.presentExistenceIds)
  assert.equal(result.matched.find(row => row.id === 's4')?.archived, true)

  const duplicated = [...shown, shown[0]]
  result = core.resolveTabRows(duplicated, cache.rows, fullIds, existenceIds)
  reference = referenceTabRows(duplicated, fullIds, existenceIds)
  assert.deepEqual(result.matched, reference.matched, 'duplicate rows keep the first matching row')
  assert.equal(result.matched.filter(row => row.id === 's0').length, 1)

  core.TAB_DIAGNOSTICS.tabRowRowsScanned = 0
  result = core.resolveTabRows(duplicated, null, fullIds, existenceIds)
  reference = referenceTabRows(duplicated, fullIds, existenceIds)
  assert.deepEqual(result.matched, reference.matched)
  assert.deepEqual(result.presentExistenceIds, reference.presentExistenceIds)
  assert.equal(core.TAB_DIAGNOSTICS.tabRowRowsScanned, duplicated.length,
    'the no-cache fallback preserves the legacy scan contract')

  const hiddenAgain = f.buildRows({ includeArchived: false, cache })
  result = core.resolveTabRows(hiddenAgain, cache.rows, fullIds, existenceIds)
  assert.equal(result.matched.some(row => row.id === 's4'), false,
    'switching back to hide cannot resurrect a pruned archived row')
})

test('selectRows omitRowLists keeps rows, counts, and marks identical while skipping unused lists', () => {
  const f = fixture()
  const rows = f.buildRows({ includeArchived: true })
  const duplicated = [...rows, rows[0]]
  const cases = [
    { view: { ...f.view, filter: 'all' }, unique: true },
    { view: { ...f.view, filter: 'favorite', sortBy: 'manual', manualSessionOrder: ['s4', 's2', 's0'] }, unique: true },
    { view: { ...f.view, filter: 'unread', archivedFilter: 'hide' }, unique: true },
    { view: { ...f.view, filter: 'running', archivedFilter: 'only' }, unique: false },
  ]
  const referenceFull = core.selectRows(duplicated, { ...f.view, filter: 'all' }, f.config, f.view.pinnedOrder, { unique: true, cache: false })
  assert.ok(referenceFull.pinnedRows.length > 0, 'the legacy default still returns pinned rows')
  assert.ok(referenceFull.rest.length > 0, 'the legacy default still returns ordinary rows')
  for (const { view, unique } of cases) {
    const options = { unique, cache: false }
    const full = core.selectRows(duplicated, view, f.config, view.pinnedOrder, options)
    const lean = core.selectRows(duplicated, view, f.config, view.pinnedOrder, { ...options, omitRowLists: true })
    assert.deepEqual(lean.rows, full.rows)
    assert.deepEqual(lean.counts, full.counts)
    assert.deepEqual(lean.markCounts, full.markCounts)
    assert.deepEqual(lean.pinnedRows, [])
    assert.deepEqual(lean.rest, [])
  }
})

test('buildPinView listOnly matches the full list projection across modes, pins, and duplicates', () => {
  const f = fixture()
  const rows = f.buildRows({ includeArchived: true })
  const duplicated = [...rows, rows[0]]
  const baseDerived = { rows }
  const configs = [
    { ...f.config, pinSessions: true, pinHideDuplicates: true, pinKeepGlobalDuplicates: false },
    { ...f.config, pinSessions: true, pinHideDuplicates: false, pinKeepGlobalDuplicates: undefined },
    { ...f.config, pinSessions: true, pinKeepGlobalDuplicates: true },
    { ...f.config, pinSessions: false },
  ]
  for (const viewMode of ['flat', 'grouped']) {
    for (const config of configs) {
      for (const unique of [true, false]) {
        const view = { ...f.view, viewMode }
        const full = core.buildPinView(duplicated, baseDerived, view, config, { unique })
        const lean = core.buildPinView(duplicated, baseDerived, view, config, { unique, listOnly: true })
        assert.equal(lean.listRows.length, full.listRows.length)
        assert.ok(lean.listRows.every((row, index) => row === full.listRows[index]),
          `same list rows for ${viewMode}/${JSON.stringify(config.pinHideDuplicates)}/${config.pinKeepGlobalDuplicates}`)
        if (viewMode === 'grouped') assert.equal(lean.groupedListRows, lean.listRows)
        else assert.equal(lean.flatRows, lean.listRows)
        if (config.pinSessions !== true) {
          assert.equal(lean.listRows.length,
            unique ? baseDerived.rows.length : core.uniqueRowsById(baseDerived.rows).length)
        } else {
          assert.ok(full.globalPinnedRows.length > 0, 'full output still computes the global pinned region')
        }
      }
    }
  }
})

test('dock rows skip filtering and sorting only when hidden or disabled', () => {
  const f = fixture()
  const rows = f.buildRows({ includeArchived: true })
  const view = { sortBy: 'updated', manualSessionOrder: [] }
  for (const config of [
    { ...f.config, dockDisplayMode: 'hidden' },
    { ...f.config, dockEnabled: false, dockDisplayMode: 'always' },
  ]) {
    core.GROUP_DIAGNOSTICS.sortRowsVisited = 0
    assert.deepEqual(core.deriveDockRows(rows, view, config), [])
    assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, 0, 'no active-row sort runs for a hidden/disabled dock')
  }

  const active = rows.filter(row => row.archived !== true && core.primaryState(row.state) !== 'idle')
  assert.deepEqual(active.map(row => row.id), ['s1', 's2', 's3'])
  for (const sortBy of ['updated', 'visited', 'created', 'manual']) {
    const sortView = { sortBy, manualSessionOrder: ['s3', 's1', 's2'] }
    const expected = core.sortRows(active, sortBy, f.config, sortView.manualSessionOrder)
    core.GROUP_DIAGNOSTICS.sortRowsVisited = 0
    const actual = core.deriveDockRows(rows, sortView, { ...f.config, dockDisplayMode: sortBy === 'manual' ? 'always' : 'auto' })
    assert.deepEqual(actual, expected)
    assert.equal(core.GROUP_DIAGNOSTICS.sortRowsVisited, active.length)
  }
  const fallback = core.deriveDockRows(rows, { sortBy: 'invalid', manualSessionOrder: [] }, { ...f.config, dockDisplayMode: 'invalid' })
  assert.deepEqual(fallback, core.sortRows(active, 'updated', f.config, []))
  assert.deepEqual(fallback.map(row => row.id), ['s1', 's2', 's3'], 'archived and idle rows stay out while all active kinds remain')
})
