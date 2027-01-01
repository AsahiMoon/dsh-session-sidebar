import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'

const here = path.dirname(fileURLToPath(import.meta.url))
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
globalThis.window = dom.window
globalThis.document = dom.window.document
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
globalThis.HTMLElement = dom.window.HTMLElement
globalThis.Node = dom.window.Node
globalThis.MutationObserver = dom.window.MutationObserver
globalThis.requestAnimationFrame = callback => setTimeout(() => callback(Date.now()), 0)
globalThis.cancelAnimationFrame = id => clearTimeout(id)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
if (!globalThis.CSS) {
  globalThis.CSS = { escape: value => String(value).replace(/[^a-zA-Z0-9_-]/g, char => `\\${char}`) }
}

const { createPortal } = await import('react-dom')
const { createRoot } = await import('react-dom/client')

let definition
const clientWindow = {
  __ModuleLoader__: { load(value) { definition = value } },
  listeners: new Map(),
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type).add(fn)
  },
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn) },
  innerWidth: 1200,
  innerHeight: 800,
}
class FakeResizeObserver {
  constructor(callback) { this.callback = callback; this.targets = new Set() }
  observe(target) { this.targets.add(target) }
  unobserve(target) { this.targets.delete(target) }
  disconnect() { this.targets.clear() }
}
vm.runInNewContext(fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8'), {
  window: clientWindow,
  console, Date, setInterval, clearInterval, setTimeout, clearTimeout,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
  MutationObserver: dom.window.MutationObserver,
  ResizeObserver: FakeResizeObserver,
  document: globalThis.document,
  localStorage: dom.window.localStorage,
}, { filename: 'client.js' })

const icon = name => function Icon() { return React.createElement('span', { 'data-icon': name }) }
const primitivesBase = {
  Button: ({ children, ...props }) => React.createElement('button', { type: 'button', ...props }, children),
  Switch: ({ checked, label, onChange, disabled }) => React.createElement('button', {
    type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label, disabled,
    onClick: () => onChange(!checked),
  }),
  SegmentedControl: ({ options, value, onChange, label }) => React.createElement('div', { 'data-segmented': label },
    options.map(option => React.createElement('button', {
      key: option.value, type: 'button', 'data-active': option.value === value,
      onClick: () => onChange(option.value),
    }, option.label)),
  ),
  Menu: ({ open, anchor, items, onSelect, selectedId }) => React.createElement('div', { className: 'test-menu', 'data-selected-id': selectedId || undefined },
    anchor,
    open ? React.createElement('div', { role: 'menu' },
      items.map(item => item.type === 'separator' ? null : React.createElement('button', {
        key: item.id, type: 'button', 'data-menu-item': item.id, disabled: Boolean(item.disabled),
        onClick: () => onSelect?.(item.id),
      }, item.label)),
    ) : null,
  ),
  Modal: ({ open, title, description, children, footer }) => open
    ? React.createElement('div', { 'data-modal': title }, React.createElement('h2', null, title), description, children, footer)
    : null,
  Toast: ({ text, tone }) => React.createElement('div', { 'data-toast': text, 'data-tone': tone || 'info' }, text),
  IconArchiveOutlineRegular: icon('archive'),
  IconCheckOutlineRegular: icon('check'),
  IconCheckCircleOutlineRegular: icon('check-circle'),
  IconChevronDownOutlineRegular: icon('chevron-down'),
  IconChevronRightOutlineRegular: icon('chevron-right'),
  IconClockOutlineRegular: icon('clock'),
  IconEllipsisOutlineRegular: icon('ellipsis'),
  IconFolderCloseRegular: icon('folder-close'),
  IconFolderOpenRegular: icon('folder-open'),
  IconLoadingOutlineRegular: icon('loading-outline'),
  IconMailUnreadOutlineRegular: icon('mail-unread'),
  IconPinFillRegular: icon('pin-fill'),
  IconPinOutlineRegular: icon('pin'),
  IconPlayOutlineRegular: icon('play'),
  IconStopFillRegular: icon('stop'),
  IconTrashOutlineRegular: icon('trash'),
  IconUnarchiveOutlineRegular: icon('unarchive'),
  IconWorkspaceTreeOutlineRegular: icon('workspace-tree'),
}
const primitives = new Proxy(primitivesBase, {
  get(target, prop) {
    if (prop in target) return target[prop]
    if (typeof prop === 'string' && prop.startsWith('Icon')) return icon(prop)
    return undefined
  },
})
const plugin = definition.factory(id => {
  if (id === 'react') return React
  if (id === 'react-dom') return { createPortal }
  return primitives
})
const core = plugin.__test
const noop = () => {}
const BASE = 1_800_000_000_000

