import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React from 'react'

// Deterministic React/jsdom regression for tab projection reference stability.
// No timings or source instrumentation: only production renders and DOM state.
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
// React's public act helper is development-only. Production still supports
// flushSync-style external-store updates, so await a macrotask between steps.
const hasDevAct = typeof React.act === 'function'
const act = React.act || (async callback => {
  const result = callback()
  if (result && typeof result.then === 'function') await result
  await new Promise(resolve => setTimeout(resolve, 0))
  return result
})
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

function resetCounters() {
  for (const key of Object.keys(core.GROUP_DIAGNOSTICS)) core.GROUP_DIAGNOSTICS[key] = 0
  for (const key of Object.keys(core.TAB_DIAGNOSTICS)) core.TAB_DIAGNOSTICS[key] = 0
}

function snapshotCounters() {
  return {
    verticalTabsRenders: core.GROUP_DIAGNOSTICS.verticalTabsRenders,
    verticalTabItemRenders: core.GROUP_DIAGNOSTICS.verticalTabItemRenders,
    sidebarRenders: core.GROUP_DIAGNOSTICS.sidebarRenders,
    enabledRuntimeRenders: core.GROUP_DIAGNOSTICS.enabledRuntimeRenders,
    dockRenders: core.GROUP_DIAGNOSTICS.dockRenders,
    rowCacheStateRebuilds: core.GROUP_DIAGNOSTICS.rowCacheStateRebuilds,
    rowCacheFullRows: core.GROUP_DIAGNOSTICS.rowCacheFullRows,
    verticalModels: core.TAB_DIAGNOSTICS.verticalModels,
    visibilityLookups: core.TAB_DIAGNOSTICS.visibilityLookups,
    tabRowMapAllocations: core.TAB_DIAGNOSTICS.tabRowMapAllocations,
    tabRowMapEntries: core.TAB_DIAGNOSTICS.tabRowMapEntries,
    tabRowProjections: core.TAB_DIAGNOSTICS.tabRowProjections,
    tabRowRowsScanned: core.TAB_DIAGNOSTICS.tabRowRowsScanned,
  }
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

function makeHarness({ total = 140, tabs = 100, layout = 'left', showModel = true, pinSessions = false } = {}) {
  dom.window.localStorage.clear()
  const { container, header, scroller } = setupDom()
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
    tabsShowModel: showModel,
    tabsMaxVisible: '20',
    animations: false,
    pinSessions: pinSessions === true,
  })
  const formSnapshot = { status: 'ready', value: configValue, writable: true, revision: 1, base: {}, user: { tabsLayout: layout, tabsShowModel: showModel } }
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
    wide: true,
    useSessions,
    useSessionStatus,
    useWorkspaces,
    useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
  }
  let commits = 0
  const root = createRoot(container)
  return {
    ids, tabIds: ids.slice(0, tabs), stores, calls, listStore, statusStore, workspaceStore, props, header, scroller,
    get commits() { return commits },
    get currentId() { return currentId },
    async mount() {
      await act(async () => {
        root.render(React.createElement(React.Profiler, {
          id: 'tabs-render-stability',
          onRender: () => { commits += 1 },
        }, React.createElement(core.SessionControlRuntime, props)))
      })
      await flush(20)
      await flush(50)
      resetCounters()
    },
    async dispose() {
      await act(async () => { root.unmount() })
    },
    resetMeasure() { commits = 0; resetCounters() },
    async updateSummary(id, patch) {
      assert.ok(byId[id], 'known session')
      await act(async () => { publish({ ...byId, [id]: { ...byId[id], ...patch } }) })
      await flush(0)
    },
    async churnRetainedBy(id, mainView) {
      assert.ok(byId[id], 'known session')
      await act(async () => { publish({ ...byId, [id]: { ...byId[id], retainedBy: { mainView } } }) })
      await flush(0)
    },
    async updateStatus(id, patch) {
      const next = new Map(statusStore.getSnapshot())
      next.set(id, { ...(next.get(id) || {}), ...patch })
      await act(async () => { statusStore.set(next) })
      await flush(0)
    },
    async updateWorkspaceTitle(title) {
      const snapshot = workspaceStore.getSnapshot()
      await act(async () => {
        workspaceStore.set({
          ...snapshot,
          items: snapshot.items.map((item, index) => (index === 0 ? { ...item, title } : item)),
        })
      })
      await flush(0)
    },
    async updateWorkspaces(patch) {
      await act(async () => { workspaceStore.set({ ...workspaceStore.getSnapshot(), ...patch }) })
      await flush(0)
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
      await flush(0)
    },
    async navigate(id) {
      await act(async () => { hostNavigate(id) })
      await flush(0)
    },
    async click(selector) {
      const node = document.querySelector(selector)
      assert.ok(node, `expected ${selector} to be mounted`)
      await act(async () => { node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })) })
      await flush(0)
    },
    async contextMenu(selector) {
      const node = document.querySelector(selector)
      assert.ok(node, `expected ${selector} to be mounted`)
      await act(async () => {
        node.dispatchEvent(new dom.window.MouseEvent('contextmenu', {
          bubbles: true, cancelable: true, button: 2, clientX: 20, clientY: 20,
        }))
      })
      await flush(0)
    },
  }
}

