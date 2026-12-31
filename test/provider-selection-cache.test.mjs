import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React from 'react'

// Deterministic React/jsdom regression for the horizontal (top) tab strip.
// Width is simulated at 900px and tab counts stay at 100 unless a scenario
// explicitly adds/removes a tab. Counters are incremented by real component
// calls in client.js; nothing here synthesizes or patches a render count.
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
const hasDevAct = typeof React.act === 'function'
const act = React.act || (async callback => {
  const result = callback()
  if (result && typeof result.then === 'function') await result
  await new Promise(resolve => setTimeout(resolve, 0))
  return result
})

let barWidth = 900
const resizeObservers = new Set()
const intervals = new Map()
let nextIntervalId = 0

class FakeResizeObserver {
  constructor(callback) {
    this.callback = callback
    this.targets = new Set()
    this.active = false
  }
  observe(target) {
    this.targets.add(target)
    this.active = true
    resizeObservers.add(this)
  }
  unobserve(target) { this.targets.delete(target) }
  disconnect() {
    this.targets.clear()
    this.active = false
    resizeObservers.delete(this)
  }
}

Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetWidth', {
  configurable: true,
  get() { return this.hasAttribute?.('data-dsh-sc-tabs-layer') ? barWidth : 0 },
})
Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetHeight', {
  configurable: true,
  get() { return this.hasAttribute?.('data-dsh-sc-tabs-layer') ? 30 : 0 },
})
Object.defineProperty(dom.window.document.documentElement, 'clientWidth', { configurable: true, value: 900 })
Object.defineProperty(dom.window.document.documentElement, 'clientHeight', { configurable: true, value: 800 })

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
  innerWidth: 900,
  innerHeight: 800,
}
vm.runInNewContext(source, {
  window: clientWindow,
  console,
  Date,
  setInterval: (callback, ms) => {
    const id = ++nextIntervalId
    intervals.set(id, { callback, ms })
    return id
  },
  clearInterval: id => { intervals.delete(id) },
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
      : React.createElement('button', { key: item.id, type: 'button', 'data-menu-item': item.id, disabled: Boolean(item.disabled), onClick: () => onSelect?.(item.id) }, item.label))) : null,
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
  await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })
}

function pointerEvent(type, { clientX = 0, clientY = 0, button = 0 } = {}) {
  const event = new dom.window.MouseEvent(type, { bubbles: true, cancelable: true })
  Object.defineProperties(event, {
    button: { value: button },
    clientX: { value: clientX },
    clientY: { value: clientY },
    pointerId: { value: 1 },
  })
  return event
}

function resetDiagnostics() {
  for (const key of Object.keys(core.TAB_DIAGNOSTICS)) core.TAB_DIAGNOSTICS[key] = 0
  for (const key of Object.keys(core.GROUP_DIAGNOSTICS)) core.GROUP_DIAGNOSTICS[key] = 0
}

function setupDom() {
  document.body.innerHTML = ''
  const native = document.createElement('div')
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
  header.getBoundingClientRect = () => ({
    x: 240, y: 40, left: 240, top: 40, right: 900, bottom: 76, width: 660, height: 36,
  })
  const conversation = document.createElement('div')
  conversation.setAttribute('data-conversation-content', '')
  const scroller = document.createElement('div')
  scroller.setAttribute('data-conversation-scroll', '')
  scroller.getBoundingClientRect = () => ({
    x: 240, y: 76, left: 240, top: 76, right: 900, bottom: 800, width: 660, height: 724,
  })
  conversation.appendChild(scroller)
  conversationRoot.appendChild(header)
  conversationRoot.appendChild(conversation)

  const overlay = document.createElement('div')
  overlay.setAttribute('data-shell-overlay', '')
  overlay.getBoundingClientRect = () => ({
    x: 0, y: 0, left: 0, top: 0, right: 900, bottom: 800, width: 900, height: 800,
  })
  const container = document.createElement('div')
  document.body.appendChild(conversationRoot)
  document.body.appendChild(overlay)
  document.body.appendChild(container)
  return { container, header, scroller, overlay }
}

