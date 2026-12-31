import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React from 'react'

// Production React/jsdom regression for current-session isolation. The large
// fixture uses ordinary host publications and real clicks, with no private
// component seams or wall-clock assertions.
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
const primitivesBase = {
  Button: ({ children, ...props }) => React.createElement('button', { type: 'button', ...props }, children),
  Menu: ({ open, anchor, items, onSelect, selectedId }) => React.createElement('div', { className: 'test-menu', 'data-selected-id': selectedId || undefined },
    anchor,
    open ? React.createElement('div', { role: 'menu' }, items.map(item => item.type === 'separator' ? null
      : React.createElement('button', {
        key: item.id,
        type: 'button',
        'data-menu-item': item.id,
        disabled: Boolean(item.disabled),
        onClick: () => onSelect?.(item.id),
      }, item.label))) : null,
  ),
  Modal: ({ open, title, children, footer }) => open ? React.createElement('div', { 'data-modal': title }, children, footer) : null,
  Toast: ({ text }) => React.createElement('div', { 'data-toast': text }, text),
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
const NOW = 1_800_000_000_000
const pad = (value, width) => String(value).padStart(width, '0')

function externalStore(initial) {
  let state = initial
  const listeners = new Set()
  return {
    getSnapshot: () => state,
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
    set: next => { state = next; for (const listener of [...listeners]) listener() },
  }
}

async function flush(ms = 0) {
  await new Promise(resolve => setTimeout(resolve, ms))
}

async function actFlush(callback, ms = 0) {
  if (typeof React.act === 'function') {
    await React.act(async () => {
      if (callback) await callback()
      await flush(ms)
    })
  } else {
    if (callback) await callback()
    await flush(ms)
  }
}

function resetDiagnostics() {
  for (const key of Object.keys(core.GROUP_DIAGNOSTICS)) core.GROUP_DIAGNOSTICS[key] = 0
  for (const key of Object.keys(core.TAB_DIAGNOSTICS)) core.TAB_DIAGNOSTICS[key] = 0
}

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
  const container = document.createElement('div')
  document.body.appendChild(conversationRoot)
  document.body.appendChild(overlay)
  document.body.appendChild(container)
  return { container, header, scroller }
}

