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

function makeHarness({ total = 140, tabs = 100, layout = 'top', wide = true } = {}) {
  dom.window.localStorage.clear()
  barWidth = 900
  resizeObservers.clear()
  intervals.clear()
  const { container, header, scroller, overlay } = setupDom()
  const ids = Array.from({ length: total }, (_, index) => `s${pad(index, 5)}`)
  let byId = {}
  const statuses = new Map()
  const items = [
    { workspaceId: 'w1', title: 'Primary workspace', path: '/primary', sessionIds: ids.slice(0, 70) },
    { workspaceId: 'w2', title: 'Secondary workspace', path: '/secondary', sessionIds: ids.slice(70) },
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
  }
  const configValue = core.normalizeConfig({
    tabsLayout: layout,
    sessionTabs: true,
    tabsMaxVisible: '20',
    animations: false,
  })
  const formSnapshot = { status: 'ready', value: configValue, writable: true, revision: 1, base: {}, user: { tabsLayout: layout } }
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
    header, scroller, overlay,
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

const ZERO_TOP = { overlay: 0, bar: 0, items: 0 }
const stripIds = () => Array.from(document.querySelectorAll('.dsh-sc-strip-tab'))
  .map(node => node.getAttribute('data-dsh-sc-tab'))

test('top layout at 900px with 100 tabs: unrelated list/status/store/minute updates render no overlay, bar or item', async () => {
  const fx = makeHarness({ layout: 'top' })
  try {
    await fx.mount()
    assert.equal(document.querySelectorAll('.dsh-sc-strip-tab').length, 8, 'the 900px strip fits eight tabs')

    fx.resetMeasure()
    await fx.churnRetainedBy('s00000', 2)
    assert.equal(fx.currentId, 's00000')
    assert.deepEqual(fx.topCounts(), ZERO_TOP, 'a retention-only publication must not wake the top strip')
    if (hasDevAct) assert.equal(fx.commits, 1, 'the host publication still commits the outer runtime once')

    fx.resetMeasure()
    await fx.replaceSummaries()
    assert.deepEqual(fx.topCounts(), ZERO_TOP, 'replacing unrelated summary objects must not invalidate the strip')

    fx.resetMeasure()
    await fx.updateStatus('s00120', { running: true })
    assert.deepEqual(fx.topCounts(), ZERO_TOP, 'a non-tab session status must not invalidate the strip')

    fx.resetMeasure()
    await fx.updateProjection('s00120', { modelSelection: { next: { provider: 'anthropic', model: 'claude' } } })
    assert.deepEqual(fx.topCounts(), ZERO_TOP, 'a non-tab provider projection must not invalidate the strip')

    fx.resetMeasure()
    await fx.tickMinute()
    assert.deepEqual(fx.topCounts(), ZERO_TOP, 'the 60-second clock must not rebuild the strip')
    if (hasDevAct) assert.equal(fx.commits, 0, 'the minute clock lives in SidebarRelativeTime leaves; the runtime (EnabledRuntime/DailySidebar) no longer commits on a minute tick, and the top bar and items are asserted at zero above')

    fx.resetMeasure()
    await act(async () => { fx.stores.toast.set({ message: '', tone: 'info', seq: 1 }) })
    await flush(20)
    assert.deepEqual(fx.topCounts(), ZERO_TOP, 'an unrelated plugin store must not rebuild the strip')
    assert.equal(document.querySelector('.dsh-sc-strip-tab.is-active')?.getAttribute('data-dsh-sc-tab'), 's00000')
  } finally {
    await fx.dispose()
  }
})

test('top layout: active switch renders only the overlay, bar and two items; handlers stay fresh and do not rewrite tabs', async () => {
  const fx = makeHarness({ layout: 'top' })
  let originalSet = null
  let tabWrites = 0
  try {
    await fx.mount()
    originalSet = fx.stores.tabs.set
    fx.stores.tabs.set = next => { tabWrites += 1; return originalSet(next) }

    fx.resetMeasure()
    await fx.click('[data-dsh-sc-tab-open="s00002"]')
    assert.equal(fx.currentId, 's00002')
    assert.deepEqual(fx.calls.open, ['s00002'], 'one click calls the host once')
    assert.equal(tabWrites, 0, 'opening an existing tab never rewrites the tab store')
    assert.deepEqual(fx.topCounts(), { overlay: 1, bar: 1, items: 2 },
      'only the old and new active entries may invalidate their item components')
    if (hasDevAct) {
      assert.equal(fx.commits, 1,
        `the host list publication and top-tab highlight share one React commit (got ${fx.commits})`)
    }
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00002"]')?.getAttribute('aria-current'), 'true')
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00000"]')?.getAttribute('aria-current'), null)
    assert.equal(document.querySelector('.dsh-sc-strip-tab.is-active')?.getAttribute('data-dsh-sc-tab'), 's00002')

    fx.resetMeasure()
    await fx.click('[data-dsh-sc-tab-open="s00003"]')
    assert.equal(fx.currentId, 's00003')
    assert.deepEqual(fx.calls.open, ['s00003'])
    assert.equal(tabWrites, 0)
    assert.deepEqual(fx.topCounts(), { overlay: 1, bar: 1, items: 2 },
      'the stable handler reads the latest render and still invalidates only two entries')
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00003"]')?.getAttribute('aria-current'), 'true')
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00002"]')?.getAttribute('aria-current'), null)
  } finally {
    if (originalSet) fx.stores.tabs.set = originalSet
    await fx.dispose()
  }
})

test('top layout: real title/running changes touch only their item; popup shows latest state and clicks use latest handlers', async () => {
  const fx = makeHarness({ layout: 'top' })
  try {
    await fx.mount()

    fx.resetMeasure()
    await fx.updateSummary('s00003', { displayTitle: 'Renamed visible top row' })
    assert.deepEqual(fx.topCounts(), { overlay: 1, bar: 1, items: 1 },
      'a visible title change rerenders only its own item')
    assert.equal(document.querySelector('.dsh-sc-strip-tab[data-dsh-sc-tab="s00003"] .dsh-sc-tab-title')?.textContent,
      'Renamed visible top row')

    fx.resetMeasure()
    await fx.updateSummary('s00033', { displayTitle: 'Renamed hidden top row' })
    assert.deepEqual(fx.topCounts(), { overlay: 1, bar: 1, items: 0 },
      'a clipped tab updates its cached entry without rerendering visible items')
    assert.equal(document.querySelector('[data-dsh-sc-tab="s00033"]'), null)

    fx.resetMeasure()
    await fx.updateStatus('s00004', { running: true })
    assert.deepEqual(fx.topCounts(), { overlay: 1, bar: 1, items: 1 },
      'a real running-state change rerenders only its own item')
    assert.ok(document.querySelector('.dsh-sc-strip-tab[data-dsh-sc-tab="s00004"] .dsh-sc-status-glyph[data-dsh-sc-status-icon="running"]'))

    fx.resetMeasure()
    await fx.click('[data-dsh-sc-tabs-all]')
    assert.equal(document.querySelectorAll('.dsh-sc-tabs-option').length, 100)
    assert.equal(document.querySelector('.dsh-sc-tabs-option[data-dsh-sc-option="s00033"] .dsh-sc-tab-title')?.textContent,
      'Renamed hidden top row', 'the popup reflects the latest title snapshot')
    assert.ok(document.querySelector('.dsh-sc-tabs-option[data-dsh-sc-option="s00004"] .dsh-sc-status-glyph[data-dsh-sc-status-icon="running"]'))
    assert.deepEqual(fx.topCounts(), { overlay: 0, bar: 1, items: 100 },
      'opening the popup mounts its options without rerendering the clipped strip items')

    fx.resetMeasure()
    await fx.click('[data-dsh-sc-option-open="s00050"]')
    assert.equal(fx.currentId, 's00050')
    assert.deepEqual(fx.calls.open, ['s00050'])
    assert.equal(document.querySelector('[data-dsh-sc-tabs-popup]'), null, 'choosing a popup entry dismisses it')
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00050"]')?.getAttribute('aria-current'), 'true')
    assert.deepEqual(fx.topCounts(), { overlay: 1, bar: 2, items: 2 },
      'popup dismissal and the active change invalidate only the two affected entries')
  } finally {
    await fx.dispose()
  }
})

test('top layout: add, remove, reorder and close keep DOM order, closed stack and latest tab state', async () => {
  const fx = makeHarness({ layout: 'top' })
  try {
    await fx.mount()

    fx.resetMeasure()
    await fx.setTabs(fx.tabIds.filter(id => id !== 's00001'))
    assert.deepEqual(fx.topCounts(), { overlay: 1, bar: 1, items: 1 },
      'removing a visible tab mounts only the next visible entry')
    assert.deepEqual(stripIds(), ['s00000', 's00002', 's00003', 's00004', 's00005', 's00006', 's00007', 's00008'])

    fx.resetMeasure()
    await fx.setTabs([...fx.stores.tabs.getSnapshot().ids, 's00100'])
    assert.equal(fx.stores.tabs.getSnapshot().ids.length, 100)
    assert.deepEqual(fx.topCounts(), { overlay: 1, bar: 1, items: 0 },
      'an appended clipped tab needs no visible item rerender')

    fx.resetMeasure()
    await fx.click('[data-dsh-sc-tabs-all]')
    assert.equal(document.querySelectorAll('.dsh-sc-tabs-option').length, 100)
    assert.ok(document.querySelector('.dsh-sc-tabs-option[data-dsh-sc-option="s00100"]'))
    await fx.click('[data-dsh-sc-tabs-all]')
    assert.equal(document.querySelector('[data-dsh-sc-tabs-popup]'), null)

    fx.resetMeasure()
    await fx.setTabs(['s00007', ...fx.stores.tabs.getSnapshot().ids.filter(id => id !== 's00007')])
    assert.deepEqual(stripIds().slice(0, 3), ['s00007', 's00000', 's00002'])
    assert.equal(document.querySelector('.dsh-sc-strip-tab.is-active')?.getAttribute('data-dsh-sc-tab'), 's00000')
    assert.deepEqual(fx.topCounts(), { overlay: 1, bar: 1, items: 0 },
      'keyed items move in the DOM without rerendering')

    fx.resetMeasure()
    await fx.click('[data-dsh-sc-tab-close="s00002"]')
    const idsAfterClose = fx.stores.tabs.getSnapshot().ids
    assert.equal(idsAfterClose.includes('s00002'), false)
    assert.equal(idsAfterClose.includes('s00001'), false, 'closing uses the latest list, not the mount-time list')
    assert.equal(idsAfterClose.includes('s00100'), true, 'tabs added after mount survive a close action')
    assert.ok(fx.stores.tabsUi.getSnapshot().closed.some(entry => entry.id === 's00002'))
    assert.ok(fx.topCounts().items <= 2, 'closing one tab must not rebuild every visible item')

    fx.resetMeasure()
    await fx.setTabs([])
    assert.equal(document.querySelector('.dsh-sc-tabs-layer'), null, 'an empty tab list hides the strip')
    await fx.setTabs(['s00000', 's00002'])
    assert.ok(document.querySelector('.dsh-sc-tabs-layer'), 'adding tabs again mounts the strip')
    assert.deepEqual(stripIds(), ['s00000', 's00002'])
  } finally {
    await fx.dispose()
  }
})

test('top layout: resize, drag/pin, blocked panels and left fallback still work', async () => {
  const fx = makeHarness({ layout: 'top' })
  try {
    await fx.mount()

    fx.resetMeasure()
    await fx.resizeTo(600)
    assert.deepEqual(stripIds(), ['s00000', 's00001', 's00002', 's00003', 's00004'])
    assert.equal(fx.topCounts().items, 0, 'shrinking only unmounts clipped items')
    assert.ok(fx.topCounts().overlay >= 1 && fx.topCounts().bar >= 1, 'measurement still updates the strip')

    fx.resetMeasure()
    await fx.resizeTo(900)
    assert.equal(stripIds().length, 8)
    assert.equal(fx.topCounts().items, 3, 'growing mounts only the three newly visible items')

    fx.resetMeasure()
    const grip = document.querySelector('[data-dsh-sc-tabs-grip]')
    assert.ok(grip)
    assert.equal(grip.getAttribute('data-dsh-sc-tabs-grip'), '')
    await act(async () => {
      grip.dispatchEvent(pointerEvent('pointerdown', { clientX: 10, clientY: 10 }))
      grip.dispatchEvent(pointerEvent('pointermove', { clientX: 60, clientY: 40 }))
    })
    await flush(20)
    assert.ok(document.querySelector('.dsh-sc-tabs-layer')?.classList.contains('is-floating'),
      'dragging the grip converts the strip to floating')
    await act(async () => { grip.dispatchEvent(pointerEvent('pointerup', { clientX: 60, clientY: 40 })) })
    await flush(20)
    const dragged = fx.stores.tabsLayout.getSnapshot()
    assert.equal(dragged.pinned, false)
    assert.equal(typeof dragged.x, 'number')
    assert.equal(typeof dragged.y, 'number')
    await fx.click('[data-dsh-sc-tab-pin]')
    assert.equal(fx.stores.tabsLayout.getSnapshot().pinned, true, 'the stable pin handler commits the latest layout')
    assert.ok(document.querySelector('.dsh-sc-tabs-layer')?.classList.contains('is-pinned'))

    fx.resetMeasure()
    const panel = document.createElement('div')
    panel.setAttribute('data-global-panel', '')
    panel.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 120, bottom: 120, width: 120, height: 120 })
    document.body.appendChild(panel)
    await flush(30)
    await flush(30)
    assert.equal(document.querySelector('.dsh-sc-tabs-layer'), null, 'a global panel blocks the strip')
    panel.remove()
    await flush(30)
    await flush(30)
    assert.ok(document.querySelector('.dsh-sc-tabs-layer'), 'removing the panel restores the strip')
  } finally {
    await fx.dispose()
  }

  const fallback = makeHarness({ layout: 'left', wide: false })
  try {
    await fallback.mount()
    assert.ok(document.querySelector('.dsh-sc-tabs-layer'),
      'left layout falls back to the top strip when the enhanced sidebar is unavailable')
    assert.equal(document.querySelectorAll('.dsh-sc-vtab').length, 0)
    await fallback.click('[data-dsh-sc-tab-open="s00002"]')
    assert.equal(fallback.currentId, 's00002')
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00002"]')?.getAttribute('aria-current'), 'true')
  } finally {
    await fallback.dispose()
  }

  const leftNormal = makeHarness({ layout: 'left', wide: true })
  try {
    await leftNormal.mount()
    assert.equal(document.querySelector('.dsh-sc-tabs-layer'), null, 'normal left layout keeps tabs in the sidebar')
    assert.ok(document.querySelectorAll('.dsh-sc-vtab').length > 0)
  } finally {
    await leftNormal.dispose()
  }
})
