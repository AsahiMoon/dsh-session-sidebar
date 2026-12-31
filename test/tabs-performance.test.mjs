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
globalThis.requestAnimationFrame = callback => setTimeout(() => callback(Date.now()), 0)
globalThis.cancelAnimationFrame = id => clearTimeout(id)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
if (!globalThis.CSS) {
  globalThis.CSS = { escape: value => String(value).replace(/[^a-zA-Z0-9_-]/g, char => `\\${char}`) }
}

const { createPortal } = await import('react-dom')
const { createRoot } = await import('react-dom/client')

const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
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
vm.runInNewContext(source, {
  window: clientWindow,
  console,
  Date,
  setInterval,
  clearInterval,
  setTimeout,
  clearTimeout,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
  MutationObserver: dom.window.MutationObserver,
  ResizeObserver: FakeResizeObserver,
  document: globalThis.document,
  localStorage: dom.window.localStorage,
}, { filename: 'client.js' })

const icon = name => function Icon() { return React.createElement('span', { 'data-icon': name }) }
const primitives = {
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
  IconCheckCircleOutlineRegular: icon('check-circle'),
  IconPlayOutlineRegular: icon('play'),
  IconLoadingOutlineRegular: icon('loading-outline'),
  IconMailUnreadOutlineRegular: icon('mail-unread'),
  IconWorkspaceTreeOutlineRegular: icon('workspace-tree'),
  IconUnarchiveOutlineRegular: icon('unarchive'),
  IconCheckOutlineRegular: icon('check'),
  IconChevronDownOutlineRegular: icon('chevron-down'),
  IconChevronRightOutlineRegular: icon('chevron-right'),
  IconClockOutlineRegular: icon('clock'),
  IconEllipsisOutlineRegular: icon('ellipsis'),
  IconFolderCloseRegular: icon('folder-close'),
  IconFolderOpenRegular: icon('folder-open'),
  IconPinFillRegular: icon('pin-fill'),
  IconPinOutlineRegular: icon('pin'),
  IconStopFillRegular: icon('stop'),
  IconTrashOutlineRegular: icon('trash'),
}

const plugin = definition.factory((id) => {
  if (id === 'react') return React
  if (id === 'react-dom') return { createPortal }
  return primitives
})
const core = plugin.__test
const noop = () => {}
const NOW = 1_800_000_000_000

function setupDom() {
  document.body.innerHTML = ''
  const native = document.createElement('div')
  native.id = 'native-parent'
  const slot = document.createElement('div')
  slot.setAttribute('data-slot', 'sidebar.workspaces')
  slot.innerHTML = '<div class="native-workspace-browser">Native browser</div>'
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
  const header = document.createElement('header')
  header.setAttribute('data-window-drag', '')
  header.innerHTML = '<div data-conversation-header-leading=""></div>'
  const conversation = document.createElement('div')
  conversation.setAttribute('data-conversation-content', '')
  const scroller = document.createElement('div')
  scroller.setAttribute('data-conversation-scroll', '')
  conversation.appendChild(scroller)
  conversationRoot.appendChild(header)
  conversationRoot.appendChild(conversation)
  const overlay = document.createElement('div')
  overlay.setAttribute('data-shell-overlay', '')
  document.body.appendChild(conversationRoot)
  document.body.appendChild(overlay)
  const container = document.createElement('div')
  document.body.appendChild(container)
  return container
}

async function flush(ms = 0) {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })
}

function externalStore(initial) {
  let state = initial
  const listeners = new Set()
  return {
    getSnapshot: () => state,
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    set: (next) => {
      state = next
      for (const listener of [...listeners]) listener()
    },
  }
}