function makeHarness({
  total = 5000,
  workspaceCount = 100,
  tabs = 100,
  layout = 'top',
  filter = 'all',
  sortBy = 'updated',
  collapsed = {},
  runningIds = [],
  pinSessions = false,
  pinKeepGlobalDuplicates = false,
  timeGroupsMode = 'off',
  providerIcons = false,
  preview = 5,
  viewMode = 'grouped',
  withHostList = true,
} = {}) {
  dom.window.localStorage.clear()
  const { container, header, scroller } = setupDom()
  const ids = Array.from({ length: total }, (_, index) => `s${pad(index, 5)}`)
  const workspaceIds = Array.from({ length: workspaceCount }, (_, index) => `w${pad(index, 3)}`)
  const running = new Set(runningIds)
  let byId = {}
  const statuses = new Map()
  const items = workspaceIds.map((workspaceId, index) => ({
    workspaceId,
    title: `Workspace ${index}`,
    path: `C:/work/${workspaceId}`,
    sessionIds: [],
  }))
  let currentId = ids[0]
  for (const [index, id] of ids.entries()) {
    byId[id] = {
      id,
      displayTitle: `Session ${index}`,
      updatedAt: NOW - (index + 1) * 60_000,
      blank: false,
      retainedBy: id === currentId ? { mainView: 1 } : {},
      running: running.has(id),
    }
    statuses.set(id, { running: running.has(id), completionUnread: false })
    items[index % workspaceCount].sessionIds.push(id)
  }
  const listStore = externalStore({ phase: 'ready', ids, byId, projectionsBySession: {} })
  const statusStore = externalStore(statuses)
  const workspaceStore = externalStore({ items, archivedSessionIds: [], pinnedSessionIds: [] })
  const calls = { open: [] }
  const permissionCalls = { pin: 0, create: 0 }
  const blockedPin = new Set()
  const blockedCreate = new Set()
  const services = {
    locale: { register: () => noop, bind: () => key => core.DICTS.zh[key] ?? key, subscribe: () => noop, getSnapshot: () => ({}) },
    contextMenus: { register: () => noop, open: noop },
    sessions: {
      ...(withHostList ? {
        list: { getSnapshot: () => listStore.getSnapshot(), subscribe: listStore.subscribe },
      } : {}),
      subagentAddress: () => undefined,
    },
    uiSession: { sessionStatus: { getSnapshot: () => statusStore.getSnapshot(), subscribe: statusStore.subscribe } },
    workspaces: { list: { getSnapshot: () => workspaceStore.getSnapshot(), subscribe: workspaceStore.subscribe } },
    uiWorkspace: {
      openSession: id => { calls.open.push(id); return hostNavigate(id) },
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
    pinAllowed: (id, pinned) => {
      permissionCalls.pin += 1
      return Boolean(id) && !blockedPin.has(id)
    },
    sessionCreateAllowed: workspaceId => {
      permissionCalls.create += 1
      return Boolean(workspaceId) && !blockedCreate.has(workspaceId)
    },
    remote: { session: {}, subagents: {} },
  }
  const overrides = {
    animations: false,
    previewSessionLimit: String(preview),
    timeGroupsMode,
    stableOrder: true,
    replyPreviewMode: 'none',
    pinSessions,
    pinKeepGlobalDuplicates,
    providerIcons,
    tabsLayout: layout,
    sessionTabs: true,
    tabsMaxVisible: '20',
    tabsSort: 'updated',
    tabsShowModel: false,
  }
  const configValue = core.normalizeConfig(overrides)
  const formSnapshot = { status: 'ready', value: configValue, writable: true, revision: 1, base: {}, user: overrides }
  const form = {
    getSnapshot: () => formSnapshot,
    subscribe: () => noop,
    set: async () => true,
    unset: async () => true,
  }
  const registrations = []
  const ctx = {
    configForms: { get: () => form },
    slots: {
      inject: (_name, callback) => callback(),
      register: (options, component) => {
        const registration = { options, component }
        registrations.push(registration)
        return () => {
          const index = registrations.indexOf(registration)
          if (index >= 0) registrations.splice(index, 1)
        }
      },
    },
    contextMenus: services.contextMenus,
    effect: callback => callback(),
    get: name => services[name],
  }
  plugin.apply(ctx)
  const footer = registrations.find(entry => entry.options.name === 'sidebar.footer.action')
  assert.ok(footer, 'production apply registers the sidebar footer runtime')
  const injected = footer.options.inject()
  const { stores } = injected
  stores.tabs.set({ ids: ids.slice(0, tabs) })
  stores.tabsUi.set({ collapsed: false, closed: [] })
  stores.view.set({
    ...stores.view.getSnapshot(),
    viewMode,
    workspaceId: null,
    filter,
    sortBy,
    collapsed,
  })
  const publish = nextById => {
    byId = nextById
    listStore.set({ ...listStore.getSnapshot(), byId })
  }
  function hostNavigate(id) {
    if (!byId[id]) return false
    if (id === currentId) return true
    byId = {
      ...byId,
      [currentId]: { ...byId[currentId], retainedBy: {} },
      [id]: { ...byId[id], retainedBy: { mainView: 1 } },
    }
    currentId = id
    listStore.set({ ...listStore.getSnapshot(), byId })
    return true
  }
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
  let root = null
  let commits = 0
  const renderTree = () => React.createElement(React.Profiler, {
    id: 'current-session-isolation',
    onRender: () => { commits += 1 },
  }, React.createElement(core.SessionControlRuntime, props))
  return {
    ids,
    workspaceIds,
    tabIds: ids.slice(0, tabs),
    stores,
    calls,
    permissionCalls,
    blockedPin,
    blockedCreate,
    listStore,
    statusStore,
    workspaceStore,
    props,
    header,
    scroller,
    get commits() { return commits },
    get currentId() { return currentId },
    async mount() {
      root = createRoot(container)
      await actFlush(() => { root.render(renderTree()) }, 20)
      await actFlush(null, 50)
      resetDiagnostics()
    },
    async setWide(wide) {
      props.wide = wide
      await actFlush(() => { root.render(renderTree()) }, 20)
      await flush(20)
    },
    async dispose() {
      await actFlush(() => { root?.unmount() })
      container.remove()
    },
    resetMeasure() {
      commits = 0
      resetDiagnostics()
      permissionCalls.pin = 0
      permissionCalls.create = 0
    },
    async click(selector) {
      const node = document.querySelector(selector)
      assert.ok(node, `expected ${selector} to be mounted`)
      await actFlush(() => {
        node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
      })
    },
    async navigate(id) {
      await actFlush(() => { assert.equal(hostNavigate(id), true) })
    },
    async navigateRapid(targets) {
      await actFlush(() => {
        for (const id of targets) assert.equal(hostNavigate(id), true)
      })
    },
    async updateSummary(id, patch) {
      assert.ok(byId[id], 'known session')
      await actFlush(() => { publish({ ...byId, [id]: { ...byId[id], ...patch } }) })
    },
    async updateWorkspaces(patch) {
      await actFlush(() => {
        workspaceStore.set({ ...workspaceStore.getSnapshot(), ...patch })
      })
    },
    async updateStatus(id, patch) {
      const next = new Map(statusStore.getSnapshot())
      next.set(id, { ...(next.get(id) || {}), ...patch })
      await actFlush(() => { statusStore.set(next) })
    },
    async updateProjection(id, values) {
      const snapshot = listStore.getSnapshot()
      await actFlush(() => {
        listStore.set({
          ...snapshot,
          projectionsBySession: {
            ...(snapshot.projectionsBySession || {}),
            [id]: { ...(snapshot.projectionsBySession?.[id] || {}), values },
          },
        })
      })
    },
    row(id) {
      return document.querySelector(`.dsh-sc-row[data-session-id="${CSS.escape(id)}"]`)
    },
    rowOpen(id) {
      return this.row(id)?.querySelector('.dsh-sc-row-open') || null
    },
  }
}

test('host current adapter is read-only, caches per snapshot reference, and subscribes to the host list', () => {
  const count = { idReads: 0, summaryReads: 0, snapshots: 0 }
  const makeSnapshot = currentIndex => {
    const ids = Array.from({ length: 5000 }, (_, index) => `s${pad(index, 5)}`)
    const byId = {}
    byId[ids[currentIndex]] = { retainedBy: { mainView: 1 } }
    const trackedIds = new Proxy(ids, {
      get(target, prop, receiver) {
        if (typeof prop === 'string' && /^\d+$/.test(prop)) count.idReads += 1
        return Reflect.get(target, prop, receiver)
      },
    })
    const trackedById = new Proxy(byId, {
      get(target, prop, receiver) {
        if (typeof prop === 'string') count.summaryReads += 1
        return Reflect.get(target, prop, receiver)
      },
    })
    return Object.freeze({ phase: 'ready', ids: trackedIds, byId: trackedById })
  }
  const rawStore = externalStore(makeSnapshot(4999))
  const hostList = {
    getSnapshot: () => { count.snapshots += 1; return rawStore.getSnapshot() },
    subscribe: rawStore.subscribe,
  }
  const adapter = core.createHostCurrentSessionStore(hostList)
  assert.equal(adapter.getCurrent(), 's04999', 'current is the first retained main-view id in host order')
  assert.equal(adapter.getSnapshotFor('s04999'), true)
  assert.equal(adapter.getSnapshotFor('s00000'), false)
  assert.equal(typeof adapter.getSnapshotFor('s04999'), 'boolean')
  const afterFirstScan = { ...count }
  for (let index = 0; index < 5000; index += 1) {
    assert.equal(adapter.getSnapshotFor(`s${pad(index, 5)}`), index === 4999)
  }
  assert.equal(adapter.getCurrent(), 's04999')
  assert.equal(count.idReads, afterFirstScan.idReads, 'each subscriber compares the cached primitive without rescanning ids')
  assert.equal(count.summaryReads, afterFirstScan.summaryReads, 'same-snapshot reads never revisit summaries')
  assert.ok(count.snapshots >= 5002, 'the adapter reads the host store snapshot reference')

  const next = makeSnapshot(5)
  rawStore.set(next)
  assert.equal(adapter.getCurrent(), 's00005', 'a new host snapshot reference derives a fresh current id')
  assert.equal(adapter.getSnapshotFor('s00005'), true)
  assert.equal(adapter.getSnapshotFor('s04999'), false)

  const simple = externalStore({
    ids: ['a', 'b', 'c'],
    byId: { a: { retainedBy: { mainView: 1 } }, b: {}, c: {} },
  })
  const live = core.createHostCurrentSessionStore(simple)
  let aCalls = 0
  let bCalls = 0
  const observed = []
  const stopA = live.subscribeId('a', () => {
    aCalls += 1
    observed.push(['a', live.getSnapshotFor('a')])
  })
  const stopB = live.subscribeId('b', () => {
    bCalls += 1
    observed.push(['b', live.getSnapshotFor('b')])
  })
  const stopInvalid = live.subscribeId('', () => { throw new Error('invalid ids must not subscribe') })
  simple.set({
    ids: ['a', 'b', 'c'],
    byId: { a: {}, b: { retainedBy: { mainView: 1 } }, c: {} },
  })
  assert.deepEqual(observed, [['a', false], ['b', true]], 'host notifications reach id subscribers with primitive booleans')
  assert.equal(aCalls, 1)
  assert.equal(bCalls, 1)
  stopA()
  stopB()
  stopInvalid()
  simple.set({
    ids: ['a', 'b', 'c'],
    byId: { a: { retainedBy: { mainView: 1 } }, b: {}, c: {} },
  })
  assert.equal(aCalls, 1, 'unsubscribing releases the direct host subscription')
  assert.equal(bCalls, 1)
})

test('fallback legacy current channel still updates highlights without a host list subscription', async () => {
  const fx = makeHarness({ total: 20, workspaceCount: 2, tabs: 6, layout: 'top', withHostList: false })
  try {
    await fx.mount()
    assert.equal(fx.row('s00000')?.classList.contains('is-current'), true)
    fx.resetMeasure()
    await fx.click('[data-dsh-sc-tab-open="s00001"]')
    await flush(20)
    assert.equal(fx.currentId, 's00001')
    assert.equal(fx.row('s00001')?.classList.contains('is-current'), true)
    assert.equal(fx.rowOpen('s00001')?.getAttribute('aria-current'), 'true')
    assert.equal(fx.row('s00000')?.classList.contains('is-current'), false)
    assert.equal(fx.rowOpen('s00000')?.getAttribute('aria-current'), null)
    assert.ok(fx.commits >= 1 && fx.commits <= 2, `fallback click keeps the legacy host/current batches (got ${fx.commits})`)

    fx.resetMeasure()
    await fx.navigate('s00002')
    await flush(20)
    assert.equal(fx.row('s00002')?.classList.contains('is-current'), true)
    assert.equal(fx.rowOpen('s00002')?.getAttribute('aria-current'), 'true')
    assert.equal(fx.row('s00001')?.classList.contains('is-current'), false)
  } finally {
    await fx.dispose()
  }
})

test('services becoming ready switch to the host-derived current channel without losing the highlight', async () => {
  const fx = makeHarness({ total: 20, workspaceCount: 2, tabs: 6, layout: 'top', withHostList: false })
  try {
    await fx.mount()
    assert.equal(fx.row('s00000')?.classList.contains('is-current'), true)
    fx.props.services.sessions.list = {
      getSnapshot: () => fx.listStore.getSnapshot(),
      subscribe: fx.listStore.subscribe,
    }
    fx.resetMeasure()
    await fx.navigate('s00003')
    await flush(20)
    assert.ok(fx.commits >= 1 && fx.commits <= 2,
      `the adapter switch publishes the final host highlight without an extra current-channel commit (got ${fx.commits})`)
    assert.equal(fx.row('s00003')?.classList.contains('is-current'), true)
    assert.equal(fx.rowOpen('s00003')?.getAttribute('aria-current'), 'true')
    assert.equal(fx.row('s00000')?.classList.contains('is-current'), false)
    assert.equal(fx.rowOpen('s00000')?.getAttribute('aria-current'), null)
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00003"]')?.getAttribute('aria-current'), 'true')

    fx.resetMeasure()
    await fx.navigate('s00004')
    await flush(20)
    assert.equal(fx.commits, 2,
      'an external host publication commits the highlight, then the post-commit visit effect writes visited/MRU')
    assert.equal(fx.row('s00004')?.classList.contains('is-current'), true)
    assert.equal(fx.row('s00003')?.classList.contains('is-current'), false)
  } finally {
    await fx.dispose()
  }
})

test('rapid synchronous host publications batch into one final current highlight', async () => {
  const fx = makeHarness({ total: 100, workspaceCount: 10, tabs: 10, layout: 'top' })
  try {
    await fx.mount()
    const visitedBefore = { ...fx.stores.visited.getSnapshot().seen }
    fx.resetMeasure()
    await fx.navigateRapid(['s00002', 's00003', 's00004'])
    await flush(20)
    assert.equal(fx.currentId, 's00004')
    assert.equal(fx.commits, 2,
      'the synchronous burst renders once, then the single post-commit visit effect writes the final current')
    assert.equal(fx.stores.visited.getSnapshot().seen.s00002, visitedBefore.s00002,
      'the intermediate s00002 publication is never recorded as visited')
    assert.equal(fx.stores.visited.getSnapshot().seen.s00003, visitedBefore.s00003,
      'the intermediate s00003 publication is never recorded as visited')
    assert.notEqual(fx.stores.visited.getSnapshot().seen.s00004, visitedBefore.s00004,
      'only the final committed s00004 gets a fresh visit timestamp')
    assert.equal(fx.stores.mru.getSnapshot().buckets.default.order[0], 's00004')
    assert.equal(fx.stores.mru.getSnapshot().buckets.default.order.includes('s00002'), false)
    assert.equal(fx.stores.mru.getSnapshot().buckets.default.order.includes('s00003'), false)
    assert.equal(fx.row('s00004')?.classList.contains('is-current'), true)
    assert.equal(fx.rowOpen('s00004')?.getAttribute('aria-current'), 'true')
    for (const id of ['s00000', 's00002', 's00003']) {
      assert.equal(fx.row(id)?.classList.contains('is-current'), false)
      assert.equal(fx.rowOpen(id)?.getAttribute('aria-current'), null)
      assert.equal(document.querySelector(`[data-dsh-sc-tab-open="${id}"]`)?.getAttribute('aria-current'), null)
    }
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00004"]')?.getAttribute('aria-current'), 'true')
    assert.equal(core.GROUP_DIAGNOSTICS.sessionRowRenders, 2,
      'intermediate current ids never become render snapshots; only the old and final rows render')
    assert.equal(core.TAB_DIAGNOSTICS.topTabsItemsRendered, 2,
      'only the old and final top-tab items render for a rapid host burst')
  } finally {
    await fx.dispose()
  }
})

test('synchronous host bursts record only the committed current, never intermediate publications', async () => {
  const fx = makeHarness({ total: 20, workspaceCount: 2, tabs: 6, layout: 'top' })
  const originalNow = Date.now
  try {
    await fx.mount()
    // Seed every id so the visited bootstrap (which fills missing ids from
    // updatedAt on list changes) cannot add noise during the bursts.
    const seeded = Object.fromEntries(fx.ids.map(id => [id, NOW - 86_400_000]))
    await actFlush(() => {
      fx.stores.visited.set({ seen: { ...seeded } })
      fx.stores.mru.set({ buckets: { default: { order: ['s00000'] } } })
    })
    let visitedWrites = 0
    let mruWrites = 0
    const originalVisitedSet = fx.stores.visited.set
    const originalMruSet = fx.stores.mru.set
    fx.stores.visited.set = next => { visitedWrites += 1; return originalVisitedSet(next) }
    fx.stores.mru.set = next => { mruWrites += 1; return originalMruSet(next) }

    // A -> B -> A: the final current equals the previous committed current,
    // so the transient B must leave no visited/MRU trace.
    await fx.navigateRapid(['s00001', 's00000'])
    await flush(20)
    assert.equal(fx.currentId, 's00000')
    assert.deepEqual(fx.stores.visited.getSnapshot().seen, seeded,
      'A->B->A refreshes no visited timestamp')
    assert.deepEqual(fx.stores.mru.getSnapshot().buckets.default.order, ['s00000'],
      'A->B->A does not insert the transient B into MRU')
    assert.equal(visitedWrites, 0, 'no visited write for a net-unchanged burst')
    assert.equal(mruWrites, 0, 'no MRU write for a net-unchanged burst')

    // A -> B -> C with a fixed clock: only the final committed C is a visit.
    Date.now = () => NOW
    await fx.navigateRapid(['s00001', 's00002', 's00003'])
    await flush(20)
    assert.equal(fx.currentId, 's00003')
    const seen = fx.stores.visited.getSnapshot().seen
    assert.equal(seen.s00003, NOW, 'the final committed C is recorded at the current time')
    assert.equal(seen.s00001, seeded.s00001, 'the intermediate B (s00001) is never recorded as visited')
    assert.equal(seen.s00002, seeded.s00002, 'the intermediate B (s00002) is never recorded as visited')
    const order = fx.stores.mru.getSnapshot().buckets.default.order
    assert.equal(order[0], 's00003', 'the final committed C is the most recent MRU entry')
    assert.equal(order.includes('s00001'), false, 'the intermediate s00001 never enters MRU')
    assert.equal(order.includes('s00002'), false, 'the intermediate s00002 never enters MRU')
    assert.equal(visitedWrites, 1, 'exactly one visited write for the committed final current')
    assert.equal(mruWrites, 1, 'exactly one MRU write for the committed final current')
    assert.equal(fx.row('s00003')?.classList.contains('is-current'), true)
    assert.equal(fx.row('s00001')?.classList.contains('is-current'), false)
  } finally {
    Date.now = originalNow
    await fx.dispose()
  }
})

test('a transiently missing host list falls back to the committed current on the first render, including while suspended', async () => {
  const fx = makeHarness({ total: 20, workspaceCount: 2, tabs: 6, layout: 'top', withHostList: false })
  try {
    await fx.mount()
    assert.equal(fx.row('s00000')?.classList.contains('is-current'), true)
    const hostList = {
      getSnapshot: () => fx.listStore.getSnapshot(),
      subscribe: fx.listStore.subscribe,
    }
    // services: null -> host ready, then the host publishes a new current.
    fx.props.services.sessions.list = hostList
    await fx.navigate('s00003')
    await flush(20)
    assert.equal(fx.row('s00003')?.classList.contains('is-current'), true)

    // The host list service disappears. The fallback store must already hold
    // s00003 before any leaf renders from it, so no repair commit is needed.
    const portalRoot = document.querySelector('[data-dsh-session-control-root]')
    assert.ok(portalRoot)
    delete fx.props.services.sessions.list
    fx.resetMeasure()
    await fx.updateSummary('s00009', { displayTitle: 'Renamed after host loss' })
    await flush(20)
    assert.equal(fx.commits, 1, 'fallback after host loss needs no extra commit to repair the highlight')
    assert.equal(fx.row('s00003')?.classList.contains('is-current'), true)
    assert.equal(fx.rowOpen('s00003')?.getAttribute('aria-current'), 'true')
    assert.equal(fx.row('s00000')?.classList.contains('is-current'), false)
    assert.equal(fx.rowOpen('s00000')?.getAttribute('aria-current'), null)
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00003"]')?.getAttribute('aria-current'), 'true')

    // Lose the host again while suspended: the hidden rows must already follow
    // the committed current, and a hidden click must update them without a
    // layout-effect repair on resume.
    await fx.setWide(false)
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null, 'the sidebar is suspended in place')
    fx.props.services.sessions.list = hostList
    await fx.navigate('s00004')
    await flush(20)
    delete fx.props.services.sessions.list
    await fx.updateSummary('s00010', { displayTitle: 'Renamed while suspended' })
    await flush(20)
    assert.equal(portalRoot.querySelector('.dsh-sc-row[data-session-id="s00004"]')?.classList.contains('is-current'), true,
      'the suspended fallback already highlights the committed current')
    await fx.click('[data-dsh-sc-tab-open="s00005"]')
    await flush(20)
    assert.equal(fx.currentId, 's00005')
    assert.equal(portalRoot.querySelector('.dsh-sc-row[data-session-id="s00005"]')?.classList.contains('is-current'), true,
      'a hidden click updates the suspended fallback highlight')
    assert.equal(portalRoot.querySelector('.dsh-sc-row[data-session-id="s00004"]')?.classList.contains('is-current'), false)
    await fx.setWide(true)
    assert.equal(fx.row('s00005')?.classList.contains('is-current'), true)
    assert.equal(fx.rowOpen('s00005')?.getAttribute('aria-current'), 'true')
    assert.equal(fx.row('s00004')?.classList.contains('is-current'), false)
  } finally {
    await fx.dispose()
  }
})