function makeHarness({ total = 140, tabs = 100, layout = 'top', wide = true, providerIcons = true } = {}) {
  dom.window.localStorage.clear()
  barWidth = 900
  resizeObservers.clear()
  intervals.clear()
  const { container, header, scroller, overlay } = setupDom()
  const ids = Array.from({ length: total }, (_, index) => `s${pad(index, 5)}`)
  let byId = {}
  const statuses = new Map()
  const midpoint = Math.ceil(ids.length / 2)
  const items = [
    { workspaceId: 'w1', title: 'Primary workspace', path: '/primary', sessionIds: ids.slice(0, midpoint) },
    { workspaceId: 'w2', title: 'Secondary workspace', path: '/secondary', sessionIds: ids.slice(midpoint) },
  ]
  let currentId = ids[0]
  for (const [index, id] of ids.entries()) {
    byId[id] = {
      id,
      displayTitle: `Session ${index + 1}`,
      updatedAt: NOW - (index + 1) * 60_000,
      blank: false,
      retainedBy: id === currentId ? { mainView: 1 } : {},
      running: false,
    }
    statuses.set(id, { running: false, completionUnread: false })
  }
  const listStore = externalStore({ phase: 'ready', ids, byId, projectionsBySession: {} })
  const statusStore = externalStore(statuses)
  const workspaceStore = externalStore({ items, archivedSessionIds: [], pinnedSessionIds: [] })
  const calls = { open: [] }
  const observedStores = new Map()
  const directoryById = new Map()
  const directorySubscriptions = { count: 0 }
  let directoryEnabled = true
  const observedStoreFor = id => {
    let store = observedStores.get(id)
    if (!store) {
      store = externalStore({ current: null })
      observedStores.set(id, store)
    }
    return store
  }
  const observedDirectoryFor = id => {
    if (!directoryEnabled) return undefined
    let directory = directoryById.get(id)
    if (!directory) {
      const store = observedStoreFor(id)
      directory = {
        store: {
          getSnapshot: store.getSnapshot,
          subscribe: listener => {
            directorySubscriptions.count += 1
            const stop = store.subscribe(listener)
            return () => {
              directorySubscriptions.count -= 1
              stop()
            }
          },
        },
        load: async () => undefined,
      }
      directoryById.set(id, directory)
    }
    return directory
  }
  const services = {
    locale: { register: () => noop, bind: () => key => core.DICTS.zh[key] ?? key, subscribe: () => noop, getSnapshot: () => ({}) },
    contextMenus: { register: () => noop, open: noop },
    sessions: {
      list: { getSnapshot: () => listStore.getSnapshot(), subscribe: listStore.subscribe },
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
    remote: { session: {}, subagents: {} },
    modelDirectories: { directoryFor: observedDirectoryFor },
  }
  const configValue = core.normalizeConfig({
    tabsLayout: layout,
    sessionTabs: true,
    tabsMaxVisible: '20',
    animations: false,
    providerIcons,
  })
  let formSnapshot = { status: 'ready', value: configValue, writable: true, revision: 1, base: {}, user: { tabsLayout: layout } }
  const formListeners = new Set()
  const form = {
    getSnapshot: () => formSnapshot,
    subscribe: listener => {
      formListeners.add(listener)
      return () => formListeners.delete(listener)
    },
    set: async (field, value) => {
      formSnapshot = {
        ...formSnapshot,
        value: { ...formSnapshot.value, [field]: value },
        user: { ...formSnapshot.user, [field]: value },
        revision: formSnapshot.revision + 1,
      }
      for (const listener of [...formListeners]) listener()
      return true
    },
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
    wide,
    useSessions,
    useSessionStatus,
    useWorkspaces,
    useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
  }
  let commits = 0
  const root = createRoot(container)
  return {
    ids, tabIds: ids.slice(0, tabs), stores, calls, listStore, statusStore, workspaceStore, props,
    header, scroller, overlay, form, directorySubscriptions,
    get commits() { return commits },
    get currentId() { return currentId },
    async mount() {
      await act(async () => {
        root.render(React.createElement(React.Profiler, {
          id: 'top-tabs-render-stability',
          onRender: () => { commits += 1 },
        }, React.createElement(core.SessionControlRuntime, props)))
      })
      await flush(20)
      await flush(50)
      resetDiagnostics()
    },
    async dispose() {
      await act(async () => { root.unmount() })
    },
    resetMeasure() {
      commits = 0
      calls.open.length = 0
      resetDiagnostics()
    },
    topCounts() {
      return {
        overlay: core.TAB_DIAGNOSTICS.topTabsOverlayRenders,
        bar: core.TAB_DIAGNOSTICS.topTabsBarRenders,
        items: core.TAB_DIAGNOSTICS.topTabsItemsRendered,
      }
    },
    async updateSummary(id, patch) {
      assert.ok(byId[id], 'known session')
      await act(async () => { publish({ ...byId, [id]: { ...byId[id], ...patch } }) })
      await flush(20)
    },
    async churnRetainedBy(id, mainView) {
      assert.ok(byId[id], 'known session')
      await act(async () => { publish({ ...byId, [id]: { ...byId[id], retainedBy: { mainView } } }) })
      await flush(20)
    },
    async replaceSummaries() {
      await act(async () => {
        publish(Object.fromEntries(Object.entries(byId).map(([id, summary]) => [id, { ...summary }])))
      })
      await flush(20)
    },
    async updateStatus(id, patch) {
      const next = new Map(statusStore.getSnapshot())
      next.set(id, { ...(next.get(id) || {}), ...patch })
      await act(async () => { statusStore.set(next) })
      await flush(20)
    },
    async updateProjection(id, values) {
      const snapshot = listStore.getSnapshot()
      const next = {
        ...snapshot,
        projectionsBySession: {
          ...(snapshot.projectionsBySession || {}),
          [id]: { ...(snapshot.projectionsBySession?.[id] || {}), values },
        },
      }
      await act(async () => { listStore.set(next) })
      await flush(20)
    },
    async replaceList(next) {
      const summaries = next.byId || {}
      const retained = Object.keys(summaries).find(id => (summaries[id]?.retainedBy?.mainView || 0) > 0)
      if (retained) currentId = retained
      await act(async () => {
        byId = summaries
        listStore.set(next)
      })
      await flush(20)
    },
    async setObserved(id, selection) {
      await act(async () => { observedStoreFor(id).set({ current: selection }) })
      await flush(20)
    },
    async setDirectoryEnabled(enabled) {
      directoryEnabled = enabled
      const snapshot = listStore.getSnapshot()
      await act(async () => { listStore.set({ ...snapshot, ids: [...snapshot.ids] }) })
      await flush(20)
    },
    async setProviderIcons(enabled) {
      await act(async () => { await form.set('providerIcons', enabled) })
      await flush(20)
    },
    async setTabs(nextIds) {
      await act(async () => { stores.tabs.set({ ids: nextIds }) })
      await flush(20)
    },
    async navigate(id) {
      await act(async () => { hostNavigate(id) })
      await flush(20)
    },
    async tickMinute() {
      await act(async () => {
        for (const entry of [...intervals.values()]) entry.callback()
      })
      await flush(20)
    },
    async resizeTo(width) {
      barWidth = width
      await act(async () => {
        for (const observer of [...resizeObservers]) observer.callback()
      })
      await flush(20)
      await flush(20)
    },
    async click(selector) {
      const node = document.querySelector(selector)
      assert.ok(node, `expected ${selector} to be mounted`)
      await act(async () => { node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })) })
      await flush(20)
    },
    async contextMenu(selector) {
      const node = document.querySelector(selector)
      assert.ok(node, `expected ${selector} to be mounted`)
      await act(async () => {
        node.dispatchEvent(new dom.window.MouseEvent('contextmenu', {
          bubbles: true, cancelable: true, button: 2, clientX: 20, clientY: 20,
        }))
      })
      await flush(20)
    },
  }
}