const verticalItem = id => document.querySelector(`.dsh-sc-vtab[data-dsh-sc-vtab="${CSS.escape(id)}"]`)

test('100 vertical tabs: retention-only publication rebuilds no tab parent or row', async () => {
  const fx = makeHarness({ layout: 'left' })
  try {
    await fx.mount()
    assert.equal(document.querySelectorAll('.dsh-sc-vtab').length, 100)
    fx.resetMeasure()
    await fx.churnRetainedBy('s00000', 2)
    await flush(20)
    assert.equal(fx.currentId, 's00000', 'the current session did not change')
    assert.equal(document.querySelector('.dsh-sc-vtab.is-active')?.getAttribute('data-dsh-sc-vtab'), 's00000')
    assert.deepEqual({
      verticalTabsRenders: core.GROUP_DIAGNOSTICS.verticalTabsRenders,
      verticalTabItemRenders: core.GROUP_DIAGNOSTICS.verticalTabItemRenders,
      verticalModels: core.TAB_DIAGNOSTICS.verticalModels,
    }, { verticalTabsRenders: 0, verticalTabItemRenders: 0, verticalModels: 0 },
    'a new byId snapshot with only retainedBy changed must not invalidate the tab projections')
    if (hasDevAct) assert.equal(fx.commits, 1, 'the host update still commits once in development')

    // A publication that replaces every summary object but leaves all 100 tab
    // fields untouched is the same contract for unrelated sessions.
    fx.resetMeasure()
    await act(async () => {
      const snapshot = fx.listStore.getSnapshot()
      const byId = Object.fromEntries(Object.entries(snapshot.byId).map(([id, summary]) => [id, { ...summary }]))
      fx.listStore.set({ ...snapshot, byId })
    })
    await flush(20)
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 0)
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabItemRenders, 0)
  } finally {
    await fx.dispose()
  }
})