test('5000 sessions / 100 groups / 100 top tabs: pure current switch updates only rows and tabs', async () => {
  const fx = makeHarness({ total: 5000, workspaceCount: 100, tabs: 100, layout: 'top' })
  try {
    await fx.mount()
    assert.equal(document.querySelectorAll('.dsh-sc-group-section').length, 100)
    assert.equal(document.querySelectorAll('.dsh-sc-row[data-session-id]').length, 500)
    assert.equal(document.querySelectorAll('.dsh-sc-strip-tab').length, 100)
    assert.ok(fx.row('s00000')?.classList.contains('is-current'))
    assert.equal(fx.rowOpen('s00000')?.getAttribute('aria-current'), 'true')

    fx.resetMeasure()
    await fx.click('[data-dsh-sc-tab-open="s00001"]')
    await flush(20)
    assert.equal(fx.commits, 1, 'a real tab click batches the host publication into one React commit')
    assert.equal(fx.currentId, 's00001')
    assert.equal(fx.row('s00001')?.classList.contains('is-current'), true)
    assert.equal(fx.rowOpen('s00001')?.getAttribute('aria-current'), 'true')
    assert.equal(fx.row('s00000')?.classList.contains('is-current'), false)
    assert.equal(fx.rowOpen('s00000')?.getAttribute('aria-current'), null)
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00001"]')?.getAttribute('aria-current'), 'true')
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00000"]')?.getAttribute('aria-current'), null)
    assert.ok(Array.from(document.querySelectorAll('style')).some(style => (
      style.textContent.includes('.dsh-sc-group-section:has(.dsh-sc-row.is-current) > .dsh-sc-group-head')
    )), 'group header highlight still comes from CSS :has on the current row')
    assert.deepEqual({
      sidebarRenders: core.GROUP_DIAGNOSTICS.sidebarRenders,
      signatureCalls: core.GROUP_DIAGNOSTICS.signatureCalls,
      signatureRowVisits: core.GROUP_DIAGNOSTICS.signatureRowVisits,
      groupMetaBuilds: core.GROUP_DIAGNOSTICS.groupMetaBuilds,
      groupCacheMisses: core.GROUP_DIAGNOSTICS.groupCacheMisses,
      pinPermissionChecks: core.GROUP_DIAGNOSTICS.pinPermissionChecks,
      sessionCreatePermissionChecks: core.GROUP_DIAGNOSTICS.sessionCreatePermissionChecks,
    }, {
      sidebarRenders: 0,
      signatureCalls: 0,
      signatureRowVisits: 0,
      groupMetaBuilds: 0,
      groupCacheMisses: 0,
      pinPermissionChecks: 0,
      sessionCreatePermissionChecks: 0,
    }, 'pure current isolation must not touch sidebar/group work')
    assert.equal(core.GROUP_DIAGNOSTICS.sessionRowRenders, 2,
      'only the old and new session rows may render for a pure highlight switch')
    assert.equal(core.GROUP_DIAGNOSTICS.dockRenders, 0, 'the dock has no current dependency')
    assert.equal(core.TAB_DIAGNOSTICS.topTabsItemsRendered, 2,
      'only the old and new top-tab items may render for a pure highlight switch')

    for (const target of ['s00002', 's00000', 's00001']) {
      fx.resetMeasure()
      const previous = fx.currentId
      await fx.navigate(target)
      await flush(20)
      assert.equal(fx.commits, 2,
        `external host publication to ${target} renders once and records the visit in the post-commit effect`)
      assert.equal(fx.currentId, target)
      assert.equal(fx.row(target)?.classList.contains('is-current'), true)
      assert.equal(fx.rowOpen(target)?.getAttribute('aria-current'), 'true')
      assert.equal(fx.row(previous)?.classList.contains('is-current'), false)
      assert.equal(fx.rowOpen(previous)?.getAttribute('aria-current'), null)
      assert.equal(document.querySelector(`[data-dsh-sc-tab-open="${target}"]`)?.getAttribute('aria-current'), 'true')
      assert.equal(document.querySelector(`[data-dsh-sc-tab-open="${previous}"]`)?.getAttribute('aria-current'), null)
      assert.deepEqual({
        sidebarRenders: core.GROUP_DIAGNOSTICS.sidebarRenders,
        signatureCalls: core.GROUP_DIAGNOSTICS.signatureCalls,
        groupCacheMisses: core.GROUP_DIAGNOSTICS.groupCacheMisses,
        pinPermissionChecks: core.GROUP_DIAGNOSTICS.pinPermissionChecks,
        sessionRowRenders: core.GROUP_DIAGNOSTICS.sessionRowRenders,
        topTabsItemsRendered: core.TAB_DIAGNOSTICS.topTabsItemsRendered,
      }, {
        sidebarRenders: 0,
        signatureCalls: 0,
        groupCacheMisses: 0,
        pinPermissionChecks: 0,
        sessionRowRenders: 2,
        topTabsItemsRendered: 2,
      }, 'repeated external switching must not accumulate sidebar/group work')
    }

    if (process.env.DSH_CURRENT_PERF === '1') {
      const samples = []
      for (const id of ['s00002', 's00003', 's00004', 's00005', 's00006', 's00007', 's00008']) {
        fx.resetMeasure()
        const start = performance.now()
        await fx.click(`[data-dsh-sc-tab-open="${id}"]`)
        assert.equal(fx.commits, 1, `perf sample ${id} must be exactly one React commit`)
        samples.push({
          id,
          ms: performance.now() - start,
          commits: fx.commits,
          sidebarRenders: core.GROUP_DIAGNOSTICS.sidebarRenders,
          signatureCalls: core.GROUP_DIAGNOSTICS.signatureCalls,
          groupCacheMisses: core.GROUP_DIAGNOSTICS.groupCacheMisses,
          pinPermissionChecks: core.GROUP_DIAGNOSTICS.pinPermissionChecks,
          sessionRowRenders: core.GROUP_DIAGNOSTICS.sessionRowRenders,
          topTabItemsRendered: core.TAB_DIAGNOSTICS.topTabsItemsRendered,
        })
      }
      const sorted = samples.map(sample => sample.ms).sort((a, b) => a - b)
      console.log('[current-session-isolation-perf]', JSON.stringify({
        node: process.version,
        platform: process.platform,
        react: React.version,
        nodeEnv: process.env.NODE_ENV || 'unset',
        medianMs: sorted[Math.floor(sorted.length / 2)],
        samples,
      }))
    }
  } finally {
    await fx.dispose()
  }
})