function createTabHarness({ sessions = 24, tabs = 12, layout = 'top' } = {}) {
  dom.window.localStorage.clear()
  const ids = Array.from({ length: sessions }, (_, index) => `s${index + 1}`)
  const split = Math.ceil(sessions / 2)
  let byId = {}
  for (const [index, id] of ids.entries()) {
    byId[id] = {
      id,
      displayTitle: `Session ${index + 1}`,
      updatedAt: NOW - index * 60_000,
      blank: false,
      retainedBy: index === 0 ? { mainView: 1 } : {},
      running: false,
    }
  }
  let currentId = 's1'
  let failOpen = false
  const calls = { open: [] }
  const queries = []
  const listStore = externalStore({ phase: 'ready', ids, byId, projectionsBySession: {} })
  const statusStore = externalStore(new Map(ids.map(id => [id, { running: false, completionUnread: false }])))
  const workspaces = {
    items: [
      { workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ids.slice(0, split) },
      { workspaceId: 'w2', title: 'Two', path: '/two', sessionIds: ids.slice(split) },
    ],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  }
  const workspaceStore = externalStore(workspaces)
  function hostNavigate(id) {
    if (!byId[id]) return false
    if (id === currentId) return true
    const nextById = { ...byId }
    nextById[currentId] = { ...byId[currentId], retainedBy: {} }
    nextById[id] = { ...byId[id], retainedBy: { mainView: 1 } }
    byId = nextById
    currentId = id
    listStore.set({ ...listStore.getSnapshot(), byId })
    return true
  }
  function openSession(id) {
    calls.open.push(id)
    if (failOpen) throw new Error('host openSession failed')
    hostNavigate(id)
  }
  const configValue = core.normalizeConfig({
    tabsLayout: layout,
    sessionTabs: true,
    tabsMaxVisible: '20',
    showSubagentTabs: false,
    animations: false,
  })
  const formSnapshot = { status: 'ready', value: configValue, writable: true, revision: 1, base: {}, user: { tabsLayout: layout } }
  const form = {
    getSnapshot: () => formSnapshot,
    subscribe: () => () => {},
    set: async () => true,
    unset: async () => true,
  }
  const registrations = []
  const effects = []
  const services = {
    locale: { register: () => () => {}, bind: () => key => core.DICTS.zh[key] ?? key, subscribe: () => () => {}, getSnapshot: () => ({}) },
    contextMenus: { register: () => () => {}, open: noop },
    sessions: {
      list: { getSnapshot: () => listStore.getSnapshot(), subscribe: listStore.subscribe },
      subagentAddress: (id) => { queries.push(id); return undefined },
    },
    uiSession: { sessionStatus: { getSnapshot: () => statusStore.getSnapshot(), subscribe: statusStore.subscribe } },
    workspaces: { list: { getSnapshot: () => workspaceStore.getSnapshot(), subscribe: workspaceStore.subscribe } },
    uiWorkspace: {
      openSession,
      pinSession: noop,
      unpinSession: noop,
      archiveSession: async () => {},
      unarchiveSession: async () => {},
      cancelSession: noop,
      stopSession: noop,
      pickDirectory: async () => null,
      openWorkspace: async () => {},
      startSession: noop,
    },
    remote: { session: {}, subagents: {} },
  }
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
    effect: (callback) => {
      const dispose = callback()
      if (typeof dispose === 'function') effects.push(dispose)
      return dispose
    },
    get: name => services[name],
  }
  plugin.apply(ctx)
  const footer = registrations.find(entry => entry.options.name === 'sidebar.footer.action')
  assert.ok(footer, 'production apply registers the sidebar footer runtime')
  const injected = footer.options.inject()
  const { stores } = injected
  stores.tabs.set({ ids: ids.slice(0, tabs) })
  stores.tabsUi.set({ collapsed: false, closed: [] })

  let commits = 0
  let visitedSets = 0
  let mruSets = 0
  let visitedNotifications = 0
  let mruNotifications = 0
  const originalVisitedSet = stores.visited.set
  const originalMruSet = stores.mru.set
  stores.visited.set = (next) => { visitedSets += 1; return originalVisitedSet(next) }
  stores.mru.set = (next) => { mruSets += 1; return originalMruSet(next) }
  stores.visited.subscribe(() => { visitedNotifications += 1 })
  stores.mru.subscribe(() => { mruNotifications += 1 })

  const useSessions = (selector) => selector(React.useSyncExternalStore(listStore.subscribe, listStore.getSnapshot))
  const useSessionStatus = (selector) => selector(React.useSyncExternalStore(statusStore.subscribe, statusStore.getSnapshot))
  const useWorkspaces = (selector) => selector(React.useSyncExternalStore(workspaceStore.subscribe, workspaceStore.getSnapshot))
  const props = {
    ...injected,
    wide: true,
    useSessions,
    useSessionStatus,
    useWorkspaces,
    useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
  }
  const resetCounters = () => {
    commits = 0
    visitedSets = 0
    mruSets = 0
    visitedNotifications = 0
    mruNotifications = 0
    calls.open.length = 0
    queries.length = 0
    core.TAB_DIAGNOSTICS.visibilityLookups = 0
    core.TAB_DIAGNOSTICS.verticalModels = 0
    core.TAB_DIAGNOSTICS.keyboardIndexScans = 0
  }
  return {
    ids, tabIds: ids.slice(0, tabs), stores, calls, queries, listStore, statusStore, workspaceStore,
    props, resetCounters, hostNavigate,
    disposeEffects() {
      for (const dispose of effects.splice(0).reverse()) dispose()
    },
    get commits() { return commits },
    noteCommit() { commits += 1 },
    get visitedSets() { return visitedSets },
    get mruSets() { return mruSets },
    get visitedNotifications() { return visitedNotifications },
    get mruNotifications() { return mruNotifications },
    setFailOpen(value) { failOpen = value },
  }
}