function resetDiagnostics() {
  for (const key of Object.keys(core.GROUP_DIAGNOSTICS)) core.GROUP_DIAGNOSTICS[key] = 0
}

function makeList(count, overrides = {}) {
  const ids = Array.from({ length: count }, (_, index) => `s${String(index).padStart(5, '0')}`)
  const byId = {}
  for (let index = 0; index < ids.length; index++) {
    const id = ids[index]
    byId[id] = {
      id,
      displayTitle: `Session ${index}`,
      updatedAt: BASE - index * 60_000,
      retainedBy: {},
      running: false,
    }
  }
  return { phase: 'ready', ids, byId, projectionsBySession: {}, ...overrides }
}

function recountById(list, change) {
  const byId = {}
  for (const id of list.ids) byId[id] = { ...list.byId[id], ...change(id, list.byId[id]) }
  return { ...list, byId }
}

function refreshAllById(list, change = () => ({})) {
  const byId = {}
  for (const id of Object.keys(list.byId)) byId[id] = { ...list.byId[id], ...change(id, list.byId[id]) }
  return { ...list, byId }
}

function countingStore(initial) {
  const store = core.createStore(null, initial)
  const api = { store, writes: 0 }
  const set = store.set
  store.set = next => {
    api.writes += 1
    return set(next)
  }
  return api
}

function countObjectKeys(callback) {
  const original = Object.keys
  let calls = 0
  Object.keys = (...args) => {
    calls += 1
    return original.apply(Object, args)
  }
  try {
    const result = callback()
    return { calls, result }
  } finally {
    Object.keys = original
  }
}

test('5000-session ready seed is followed by zero-Object.keys fast paths and zero extra writes on stable republications', () => {
  const first = makeList(5000)
  const visited = countingStore({ seen: {} })
  const firstSeenState = core.createSeedReconcileState()
  const visitedState = core.createSeedReconcileState()
  resetDiagnostics()
  assert.equal(core.reconcileSeedStore(visited.store, first, visitedState), true)
  assert.equal(visited.writes, 1)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFastPaths, 0)
  assert.equal(Object.keys(visited.store.getSnapshot().seen).length, 5000)
  assert.equal(visited.store.getSnapshot().seen[first.ids[0]], first.byId[first.ids[0]].updatedAt)

  resetDiagnostics()
  let current = first
  for (let round = 0; round < 5; round++) {
    const ids = round % 2 === 0 ? first.ids : first.ids.slice()
    current = recountById({ ...current, ids }, (id, summary) => ({
      displayTitle: `Title round ${round} ${id}`,
      retainedBy: { mainView: id === 's00000' ? 1 : 0 },
      updatedAt: summary.updatedAt,
    }))
    const measured = countObjectKeys(() => core.reconcileSeedStore(visited.store, current, visitedState))
    assert.equal(measured.result, false, 'no seed store write is needed')
    assert.equal(measured.calls, 0, 'the steady path performs no Object.keys scan')
  }
  assert.equal(visited.writes, 1, 'stable republications add zero writes')
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 0)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFastPaths, 5)
  assert.equal(visited.store.getSnapshot().seen[first.ids[0]], first.byId[first.ids[0]].updatedAt)

  const second = countingStore({ seen: {} })
  assert.equal(core.reconcileSeedStore(second.store, current, firstSeenState), true)
  assert.equal(second.writes, 1)
  resetDiagnostics()
  const measured = countObjectKeys(() => core.reconcileSeedStore(second.store, recountById(current, () => ({})), firstSeenState))
  assert.equal(measured.result, false)
  assert.equal(measured.calls, 0)
  assert.equal(second.writes, 1)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFastPaths, 1)
})