test('100 vertical tabs: a pure switch updates only old/new tab leaves, row leaves, and one scroll', async () => {
  const originalScroll = dom.window.Element.prototype.scrollIntoView
  const scrolls = []
  dom.window.Element.prototype.scrollIntoView = function scrollIntoView(options) {
    scrolls.push({
      id: this.getAttribute('data-vtab-id'),
      active: this.classList.contains('is-active'),
      options,
    })
  }
  const fx = makeHarness({ total: 5000, workspaceCount: 100, tabs: 100, layout: 'left' })
  try {
    await fx.mount()
    assert.equal(document.querySelectorAll('.dsh-sc-vtab').length, 100)
    assert.equal(document.querySelectorAll('.dsh-sc-row[data-session-id]').length, 500)
    assert.equal(document.querySelectorAll('.dsh-sc-strip-tab').length, 0)
    scrolls.length = 0
    fx.resetMeasure()
    await fx.click('[data-dsh-sc-vtab-open="s00001"]')
    await flush(20)
    assert.equal(fx.commits, 1, 'a vertical tab click batches the host publication into one React commit')
    assert.equal(fx.currentId, 's00001')
    assert.equal(document.querySelector('.dsh-sc-vtab.is-active')?.getAttribute('data-dsh-sc-vtab'), 's00001')
    assert.equal(document.querySelector('[data-dsh-sc-vtab-open="s00001"]')?.getAttribute('aria-current'), 'true')
    assert.equal(document.querySelector('[data-dsh-sc-vtab-open="s00000"]')?.getAttribute('aria-current'), null)
    assert.equal(fx.row('s00001')?.classList.contains('is-current'), true)
    assert.equal(fx.row('s00001')?.querySelector('.dsh-sc-row-open')?.getAttribute('aria-current'), 'true')
    assert.equal(fx.row('s00000')?.classList.contains('is-current'), false)
    assert.deepEqual({
      sidebarRenders: core.GROUP_DIAGNOSTICS.sidebarRenders,
      signatureCalls: core.GROUP_DIAGNOSTICS.signatureCalls,
      groupCacheMisses: core.GROUP_DIAGNOSTICS.groupCacheMisses,
      pinPermissionChecks: core.GROUP_DIAGNOSTICS.pinPermissionChecks,
      sessionRowRenders: core.GROUP_DIAGNOSTICS.sessionRowRenders,
      verticalTabsRenders: core.GROUP_DIAGNOSTICS.verticalTabsRenders,
      verticalTabItemRenders: core.GROUP_DIAGNOSTICS.verticalTabItemRenders,
      dockRenders: core.GROUP_DIAGNOSTICS.dockRenders,
    }, {
      sidebarRenders: 0,
      signatureCalls: 0,
      groupCacheMisses: 0,
      pinPermissionChecks: 0,
      sessionRowRenders: 2,
      verticalTabsRenders: 0,
      verticalTabItemRenders: 2,
      dockRenders: 0,
    })
    assert.equal(scrolls.length, 1, 'the active scroller runs once for the newly current tab')
    assert.equal(scrolls[0].id, 's00001')
    assert.equal(scrolls[0].active, true)
    assert.deepEqual(scrolls[0].options, { block: 'nearest' })
  } finally {
    dom.window.Element.prototype.scrollIntoView = originalScroll
    await fx.dispose()
  }
})