function sortedEntries(map) {
  return [...map].sort(([left], [right]) => String(left).localeCompare(String(right)))
}

function resetProviderDiagnostics() {
  for (const key of [
    'providerProjectionRowsVisited',
    'providerProjectionMapAllocations',
    'providerSelectionObjects',
    'providerProjectionChangedEntries',
  ]) core.GROUP_DIAGNOSTICS[key] = 0
}

function providerCounts() {
  return {
    rows: core.GROUP_DIAGNOSTICS.providerProjectionRowsVisited,
    maps: core.GROUP_DIAGNOSTICS.providerProjectionMapAllocations,
    selections: core.GROUP_DIAGNOSTICS.providerSelectionObjects,
    changed: core.GROUP_DIAGNOSTICS.providerProjectionChangedEntries,
  }
}

test('provider selections keep exact fallback semantics and reuse one shared empty map', () => {
  const emptyA = core.providerSelectionsForList({ ids: ['a'], byId: { a: {} }, projectionsBySession: {} })
  const emptyB = core.providerSelectionsForList(null, { sessionId: 'outside', provider: 'ignored', model: 'ignored' })
  assert.equal(emptyA, emptyB, 'no-evidence lists share the read-only empty result')
  assert.equal(emptyA.size, 0)

  const list = {
    ids: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
    byId: {
      a: { projectionValues: { modelSelection: { next: { provider: 'summary-next', model: 'sm' } }, provider: { provider: 'summary-provider', model: 'sp' } } },
      b: { projectionValues: { modelSelection: { next: { provider: 'summary-next', model: 'sm' } } } },
      c: { modelSelection: { next: { provider: 'summary-ms', model: 'smm' } }, projectionValues: { provider: { provider: 'sp', model: 'x' } } },
      d: { projectionValues: { provider: { provider: 'fallback', model: 7 } } },
      e: { modelSelection: { next: { provider: 'summary-ms', model: 'smm' } }, projectionValues: { provider: { provider: 'fallback-after-invalid', model: 'bad' } } },
      f: { projectionValues: { provider: { provider: 'last', model: 'ok' } } },
      g: { projectionValues: { provider: { provider: '', model: 'no' } } },
      h: { modelSelection: { next: { provider: 'only-summary-next', model: 'h-model' } } },
    },
    projectionsBySession: {
      a: { values: { modelSelection: { next: { provider: 'projection-next', model: 'pn' } } } },
      b: { values: null },
      c: { values: {} },
      e: { values: { modelSelection: { next: { provider: '', model: 'x' } } } },
      g: { values: { provider: { provider: 'value-provider', model: 'vp' } } },
    },
  }
  const map = core.providerSelectionsForList(list)
  assert.deepEqual(map.get('a'), { provider: 'projection-next', model: 'pn' }, 'projection values win over summary projection values')
  assert.deepEqual(map.get('b'), { provider: 'summary-next', model: 'sm' }, 'null projection values fall back to summary projection values')
  assert.deepEqual(map.get('c'), { provider: 'summary-ms', model: 'smm' }, 'an empty projection object blocks summary projection values but keeps summary modelSelection fallback')
  assert.deepEqual(map.get('d'), { provider: 'fallback', model: '' }, 'a non-string last-request model normalizes to an empty model')
  assert.equal(map.has('e'), false, 'an invalid higher-priority intent does not fall through to summary projection values')
  assert.deepEqual(map.get('f'), { provider: 'last', model: 'ok' })
  assert.deepEqual(map.get('h'), { provider: 'only-summary-next', model: 'h-model' })
  assert.deepEqual(map.get('g'), { provider: 'value-provider', model: 'vp' }, 'a projection provider overrides an empty summary provider')

  const observed = core.providerSelectionsForList(list, { sessionId: 'a', provider: 'live', model: '' })
  assert.deepEqual(observed.get('a'), { provider: 'live', model: '' }, 'observed live selection overrides durable data without trimming')
  const emptyObserved = core.providerSelectionsForList(list, { sessionId: 'a', provider: '' })
  assert.deepEqual(emptyObserved.get('a'), { provider: 'projection-next', model: 'pn' }, 'an empty observed provider falls back to durable data')
})