test('membership changes, missing summaries and retained ids outside ids all fall back to full reconciliation', () => {
  const first = makeList(3)
  const visited = countingStore({ seen: {} })
  const state = core.createSeedReconcileState()
  resetDiagnostics()
  core.reconcileSeedStore(visited.store, first, state)
  const seeded = visited.store.getSnapshot().seen
  const [a, b, c] = first.ids

  // An extra retained child exists in byId even though ids does not list it.
  const child = { ...first.byId[a], id: 'child', updatedAt: BASE + 1234 }
  const withChild = { ...first, byId: { ...first.byId, child } }
  visited.store.set({ seen: { ...seeded, child: BASE + 1234 } })
  assert.equal(core.reconcileSeedStore(visited.store, withChild, state), false)
  assert.equal(visited.store.getSnapshot().seen.child, BASE + 1234)

  resetDiagnostics()
  const missingChildById = { ...withChild, byId: { ...first.byId } }
  assert.equal(core.reconcileSeedStore(visited.store, missingChildById, state), true)
  assert.equal(visited.store.getSnapshot().seen.child, undefined, 'a vanished byId entry is pruned')
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1)

  // Deleting an id while byId still retains it keeps its seed (original prune
  // semantics); once byId loses it too, the outside-id guard must catch it.
  const added = { ...first, ids: [a, b, c, 's00003'], byId: { ...first.byId, s00003: { id: 's00003', updatedAt: BASE - 999 } } }
  assert.equal(core.reconcileSeedStore(visited.store, added, state), true)
  assert.ok(visited.store.getSnapshot().seen.s00003 > 0)
  const withoutIdButRetained = { ...added, ids: [a, b, c] }
  resetDiagnostics()
  core.reconcileSeedStore(visited.store, withoutIdButRetained, state)
  assert.ok(visited.store.getSnapshot().seen.s00003 > 0)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1, 'the shorter ids list is a membership change')
  resetDiagnostics()
  const goneFromById = { ...withoutIdButRetained, byId: { ...first.byId } }
  assert.equal(core.reconcileSeedStore(visited.store, goneFromById, state), true)
  assert.equal(visited.store.getSnapshot().seen.s00003, undefined)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1)

  // A ready id whose summary vanished from byId is pruned, even though ids is unchanged.
  const missingReadySummary = { phase: 'ready', ids: first.ids, byId: { [a]: first.byId[a], [b]: first.byId[b] } }
  resetDiagnostics()
  assert.equal(core.reconcileSeedStore(visited.store, missingReadySummary, state), true)
  assert.equal(visited.store.getSnapshot().seen[c], undefined)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1)

  // Adding an id (or re-adding a previously pruned id) seeds it without touching old timestamps.
  const before = visited.store.getSnapshot().seen[a]
  const reordered = { ...first, ids: [b, a, 'new'] }
  reordered.byId = { ...first.byId, new: { id: 'new', updatedAt: 0 } }
  resetDiagnostics()
  assert.equal(core.reconcileSeedStore(visited.store, reordered, state), true)
  const after = visited.store.getSnapshot().seen
  assert.ok(after.new > 0)
  assert.equal(after[c], undefined, 'the previous missing summary is not resurrected without an id')
  assert.equal(after[a], before)
})

test('loading-to-ready never prunes early, then ready prunes entries missing from byId', () => {
  const first = makeList(2)
  const visited = countingStore({ seen: {} })
  const state = core.createSeedReconcileState()
  core.reconcileSeedStore(visited.store, first, state)
  const seeded = visited.store.getSnapshot().seen
  const writes = visited.writes

  resetDiagnostics()
  const loading = { phase: 'loading', ids: [], byId: {} }
  assert.equal(core.reconcileSeedStore(visited.store, loading, state), false)
  assert.deepEqual(visited.store.getSnapshot().seen, seeded)
  assert.equal(visited.writes, writes)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1)

  const ready = { phase: 'ready', ids: [], byId: {} }
  assert.equal(core.reconcileSeedStore(visited.store, ready, state), true)
  assert.deepEqual(visited.store.getSnapshot().seen, {})
  assert.equal(visited.writes, writes + 1)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 2)
})