async function mountHarness(harness) {
  const container = setupDom()
  const root = createRoot(container)
  await act(async () => {
    root.render(React.createElement(React.Profiler, {
      id: 'tabs-performance',
      onRender: () => { harness.noteCommit() },
    }, React.createElement(core.SessionControlRuntime, harness.props)))
  })
  await flush(20)
  await flush(50)
  harness.resetCounters()
  return root
}

async function unmountHarness(root, harness) {
  await act(async () => { root.unmount() })
  if (harness && typeof harness.disposeEffects === 'function') harness.disposeEffects()
}

async function clickTab(id) {
  const button = document.querySelector(`[data-dsh-sc-tab-open="${CSS.escape(id)}"]`)
  assert.ok(button, `tab ${id} is rendered`)
  await act(async () => {
    button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
}

test('visibility resolver caches once per input snapshot and never reuses answers across snapshots', () => {
  let subagent = false
  const queried = []
  const services = {
    sessions: {
      subagentAddress: (id) => {
        queried.push(id)
        return id === 'dynamic' && subagent ? { childSessionId: 'dynamic', parentSessionId: 'parent' } : undefined
      },
    },
  }
  const byId = {
    plain: { displayTitle: 'Plain' },
    child: { origin: 'subagent' },
    fork: { origin: 'fork' },
  }
  const canShow = core.createTabVisibilityResolver(true, false, byId, services)
  assert.equal(canShow('plain'), true)
  assert.equal(canShow('plain'), true, 'repeated lookup uses the cache')
  assert.equal(queried.filter(id => id === 'plain').length, 1)
  assert.equal(canShow('child'), false, 'explicit subagent origin wins without a host lookup')
  assert.equal(queried.includes('child'), false)
  assert.equal(canShow('fork'), true, 'explicit non-subagent origin wins without a host lookup')
  assert.equal(queried.includes('fork'), false)
  assert.equal(canShow('dynamic'), true)
  assert.equal(canShow('dynamic'), true)
  assert.equal(queried.filter(id => id === 'dynamic').length, 1)
  assert.equal(canShow('brand-new'), true, 'unknown ids are resolved once and then cached')
  assert.equal(canShow('brand-new'), true)
  assert.equal(queried.filter(id => id === 'brand-new').length, 1)

  assert.equal(core.createTabVisibilityResolver(false, false, byId, services)('plain'), false,
    'disabled tabs never consult the host')
  assert.equal(core.createTabVisibilityResolver(true, true, byId, services)('child'), true,
    'showSubagentTabs skips host visibility resolution')

  // A new list.byId must get a fresh resolver: the previous snapshot's cached
  // "visible" answer is not carried over when the session became a subagent.
  subagent = true
  const dynamicList = { ...byId, dynamic: { displayTitle: 'Dynamic', origin: undefined } }
  const next = core.createTabVisibilityResolver(true, false, dynamicList, services)
  assert.equal(next('dynamic'), false, 'a new byId snapshot re-resolves changed subagent state')
  assert.equal(canShow('dynamic'), true, 'the old snapshot resolver is not mutated by a new one')
  subagent = false
  assert.equal(next('dynamic'), false, 'cached answers stay scoped to their snapshot')
  const fresh = core.createTabVisibilityResolver(true, false, dynamicList, services, false)
  assert.equal(fresh('dynamic'), true, 'the uncached resolver reflects live host state')

  // A changed service object also requires a new resolver.
  const changedServices = { sessions: { subagentAddress: id => id === 'plain' ? { childSessionId: 'plain', parentSessionId: 'p' } : undefined } }
  const afterServiceChange = core.createTabVisibilityResolver(true, false, byId, changedServices)
  assert.equal(afterServiceChange('plain'), false, 'a service change is not shadowed by the old cache')
  // Deleted / newly added ids fall back to a host lookup instead of reusing a stale entry.
  const shrunk = { ...byId }
  delete shrunk.plain
  const afterDelete = core.createTabVisibilityResolver(true, false, shrunk, services)
  assert.equal(afterDelete('plain'), true, 'deleted ids are re-resolved as unknown')
})

test('a tab click records visited/MRU in the same commit and the fallback effect does not rewrite it', async () => {
  const harness = createTabHarness({ tabs: 12, layout: 'top' })
  const root = await mountHarness(harness)
  const { stores, queries } = harness
  try {
    const initialMrut = stores.mru.getSnapshot().buckets.default.order
    assert.deepEqual(initialMrut, ['s1'], 'the initial current session seeds MRU once')
    const firstVisited = stores.visited.getSnapshot().seen.s1
    assert.equal(typeof firstVisited, 'number')

    // Warm up post-mount runtime work before measuring one steady-state click.
    await clickTab('s2')
    await clickTab('s1')
    await flush(10)
    harness.resetCounters()
    const settledVisited = stores.visited.getSnapshot().seen.s1
    await clickTab('s2')
    assert.deepEqual(harness.calls.open, ['s2'], 'one click calls the host once')
    assert.equal(harness.commits, 1,
      `the host list publication and visited/MRU writes share one React commit (got ${harness.commits})`)
    assert.equal(harness.visitedSets, 1, 'visited is written once')
    assert.equal(harness.mruSets, 1, 'MRU is written once')
    assert.equal(harness.visitedNotifications, 1, 'the fallback effect does not write visited again')
    assert.equal(harness.mruNotifications, 1, 'the fallback effect does not write MRU again')
    assert.equal(stores.visited.getSnapshot().seen.s1, settledVisited, 'the previous session timestamp is untouched')
    assert.ok(stores.visited.getSnapshot().seen.s2 >= settledVisited, 'the target gets a fresh visited timestamp')
    assert.deepEqual(stores.mru.getSnapshot().buckets.default.order.slice(0, 2), ['s2', 's1'])
    await flush(350)
    assert.equal(JSON.parse(dom.window.localStorage.getItem(core.STORAGE.visited)).seen.s2, stores.visited.getSnapshot().seen.s2)
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(core.STORAGE.mru)).buckets.default.order, ['s2', 's1'])

    const tabs = harness.tabIds.length
    assert.ok(queries.length <= tabs + 2, `one host visibility scan plus at most the live target check, got ${queries.length} for ${tabs} tabs`)
    assert.ok(queries.length < tabs * 2, 'visibility calls do not multiply per commit/render')
    assert.ok(core.TAB_DIAGNOSTICS.visibilityLookups <= tabs + 2, 'resolver lookups stay O(T)')

    // Unrelated renders must reuse the resolved visibility and tab models.
    const afterClick = {
      queries: queries.length,
      visibility: core.TAB_DIAGNOSTICS.visibilityLookups,
      keyboard: core.TAB_DIAGNOSTICS.keyboardIndexScans,
      vertical: core.TAB_DIAGNOSTICS.verticalModels,
    }
    await act(async () => { stores.toast.set({ message: '', tone: 'info', seq: 1 }) })
    await flush(0)
    assert.equal(queries.length, afterClick.queries, 'an unrelated render does not rescan subagent visibility')
    assert.equal(core.TAB_DIAGNOSTICS.visibilityLookups, afterClick.visibility)
    assert.equal(core.TAB_DIAGNOSTICS.keyboardIndexScans, afterClick.keyboard, 'keyboard targets are memoized')
    assert.equal(core.TAB_DIAGNOSTICS.verticalModels, afterClick.vertical, 'top layout builds no vertical model')
    assert.equal(core.TAB_DIAGNOSTICS.verticalModels, 0)
    assert.equal(harness.visitedSets, 1)
    assert.equal(harness.mruSets, 1)

    // Same-session repeat: the host is called again but neither visited nor MRU is rewritten.
    harness.resetCounters()
    await clickTab('s2')
    assert.deepEqual(harness.calls.open, ['s2'])
    assert.equal(harness.visitedSets, 0, 'reopening the current session does not touch visited')
    assert.equal(harness.mruSets, 0, 'reopening the current session does not touch MRU')
    assert.deepEqual(stores.mru.getSnapshot().buckets.default.order.slice(0, 2), ['s2', 's1'])

    // External (non-plugin) navigation renders the highlight first, then the
    // post-commit currentSessionId effect records the visit.
    harness.resetCounters()
    const s3Before = stores.visited.getSnapshot().seen.s3
    await act(async () => { harness.hostNavigate('s3') })
    await flush(0)
    assert.equal(harness.commits, 2,
      'an external host navigation renders the highlight once, then the post-commit visit effect writes visited/MRU')
    assert.equal(harness.visitedSets, 1, 'external navigation writes visited once')
    assert.equal(harness.mruSets, 1, 'external navigation writes MRU once')
    assert.notEqual(stores.visited.getSnapshot().seen.s3, s3Before, 'the visit timestamp is refreshed')
    assert.deepEqual(stores.mru.getSnapshot().buckets.default.order.slice(0, 3), ['s3', 's2', 's1'])
    assert.equal(harness.visitedNotifications, 1)
    assert.equal(harness.mruNotifications, 1)
    await act(async () => { stores.toast.set({ message: '', tone: 'info', seq: 2 }) })
    await flush(0)
    assert.equal(harness.visitedSets, 1, 'the effect does not rewrite on an unrelated rerender')
    assert.equal(harness.mruSets, 1)

    // A failed host call must not leave a visited/MRU entry behind.
    harness.resetCounters()
    const s4Before = stores.visited.getSnapshot().seen.s4
    const orderBeforeFailure = [...stores.mru.getSnapshot().buckets.default.order]
    harness.setFailOpen(true)
    await clickTab('s4')
    harness.setFailOpen(false)
    assert.deepEqual(harness.calls.open, ['s4'], 'the host was attempted')
    assert.equal(harness.visitedSets, 0, 'failed open writes no visited timestamp')
    assert.equal(harness.mruSets, 0, 'failed open writes no MRU entry')
    assert.equal(stores.visited.getSnapshot().seen.s4, s4Before, 'the seed timestamp for s4 is unchanged')
    assert.deepEqual(stores.mru.getSnapshot().buckets.default.order, orderBeforeFailure)
    assert.notEqual(stores.mru.getSnapshot().buckets.default.order[0], 's4')

    // The next successful click still works after the failed attempt.
    harness.resetCounters()
    await clickTab('s4')
    assert.equal(harness.commits, 1,
      `the successful retry commits once through the host-derived current channel (got ${harness.commits})`)
    assert.equal(harness.visitedSets, 1)
    assert.equal(harness.mruSets, 1)
    assert.deepEqual(stores.mru.getSnapshot().buckets.default.order.slice(0, 2), ['s4', 's3'])
  } finally {
    await unmountHarness(root, harness)
  }
})