test('incremental provider selections reuse maps and selection objects and track every real change', () => {
  const list = {
    ids: ['a', 'b', 'c', 'd'],
    byId: {
      a: { id: 'a', projectionValues: { modelSelection: { next: { provider: 'anthropic', model: 'claude-opus-5' } } } },
      b: { id: 'b', projectionValues: { provider: { provider: 'openai', model: 'gpt-6.5' } } },
      c: { id: 'c' },
      d: { id: 'd' },
    },
    projectionsBySession: {
      d: { values: { modelSelection: { next: { provider: 'opencode-go', model: 'deepseek-v4-flash' } } } },
    },
  }
  const cache = core.createProviderSelectionsCache()
  const empty = core.providerSelectionsForList({ ids: [], byId: {}, projectionsBySession: {} })
  const firstEmpty = core.providerSelectionsForListCached(list, null, true, cache)
  assert.notEqual(firstEmpty, empty, 'this fixture starts with durable selections')
  assert.deepEqual(sortedEntries(firstEmpty), sortedEntries(core.providerSelectionsForList(list, null)))

  resetProviderDiagnostics()
  const freshById = Object.fromEntries(Object.entries(list.byId).map(([id, summary]) => [id, { ...summary }]))
  const fresh = { ...list, byId: freshById }
  const unchanged = core.providerSelectionsForListCached(fresh, null, true, cache)
  assert.equal(unchanged, firstEmpty, 'all-new summary objects with the same consumed fields keep the published map identity')
  assert.deepEqual(providerCounts(), { rows: 0, maps: 0, selections: 0, changed: 0 })

  resetProviderDiagnostics()
  const updated = {
    ...fresh,
    byId: {
      ...freshById,
      b: { ...freshById.b, projectionValues: { provider: { provider: 'deepseek', model: 'deepseek-v4-pro' } } },
    },
  }
  const previousA = unchanged.get('a')
  const previousD = unchanged.get('d')
  const changed = core.providerSelectionsForListCached(updated, null, true, cache)
  assert.notEqual(changed, unchanged)
  assert.deepEqual(changed.get('b'), { provider: 'deepseek', model: 'deepseek-v4-pro' })
  assert.equal(changed.get('a'), previousA, 'unaffected selection objects are shared')
  assert.equal(changed.get('d'), previousD)
  assert.equal(unchanged.get('b').provider, 'openai', 'the previously published map is never mutated')
  assert.deepEqual(providerCounts(), { rows: 1, maps: 1, selections: 1, changed: 1 })

  resetProviderDiagnostics()
  const observed = core.providerSelectionsForListCached(updated, { sessionId: 'a', provider: 'live', model: 'live-model' }, true, cache)
  assert.deepEqual(observed.get('a'), { provider: 'live', model: 'live-model' })
  assert.equal(observed.get('b'), changed.get('b'))
  assert.deepEqual(providerCounts(), { rows: 0, maps: 1, selections: 1, changed: 1 })

  resetProviderDiagnostics()
  const released = core.providerSelectionsForListCached(updated, null, true, cache)
  assert.deepEqual(released.get('a'), { provider: 'anthropic', model: 'claude-opus-5' }, 'the old current session returns to its durable selection')
  assert.equal(released.get('b'), changed.get('b'))
  assert.deepEqual(providerCounts(), { rows: 1, maps: 1, selections: 1, changed: 1 })

  resetProviderDiagnostics()
  const withNewCurrent = core.providerSelectionsForListCached(updated, { sessionId: 'c', provider: 'gemini', model: 'gemini-3.1-pro' }, true, cache)
  assert.deepEqual(withNewCurrent.get('c'), { provider: 'gemini', model: 'gemini-3.1-pro' })
  assert.equal(withNewCurrent.get('a'), released.get('a'))
  assert.deepEqual(providerCounts(), { rows: 0, maps: 1, selections: 1, changed: 1 })

  resetProviderDiagnostics()
  const removed = { ...updated, ids: ['a', 'b', 'd'] }
  const afterRemoval = core.providerSelectionsForListCached(removed, null, true, cache)
  assert.equal(afterRemoval.has('c'), false)
  assert.deepEqual(providerCounts(), { rows: 0, maps: 1, selections: 0, changed: 1 })

  resetProviderDiagnostics()
  const disabled = core.providerSelectionsForListCached(removed, null, false, cache)
  assert.equal(disabled, empty, 'disabling provider icons returns the shared empty map immediately')
  assert.deepEqual({ rows: providerCounts().rows, maps: providerCounts().maps, selections: providerCounts().selections }, { rows: 0, maps: 0, selections: 0 })
  resetProviderDiagnostics()
  const reenabled = core.providerSelectionsForListCached(removed, null, true, cache)
  assert.deepEqual(sortedEntries(reenabled), sortedEntries(core.providerSelectionsForList(removed, null)))
  assert.ok(providerCounts().maps >= 1)
})