test('100 vertical tabs: switching renders only the two active rows and scrolls immediately', async () => {
  const fx = makeHarness({ layout: 'left' })
  const originalScroll = dom.window.Element.prototype.scrollIntoView
  const scrolls = []
  dom.window.Element.prototype.scrollIntoView = function scrollIntoView(options) {
    scrolls.push({
      id: this.getAttribute('data-vtab-id'),
      active: this.classList.contains('is-active'),
      options,
    })
  }
  try {
    await fx.mount()
    fx.resetMeasure()
    scrolls.length = 0
    await fx.click('[data-dsh-sc-vtab-open="s00022"]')
    await flush(20)
    assert.equal(fx.currentId, 's00022')
    if (hasDevAct) {
      assert.equal(fx.commits, 1,
        `the host list publication and current highlight share one React commit (got ${fx.commits})`)
    }
    assert.equal(document.querySelector('.dsh-sc-vtab.is-active')?.getAttribute('data-dsh-sc-vtab'), 's00022')
    assert.equal(verticalItem('s00022').querySelector('[data-dsh-sc-vtab-open]')?.getAttribute('aria-current'), 'true')
    assert.equal(verticalItem('s00000').classList.contains('is-active'), false)
    assert.equal(verticalItem('s00000').querySelector('[data-dsh-sc-vtab-open]')?.getAttribute('aria-current'), null)
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 0,
      'the active context update must not rebuild the 100-tab parent, model or controller')
    assert.equal(core.TAB_DIAGNOSTICS.verticalModels, 0)
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabItemRenders, 2,
      'only the old and new active rows may receive a changed active prop')
    assert.equal(scrolls.length, 1, 'the newly active tab scrolls into view once')
    assert.equal(scrolls[0].id, 's00022')
    assert.equal(scrolls[0].active, true)
    assert.deepEqual(scrolls[0].options, { block: 'nearest' })

    // A real title update may rebuild the parent with its new rows/projection,
    // but only the renamed row passes the memo boundary with changed props.
    fx.resetMeasure()
    scrolls.length = 0
    await fx.updateSummary('s00033', { displayTitle: 'Renamed stable row' })
    await flush(20)
    assert.equal(verticalItem('s00033').querySelector('.dsh-sc-vtab-title')?.textContent, 'Renamed stable row')
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 1)
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabItemRenders, 1)
    assert.equal(scrolls.length, 0, 'a background title update does not scroll the active row again')

    fx.resetMeasure()
    await fx.updateStatus('s00034', { running: true })
    await flush(20)
    assert.equal(verticalItem('s00034').getAttribute('data-state'), 'running')
    assert.ok(verticalItem('s00034').querySelector('.dsh-sc-vtab-leading.is-running'))
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 1)
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabItemRenders, 1,
      'a running-status update for one tab must not rerender unrelated vertical rows')
    assert.equal(scrolls.length, 0)

    fx.resetMeasure()
    await act(async () => {
      fx.stores.colors.set(core.setColorRecord(fx.stores.colors.getSnapshot(), 'session', 's00035', 'red'))
    })
    await flush(20)
    assert.equal(fx.stores.colors.getSnapshot().sessions.s00035, 'red')
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 0,
      'a session color that is not shown by a tab does not invalidate its props')
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabItemRenders, 0)

    fx.resetMeasure()
    await fx.updateProjection('s00036', { modelSelection: { next: { provider: 'anthropic', model: 'claude-sonnet' } } })
    await flush(20)
    assert.equal(verticalItem('s00036').querySelector('[data-vtab-model] [data-dsh-sc-provider]')?.getAttribute('data-dsh-sc-provider'), 'anthropic')
    assert.equal(verticalItem('s00033').querySelector('[data-vtab-model]'), null, 'unchanged rows keep their previous props')
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 1)
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabItemRenders, 1,
      'a provider/model projection update rerenders only the affected vertical row')
  } finally {
    dom.window.Element.prototype.scrollIntoView = originalScroll
    await fx.dispose()
  }
})