test('external seen resets, store swaps and remount/reorder rebuild validation tokens', () => {
  const first = makeList(2)
  const a = first.ids[0]
  const b = first.ids[1]
  const visited = countingStore({ seen: {} })
  const state = core.createSeedReconcileState()
  core.reconcileSeedStore(visited.store, first, state)

  // External reset to a new object with a new key that byId still retains.
  const externalSeen = { ...visited.store.getSnapshot().seen, extra: 77 }
  const externalList = { ...first, byId: { ...first.byId, extra: { id: 'extra', updatedAt: 77 } } }
  visited.store.set({ seen: externalSeen })
  const writesBefore = visited.writes
  resetDiagnostics()
  assert.equal(core.reconcileSeedStore(visited.store, externalList, state), false)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1, 'unknown token forces a full validation')
  assert.equal(visited.store.getSnapshot().seen.extra, 77)
  assert.equal(visited.writes, writesBefore)
  resetDiagnostics()
  assert.equal(core.reconcileSeedStore(visited.store, refreshAllById(externalList), state), false)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFastPaths, 1, 'the validated external snapshot becomes warm again')

  // External reset that drops existing keys must be repaired, not skipped.
  visited.store.set({ seen: { [a]: 1 } })
  resetDiagnostics()
  assert.equal(core.reconcileSeedStore(visited.store, externalList, state), true)
  assert.ok(visited.store.getSnapshot().seen[b] > 0)
  assert.equal(visited.store.getSnapshot().seen[a], 1, 'existing timestamp survives repair')
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1)

  // Store identity is part of the token.
  const other = countingStore({ seen: {} })
  resetDiagnostics()
  assert.equal(core.reconcileSeedStore(other.store, first, state), true)
  assert.equal(other.writes, 1)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1)
  resetDiagnostics()
  assert.equal(core.reconcileSeedStore(other.store, recountById(first, () => ({})), state), false)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFastPaths, 1)
  resetDiagnostics()
  assert.equal(core.reconcileSeedStore(visited.store, first, state), false)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1, 'switching back is also a store change')

  // A new React ref/state (remount) with the same store must recompute which
  // keys are outside the current ids list.
  const remounted = core.createSeedReconcileState()
  resetDiagnostics()
  core.reconcileSeedStore(visited.store, { ...first, ids: [a] }, remounted)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1)
  resetDiagnostics()
  core.reconcileSeedStore(visited.store, { ...first, ids: [a], byId: { [a]: first.byId[a] } }, remounted)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1)
  assert.equal(visited.store.getSnapshot().seen[b], undefined, 'the remounted token knows b is outside ids and prunes it when byId drops it')
})

test('recordSessionVisit writes once per click, preserves timestamps, keeps existing-key fast path and revalidates new keys', () => {
  const first = makeList(3)
  const visited = countingStore({ seen: {} })
  const state = core.createSeedReconcileState()
  core.reconcileSeedStore(visited.store, first, state)
  const [a, b, c] = first.ids
  const seeded = visited.store.getSnapshot().seen
  const writes = visited.writes
  const at = BASE + 10_000
  const result = core.recordSessionVisit({ visited: visited.store }, a, { visitedAt: at, mru: false })
  assert.equal(result.visited, true)
  assert.equal(visited.writes, writes + 1)
  assert.equal(visited.store.getSnapshot().seen[a], at)
  assert.equal(visited.store.getSnapshot().seen[b], seeded[b])
  assert.equal(visited.store.getSnapshot().seen[c], seeded[c])

  resetDiagnostics()
  const measured = countObjectKeys(() => core.reconcileSeedStore(visited.store, recountById(first, id => ({
    updatedAt: first.byId[id].updatedAt,
    displayTitle: `rename-${id}`,
  })), state))
  assert.equal(measured.result, false)
  assert.equal(measured.calls, 0, 'a clock refresh inside an existing key must not scan keys')
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 0)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFastPaths, 1)
  assert.equal(visited.writes, writes + 1)

  // A second click on the same existing key writes again, once.
  const at2 = at + 5000
  core.recordSessionVisit({ visited: visited.store }, a, { visitedAt: at2, mru: false })
  assert.equal(visited.writes, writes + 2)
  assert.equal(visited.store.getSnapshot().seen[a], at2)
  resetDiagnostics()
  core.reconcileSeedStore(visited.store, recountById(first, () => ({})), state)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFastPaths, 1)
  assert.equal(visited.store.getSnapshot().seen[a], at2)

  // A previously unknown key added by recordSessionVisit carries no token.
  const withExtra = { ...first, byId: { ...first.byId, extra: { id: 'extra', updatedAt: 5 } } }
  core.recordSessionVisit({ visited: visited.store }, 'extra', { visitedAt: 999, mru: false })
  resetDiagnostics()
  const writesBeforeExtra = visited.writes
  assert.equal(core.reconcileSeedStore(visited.store, withExtra, state), false)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1, 'new key forces validation')
  assert.equal(visited.store.getSnapshot().seen.extra, 999)
  resetDiagnostics()
  core.reconcileSeedStore(visited.store, refreshAllById(withExtra), state)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFastPaths, 1)
  assert.equal(visited.writes, writesBeforeExtra)

  // A new key that is absent from byId is pruned by the ready reconcile.
  core.recordSessionVisit({ visited: visited.store }, 'not-in-list', { visitedAt: 1234, mru: false })
  resetDiagnostics()
  assert.equal(core.reconcileSeedStore(visited.store, withExtra, state), true)
  assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1)
  assert.equal(visited.store.getSnapshot().seen['not-in-list'], undefined)
})