test('toolbar and an open More menu track current changes and locate the latest current session', async () => {
  const fx = makeHarness({ total: 40, workspaceCount: 2, tabs: 6, layout: 'top' })
  const locateButton = () => document.querySelector('.dsh-sc-locate-btn')
  const locateMenuItem = () => document.querySelector('[data-menu-item="locate-current"]')
  try {
    await fx.mount()
    await fx.updateWorkspaces({ archivedSessionIds: ['s00002'] })
    await flush(20)
    await fx.click('button[aria-label^="更多操作"]')
    assert.ok(locateMenuItem(), 'the dynamic locate-current item is present in the open menu')
    assert.equal(locateMenuItem().disabled, false)
    assert.equal(locateButton().disabled, false)

    fx.resetMeasure()
    await fx.navigate('s00002')
    await flush(20)
    assert.equal(fx.commits, 2,
      'the open More menu, locate button and rows update in the host-publication commit; the visit effect adds the follow-up commit')
    assert.ok(locateMenuItem(), 'the open menu stays open across external navigation')
    assert.equal(locateMenuItem().disabled, true, 'an archived current session disables locate in the open menu')
    assert.equal(locateButton().disabled, true, 'the toolbar locate button follows the same current state')

    fx.resetMeasure()
    await fx.navigate('s00003')
    await flush(20)
    assert.equal(fx.commits, 2,
      're-enabling the open menu item and locate button shares the host-publication commit; the visit effect adds the follow-up commit')
    assert.equal(locateMenuItem().disabled, false, 'moving to a locatable session re-enables the open menu item')
    assert.equal(locateButton().disabled, false)
    await fx.click('[data-menu-item="locate-current"]')
    await flush(20)
    assert.equal(fx.row('s00003')?.classList.contains('is-located'), true,
      'clicking the open-menu item locates the new current session, not the stale closure')
    assert.equal(fx.row('s00001')?.classList.contains('is-located'), false)

    fx.resetMeasure()
    await fx.navigate('s00004')
    await flush(20)
    assert.equal(fx.commits, 2,
      'the toolbar locate leaf and row highlights share the host-publication commit; the visit effect adds the follow-up commit')
    await fx.click('.dsh-sc-locate-btn')
    await flush(20)
    assert.equal(fx.row('s00004')?.classList.contains('is-located'), true,
      'the toolbar leaf locates the latest current session')
    assert.equal(fx.row('s00003')?.classList.contains('is-located'), false)
  } finally {
    await fx.dispose()
  }
})