test('provider selection edge sources stay equivalent through the incremental cache', () => {
  const cache = core.createProviderSelectionsCache()
  const cases = [
    { name: 'null values fall back', summary: { projectionValues: { modelSelection: { next: { provider: 'summary', model: 's' } } } }, values: null, expected: [['a', { provider: 'summary', model: 's' }]] },
    { name: 'empty values block summary projection', summary: { modelSelection: { next: { provider: 'summary-ms', model: 'm' } }, projectionValues: { provider: { provider: 'blocked', model: 'b' } } }, values: {}, expected: [['a', { provider: 'summary-ms', model: 'm' }]] },
    { name: 'empty intent model rejected then provider fallback', summary: { projectionValues: { provider: { provider: 'fallback', model: 'f' } } }, values: undefined, expected: [['a', { provider: 'fallback', model: 'f' }]] },
    { name: 'invalid summary intent falls back to the projection provider', summary: { modelSelection: { next: { provider: 'bad', model: '' } }, projectionValues: { provider: { provider: 'fallback', model: 'f' } } }, values: undefined, expected: [['a', { provider: 'fallback', model: 'f' }]] },
    { name: 'last request non-string model becomes empty', summary: {}, values: { provider: { provider: 'p', model: 12 } }, expected: [['a', { provider: 'p', model: '' }]] },
    { name: 'durable values keep their original truthiness without trimming', summary: { modelSelection: { next: { provider: 'p', model: '   ' } } }, values: undefined, expected: [['a', { provider: 'p', model: '   ' }]] },
    { name: 'non-object values use summary projectionValues', summary: { projectionValues: { provider: { provider: 'sp', model: 'm' } } }, values: 'not-an-object', expected: [['a', { provider: 'sp', model: 'm' }]] },
  ]
  for (const item of cases) {
    const list = {
      ids: ['a'],
      byId: { a: item.summary },
      projectionsBySession: item.values === undefined ? {} : { a: { values: item.values } },
    }
    const got = core.providerSelectionsForListCached(list, null, true, cache)
    assert.deepEqual(sortedEntries(got), item.expected, item.name)
    assert.deepEqual(sortedEntries(got), sortedEntries(core.providerSelectionsForList(list, null)), `${item.name}: incremental equals pure`)
  }
  const listObserved = {
    ids: ['a'],
    byId: { a: { projectionValues: { modelSelection: { next: { provider: 'durable', model: 'd' } } } } },
    projectionsBySession: {},
  }
  assert.deepEqual(sortedEntries(core.providerSelectionsForListCached(listObserved, { sessionId: 'a', provider: 'observed', model: undefined }, true, cache)), [['a', { provider: 'observed', model: '' }]])
})