test('top layout still updates current highlight, real title and running state for 100 tabs', async () => {
  const fx = makeHarness({ layout: 'top' })
  try {
    await fx.mount()
    assert.equal(document.querySelectorAll('.dsh-sc-strip-tab').length, 100)
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00000"]')?.getAttribute('aria-current'), 'true')
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00022"]')?.getAttribute('aria-current'), null)
    fx.resetMeasure()
    await fx.click('[data-dsh-sc-tab-open="s00022"]')
    await flush(20)
    assert.equal(fx.currentId, 's00022')
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00022"]')?.getAttribute('aria-current'), 'true')
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00000"]')?.getAttribute('aria-current'), null)
    assert.equal(document.querySelector('.dsh-sc-strip-tab.is-active')?.getAttribute('data-dsh-sc-tab'), 's00022')
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 0, 'top layout never builds the vertical tab area')
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabItemRenders, 0)

    fx.resetMeasure()
    await fx.updateSummary('s00033', { displayTitle: 'Renamed top row' })
    await flush(20)
    assert.equal(document.querySelector('.dsh-sc-strip-tab[data-dsh-sc-tab="s00033"] .dsh-sc-tab-title')?.textContent, 'Renamed top row')
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00022"]')?.getAttribute('aria-current'), 'true',
      'a title publication must not drop the existing current highlight')

    fx.resetMeasure()
    await fx.updateStatus('s00034', { running: true })
    await flush(20)
    assert.ok(document.querySelector('.dsh-sc-strip-tab[data-dsh-sc-tab="s00034"] .dsh-sc-status-glyph[data-dsh-sc-status-icon="running"]'),
      'a real running-state update reaches the horizontal strip')
    assert.equal(document.querySelector('[data-dsh-sc-tab-open="s00022"]')?.getAttribute('aria-current'), 'true')
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 0)
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabItemRenders, 0)
  } finally {
    await fx.dispose()
  }
})

test('tab row projection is T-bounded: 100 tabs with 500/5000 sessions do not allocate or rerender on unrelated updates', async () => {
  for (const total of [500, 5000]) {
    const fx = makeHarness({ total, tabs: 100, layout: 'left' })
    try {
      await fx.mount()
      assert.equal(document.querySelectorAll('.dsh-sc-vtab').length, 100)

      // A real tab change is the only path that materializes a tab-row map.
      // Its size follows the tab projection, never the host session count.
      fx.resetMeasure()
      await fx.updateSummary('s00033', { displayTitle: 'Renamed stable tab' })
      await flush(20)
      assert.equal(verticalItem('s00033').querySelector('.dsh-sc-vtab-title')?.textContent, 'Renamed stable tab')
      assert.deepEqual({
        tabRowMapAllocations: core.TAB_DIAGNOSTICS.tabRowMapAllocations,
        tabRowMapEntries: core.TAB_DIAGNOSTICS.tabRowMapEntries,
        tabRowProjections: core.TAB_DIAGNOSTICS.tabRowProjections,
        verticalTabsRenders: core.GROUP_DIAGNOSTICS.verticalTabsRenders,
        verticalTabItemRenders: core.GROUP_DIAGNOSTICS.verticalTabItemRenders,
        verticalModels: core.TAB_DIAGNOSTICS.verticalModels,
      }, {
        tabRowMapAllocations: 1,
        tabRowMapEntries: 100,
        tabRowProjections: 1,
        verticalTabsRenders: 1,
        verticalTabItemRenders: 1,
        verticalModels: 2,
      }, `one real tab change materializes exactly 100 entries and one projection at N=${total}`)

      // A running-state publication for a session outside the tabs changes
      // allRows, but the tab projection must stay the same object.
      fx.resetMeasure()
      await fx.updateStatus('s00120', { running: true })
      await flush(20)
      assert.deepEqual({
        tabRowMapAllocations: core.TAB_DIAGNOSTICS.tabRowMapAllocations,
        tabRowMapEntries: core.TAB_DIAGNOSTICS.tabRowMapEntries,
        tabRowProjections: core.TAB_DIAGNOSTICS.tabRowProjections,
        verticalTabsRenders: core.GROUP_DIAGNOSTICS.verticalTabsRenders,
        verticalTabItemRenders: core.GROUP_DIAGNOSTICS.verticalTabItemRenders,
        verticalModels: core.TAB_DIAGNOSTICS.verticalModels,
      }, {
        tabRowMapAllocations: 0,
        tabRowMapEntries: 0,
        tabRowProjections: 0,
        verticalTabsRenders: 0,
        verticalTabItemRenders: 0,
        verticalModels: 0,
      }, `an unrelated state update at N=${total} must allocate no map and rerender no tab parent/item`)
      assert.equal(core.TAB_DIAGNOSTICS.tabRowRowsScanned, 100,
        `the projection looks up only its 100 tab ids at N=${total}, never allRows`)

      // The same holds for a real title/publication of another non-tab session.
      fx.resetMeasure()
      await fx.updateSummary('s00121', { displayTitle: 'Unrelated rename' })
      await flush(20)
      assert.deepEqual({
        tabRowMapAllocations: core.TAB_DIAGNOSTICS.tabRowMapAllocations,
        tabRowMapEntries: core.TAB_DIAGNOSTICS.tabRowMapEntries,
        tabRowProjections: core.TAB_DIAGNOSTICS.tabRowProjections,
        verticalTabsRenders: core.GROUP_DIAGNOSTICS.verticalTabsRenders,
        verticalTabItemRenders: core.GROUP_DIAGNOSTICS.verticalTabItemRenders,
        verticalModels: core.TAB_DIAGNOSTICS.verticalModels,
      }, {
        tabRowMapAllocations: 0,
        tabRowMapEntries: 0,
        tabRowProjections: 0,
        verticalTabsRenders: 0,
        verticalTabItemRenders: 0,
        verticalModels: 0,
      }, `an unrelated title update at N=${total} must reuse the previous tab map`)
      assert.equal(core.TAB_DIAGNOSTICS.tabRowRowsScanned, 100)
      assert.equal(verticalItem('s00033').querySelector('.dsh-sc-vtab-title')?.textContent, 'Renamed stable tab')
    } finally {
      await fx.dispose()
    }
  }
})