test('current filtered out: no row highlight or automatic scroll/filter change; explicit locate still works', async () => {
  const originalScroll = dom.window.Element.prototype.scrollIntoView
  const scrolls = []
  dom.window.Element.prototype.scrollIntoView = function scrollIntoView(options) {
    scrolls.push({ id: this.getAttribute('data-session-id'), options })
  }
  const fx = makeHarness({
    total: 20,
    workspaceCount: 2,
    tabs: 4,
    layout: 'top',
    filter: 'running',
    runningIds: ['s00000'],
  })
  try {
    await fx.mount()
    assert.equal(fx.stores.view.getSnapshot().filter, 'running')
    assert.equal(fx.row('s00000')?.classList.contains('is-current'), true)
    scrolls.length = 0
    fx.resetMeasure()
    await fx.navigate('s00001')
    await flush(20)
    assert.equal(fx.row('s00001'), null, 'a filtered-out current session does not force its row into the list')
    assert.equal(document.querySelector('.dsh-sc-row.is-current'), null, 'no unrelated visible row receives the highlight')
    assert.equal(fx.stores.view.getSnapshot().filter, 'running', 'navigation must not change the active filter')
    assert.equal(scrolls.length, 0, 'navigation must not scroll the main list')
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00001"]')?.getAttribute('aria-current'), 'true',
      'the tab strip still reflects the current session')
    assert.equal(document.querySelector('.dsh-sc-locate-btn').disabled, false)

    await fx.click('.dsh-sc-locate-btn')
    await flush(20)
    assert.equal(fx.stores.view.getSnapshot().filter, 'all', 'explicit locate clears the blocking filter as before')
    assert.equal(fx.row('s00001')?.classList.contains('is-current'), true)
    assert.equal(fx.row('s00001')?.classList.contains('is-located'), true)
  } finally {
    dom.window.Element.prototype.scrollIntoView = originalScroll
    await fx.dispose()
  }
})