test('invalid seen snapshots never receive a token and are repaired by the full path', () => {
  const first = makeList(2)
  const [a, b] = first.ids
  for (const invalid of [null, [], 'garbage', 42]) {
    const visited = countingStore({ seen: invalid })
    const state = core.createSeedReconcileState()
    resetDiagnostics()
    assert.equal(core.reconcileSeedStore(visited.store, first, state), true)
    assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFullScans, 1)
    const repaired = visited.store.getSnapshot().seen
    assert.equal(repaired[a], first.byId[a].updatedAt)
    assert.equal(repaired[b], first.byId[b].updatedAt)
    resetDiagnostics()
    assert.equal(core.reconcileSeedStore(visited.store, recountById(first, () => ({})), state), false)
    assert.equal(core.GROUP_DIAGNOSTICS.initReconcileFastPaths, 1)
  }
})

// ---------------------------------------------------------------------------
// Experimental React/jsdom coverage for the archived dialog memo.

function setupDom() {
  document.body.innerHTML = ''
  document.head.innerHTML = ''
  const native = document.createElement('div')
  native.id = 'native-parent'
  const slot = document.createElement('div')
  slot.setAttribute('data-slot', 'sidebar.workspaces')
  slot.innerHTML = '<div class="native-workspace-browser">Native browser</div>'
  const header = document.createElement('header')
  header.setAttribute('data-sidebar-workspace-header', '')
  header.innerHTML = '<button type="button" aria-label="Search" aria-expanded="false">search</button><input type="text" tabindex="-1" aria-label="Native search">'
  slot.appendChild(header)
  native.appendChild(slot)
  const nav = document.createElement('nav')
  nav.className = 'dsh-panelList'
  nav.innerHTML = '<div class="native-function">Native functions</div>'
  native.appendChild(nav)
  const actions = document.createElement('div')
  actions.className = 'dsh-footerActions'
  actions.innerHTML = '<button type="button">Native plugin action</button>'
  native.appendChild(actions)
  document.body.appendChild(native)
  const conversationRoot = document.createElement('div')
  const conversationHeader = document.createElement('header')
  conversationHeader.setAttribute('data-window-drag', '')
  conversationHeader.innerHTML = '<div data-conversation-header-leading=""></div>'
  const conversation = document.createElement('div')
  conversation.setAttribute('data-conversation-content', '')
  const scroller = document.createElement('div')
  scroller.setAttribute('data-conversation-scroll', '')
  conversation.appendChild(scroller)
  conversationRoot.appendChild(conversationHeader)
  conversationRoot.appendChild(conversation)
  const overlay = document.createElement('div')
  overlay.setAttribute('data-shell-overlay', '')
  document.body.appendChild(conversationRoot)
  document.body.appendChild(overlay)
  const container = document.createElement('div')
  document.body.appendChild(container)
  return { container, slot }
}

function externalStore(initial) {
  let state = initial
  const listeners = new Set()
  return {
    getSnapshot: () => state,
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
    set: next => {
      state = next
      for (const listener of [...listeners]) listener()
    },
  }
}

async function flush(ms = 0) {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })
}