test('tab row projection stays live for title fallbacks, blank, state, workspace and pin fields', async () => {
  const fx = makeHarness({ total: 500, tabs: 100, layout: 'left', pinSessions: true })
  try {
    await fx.mount()

    // displayTitle falls back to summary.title once displayTitle is empty.
    fx.resetMeasure()
    await fx.updateSummary('s00033', { displayTitle: '', title: 'Fallback tab title' })
    await flush(20)
    assert.equal(verticalItem('s00033').querySelector('.dsh-sc-vtab-title')?.textContent, 'Fallback tab title')
    assert.equal(core.TAB_DIAGNOSTICS.tabRowMapAllocations, 1)
    assert.equal(core.TAB_DIAGNOSTICS.tabRowProjections, 1)

    // blank owns the "new session" title and disables rename from the menu.
    fx.resetMeasure()
    await fx.updateSummary('s00033', { blank: true, displayTitle: 'Ignored while blank' })
    await flush(20)
    assert.equal(verticalItem('s00033').querySelector('.dsh-sc-vtab-title')?.textContent, core.DICTS.zh['session.new'])
    assert.equal(core.TAB_DIAGNOSTICS.tabRowProjections, 1)
    await fx.contextMenu('[data-dsh-sc-vtab-open="s00033"]')
    const blankMenu = document.querySelector('[data-dsh-sc-tab-menu]')
    assert.ok(blankMenu, 'the tab context menu opens')
    assert.equal(blankMenu.querySelector('[data-tab-action="rename"]'), null,
      'the projected blank flag still removes rename from the tab menu')
    await act(async () => {
      dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await flush(0)
    await fx.updateSummary('s00033', { blank: false, displayTitle: 'Title restored' })
    await flush(20)
    assert.equal(verticalItem('s00033').querySelector('.dsh-sc-vtab-title')?.textContent, 'Title restored')

    // Real primary-state changes reach the vertical row and its leading dot.
    fx.resetMeasure()
    await fx.updateStatus('s00034', { pendingInteraction: { kind: 'plan' } })
    await flush(20)
    assert.equal(verticalItem('s00034').getAttribute('data-state'), 'pending')
    assert.ok(verticalItem('s00034').querySelector('.dsh-sc-vtab-leading.is-pending'))
    assert.equal(core.TAB_DIAGNOSTICS.tabRowProjections, 1)
    fx.resetMeasure()
    await fx.updateStatus('s00034', { pendingInteraction: null })
    await flush(20)
    assert.equal(verticalItem('s00034').getAttribute('data-state'), 'idle')
    assert.equal(core.TAB_DIAGNOSTICS.tabRowProjections, 1)

    // A workspace rename changes workspaceName on its tabs and nothing else.
    fx.resetMeasure()
    await fx.updateWorkspaceTitle('Renamed primary workspace')
    await flush(20)
    assert.equal(verticalItem('s00034').querySelector('.dsh-sc-vtab-workspace')?.textContent, 'Renamed primary workspace')
    assert.equal(core.TAB_DIAGNOSTICS.tabRowMapAllocations, 1)
    assert.equal(core.TAB_DIAGNOSTICS.tabRowMapEntries, 100)
    assert.equal(core.TAB_DIAGNOSTICS.tabRowProjections, 70, 'only the 70 tabs in the renamed workspace need new projections')
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 1)

    // A pinned session outside the open tabs is rendered from rowsById, and
    // its title/workspace updates must invalidate only its own projection.
    fx.resetMeasure()
    await fx.updateWorkspaces({ pinnedSessionIds: ['s00120'] })
    await flush(20)
    assert.equal(verticalItem('s00120')?.getAttribute('data-vtab-kind'), 'pin')
    assert.equal(verticalItem('s00120').querySelector('.dsh-sc-vtab-title')?.textContent, 'Session 121')
    assert.equal(core.TAB_DIAGNOSTICS.tabRowMapEntries, 101, '100 open tabs plus one pinned non-tab session')
    assert.equal(core.TAB_DIAGNOSTICS.tabRowProjections, 1)
    fx.resetMeasure()
    await fx.updateSummary('s00120', { displayTitle: 'Pinned session renamed' })
    await flush(20)
    assert.equal(verticalItem('s00120').querySelector('.dsh-sc-vtab-title')?.textContent, 'Pinned session renamed')
    assert.equal(core.TAB_DIAGNOSTICS.tabRowMapEntries, 101)
    assert.equal(core.TAB_DIAGNOSTICS.tabRowProjections, 1, 'the pinned row keeps the other 100 projections')
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 1)
  } finally {
    await fx.dispose()
  }
})