test('suppressCurrent keeps a duplicated pinned copy unlit while the owning row highlights', async () => {
  const fx = makeHarness({
    total: 20,
    workspaceCount: 2,
    tabs: 0,
    layout: 'top',
    pinSessions: true,
    pinKeepGlobalDuplicates: true,
  })
  try {
    await fx.mount()
    await fx.updateWorkspaces({ pinnedSessionIds: ['s00001'] })
    await flush(20)
    assert.equal(document.querySelectorAll('.dsh-sc-row[data-session-id="s00001"]').length, 2,
      'the fixture renders a pinned copy and a workspace copy')
    await fx.navigate('s00001')
    await flush(20)
    let copies = document.querySelectorAll('.dsh-sc-row[data-session-id="s00001"]')
    assert.equal(copies.length, 2)
    assert.equal(copies[0].classList.contains('is-current'), true, 'the owning pinned copy is highlighted')
    assert.equal(copies[1].classList.contains('is-current'), false, 'suppressCurrent never lights the duplicate')
    assert.equal(copies[1].querySelector('.dsh-sc-row-open')?.getAttribute('aria-current'), null)
    await fx.navigate('s00000')
    await fx.navigate('s00001')
    await flush(20)
    copies = document.querySelectorAll('.dsh-sc-row[data-session-id="s00001"]')
    assert.equal(document.querySelectorAll('.dsh-sc-row[data-session-id="s00001"].is-current').length, 1)
    assert.equal(copies[1].classList.contains('is-current'), false)
  } finally {
    await fx.dispose()
  }
})

test('visited sorting refreshes current highlight, order, and time bucket on navigation', async () => {
  const fx = makeHarness({
    total: 20,
    workspaceCount: 1,
    tabs: 0,
    layout: 'top',
    viewMode: 'flat',
    sortBy: 'visited',
    timeGroupsMode: 'all',
  })
  try {
    const old = Date.now() - 30 * 86_400_000
    fx.stores.visited.set({
      seen: Object.fromEntries(fx.ids.map((id, index) => [id, old + index * 1000])),
    })
    await fx.mount()
    assert.ok(document.querySelector('[data-dsh-sc-time-group="earlier"] [data-session-id="s00005"]'),
      'the target starts in the earlier bucket')
    assert.equal(document.querySelector('[data-dsh-sc-time-group="today"] [data-session-id="s00005"]'), null)
    fx.resetMeasure()
    await fx.navigate('s00005')
    await flush(20)
    assert.equal(fx.row('s00005')?.classList.contains('is-current'), true)
    assert.ok(document.querySelector('[data-dsh-sc-time-group="today"] [data-session-id="s00005"]'),
      'a real visit moves the current session into today')
    assert.equal(document.querySelector('[data-dsh-sc-time-group="earlier"] [data-session-id="s00005"]'), null)
    assert.ok(core.GROUP_DIAGNOSTICS.sidebarRenders >= 1,
      'visited-order structural changes still rerender the sidebar through its current props')
  } finally {
    await fx.dispose()
  }
})

test('stable order still adopts the new natural order on a current switch', async () => {
  const fx = makeHarness({ total: 12, workspaceCount: 1, tabs: 0, layout: 'top', preview: 5 })
  const visibleIds = () => Array.from(document.querySelectorAll('.dsh-sc-row[data-session-id]'), node => node.getAttribute('data-session-id'))
  try {
    await fx.mount()
    assert.deepEqual(visibleIds(), ['s00000', 's00001', 's00002', 's00003', 's00004'])
    await fx.updateSummary('s00007', { updatedAt: NOW + 60_000 })
    await flush(20)
    assert.deepEqual(visibleIds(), ['s00000', 's00001', 's00002', 's00003', 's00004'],
      'background timestamp churn must not jump the stable order')
    fx.resetMeasure()
    await fx.navigate('s00002')
    await flush(20)
    assert.deepEqual(visibleIds(), ['s00007', 's00000', 's00001', 's00002', 's00003'],
      'a current switch establishes the new natural order')
    assert.ok(core.GROUP_DIAGNOSTICS.sidebarRenders >= 1,
      'a real order change is not suppressed by the sidebar memo')
    assert.equal(fx.row('s00002')?.classList.contains('is-current'), true)
  } finally {
    await fx.dispose()
  }
})