function makeArchivedHarness(initialArchivedIds = ['s1', 's2']) {
  dom.window.localStorage.clear()
  dom.window.localStorage.setItem(core.STORAGE.view, JSON.stringify({
    viewMode: 'grouped', workspaceId: null, sortBy: 'updated', filter: 'all', collapsed: {},
  }))
  const ids = ['s1', 's2', 's3']
  const byId = {
    s1: { id: 's1', displayTitle: 'Old archived title', updatedAt: BASE - 3000, retainedBy: {}, running: false },
    s2: { id: 's2', displayTitle: 'Second archived title', updatedAt: BASE - 1000, retainedBy: {}, running: false },
    s3: { id: 's3', displayTitle: 'Active title', updatedAt: BASE - 2000, retainedBy: {}, running: false },
  }
  const statuses = new Map(ids.map(id => [id, { running: false, completionUnread: false, pendingInteraction: undefined }]))
  const list = { phase: 'ready', ids: [...ids], byId, projectionsBySession: {} }
  const workspaces = {
    items: [{ workspaceId: 'w1', title: 'Workspace 1', path: 'C:/w1', sessionIds: [...ids] }],
    archivedSessionIds: [...initialArchivedIds],
    pinnedSessionIds: [],
  }
  const overrides = { animations: false, dockDisplayMode: 'hidden', timeGroupsMode: 'all' }
  const configValue = core.normalizeConfig(overrides)
  const formSnapshot = { status: 'ready', value: configValue, writable: true, revision: 1, base: {}, user: overrides }
  const form = {
    getSnapshot: () => formSnapshot,
    subscribe: () => () => {},
    set: async () => true,
    unset: async () => true,
    mutate: async () => true,
  }
  const { container } = setupDom()
  const listStore = externalStore(list)
  const statusStore = externalStore(statuses)
  const workspaceStore = externalStore(workspaces)
  const localeState = { language: 'zh' }
  const locale = {
    register: () => noop,
    bind: () => key => core.DICTS.zh[key] ?? key,
    subscribe: () => () => {},
    getSnapshot: () => localeState,
  }
  const remoteAccess = { source: () => null }
  const services = {
    locale,
    contextMenus: { register: () => noop, open: noop },
    sessions: {
      list: { getSnapshot: () => listStore.getSnapshot(), subscribe: listStore.subscribe },
      subagentAddress: () => undefined,
    },
    uiSession: { sessionStatus: { getSnapshot: () => statusStore.getSnapshot(), subscribe: statusStore.subscribe } },
    workspaces: { list: { getSnapshot: () => workspaceStore.getSnapshot(), subscribe: workspaceStore.subscribe } },
    uiWorkspace: {
      openSession: noop, pinSession: noop, unpinSession: noop,
      archiveSession: async () => {}, unarchiveSession: async () => {},
      cancelSession: noop, stopSession: noop, pickDirectory: async () => null,
      openWorkspace: async () => {}, startSession: noop,
    },
    remote: { session: {}, subagents: {} },
    remoteAccess,
  }
  const registrations = []
  const disposers = []
  const ctx = {
    configForms: { get: () => form },
    slots: {
      inject: (_name, callback) => callback(),
      register: (slotOptions, component) => {
        const registration = { options: slotOptions, component }
        registrations.push(registration)
        return () => {
          const index = registrations.indexOf(registration)
          if (index >= 0) registrations.splice(index, 1)
        }
      },
    },
    contextMenus: services.contextMenus,
    effect: callback => {
      const dispose = callback()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    get: name => services[name],
  }
  plugin.apply(ctx)
  const footer = registrations.find(entry => entry.options.name === 'sidebar.footer.action')
  assert.ok(footer, 'footer registration is present')
  const injected = footer.options.inject()
  const stores = injected.stores
  const useSessions = selector => selector(React.useSyncExternalStore(listStore.subscribe, listStore.getSnapshot))
  const useSessionStatus = selector => selector(React.useSyncExternalStore(statusStore.subscribe, statusStore.getSnapshot))
  const useWorkspaces = selector => selector(React.useSyncExternalStore(workspaceStore.subscribe, workspaceStore.getSnapshot))
  const props = {
    ...injected,
    wide: true,
    useSessions,
    useSessionStatus,
    useWorkspaces,
    useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
  }
  const root = createRoot(container)
  const api = {
    stores, props, container, listStore, workspaceStore, byId,
    async mount() {
      await act(async () => { root.render(React.createElement(core.SessionControlRuntime, props)) })
      await flush(0)
      await flush(0)
    },
    async setList(next) {
      await act(async () => { listStore.set(next) })
      await flush(0)
    },
    async setWorkspaces(next) {
      await act(async () => { workspaceStore.set(next) })
      await flush(0)
    },
    async setArchived(open) {
      await act(async () => {
        stores.dialog.set({ ...stores.dialog.getSnapshot(), archived: open })
      })
      await flush(0)
    },
    archivedRows() {
      return [...document.querySelectorAll('.dsh-sc-archive-row')].map(row => row.querySelector('.dsh-sc-archive-title')?.textContent)
    },
    async dispose() {
      await act(async () => { root.unmount() })
      for (const dispose of disposers.reverse()) {
        try { dispose?.() } catch {}
      }
    },
  }
  return api
}

test('archived dialog computes no rows while closed and opens with the latest titles, order and membership', async () => {
  resetDiagnostics()
  const fx = makeArchivedHarness(['s1', 's2'])
  try {
    assert.equal(fx.stores.dialog.getSnapshot().archived, false, 'the archived dialog defaults to closed')
    await fx.mount()
    assert.equal(core.GROUP_DIAGNOSTICS.archivedRowsComputes, 0, 'mounting with the dialog closed performs no archived scan')
    assert.deepEqual(fx.archivedRows(), [])

    // Publications while closed must stay free even with archived sessions present.
    const renamed = {
      ...fx.listStore.getSnapshot(),
      byId: {
        ...fx.listStore.getSnapshot().byId,
        s1: { ...fx.listStore.getSnapshot().byId.s1, displayTitle: 'Renamed while closed', updatedAt: BASE - 500 },
      },
      ids: fx.listStore.getSnapshot().ids.slice(),
    }
    await fx.setList(renamed)
    await fx.setWorkspaces({ ...fx.workspaceStore.getSnapshot(), archivedSessionIds: ['s1', 's2', 's3'] })
    assert.equal(core.GROUP_DIAGNOSTICS.archivedRowsComputes, 0, 'list and archive changes while closed allocate no archived rows')
    assert.deepEqual(fx.archivedRows(), [])

    // Opening reads the latest snapshot: s1 (now newest), s3 and s2.
    await fx.setArchived(true)
    assert.equal(core.GROUP_DIAGNOSTICS.archivedRowsComputes, 1)
    assert.deepEqual(fx.archivedRows(), ['Renamed while closed', 'Second archived title', 'Active title'])

    // While open, a later publication refreshes the title and order.
    const updated = {
      ...fx.listStore.getSnapshot(),
      byId: {
        ...fx.listStore.getSnapshot().byId,
        s2: { ...fx.listStore.getSnapshot().byId.s2, displayTitle: 's2 now newest', updatedAt: BASE },
      },
    }
    await fx.setList(updated)
    assert.equal(core.GROUP_DIAGNOSTICS.archivedRowsComputes, 2)
    assert.deepEqual(fx.archivedRows(), ['s2 now newest', 'Renamed while closed', 'Active title'])

    // Closing and reopening is a fresh compute; closed publications stay at zero.
    await fx.setArchived(false)
    assert.deepEqual(fx.archivedRows(), [])
    const computesAfterClose = core.GROUP_DIAGNOSTICS.archivedRowsComputes
    await fx.setList({
      ...fx.listStore.getSnapshot(),
      byId: {
        ...fx.listStore.getSnapshot().byId,
        s3: { ...fx.listStore.getSnapshot().byId.s3, displayTitle: 's3 changed while closed' },
      },
    })
    await fx.setWorkspaces({ ...fx.workspaceStore.getSnapshot(), archivedSessionIds: ['s2', 's3'] })
    assert.equal(core.GROUP_DIAGNOSTICS.archivedRowsComputes, computesAfterClose)
    assert.deepEqual(fx.archivedRows(), [])
    await fx.setArchived(true)
    assert.equal(core.GROUP_DIAGNOSTICS.archivedRowsComputes, computesAfterClose + 1)
    assert.deepEqual(fx.archivedRows(), ['s2 now newest', 's3 changed while closed'])

    // Deleting all archived ids while closed yields the shared empty state on reopen.
    await fx.setArchived(false)
    await fx.setWorkspaces({ ...fx.workspaceStore.getSnapshot(), archivedSessionIds: [] })
    const computesBeforeEmpty = core.GROUP_DIAGNOSTICS.archivedRowsComputes
    await fx.setArchived(true)
    assert.equal(core.GROUP_DIAGNOSTICS.archivedRowsComputes, computesBeforeEmpty + 1)
    assert.deepEqual(fx.archivedRows(), [])
    assert.ok(document.querySelector('.dsh-sc-note'), 'the empty archive note is shown')
  } finally {
    await fx.dispose()
  }
})