test('archived and closed tabs keep summary fallbacks and restore availability with the bounded projection', async () => {
  const fx = makeHarness({ total: 500, tabs: 100, layout: 'left' })
  try {
    await fx.mount()
    await fx.updateSummary('s00038', { displayTitle: 'Archived tab title' })
    await flush(20)

    // Archiving removes the row from allRows while the tab entry stays.
    fx.resetMeasure()
    await fx.updateWorkspaces({ archivedSessionIds: ['s00038'] })
    await flush(20)
    assert.equal(verticalItem('s00038')?.classList.contains('is-archived'), true)
    assert.equal(verticalItem('s00038').querySelector('[data-dsh-sc-vtab-open]')?.disabled, true)
    assert.equal(verticalItem('s00038').querySelector('.dsh-sc-vtab-title')?.textContent, 'Archived tab title',
      'the title falls back to the summary once its row leaves allRows')
    assert.equal(core.TAB_DIAGNOSTICS.tabRowMapAllocations, 1)
    assert.equal(core.TAB_DIAGNOSTICS.tabRowMapEntries, 99, 'the archived row is removed, not replaced by an N-entry map')
    assert.equal(core.TAB_DIAGNOSTICS.tabRowProjections, 0, 'the fallback consumes summaries instead of projecting a row')

    // Unarchiving restores the row and projects only that tab again.
    fx.resetMeasure()
    await fx.updateWorkspaces({ archivedSessionIds: [] })
    await flush(20)
    assert.equal(verticalItem('s00038').classList.contains('is-archived'), false)
    assert.equal(verticalItem('s00038').querySelector('[data-dsh-sc-vtab-open]')?.disabled, false)
    assert.equal(core.TAB_DIAGNOSTICS.tabRowMapEntries, 100)
    assert.equal(core.TAB_DIAGNOSTICS.tabRowProjections, 1)

    // Closing a non-current tab leaves only an existence probe in the map.
    fx.resetMeasure()
    await fx.click('[data-dsh-sc-vtab-close="s00045"]')
    await flush(20)
    assert.equal(verticalItem('s00045'), null)
    assert.ok(fx.stores.tabsUi.getSnapshot().closed.some(entry => entry.id === 's00045'))

    // Content changes for a closed-only session must not invalidate the tabs.
    fx.resetMeasure()
    await fx.updateSummary('s00045', { displayTitle: 'Closed session renamed' })
    await flush(20)
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 0)
    assert.equal(core.TAB_DIAGNOSTICS.tabRowMapAllocations, 0)
    assert.equal(core.TAB_DIAGNOSTICS.tabRowMapEntries, 0)

    // The vertical menu still discovers the closed entry and can restore it.
    await fx.contextMenu('[data-dsh-sc-vtab-open="s00033"]')
    const restore = document.querySelector('[data-dsh-sc-tab-menu] [data-tab-action="restore"]')
    assert.ok(restore, 'closed-only existence projection keeps the restore menu entry available')
    await fx.click('[data-dsh-sc-tab-menu] [data-tab-action="restore"]')
    await flush(20)
    assert.ok(verticalItem('s00045'), 'restoring the closed tab puts its full row projection back')
  } finally {
    await fx.dispose()
  }
})