test('tab keyboard targets and vertical models are built only for relevant layout/input changes', async () => {
  const top = createTabHarness({ tabs: 12, layout: 'top' })
  let root = await mountHarness(top)
  try {
    assert.equal(core.TAB_DIAGNOSTICS.verticalModels, 0)
    await clickTab('s2')
    await clickTab('s1')
    await flush(10)
    top.resetCounters()
    await clickTab('s2')
    assert.equal(top.commits, 1,
      `one top tab switch commits once through the host-derived current channel (got ${top.commits})`)
    assert.equal(core.TAB_DIAGNOSTICS.verticalModels, 0, 'top layout never builds the vertical model')
    assert.ok(core.TAB_DIAGNOSTICS.keyboardIndexScans <= 1, 'keyboard targets are recomputed only for the changed snapshot')
    const scans = core.TAB_DIAGNOSTICS.keyboardIndexScans
    await act(async () => { top.stores.toast.set({ message: '', tone: 'info', seq: 3 }) })
    await flush(0)
    assert.equal(core.TAB_DIAGNOSTICS.keyboardIndexScans, scans, 'unrelated renders do not rescan keyboard targets')
    assert.equal(core.TAB_DIAGNOSTICS.verticalModels, 0)
  } finally {
    await unmountHarness(root, top)
  }

  const left = createTabHarness({ tabs: 12, layout: 'left' })
  root = await mountHarness(left)
  try {
    await clickTab('s2')
    await clickTab('s1')
    await flush(10)
    left.resetCounters()
    await clickTab('s2')
    assert.equal(left.commits, 1,
      `one left tab switch commits once through the host-derived current channel (got ${left.commits})`)
    const builds = core.TAB_DIAGNOSTICS.verticalModels
    assert.equal(builds, 0,
      'switching only the active tab updates its consumers; the vertical projection and parent are reused')
    const scans = core.TAB_DIAGNOSTICS.keyboardIndexScans
    assert.ok(scans <= 1)
    // A real open-tab input change must still rebuild the projection, while
    // subsequent unrelated renders keep reusing that rebuilt snapshot.
    await act(async () => { left.stores.tabs.set({ ids: [...left.tabIds, 's13'] }) })
    await flush(0)
    const changedBuilds = core.TAB_DIAGNOSTICS.verticalModels - builds
    assert.ok(changedBuilds >= 1 && changedBuilds <= 2,
      `a changed open-tab input builds the vertical projection once per changed snapshot, got ${changedBuilds}`)
    const stableBuilds = core.TAB_DIAGNOSTICS.verticalModels
    const stableScans = core.TAB_DIAGNOSTICS.keyboardIndexScans
    const queries = left.queries.length
    for (let i = 0; i < 3; i++) {
      await act(async () => { left.stores.toast.set({ message: '', tone: 'info', seq: 10 + i }) })
      await flush(0)
    }
    assert.equal(core.TAB_DIAGNOSTICS.verticalModels, stableBuilds, 'unrelated renders reuse the vertical projection')
    assert.equal(core.TAB_DIAGNOSTICS.keyboardIndexScans, stableScans)
    assert.equal(left.queries.length, queries)
  } finally {
    await unmountHarness(root, left)
  }
})