test('tab shortcuts use the latest current session after repeated navigation', async () => {
  const fx = makeHarness({ total: 8, workspaceCount: 1, tabs: 8, layout: 'top' })
  const pressWindowKey = async (key, init = {}) => {
    const event = new dom.window.KeyboardEvent('keydown', {
      key, bubbles: true, cancelable: true, ...init,
    })
    await actFlush(() => {
      for (const listener of clientWindow.listeners.get('keydown') || []) listener(event)
    }, 20)
    return event
  }
  try {
    await fx.mount()
    await fx.navigate('s00001')
    await fx.navigate('s00002')
    await flush(20)
    assert.equal(fx.currentId, 's00002')
    const left = await pressWindowKey('ArrowLeft', { altKey: true })
    assert.equal(left.defaultPrevented, true)
    assert.equal(fx.currentId, 's00001')
    assert.equal(fx.row('s00001')?.classList.contains('is-current'), true)
    const leftAgain = await pressWindowKey('ArrowLeft', { altKey: true })
    assert.equal(leftAgain.defaultPrevented, true)
    assert.equal(fx.currentId, 's00002')
    assert.equal(fx.row('s00002')?.classList.contains('is-current'), true)
  } finally {
    await fx.dispose()
  }
})

test('real title, status, and provider updates still render the sidebar', async () => {
  const fx = makeHarness({
    total: 20,
    workspaceCount: 2,
    tabs: 6,
    layout: 'top',
    providerIcons: true,
    pinSessions: true,
  })
  try {
    await fx.mount()
    fx.resetMeasure()
    await fx.updateSummary('s00000', { displayTitle: 'Renamed current session' })
    await flush(20)
    assert.equal(fx.row('s00000')?.querySelector('.dsh-sc-row-title')?.textContent, 'Renamed current session')
    assert.ok(core.GROUP_DIAGNOSTICS.sidebarRenders >= 1)

    fx.resetMeasure()
    await fx.updateStatus('s00002', { running: true })
    await flush(20)
    assert.ok(fx.row('s00002')?.classList.contains('is-running'))
    assert.ok(fx.row('s00002')?.querySelector('.dsh-sc-row-state-full')?.textContent.includes('运行中'))
    assert.ok(core.GROUP_DIAGNOSTICS.sidebarRenders >= 1)

    fx.resetMeasure()
    await fx.updateProjection('s00003', { modelSelection: { next: { provider: 'anthropic', model: 'claude-sonnet' } } })
    await flush(20)
    assert.equal(fx.row('s00003')?.querySelector('[data-dsh-sc-provider="anthropic"]')?.getAttribute('data-dsh-sc-provider'), 'anthropic')
    assert.ok(core.GROUP_DIAGNOSTICS.sidebarRenders >= 1)
  } finally {
    await fx.dispose()
  }
})

test('current switch performance: host-derived adapter versus legacy pre-paint channel', {
  skip: process.env.DSH_CURRENT_PERF !== '1',
}, async () => {
  const targets = Array.from({ length: 19 }, (_, index) => `s${pad(index + 1, 5)}`)
  async function measure(label, withHostList) {
    const fx = makeHarness({ total: 5000, workspaceCount: 100, tabs: 100, layout: 'top', withHostList })
    try {
      await fx.mount()
      for (const id of targets.slice(0, 3)) {
        await fx.click(`[data-dsh-sc-tab-open="${id}"]`)
        await flush(5)
      }
      const samples = []
      for (const id of targets.slice(3)) {
        fx.resetMeasure()
        const node = document.querySelector(`[data-dsh-sc-tab-open="${id}"]`)
        assert.ok(node, `perf tab ${id} is mounted`)
        assert.equal(typeof React.act, 'function', 'React act is available for a synchronous measurement')
        const start = performance.now()
        await React.act(() => {
          node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
        })
        const selfMs = performance.now() - start
        await flush(5)
        assert.equal(fx.currentId, id)
        assert.equal(fx.row(id)?.classList.contains('is-current'), true)
        assert.equal(fx.rowOpen(id)?.getAttribute('aria-current'), 'true')
        samples.push({
          id,
          selfMs,
          commits: fx.commits,
          sidebarRenders: core.GROUP_DIAGNOSTICS.sidebarRenders,
          signatureCalls: core.GROUP_DIAGNOSTICS.signatureCalls,
          groupCacheMisses: core.GROUP_DIAGNOSTICS.groupCacheMisses,
          pinPermissionChecks: core.GROUP_DIAGNOSTICS.pinPermissionChecks,
          sessionRowRenders: core.GROUP_DIAGNOSTICS.sessionRowRenders,
          topTabItemsRendered: core.TAB_DIAGNOSTICS.topTabsItemsRendered,
        })
      }
      const sorted = samples.map(sample => sample.selfMs).sort((left, right) => left - right)
      return {
        fixture: label,
        medianSelfMs: sorted[Math.floor(sorted.length / 2)],
        samples,
      }
    } finally {
      await fx.dispose()
    }
  }
  const legacy = await measure('legacy-layout-publication', false)
  const host = await measure('host-derived-current', true)
  console.log('[current-session-isolation-perf-compare]', JSON.stringify({
    node: process.version,
    platform: process.platform,
    react: React.version,
    nodeEnv: process.env.NODE_ENV || 'unset',
    legacy,
    host,
  }))
  assert.ok(legacy.samples.every(sample => sample.commits >= 2),
    'the legacy fixture includes the extra pre-paint publication commit')
  assert.ok(host.samples.every(sample => sample.commits === 1),
    'the host-derived channel keeps every measured switch at exactly one React commit')
  assert.ok(host.samples.every(sample => sample.sessionRowRenders === 2 && sample.topTabItemsRendered === 2))
  assert.ok(host.medianSelfMs < legacy.medianSelfMs,
    `host-derived median ${host.medianSelfMs}ms must be below legacy median ${legacy.medianSelfMs}ms`)
})