test('mounted sidebar updates provider badges live and reuses the provider map for unrelated publishes', async () => {
  const fx = makeHarness({ total: 24, tabs: 24 })
  const badge = id => document.querySelector(`.dsh-sc-sidebar .dsh-sc-row[data-session-id="${id}"] .dsh-sc-provider-badge`)
  const badgeTitle = id => badge(id)?.getAttribute('title') ?? null
  try {
    const [a, b, c, d, e, f] = fx.ids
    const base = fx.listStore.getSnapshot()
    const byId = {
      ...base.byId,
      [a]: { ...base.byId[a], projectionValues: { modelSelection: { next: { provider: 'anthropic', model: 'claude-opus-5-durable' } } } },
      [b]: { ...base.byId[b], projectionValues: { modelSelection: { next: { provider: 'anthropic', model: 'claude-opus-5' } } } },
      [c]: { ...base.byId[c] },
      [d]: { ...base.byId[d], projectionValues: { modelSelection: { next: { provider: 'xai', model: 'grok-5' } } } },
      [e]: { ...base.byId[e], modelSelection: { next: { provider: 'xai', model: 'grok-5' } } },
    }
    await fx.replaceList({
      ...base,
      ids: base.ids,
      byId,
      projectionsBySession: {
        [c]: { values: { modelSelection: { next: { provider: 'opencode-go', model: 'deepseek-v4-flash' } } } },
      },
    })
    await fx.mount()
    assert.equal(badgeTitle(a), 'anthropic · claude-opus-5-durable')
    assert.equal(badgeTitle(b), 'anthropic · claude-opus-5')
    assert.equal(badgeTitle(c), 'opencode-go · deepseek-v4-flash')
    assert.equal(badgeTitle(d), 'xai · grok-5')
    assert.equal(badgeTitle(e), 'xai · grok-5')
    assert.equal(badgeTitle(f), null)
    assert.equal(fx.directorySubscriptions.count, 1, 'only the retained current session observes a live model selector')

    await fx.setObserved(a, { provider: 'openai', model: 'gpt-6.5' })
    assert.equal(badgeTitle(a), 'openai · gpt-6.5')
    assert.equal(badgeTitle(b), 'anthropic · claude-opus-5')

    resetProviderDiagnostics()
    const before = fx.listStore.getSnapshot()
    const nextById = Object.fromEntries(Object.entries(before.byId).map(([id, summary]) => [id, { ...summary }]))
    nextById[d].displayTitle = 'Updated Delta'
    nextById[c].updatedAt = nextById[c].updatedAt + 60_000
    nextById[b].retainedBy = { otherView: 2 }
    await fx.replaceList({ ...before, byId: nextById })
    assert.deepEqual(providerCounts(), { rows: 0, maps: 0, selections: 0, changed: 0 },
      'retainedBy/title/updatedAt and all-new summary objects with identical consumed values do no provider work')
    assert.equal(badgeTitle(a), 'openai · gpt-6.5')
    assert.equal(badgeTitle(d), 'xai · grok-5')

    resetProviderDiagnostics()
    await fx.updateSummary(b, { projectionValues: { modelSelection: { next: { provider: 'deepseek', model: 'deepseek-v4-pro' } } } })
    assert.deepEqual(providerCounts(), { rows: 1, maps: 1, selections: 1, changed: 1 })
    assert.equal(badgeTitle(b), 'deepseek · deepseek-v4-pro')
    assert.equal(badgeTitle(a), 'openai · gpt-6.5', 'an unrelated row keeps its observed badge')
    assert.equal(badgeTitle(d), 'xai · grok-5')

    await fx.navigate(b)
    assert.equal(badgeTitle(a), 'anthropic · claude-opus-5-durable', 'the old current falls back to durable data')
    assert.equal(badgeTitle(b), 'deepseek · deepseek-v4-pro', 'a session without observation uses durable data')
    await fx.setObserved(b, { provider: 'gemini', model: 'gemini-3.1-pro' })
    assert.equal(badgeTitle(b), 'gemini · gemini-3.1-pro')
    assert.equal(badgeTitle(a), 'anthropic · claude-opus-5-durable')

    await fx.navigate(c)
    assert.equal(badgeTitle(b), 'deepseek · deepseek-v4-pro')
    assert.equal(badgeTitle(c), 'opencode-go · deepseek-v4-flash')
    await fx.setObserved(c, { provider: 'claude', model: 'claude-opus-5' })
    assert.equal(badgeTitle(c), 'claude · claude-opus-5')
    await fx.setObserved(c, { current: null })
    assert.equal(badgeTitle(c), 'opencode-go · deepseek-v4-flash')
    await fx.setObserved(c, { provider: '', model: 'orphan' })
    assert.equal(badgeTitle(c), 'opencode-go · deepseek-v4-flash')

    await fx.updateSummary(c, { projectionValues: { modelSelection: { next: { provider: 'summary', model: 'summary-model' } } } })
    assert.equal(badgeTitle(c), 'opencode-go · deepseek-v4-flash', 'projection values stay ahead of summary projection values')
    await fx.updateProjection(c, null)
    assert.equal(badgeTitle(c), 'summary · summary-model', 'null projection values fall back to summary projection values')
    await fx.updateSummary(c, { modelSelection: { next: { provider: 'summary-selection', model: 'next-model' } } })
    await fx.updateProjection(c, {})
    assert.equal(badgeTitle(c), 'summary-selection · next-model', 'empty projection values block summary projection values but keep summary modelSelection')
    await fx.updateSummary(c, {
      projectionValues: {
        modelSelection: { next: { provider: 'bad', model: '' } },
        provider: { provider: 'fallback-provider', model: 'fallback-model' },
      },
    })
    await fx.updateProjection(c, undefined)
    assert.equal(badgeTitle(c), 'fallback-provider · fallback-model', 'an invalid selected intent falls back to the last request provider')
    await fx.updateSummary(c, { modelSelection: { next: null }, projectionValues: { provider: { provider: 'p', model: 42 } } })
    assert.equal(badgeTitle(c), 'p', 'a non-string last-request model is normalized to no model suffix')

    resetProviderDiagnostics()
    await fx.setProviderIcons(false)
    assert.equal(document.querySelectorAll('.dsh-sc-provider-badge').length, 0)
    assert.equal(providerCounts().rows, 0)
    assert.equal(providerCounts().maps, 0)
    assert.equal(providerCounts().selections, 0)
    assert.equal(fx.directorySubscriptions.count, 0, 'disabling provider icons releases the selector subscription')
    await fx.setProviderIcons(true)
    assert.equal(badgeTitle(c), 'p')
    assert.equal(badgeTitle(b), 'deepseek · deepseek-v4-pro')

    await fx.setObserved(c, { provider: 'openai', model: 'gpt-6.5' })
    assert.equal(badgeTitle(c), 'openai · gpt-6.5')
    await fx.setDirectoryEnabled(false)
    assert.equal(fx.directorySubscriptions.count, 0)
    assert.equal(badgeTitle(c), 'p', 'an unavailable directory service falls back to durable selection')
    assert.equal(badgeTitle(b), 'deepseek · deepseek-v4-pro')
    await fx.setDirectoryEnabled(true)
    assert.equal(fx.directorySubscriptions.count, 1)
    assert.equal(badgeTitle(c), 'openai · gpt-6.5', 're-enabling the directory service restores the live selection')

    resetProviderDiagnostics()
    await fx.replaceSummaries()
    assert.deepEqual(providerCounts(), { rows: 0, maps: 0, selections: 0, changed: 0 })
    assert.equal(badgeTitle(c), 'openai · gpt-6.5')
    assert.equal(badgeTitle(d), 'xai · grok-5')
  } finally {
    await fx.dispose()
  }
})