test('tab row projection compares every consumed field and stores only the primary state', () => {
  const row = {
    id: 'session-1',
    title: 'Projected title',
    updatedAt: 1234,
    state: { primary: 'running', running: true, tone: 'running', labelKey: 'state.running', childIds: ['child'] },
    archived: false,
    workspaceName: 'Workspace',
    pinnedSession: false,
    blank: false,
    workspaceId: 'workspace-id',
    folderName: 'Ignored folder',
    branch: 'ignored-branch',
  }
  const projection = core.projectTabRow(row)
  assert.deepEqual(projection, {
    title: 'Projected title',
    updatedAt: 1234,
    state: { primary: 'running' },
    archived: false,
    workspaceName: 'Workspace',
    pinnedSession: false,
    blank: false,
  })
  assert.equal(core.sameTabRowProjection(projection, { ...row, folderName: 'Other folder' }), true,
    'fields no tab consumer reads do not invalidate a projection')
  const changes = {
    title: 'Other title',
    updatedAt: 1235,
    archived: true,
    workspaceName: 'Other workspace',
    pinnedSession: true,
    blank: true,
  }
  for (const [field, value] of Object.entries(changes)) {
    assert.equal(core.sameTabRowProjection(projection, { ...row, [field]: value }), false,
      `changing ${field} must invalidate the tab projection`)
  }
  assert.equal(core.sameTabRowProjection(projection, {
    ...row,
    state: { ...row.state, primary: 'pending', pending: { kind: 'plan' }, running: false },
  }), false, 'changing the primary state must invalidate the tab projection')
  assert.equal(core.sameTabRowProjection(projection, {
    ...row,
    state: { ...row.state, labelKey: 'state.different', tone: 'else' },
  }), true, 'raw state fields tabs never read do not invalidate the projection')
  assert.deepEqual(core.projectTabRow({ ...row, state: { primary: 'idle', running: false } }).state, { primary: 'idle' })
})
