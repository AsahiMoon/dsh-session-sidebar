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
const resizeObservers = []
class FakeResizeObserver {
  constructor(callback) {
    this.callback = callback
    this.targets = new Set()
    resizeObservers.push(this)
  }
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
  MutationObserver: globalThis.MutationObserver,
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
  Menu: ({ open, anchor, items, onSelect, selectedId, search }) => React.createElement('div', {
    className: 'test-menu', 'data-selected-id': selectedId || undefined,
  }, anchor, open ? React.createElement('div', { role: 'menu' },
    items.map(item => item.type === 'separator' ? null : React.createElement('button', {
      key: item.id, type: 'button', 'data-menu-item': item.id, disabled: Boolean(item.disabled),
      onClick: () => onSelect?.(item.id),
    }, item.label)),
  ) : null),
  Modal: ({ open, title, description, children, footer }) => open
    ? React.createElement('div', { 'data-modal': title },
      React.createElement('h2', null, title), description, children, footer)
    : null,
  Toast: ({ text, tone }) => React.createElement('div', { 'data-toast': text, 'data-tone': tone || 'info' }, text),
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
const MIN = 60_000

function externalStore(initial) {
  let state = initial
  const listeners = new Set()
  return {
    getSnapshot: () => state,
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
    set: next => {
      state = typeof next === 'function' ? next(state) : next
      for (const listener of [...listeners]) listener()
    },
  }
}

async function flush(ms = 0) {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })
}

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

function stubRect(element, rect) {
  assert.ok(element, 'expected an element to measure')
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
      width: rect.width, height: rect.height, x: rect.left, y: rect.top,
    }),
  })
}

function dispatchResize() {
  clientWindow.listeners.get('resize')?.forEach(fn => fn())
}

function keyEvent(target, key, options = {}) {
  assert.ok(target, 'expected a keyboard target')
  const event = new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
  target.dispatchEvent(event)
  return event
}

async function keyOn(target, key, options = {}) {
  let event
  await act(async () => { event = keyEvent(target, key, options) })
  await flush(20)
  return event
}

function setupDom() {
  document.body.innerHTML = ''
  Object.defineProperty(document.documentElement, 'clientWidth', { value: 1200, configurable: true })
  Object.defineProperty(document.documentElement, 'clientHeight', { value: 800, configurable: true })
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
  stubRect(header, { left: 240, top: 32, right: 1000, bottom: 72, width: 760, height: 40 })
  stubRect(scroller, { left: 240, top: 72, right: 1000, bottom: 780, width: 760, height: 708 })
  stubRect(overlay, { left: 0, top: 0, right: 1200, bottom: 800, width: 1200, height: 800 })
  return container
}

function session(id, title, updatedAt, extra = {}) {
  return {
    id, displayTitle: title, updatedAt, blank: false, running: false,
    retainedBy: {}, ...extra,
  }
}

function makeHarness(options = {}) {
  dom.window.localStorage.clear()
  const sessions = (options.sessions || [
    session('a', 'Alpha', NOW - 40 * MIN),
    session('b', 'Beta', NOW - 30 * MIN),
    session('c', 'Gamma', NOW - 20 * MIN),
    session('d', 'Delta', NOW - 10 * MIN),
  ]).map(item => ({ ...item, retainedBy: { ...(item.retainedBy || {}) } }))
  const ids = sessions.map(item => item.id)
  let byId = Object.fromEntries(sessions.map(item => [item.id, { ...item }]))
  let currentId = options.current !== undefined ? options.current : ids[0]
  if (currentId && byId[currentId]) byId[currentId] = { ...byId[currentId], retainedBy: { ...(byId[currentId].retainedBy || {}), mainView: 1 } }
  const listStore = externalStore({ phase: 'ready', ids, byId, projectionsBySession: {} })
  const statuses = new Map(ids.map(id => [id, { running: false, completionUnread: false }]))
  const statusStore = externalStore(statuses)
  let pinned = [...(options.pinned || [])]
  let workspaces = {
    items: [{ workspaceId: 'w1', title: 'One', path: 'C:/work/one', sessionIds: ids.slice() }],
    archivedSessionIds: [...(options.archived || [])],
    pinnedSessionIds: pinned.slice(),
  }
  const workspaceStore = externalStore(workspaces)
  const calls = { open: [], pin: [], unpin: [], archive: [], stop: [], rename: [] }
  function publishList() {
    listStore.set({ ...listStore.getSnapshot(), byId, ids })
  }
  function hostNavigate(id) {
    if (!byId[id]) return false
    if (id === currentId) return true
    const next = { ...byId }
    if (currentId && next[currentId]) next[currentId] = { ...next[currentId], retainedBy: { ...(next[currentId].retainedBy || {}), mainView: 0 } }
    next[id] = { ...next[id], retainedBy: { ...(next[id].retainedBy || {}), mainView: 1 } }
    byId = next
    currentId = id
    publishList()
    return true
  }
  function setPinned(next) {
    pinned = [...next]
    workspaces = { ...workspaces, pinnedSessionIds: pinned.slice() }
    workspaceStore.set(workspaces)
  }
  const services = {
    uiWorkspace: {
      openSession: id => {
        calls.open.push(id)
        return options.deferHost ? true : hostNavigate(id)
      },
      pinSession: async id => {
        calls.pin.push(id)
        if (options.pinResponse) await options.pinResponse
        if (!pinned.includes(id)) setPinned([...pinned, id])
        return true
      },
      unpinSession: async id => {
        calls.unpin.push(id)
        if (pinned.includes(id)) setPinned(pinned.filter(item => item !== id))
        return true
      },
      archiveSession: async id => { calls.archive.push(id); return true },
      unarchiveSession: async id => { return true },
      cancelSession: id => { calls.stop.push(id) },
      stopSession: id => { calls.stop.push(id) },
      pickDirectory: async () => null,
      openWorkspace: async () => {},
      startSession: id => { calls.stop.push(`start:${id}`) },
    },
    workspaces: { list: workspaceStore },
    sessions: {
      list: listStore,
      subagentAddress: id => (byId[id]?.origin === 'subagent' ? { parentSessionId: 'parent', childSessionId: id } : undefined),
      using: async (id, _options, callback) => callback({
        binding: {
          session: {
            rename: async title => {
              calls.rename.push([id, title])
              byId = { ...byId, [id]: { ...byId[id], displayTitle: title } }
              publishList()
              return { ok: true }
            },
          },
        },
      }),
    },
    contextMenus: { open: noop, register: () => () => {} },
  }
  const rawConfig = {
    tabsLayout: 'left', animations: false, previewSessionLimit: '1',
    timeGroupsMode: 'off', replyPreviewMode: 'none', ...(options.config || {}),
  }
  let snapshot = {
    status: 'ready', value: core.normalizeConfig(rawConfig), writable: true, revision: 1, base: {}, user: rawConfig,
  }
  const form = {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    set: async () => true,
    unset: async () => true,
  }
  const initTabs = options.tabs !== undefined
    ? (Array.isArray(options.tabs) ? { ids: options.tabs.slice() } : options.tabs)
    : { ids: ids.slice() }
  const initMru = options.mru || []
  const stores = {
    view: core.createStore(core.STORAGE.view, {
      viewMode: 'grouped', sortBy: 'updated', filter: 'all', workspaceId: null,
      sidebarMode: 'enhanced', allViewMode: 'grouped', workspaceSortBy: {}, collapsed: {},
      pinnedOrder: options.view?.pinnedOrder || [], pinScopes: options.view?.pinScopes || {},
      pinnedWorkspaces: [], pinnedMixedOrder: [], pinnedAreaCollapsed: false,
      workspacesCollapsed: false, functionsCollapsed: false, pluginsCollapsed: false,
      ...(options.view || {}),
    }),
    folders: core.createStore(core.STORAGE.folders, { folders: [] }),
    selection: core.createStore(null, { active: false, ids: [] }),
    dock: core.createStore(core.STORAGE.dock, { collapsed: false }),
    firstSeen: core.createStore(core.STORAGE.firstSeen, { seen: {} }),
    visited: core.createStore(core.STORAGE.visited, { seen: {} }),
    unread: core.createStore(core.STORAGE.unread, { ids: [] }),
    workspaceIcons: core.createStore(core.STORAGE.workspaceIcons, { byWorkspace: {}, recent: [] }),
    colors: core.createStore(core.STORAGE.colors, core.normalizeColorState(null)),
    annotations: core.createStore(core.STORAGE.annotations, { items: {} }, { deserialize: core.sanitizeAnnotations }),
    tabs: core.createStore(core.STORAGE.tabs, { ids: [] }, { deserialize: core.sanitizeTabsState }),
    tabsUi: core.createStore(core.STORAGE.tabsUi, { collapsed: false, closed: [] }),
    tabsLayout: core.createStore(core.STORAGE.tabsLayout, { pinned: true, x: null, y: null }, { deserialize: core.sanitizeTabsLayoutState }),
    mru: core.createStore(core.STORAGE.mru, { buckets: { default: { order: initMru } } }, { deserialize: core.sanitizeMruState }),
    keybindings: core.createStore(core.STORAGE.keybindings, core.defaultKeybindingState('web')),
    confirm: core.createStore(null, { request: null }),
    dialog: core.createStore(null, { folder: false, archived: false, settings: false, iconWorkspaceId: null, colorTarget: null, annotations: null }),
    toast: core.createStore(null, { message: null, tone: 'info', seq: 0 }),
    runtime: core.createStore(null, { fallbackNative: false }),
  }
  stores.tabs.set(initTabs)
  stores.tabsUi.set({ collapsed: false, closed: [] })
  let wide = options.wide !== false
  const useSessions = selector => selector(React.useSyncExternalStore(listStore.subscribe, listStore.getSnapshot))
  const useSessionStatus = selector => selector(React.useSyncExternalStore(statusStore.subscribe, statusStore.getSnapshot))
  const useWorkspaces = selector => selector(React.useSyncExternalStore(workspaceStore.subscribe, workspaceStore.getSnapshot))
  const props = () => ({
    config: snapshot.value, form, locale: options.locale || null, services, stores,
    stopController: { request: noop, confirm: async () => {}, cancel: noop },
    wide, useSessions, useSessionStatus, useWorkspaces,
    useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
  })
  let root = null
  let container = null
  const harness = {
    calls, stores, services, listStore, statusStore, workspaceStore, form,
    get element() { return React.createElement(core.EnabledRuntime, props()) },
    get byId() { return byId },
    get currentId() { return currentId },
    async mount() {
      container = setupDom()
      if (options.missingMount) document.querySelector('[data-slot="sidebar.workspaces"]').remove()
      root = createRoot(container)
      await act(async () => { root.render(harness.element) })
      await flush(20)
      await flush(20)
      return harness
    },
    async render() {
      await act(async () => { root.render(harness.element) })
      await flush(20)
    },
    async setWide(value) { wide = value; await harness.render() },
    async updateConfig(patch) {
      const nextRaw = { ...rawConfig, ...patch }
      Object.assign(rawConfig, patch)
      snapshot = {
        ...snapshot, value: core.normalizeConfig(nextRaw), revision: snapshot.revision + 1, user: nextRaw,
      }
      await harness.render()
    },
    async click(target) {
      assert.ok(target, 'expected a clickable element')
      await act(async () => {
        target.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
        await Promise.resolve()
      })
      await flush(20)
    },
    async contextMenu(target, { x = 0, y = 0 } = {}) {
      assert.ok(target, 'expected a context menu target')
      await act(async () => {
        target.dispatchEvent(new dom.window.MouseEvent('contextmenu', {
          bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2,
        }))
      })
      await flush(0)
    },
    async key(target, key, options = {}) {
      return keyOn(target, key, options)
    },
    async change(input, value) {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set
      await act(async () => {
        setter.call(input, value)
        input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
      })
      await flush(0)
    },
    async dispose() {
      if (root) await act(async () => { root.unmount() })
      root = null
    },
  }
  return harness
}

function vtab(id, kind = 'ordinary') {
  return document.querySelector(`.dsh-sc-vtab[data-vtab-kind="${kind}"][data-dsh-sc-vtab="${CSS.escape(id)}"]`)
}

function vtabMain(id) {
  return document.querySelector(`[data-dsh-sc-vtab-open="${CSS.escape(id)}"]`)
}

function vtabIds(kind = 'ordinary') {
  const group = kind === 'pin' ? '.dsh-sc-vtabs-pins' : '.dsh-sc-vtabs-ordinary'
  return Array.from(document.querySelectorAll(`${group} .dsh-sc-vtab`)).map(node => node.getAttribute('data-dsh-sc-vtab'))
}

function menuItems() {
  return Array.from(document.querySelectorAll('[data-dsh-sc-tab-menu] [role="menuitem"]'))
}

function tabMenu() {
  return document.querySelector('[data-dsh-sc-tab-menu]')
}

function tabBar() {
  return document.querySelector('[data-dsh-sc-tabs]')
}

function dragEvent(type, { clientY = 0 } = {}) {
  const event = new dom.window.Event(type, { bubbles: true, cancelable: true })
  const dataTransfer = {
    effectAllowed: '', dropEffect: '',
    setData: () => {},
    getData: () => '',
  }
  Object.defineProperties(event, {
    clientY: { value: clientY },
    dataTransfer: { value: dataTransfer },
  })
  return event
}

test('batch close follows the rendered updated-order and preserves pins, parked tabs, and stored order', async () => {
  // Raw order deliberately differs from the updated projection and contains a
  // pinned tab plus a hidden subagent parked behind the visible shortcuts.
  const fx = makeHarness({
    sessions: [
      session('a', 'Alpha', NOW - 4 * MIN),
      session('p', 'Pinned', NOW - 7 * MIN),
      session('b', 'Beta', NOW - 2 * MIN),
      session('h', 'Hidden worker', NOW - 10 * MIN, { origin: 'subagent' }),
      session('c', 'Gamma', NOW - 6 * MIN),
      session('d', 'Delta', NOW - 5 * MIN),
      session('e', 'Epsilon', NOW - 1 * MIN),
      session('f', 'Zeta', NOW - 3 * MIN),
    ],
    tabs: { ids: ['a', 'p', 'b', 'h', 'c', 'd', 'e', 'f'] },
    pinned: ['p'],
    mru: ['d', 'b', 'a', 'c', 'e', 'f', 'p'],
    current: 'd',
    config: { tabsLayout: 'left', tabsSort: 'updated', tabsPresentation: 'merged' },
  })
  await fx.mount()
  try {
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(core.STORAGE.tabs)), { ids: ['a', 'p', 'b', 'h', 'c', 'd', 'e', 'f'] })
    assert.deepEqual(vtabIds('pin'), ['p'])
    assert.deepEqual(vtabIds('ordinary'), ['e', 'b', 'f', 'a', 'd', 'c'], 'ordinary rows follow updatedAt, not raw storage')
    assert.equal(vtab('p', 'pin')?.querySelector('[data-dsh-sc-vtab-close]'), null, 'pinned rows have no close control')

    await fx.contextMenu(vtab('b'))
    assert.ok(tabMenu(), 'menu opens for the ordinary pivot')
    const actions = menuItems().map(item => item.getAttribute('data-tab-action'))
    assert.ok(actions.includes('closeAfter'))
    assert.ok(actions.includes('closeOthers'))
    assert.equal(document.querySelector('[data-tab-action="closeAfter"]')?.textContent, '关闭下方标签')

    await fx.click(document.querySelector('[data-tab-action="closeAfter"]'))
    assert.equal(tabMenu(), null)
    assert.deepEqual(fx.stores.tabs.getSnapshot(), {
      ids: ['p', 'b', 'e'], parked: ['h'],
    }, 'only ordinary rows below b in rendered order close; raw order and parked stay intact')
    assert.deepEqual(fx.calls.open, ['b'], 'closing the current d jumps to the next valid MRU tab b')
    assert.deepEqual(fx.calls.archive, [])
    assert.deepEqual(fx.calls.stop, [])
    assert.ok(fx.stores.tabs.getSnapshot().ids.includes('p'), 'the globally pinned session stays open')
    assert.ok(fx.stores.tabs.getSnapshot().ids.includes('b'), 'the pivot stays open')
    assert.deepEqual(vtabIds('ordinary'), ['e', 'b'])

    // Closed entries are stacked so LIFO restoration reconstructs the original
    // stored order, including positions before/after pinned and parked ids.
    const closed = fx.stores.tabsUi.getSnapshot().closed
    assert.deepEqual(closed.map(entry => [entry.id, entry.index]), [['f', 6], ['d', 4], ['c', 3], ['a', 0]])
    // Use the reopen shortcut through the public runtime four times.
    for (let index = 0; index < 4; index++) {
      await act(async () => {
        const event = new dom.window.KeyboardEvent('keydown', {
          key: 'T', code: 'KeyT', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true,
        })
        clientWindow.listeners.get('keydown')?.forEach(fn => fn(event))
      })
      await flush(20)
    }
    assert.deepEqual(fx.stores.tabs.getSnapshot(), {
      ids: ['a', 'p', 'b', 'c', 'd', 'e', 'f'], parked: ['h'],
    }, 'restoring every closed tab returns the original visible order and keeps parked hidden')
    assert.deepEqual(fx.stores.tabsUi.getSnapshot().closed, [])
    assert.deepEqual(fx.calls.archive, [])
    assert.deepEqual(fx.calls.stop, [])
  } finally {
    await fx.dispose()
  }
})

test('closeOthers on an mru projection and separate pinned copies targets only non-pinned ordinary rows', async () => {
  const fx = makeHarness({
    sessions: [
      session('a', 'Alpha', NOW - 1 * MIN),
      session('b', 'Beta', NOW - 2 * MIN),
      session('c', 'Gamma', NOW - 3 * MIN),
      session('p', 'Pinned', NOW - 4 * MIN),
      session('d', 'Delta', NOW - 5 * MIN),
    ],
    tabs: { ids: ['a', 'p', 'b', 'c', 'd'] },
    pinned: ['p'],
    mru: ['a', 'd', 'c', 'p', 'b'],
    current: 'b',
    config: { tabsLayout: 'left', tabsSort: 'mru', tabsPresentation: 'separate' },
  })
  await fx.mount()
  try {
    const displayed = vtabIds('ordinary')
    assert.ok(displayed.includes('p'), 'separate presentation shows the pinned duplicate in the ordinary area too')
    await fx.contextMenu(vtab('b'))
    assert.ok(document.querySelector('[data-tab-action="closeOthers"]'), 'closeOthers is offered when non-pinned targets exist')
    await fx.click(document.querySelector('[data-tab-action="closeOthers"]'))
    const expectedRemoved = displayed.filter(id => id !== 'b' && id !== 'p')
    assert.ok(expectedRemoved.length > 0)
    assert.deepEqual(fx.stores.tabs.getSnapshot(), { ids: ['p', 'b'] }, 'pinned copies and current-session jump are not misclosed')
    assert.deepEqual(fx.calls.open, [], 'closing other tabs leaves the original current session alone')
    assert.deepEqual(vtabIds('pin'), ['p'])
    assert.deepEqual(vtabIds('ordinary'), ['b', 'p'])
  } finally {
    await fx.dispose()
  }
})

test('pure close candidate and drop helpers use rendered order while keeping the legacy default', () => {
  const raw = ['a', 'p', 'b', 'c', 'd']
  const targets = core.tabCloseCandidates(raw, 'b', ['d', 'b', 'p', 'c', 'a'], ['p'])
  assert.deepEqual(targets.after, ['c', 'a'])
  assert.deepEqual(targets.others, ['d', 'c', 'a'])
  assert.deepEqual(core.planCloseTabs(raw, 'b', 'after', {
    orderIds: ['d', 'b', 'p', 'c', 'a'], pinnedIds: ['p'],
  }), { ids: ['p', 'b', 'd'], removed: ['c', 'a'] })
  assert.deepEqual(core.planCloseTabs(raw, 'b', 'others', {
    orderIds: ['d', 'b', 'p', 'c', 'a'], pinnedIds: ['p'],
  }), { ids: ['p', 'b'], removed: ['d', 'c', 'a'] })
  assert.deepEqual(core.planCloseTabs(raw, 'b', 'others'), {
    ids: ['b'], removed: ['a', 'p', 'c', 'd'],
  }, 'legacy callers without projection options keep their previous semantics')
  assert.deepEqual(core.planTabDrop({
    sourceId: 'a', sourceKind: 'ordinary', targetId: 'c', targetKind: 'ordinary', sort: 'updated',
  }), [], 'ordinary drag is invalid under automatic sort')
  assert.deepEqual(core.planTabDrop({
    sourceId: 'a', sourceKind: 'ordinary', targetId: 'p', targetKind: 'pin', sort: 'mru',
  }), [{ type: 'pin', sessionId: 'a', targetId: 'p', after: false }])
  assert.deepEqual(core.planTabDrop({
    sourceId: 'p', sourceKind: 'pin', targetId: 'c', targetKind: 'ordinary', sort: 'updated', openIds: raw,
  }), [{ type: 'unpin', sessionId: 'p' }], 'unpin still works without rewriting manual order')
  assert.deepEqual(core.planTabDrop({
    sourceId: 'p', sourceKind: 'pin', targetId: 'c', targetKind: 'ordinary', sort: 'updated',
    presentation: 'separate', openIds: raw,
  }), [{ type: 'unpin', sessionId: 'p' }, {
    type: 'ensure-open', sessionId: 'p', targetId: null, after: false,
  }])
  assert.deepEqual(core.planTabDrop({
    sourceId: 'a', sourceKind: 'ordinary', targetId: 'c', targetKind: 'ordinary', sort: 'open',
  }), [{ type: 'reorder', sourceId: 'a', targetId: 'c', after: false }])
})

test('top-layout batch close skips globally pinned tabs and parked hidden rows', async () => {
  const fx = makeHarness({
    sessions: [
      session('a', 'Alpha', NOW - 1 * MIN),
      session('b', 'Beta', NOW - 2 * MIN),
      session('p', 'Pinned', NOW - 3 * MIN),
      session('h', 'Hidden worker', NOW - 4 * MIN, { origin: 'subagent' }),
      session('c', 'Gamma', NOW - 5 * MIN),
      session('d', 'Delta', NOW - 6 * MIN),
    ],
    tabs: { ids: ['a', 'b', 'p', 'h', 'c', 'd'] },
    pinned: ['p'],
    current: 'a',
    config: { tabsLayout: 'top', tabsSort: 'updated' },
  })
  await fx.mount()
  try {
    assert.ok(tabMenu() === null)
    assert.equal(document.querySelector('.dsh-sc-vtabs'), null)
    assert.deepEqual(Array.from(document.querySelectorAll('.dsh-sc-strip-tab')).map(node => node.getAttribute('data-dsh-sc-tab')), ['a', 'b', 'p', 'c', 'd'])
    assert.deepEqual(fx.stores.tabs.getSnapshot(), { ids: ['a', 'b', 'p', 'h', 'c', 'd'] }, 'parked h is still stored behind visible rows')

    // A pinned tab may anchor batch actions, but is never itself a target.
    await fx.contextMenu(document.querySelector('.dsh-sc-strip-tab[data-dsh-sc-tab="p"]'), { x: 160, y: 110 })
    assert.ok(document.querySelector('[data-tab-action="closeOthers"]'))
    assert.ok(document.querySelector('[data-tab-action="closeAfter"]'), 'pinned p can anchor closing the ordinary c/d to its right')
    await fx.key(document.activeElement, 'Escape')
    assert.equal(tabMenu(), null)

    await fx.contextMenu(document.querySelector('.dsh-sc-strip-tab[data-dsh-sc-tab="b"]'), { x: 160, y: 110 })
    assert.ok(document.querySelector('[data-tab-action="closeAfter"]'))
    assert.equal(document.querySelector('[data-tab-action="closeAfter"]').textContent, '关闭右侧标签')
    await fx.click(document.querySelector('[data-tab-action="closeAfter"]'))
    assert.deepEqual(fx.stores.tabs.getSnapshot(), { ids: ['a', 'b', 'p'], parked: ['h'] }, 'right-side close skips pinned p and parked h')
    assert.deepEqual(fx.calls.open, [], 'current a stays put')
    assert.deepEqual(fx.calls.archive, [])
    assert.deepEqual(fx.calls.stop, [])

    await fx.contextMenu(document.querySelector('.dsh-sc-strip-tab[data-dsh-sc-tab="a"]'), { x: 160, y: 110 })
    await fx.click(document.querySelector('[data-tab-action="closeOthers"]'))
    assert.deepEqual(fx.stores.tabs.getSnapshot(), { ids: ['a', 'p'], parked: ['h'] }, 'closeOthers closes b but never pinned p')
    assert.equal(document.querySelector('.dsh-sc-strip-tab[data-dsh-sc-tab="p"]')?.querySelector('[data-dsh-sc-tab-close="p"]') !== null, true, 'pinned p is still rendered and explicitly closable on its own')
  } finally {
    await fx.dispose()
  }
})

test('automatic sorts reject ordinary drag insertion while preserving pin, unpin, pinned reorder, and manual drag', async () => {
  const fx = makeHarness({
    sessions: [
      session('a', 'Alpha', NOW - 1 * MIN),
      session('b', 'Beta', NOW - 2 * MIN),
      session('c', 'Gamma', NOW - 3 * MIN),
      session('p', 'Pinned P', NOW - 4 * MIN),
      session('q', 'Pinned Q', NOW - 5 * MIN),
    ],
    tabs: { ids: ['c', 'a', 'p', 'b', 'q'] },
    pinned: ['p', 'q'],
    current: 'c',
    config: { tabsLayout: 'left', tabsSort: 'updated', tabsPresentation: 'merged' },
  })
  await fx.mount()
  const stubRow = (id, top, height = 32) => {
    const element = document.querySelector(`.dsh-sc-vtab[data-dsh-sc-vtab="${id}"]`)
    assert.ok(element, `row ${id} exists`)
    stubRect(element, { left: 0, right: 240, width: 240, top, bottom: top + height, height })
  }
  const start = async id => {
    const element = document.querySelector(`.dsh-sc-vtab[data-dsh-sc-vtab="${id}"]`)
    await act(async () => { element.dispatchEvent(dragEvent('dragstart')) })
    await flush(0)
    return element
  }
  const over = async (id, clientY) => {
    const element = document.querySelector(`.dsh-sc-vtab[data-dsh-sc-vtab="${id}"]`)
    const event = dragEvent('dragover', { clientY })
    await act(async () => { element.dispatchEvent(event) })
    await flush(0)
    return { element, event }
  }
  const drop = async (id, clientY) => {
    const element = document.querySelector(`.dsh-sc-vtab[data-dsh-sc-vtab="${id}"]`)
    const event = dragEvent('drop', { clientY })
    await act(async () => { element.dispatchEvent(event) })
    await flush(20)
    return event
  }
  try {
    assert.deepEqual(vtabIds('pin'), ['p', 'q'])
    assert.deepEqual(vtabIds('ordinary'), ['a', 'b', 'c'], 'updated projection drives row order')
    const rawBefore = ['c', 'a', 'p', 'b', 'q']

    // Ordinary -> ordinary is an invalid drop under automatic sorting: no
    // preventDefault, no insertion indicator, no stored reorder, drag clears.
    stubRow('b', 100)
    await start('a')
    assert.ok(vtab('a').classList.contains('is-dragging'))
    const blockedOver = await over('b', 130)
    assert.equal(blockedOver.event.defaultPrevented, false)
    assert.equal(blockedOver.element.classList.contains('is-drop-after'), false)
    assert.equal(blockedOver.element.classList.contains('is-drop-before'), false)
    const blockedDrop = await drop('b', 130)
    assert.equal(blockedDrop.defaultPrevented, false)
    assert.deepEqual(fx.stores.tabs.getSnapshot().ids, rawBefore, 'ordinary drag never rewrites the manual open order')
    assert.equal(document.querySelectorAll('.dsh-sc-vtab.is-dragging').length, 0)

    // Pinned rows still reorder, and the pinned projection follows view state.
    stubRow('p', 20)
    stubRow('q', 54)
    await start('p')
    const pinOver = await over('q', 78)
    assert.equal(pinOver.event.defaultPrevented, true)
    assert.equal(pinOver.element.classList.contains('is-drop-after'), true, 'pinned insertion indicator remains active')
    await drop('q', 78)
    assert.deepEqual(vtabIds('pin'), ['q', 'p'], 'pinned drag actually updates the rendered order')
    assert.deepEqual(fx.stores.view.getSnapshot().pinnedOrder.slice(0, 2), ['q', 'p'])
    assert.deepEqual(fx.stores.tabs.getSnapshot().ids, rawBefore)
    assert.deepEqual(fx.calls.pin, [])
    assert.deepEqual(fx.calls.unpin, [])

    // Ordinary -> pin still pins under automatic sort.
    stubRow('p', 20)
    await start('a')
    const toPinOver = await over('p', 48)
    assert.equal(toPinOver.event.defaultPrevented, true)
    assert.equal(toPinOver.element.classList.contains('is-drop-after'), true)
    await drop('p', 48)
    assert.deepEqual(fx.calls.pin, ['a'])
    assert.deepEqual(vtabIds('pin'), ['a', 'q', 'p'])
    assert.deepEqual(fx.stores.tabs.getSnapshot().ids, rawBefore, 'pinning never rewrites ordinary storage order')

    // Pin -> ordinary still unpins under automatic sort, without repositioning.
    stubRow('b', 120)
    await start('q')
    const toOrdinaryOver = await over('b', 138)
    assert.equal(toOrdinaryOver.event.defaultPrevented, true)
    await drop('b', 138)
    assert.deepEqual(fx.calls.unpin, ['q'])
    assert.deepEqual(fx.calls.pin, ['a'])
    assert.deepEqual(fx.stores.tabs.getSnapshot().ids, rawBefore, 'unpin keeps the original stored opening order')
    assert.deepEqual(vtabIds('pin'), ['a', 'p'])
    assert.deepEqual(vtabIds('ordinary'), ['b', 'c', 'q'], 'unpinned q joins according to the automatic sort')

    // Switching back to manual order restores real ordinary drag reordering.
    await fx.updateConfig({ tabsSort: 'open' })
    assert.deepEqual(vtabIds('ordinary'), ['c', 'b', 'q'], 'manual mode uses stored open order with pins filtered out')
    stubRow('b', 100)
    await start('c')
    const manualOver = await over('b', 130)
    assert.equal(manualOver.event.defaultPrevented, true)
    assert.equal(manualOver.element.classList.contains('is-drop-after'), true, 'manual insertion hint is back')
    await drop('b', 130)
    assert.deepEqual(fx.stores.tabs.getSnapshot().ids, ['a', 'p', 'b', 'c', 'q'])
    assert.deepEqual(vtabIds('ordinary'), ['b', 'c', 'q'])
  } finally {
    await fx.dispose()
  }
})

test('visible N includes N-1 gaps through shared CSS variables and keeps pinned caps and scrolling', async () => {
  const css = source.slice(source.indexOf('.dsh-sc-vtabs {'), source.indexOf('.dsh-sc-tab-menu {', source.indexOf('.dsh-sc-vtabs {')))
  assert.match(css, /\.dsh-sc-vtabs \{[^}]*--dsh-sc-vtab-height: 32px;[^}]*--dsh-sc-vtab-gap: 2px;/)
  assert.match(css, /\.dsh-sc-vtabs-group \{[^}]*gap: var\(--dsh-sc-vtab-gap, 2px\);[^}]*overflow-x: hidden; overflow-y: auto;/)
  assert.match(css, /\.dsh-sc-vtab \{[^}]*height: var\(--dsh-sc-vtab-height, 32px\); min-height: var\(--dsh-sc-vtab-height, 32px\);/)
  const parse = model => {
    const match = /^calc\((\d+) \* var\(--dsh-sc-vtab-height, 32px\) \+ (\d+) \* var\(--dsh-sc-vtab-gap, 2px\)\)$/.exec(model.ordinaryMaxHeight)
    assert.ok(match, `unexpected ordinary height formula: ${model.ordinaryMaxHeight}`)
    const rows = Number(match[1])
    const gaps = Number(match[2])
    assert.equal(rows, model.visibleLimit)
    assert.equal(gaps, Math.max(0, rows - 1))
    return rows * 32 + gaps * 2
  }
  for (const [requested, expected] of [['1', 2], ['5', 5], ['100', 100], ['500', 100]]) {
    const model = core.buildVerticalTabModel({ openIds: ['a', 'b', 'c'], pinnedIds: ['p'], maxVisible: requested })
    assert.equal(model.visibleLimit, expected)
    assert.equal(parse(model), expected * 32 + (expected - 1) * 2)
    assert.equal(model.pinsMaxHeight, 'min(34vh, 196px)', 'pinned cap is unchanged')
  }
  assert.equal(parse(core.buildVerticalTabModel({ openIds: [], pinnedIds: [], maxVisible: 5 })), 168, 'five rows plus four gaps fit instead of clipping 8px')

  const sessions = Array.from({ length: 9 }, (_, index) => session(`s${index}`, `Session ${index}`, NOW - index * MIN))
  const fx = makeHarness({
    sessions, tabs: { ids: sessions.map(item => item.id) }, pinned: [], current: 's0',
    config: { tabsLayout: 'left', tabsSort: 'open', tabsMaxVisible: '5' },
  })
  await fx.mount()
  try {
    const ordinary = document.querySelector('[data-dsh-sc-vtabs-ordinary]')
    const pinGroup = document.querySelector('[data-dsh-sc-vtabs-pins]')
    assert.ok(ordinary)
    assert.equal(pinGroup, null, 'no pinned group is fabricated for zero pins')
    assert.equal(ordinary.style.maxHeight, 'calc(5 * var(--dsh-sc-vtab-height, 32px) + 4 * var(--dsh-sc-vtab-gap, 2px))')
    assert.equal(ordinary.querySelectorAll('.dsh-sc-vtab').length, 9, 'overflowing rows still render inside the scroll region')
    assert.match(css, /\.dsh-sc-vtabs-pins \{ padding-bottom: 1px; \}/)
    assert.match(css, /overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain;/)
  } finally {
    await fx.dispose()
  }
})

test('TabMenu roving keys skip disabled native buttons and leave Enter/Space to the browser', async () => {
  const container = setupDom()
  const actions = []
  const closes = []
  const labels = {
    'labels.one': 'One', 'labels.two': 'Two', 'labels.three': 'Three',
    'labels.a': 'Disabled A', 'labels.b': 'Disabled B',
  }
  const items = [
    { id: 'disabled-first', labelKey: 'labels.a', disabled: true },
    { type: 'separator', id: 'sep-one' },
    { id: 'one', labelKey: 'labels.one' },
    { id: 'disabled-middle', labelKey: 'labels.b', disabled: true },
    { id: 'two', labelKey: 'labels.two' },
    { id: 'three', labelKey: 'labels.three' },
    { type: 'separator', id: 'sep-two' },
    { id: 'disabled-last', labelKey: 'labels.a', disabled: true },
  ]
  const menu = { id: 'a', kind: 'ordinary', title: 'Alpha', x: 100, y: 100 }
  const root = createRoot(container)
  await act(async () => {
    root.render(React.createElement(core.TabMenu, {
      menu, items, t: key => labels[key] || key,
      onAction: id => actions.push(id), onClose: reason => closes.push(reason),
    }))
  })
  await flush(0)
  try {
    const action = id => document.querySelector(`[data-dsh-sc-tab-menu] [data-tab-action="${id}"]`)
    assert.equal(document.activeElement, action('one'), 'opens on the first enabled item, not the disabled first row')
    assert.equal(action('disabled-first').disabled, true)
    assert.equal(action('disabled-middle').disabled, true)
    assert.equal(action('disabled-last').disabled, true)
    assert.equal(action('one').tagName, 'BUTTON')
    assert.equal(action('one').type, 'button')
    assert.equal(action('one').getAttribute('role'), 'menuitem')
    assert.equal(tabMenu().getAttribute('aria-orientation'), 'vertical')

    await keyOn(document.activeElement, 'ArrowDown')
    assert.equal(document.activeElement, action('two'), 'ArrowDown skips the disabled middle item')
    await keyOn(document.activeElement, 'ArrowDown')
    assert.equal(document.activeElement, action('three'))
    await keyOn(document.activeElement, 'ArrowDown')
    assert.equal(document.activeElement, action('one'), 'ArrowDown wraps across enabled items only')
    await keyOn(document.activeElement, 'ArrowUp')
    assert.equal(document.activeElement, action('three'), 'ArrowUp wraps across enabled items only')
    await keyOn(document.activeElement, 'Home')
    assert.equal(document.activeElement, action('one'))
    await keyOn(document.activeElement, 'End')
    assert.equal(document.activeElement, action('three'))
    await keyOn(document.activeElement, 'Home')

    const enter = await keyOn(document.activeElement, 'Enter')
    assert.equal(enter.defaultPrevented, false, 'Enter is not intercepted: native button activation remains')
    const space = await keyOn(document.activeElement, ' ', { code: 'Space' })
    assert.equal(space.defaultPrevented, false, 'Space is not intercepted: native button activation remains')
    assert.deepEqual(actions, [])
    await act(async () => { action('one').click() })
    assert.deepEqual(actions, ['one'])
    assert.deepEqual(closes, ['action'])
  } finally {
    await act(async () => { root.unmount() })
  }
})

test('tab labels open anchored keyboard menus, focus the first item, return on Escape and leave on Tab', async () => {
  const fx = makeHarness({
    sessions: [
      session('a', 'Alpha', NOW - 1 * MIN),
      session('b', 'Beta', NOW - 2 * MIN),
      session('c', 'Gamma', NOW - 3 * MIN),
      session('d', 'Delta', NOW - 4 * MIN),
    ],
    tabs: ['a', 'b', 'c', 'd'], current: 'a',
    config: { tabsLayout: 'left', tabsSort: 'open' },
  })
  await fx.mount()
  try {
    const mainB = vtabMain('b')
    stubRect(mainB, { left: 120, top: 200, right: 220, bottom: 232, width: 100, height: 32 })
    mainB.focus()
    const shiftF10 = await fx.key(mainB, 'F10', { shiftKey: true })
    assert.equal(shiftF10.defaultPrevented, true)
    assert.ok(tabMenu(), 'Shift+F10 opens the vertical tab menu')
    assert.equal(tabMenu().style.left, '120px', 'menu anchors to the visible focused button, not the viewport corner')
    assert.equal(tabMenu().style.top, '232px')
    assert.notEqual(tabMenu().style.left, '8px')
    assert.equal(document.activeElement, menuItems()[0], 'first enabled menu item receives focus')
    assert.equal(document.activeElement.getAttribute('data-tab-action'), 'pin')
    await fx.key(document.activeElement, 'Escape')
    assert.equal(tabMenu(), null, 'Escape cancels the menu')
    assert.equal(document.activeElement, mainB, 'Escape returns focus to the triggering tab button')

    const mainC = vtabMain('c')
    stubRect(mainC, { left: 300, top: 400, right: 420, bottom: 432, width: 120, height: 32 })
    mainC.focus()
    const contextKey = await fx.key(mainC, 'ContextMenu')
    assert.equal(contextKey.defaultPrevented, true)
    assert.ok(tabMenu(), 'the ContextMenu key opens the same menu')
    assert.equal(tabMenu().style.left, '300px')
    assert.equal(tabMenu().style.top, '432px')
    assert.equal(document.activeElement, menuItems()[0])
    await fx.key(document.activeElement, 'Escape')
    assert.equal(document.activeElement, mainC)

    // Global tab shortcuts must not fire while a menu item owns the key.
    mainB.focus()
    await fx.key(mainB, 'F10', { shiftKey: true })
    assert.ok(tabMenu())
    await act(async () => {
      const previousEvent = keyEvent(document.activeElement, 'ArrowLeft', { altKey: true })
      clientWindow.listeners.get('keydown')?.forEach(fn => fn(previousEvent))
      const closeEvent = keyEvent(document.activeElement, 'w', { ctrlKey: true, code: 'KeyW' })
      clientWindow.listeners.get('keydown')?.forEach(fn => fn(closeEvent))
    })
    await flush(20)
    assert.deepEqual(fx.calls.open, [], 'Alt+ArrowLeft did not switch sessions while the menu was open')
    assert.deepEqual(fx.stores.tabs.getSnapshot().ids, ['a', 'b', 'c', 'd'], 'Ctrl+W did not close a tab while the menu was open')
    assert.ok(tabMenu(), 'conflicting global shortcuts are ignored by the menu keyboard layer')
    await fx.key(document.activeElement, 'Escape')
    assert.equal(document.activeElement, mainB)

    // Tab closes the menu and moves to the next real control after the trigger.
    await fx.key(mainB, 'F10', { shiftKey: true })
    assert.equal(document.activeElement, menuItems()[0])
    const tab = await fx.key(document.activeElement, 'Tab')
    assert.equal(tab.defaultPrevented, true)
    assert.equal(tabMenu(), null)
    const closeB = document.querySelector('[data-dsh-sc-vtab-close="b"]')
    assert.equal(document.activeElement, closeB, 'Tab leaves the portaled menu for the next focusable control after the tab button')

    // An outside pointer-down dismisses without pulling focus back.
    mainB.focus()
    await fx.key(mainB, 'F10', { shiftKey: true })
    const editor = document.createElement('textarea')
    document.querySelector('[data-conversation-content]').appendChild(editor)
    await act(async () => {
      editor.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true, cancelable: true }))
      editor.focus()
      editor.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await flush(20)
    assert.equal(tabMenu(), null)
    assert.equal(document.activeElement, editor, 'clicking elsewhere keeps the user-selected focus')
  } finally {
    await fx.dispose()
  }
})

test('menu rename input, action relocation, locate, and tab removal keep sensible focus', async () => {
  const fx = makeHarness({
    sessions: [
      session('a', 'Alpha', NOW - 1 * MIN),
      session('b', 'Beta', NOW - 2 * MIN),
      session('c', 'Gamma', NOW - 3 * MIN),
    ],
    tabs: ['a', 'b', 'c'], current: 'a',
    config: { tabsLayout: 'left', tabsSort: 'open' },
  })
  await fx.mount()
  try {
    const mainB = () => vtabMain('b')
    await fx.contextMenu(mainB(), { x: 300, y: 250 })
    assert.ok(tabMenu(), 'mouse right-click still opens the menu')
    assert.equal(tabMenu().style.left, '300px', 'mouse opens at the pointer position')
    assert.equal(tabMenu().style.top, '250px')
    assert.equal(document.activeElement?.getAttribute('data-tab-action'), 'pin')

    await fx.click(document.querySelector('[data-tab-action="rename"]'))
    let input = document.querySelector('[data-dsh-sc-tab-rename-input]')
    assert.ok(input, 'rename opens the inline input')
    assert.equal(document.activeElement, input)
    assert.equal(input.value, 'Beta')
    await act(async () => {
      const conflict = keyEvent(input, 'w', { ctrlKey: true, code: 'KeyW' })
      clientWindow.listeners.get('keydown')?.forEach(fn => fn(conflict))
    })
    await flush(0)
    assert.deepEqual(fx.stores.tabs.getSnapshot().ids, ['a', 'b', 'c'], 'typing shortcuts in rename never close the current tab')
    assert.equal(document.activeElement, input, 'rename input keeps focus while editing')
    await fx.change(input, 'Beta renamed')
    assert.equal(input.value, 'Beta renamed')
    await act(async () => {
      document.querySelector('.dsh-sc-tab-menu-rename').dispatchEvent(
        new dom.window.Event('submit', { bubbles: true, cancelable: true }),
      )
    })
    await flush(60)
    assert.deepEqual(fx.calls.rename, [['b', 'Beta renamed']])
    assert.equal(tabMenu(), null)
    assert.equal(document.activeElement, mainB(), 'saving rename returns focus to the renamed tab')
    assert.ok(mainB().getAttribute('aria-label').includes('Beta renamed'))

    await fx.contextMenu(mainB(), { x: 300, y: 250 })
    await fx.click(document.querySelector('[data-tab-action="rename"]'))
    input = document.querySelector('[data-dsh-sc-tab-rename-input]')
    assert.equal(document.activeElement, input)
    await fx.key(input, 'Escape')
    assert.equal(tabMenu(), null)
    assert.equal(document.activeElement, mainB(), 'Escape from the rename input cancels and returns focus to the tab')
    assert.deepEqual(fx.calls.rename, [['b', 'Beta renamed']], 'cancelled rename never commits')

    // Locating closes the menu and returns focus to the still-mounted trigger.
    const mainC = vtabMain('c')
    stubRect(mainC, { left: 180, top: 260, right: 300, bottom: 292, width: 120, height: 32 })
    mainC.focus()
    await fx.key(mainC, 'F10', { shiftKey: true })
    await fx.click(document.querySelector('[data-tab-action="locate"]'))
    await flush(40)
    assert.equal(tabMenu(), null)
    assert.equal(document.activeElement, vtabMain('c'), 'focus follows the action back to the tab, not the removed menu item')

    // Pinning relocates the row into the pinned group; focus finds the new button.
    mainB().focus()
    await fx.key(mainB(), 'F10', { shiftKey: true })
    await fx.click(document.querySelector('[data-tab-action="pin"]'))
    await flush(60)
    assert.deepEqual(fx.calls.pin, ['b'])
    assert.deepEqual(vtabIds('pin'), ['b'])
    assert.equal(document.activeElement, vtabMain('b'), 'focus follows a tab relocated to the pinned group')
    assert.ok(document.activeElement.closest('.dsh-sc-vtabs-pins'))

    // Closing through the menu removes the trigger DOM; focus lands on a remaining tab.
    const mainCAfter = vtabMain('c')
    mainCAfter.focus()
    await fx.key(mainCAfter, 'F10', { shiftKey: true })
    await fx.click(document.querySelector('[data-tab-action="close"]'))
    await flush(40)
    assert.equal(tabMenu(), null)
    assert.equal(vtab('c'), null)
    assert.deepEqual(fx.stores.tabs.getSnapshot().ids, ['a', 'b'])
    assert.equal(document.activeElement, vtabMain('a'), 'closing the trigger focuses the nearest remaining tab instead of body')
    assert.deepEqual(fx.calls.archive, [])
    assert.deepEqual(fx.calls.stop, [])
  } finally {
    await fx.dispose()
  }
})

test('a tab removed while its menu owns focus closes the stale menu and focuses a remaining tab', async () => {
  const fx = makeHarness({
    sessions: [
      session('a', 'Alpha', NOW - 1 * MIN),
      session('b', 'Beta', NOW - 2 * MIN),
      session('c', 'Gamma', NOW - 3 * MIN),
    ],
    tabs: ['a', 'b', 'c'], current: 'a',
    config: { tabsLayout: 'left', tabsSort: 'open' },
  })
  await fx.mount()
  try {
    const mainB = vtabMain('b')
    mainB.focus()
    await fx.key(mainB, 'F10', { shiftKey: true })
    assert.equal(document.activeElement, menuItems()[0])
    await act(async () => {
      fx.stores.tabs.set({ ids: ['a', 'c'] })
    })
    await flush(40)
    assert.equal(tabMenu(), null, 'the menu for a removed non-current tab is dismissed')
    assert.equal(vtab('b'), null)
    assert.equal(document.activeElement, vtabMain('c'), 'focus transfers to the next remaining tab')
  } finally {
    await fx.dispose()
  }
})

test('a delayed host pin settles focus on the relocated pinned row instead of the doomed ordinary button', async () => {
  const hostPin = deferred()
  const fx = makeHarness({
    sessions: [session('a', 'Alpha', NOW - 1 * MIN), session('b', 'Beta', NOW - 2 * MIN)],
    tabs: ['a', 'b'], current: 'a', pinResponse: hostPin.promise,
    config: { tabsLayout: 'left', tabsSort: 'open' },
  })
  await fx.mount()
  try {
    const oldButton = vtabMain('b')
    oldButton.focus()
    await fx.key(oldButton, 'F10', { shiftKey: true })
    await fx.click(document.querySelector('[data-tab-action="pin"]'))
    assert.ok(oldButton.isConnected, 'the host pin promise has not settled yet')
    assert.deepEqual(fx.calls.pin, ['b'])
    assert.equal(document.activeElement, document.body, 'focus stays off the ordinary button while the host pin is pending')
    await act(async () => {
      hostPin.resolve()
      const deadline = Date.now() + 2000
      const onPinnedRow = () => {
        const button = vtabMain('b')
        return button && button.closest('.dsh-sc-vtabs-pins') && document.activeElement === button
      }
      while (!onPinnedRow()) {
        assert.ok(Date.now() < deadline, 'focus should settle on the pinned row after the host pin resolves')
        await new Promise(resolve => setTimeout(resolve, 5))
      }
    })
    assert.deepEqual(fx.calls.pin, ['b'])
    assert.deepEqual(vtabIds('pin'), ['b'])
    assert.equal(oldButton.isConnected, false, 'the ordinary row was replaced by the pinned row')
    const pinnedButton = vtabMain('b')
    assert.equal(document.activeElement, pinnedButton, 'focus waits for and follows the asynchronous relocation')
    assert.ok(pinnedButton.closest('.dsh-sc-vtabs-pins'))
  } finally {
    await fx.dispose()
  }
})

test('left layout falls back to a single top strip in a narrow window or native sidebar and returns without changing preferences', async () => {
  const fx = makeHarness({
    sessions: [
      session('a', 'Alpha', NOW - 1 * MIN),
      session('b', 'Beta', NOW - 2 * MIN),
      session('c', 'Gamma', NOW - 3 * MIN),
    ],
    tabs: ['a', 'b', 'c'], current: 'a',
    config: { tabsLayout: 'left', tabsSort: 'open', animations: false },
  })
  let formWrites = 0
  fx.form.set = async () => { formWrites += 1; return true }
  fx.form.unset = async () => { formWrites += 1; return true }
  await fx.mount()
  try {
    const storedTabs = JSON.parse(dom.window.localStorage.getItem(core.STORAGE.tabs))
    assert.deepEqual(storedTabs, { ids: ['a', 'b', 'c'] })
    assert.ok(document.querySelector('.dsh-sc-vtabs'), 'wide enhanced sidebar shows the configured left tabs')
    assert.equal(document.querySelector('[data-dsh-sc-tabs-layer]'), null, 'no top overlay exists alongside the left list')
    const scroller = document.querySelector('[data-conversation-scroll]')
    scroller.style.paddingTop = '5px'

    await fx.setWide(false)
    await flush(20)
    assert.equal(document.querySelector('.dsh-sc-vtabs'), null, 'the collapsed enhanced sidebar unmounts the left list')
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1, 'exactly one temporary top strip takes over')
    assert.ok(tabBar(), 'the reused strip is the existing top tab bar')
    assert.ok(document.querySelector('[data-shell-overlay]').contains(document.querySelector('[data-dsh-sc-tabs-layer]')))
    assert.deepEqual(Array.from(document.querySelectorAll('.dsh-sc-strip-tab')).map(node => node.getAttribute('data-dsh-sc-tab')), ['a', 'b', 'c'])
    assert.deepEqual(fx.stores.tabs.getSnapshot(), { ids: ['a', 'b', 'c'] }, 'fallback does not rewrite the stored tab order')
    assert.equal(JSON.parse(dom.window.localStorage.getItem(core.STORAGE.tabs)).ids.join(','), 'a,b,c')
    assert.equal(fx.form.getSnapshot().value.tabsLayout, 'left', 'the configured layout preference remains left')
    assert.equal(fx.stores.view.getSnapshot().sidebarMode, 'enhanced')
    assert.equal(formWrites, 0, 'fallback never persists a configuration change')

    // Keyboard/menu behavior is the normal top-strip behavior, with focus intact.
    const topB = document.querySelector('[data-dsh-sc-tab-open="b"]')
    stubRect(topB, { left: 320, top: 74, right: 420, bottom: 104, width: 100, height: 30 })
    topB.focus()
    await fx.key(topB, 'F10', { shiftKey: true })
    assert.ok(tabMenu(), 'the temporary strip retains the keyboard tab menu')
    assert.equal(tabMenu().style.left, '320px')
    assert.equal(tabMenu().style.top, '104px')
    assert.equal(document.activeElement, menuItems()[0])
    await fx.key(document.activeElement, 'Escape')
    assert.equal(document.activeElement, topB, 'Escape restores focus in the temporary top strip')
    await fx.click(topB)
    assert.deepEqual(fx.calls.open, ['b'])
    assert.equal(fx.currentId, 'b')
    assert.deepEqual(fx.stores.tabs.getSnapshot(), { ids: ['a', 'b', 'c'] }, 'switching through the fallback keeps tabs/order')

    const layer = document.querySelector('[data-dsh-sc-tabs-layer]')
    Object.defineProperty(layer, 'offsetHeight', { value: 31, configurable: true })
    await act(async () => { dispatchResize() })
    await flush(30)
    assert.equal(scroller.style.paddingTop, '31px', 'the fallback strip reserves its measured height')

    await fx.setWide(true)
    await flush(60)
    assert.ok(document.querySelector('.dsh-sc-vtabs'), 'widening restores the left list immediately')
    assert.equal(document.querySelector('[data-dsh-sc-tabs-layer]'), null, 'widening removes the temporary top strip')
    assert.equal(scroller.style.paddingTop, '5px', 'widening releases the fallback reservation')

    // Native sidebar mode is also handled at runtime, without touching config.
    await act(async () => {
      fx.stores.view.set({ ...fx.stores.view.getSnapshot(), sidebarMode: 'native' })
    })
    await flush(30)
    assert.equal(document.querySelector('.dsh-sc-vtabs'), null)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1, 'native mode still has exactly one top entry')
    assert.ok(document.querySelector('[data-dsh-sc-native-entry="native"]'))
    assert.equal(fx.form.getSnapshot().value.tabsLayout, 'left')
    assert.deepEqual(fx.stores.tabs.getSnapshot(), { ids: ['a', 'b', 'c'] })
    assert.equal(formWrites, 0)

    await act(async () => {
      fx.stores.view.set({ ...fx.stores.view.getSnapshot(), sidebarMode: 'enhanced' })
    })
    await flush(60)
    assert.ok(document.querySelector('.dsh-sc-vtabs'), 'returning to the enhanced sidebar restores the left list')
    assert.equal(document.querySelectorAll('.dsh-sc-vtabs').length, 1)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 0, 'the temporary overlay is fully removed')
    assert.equal(tabBar(), null)
    assert.equal(scroller.style.paddingTop, '5px', 'leaving fallback releases only the reservation it owned')
    assert.equal(fx.form.getSnapshot().value.tabsLayout, 'left')
    assert.equal(formWrites, 0)
    assert.deepEqual(fx.stores.tabs.getSnapshot(), { ids: ['a', 'b', 'c'] })
    assert.deepEqual(Array.from(document.querySelectorAll('.dsh-sc-vtabs-ordinary .dsh-sc-vtab')).map(node => node.getAttribute('data-dsh-sc-vtab')), ['a', 'b', 'c'])
  } finally {
    await fx.dispose()
  }
})

test('left fallback respects enable switches, off layout, occlusion, missing overlay, and an empty tab list', async () => {
  // Off layout and the master switch remove the temporary strip as well.
  const off = makeHarness({ tabs: ['a', 'b', 'c'], current: 'a', wide: false, config: { tabsLayout: 'left' } })
  await off.mount()
  try {
    assert.ok(document.querySelector('[data-dsh-sc-tabs-layer]'), 'narrow left layout starts with the fallback')
    await off.updateConfig({ tabsLayout: 'off' })
    await flush(20)
    assert.equal(document.querySelector('[data-dsh-sc-tabs-layer]'), null, 'tabsLayout=off disables the fallback')
    assert.equal(tabBar(), null)
    assert.equal(document.querySelector('.dsh-sc-vtabs'), null)
    assert.deepEqual(off.stores.tabs.getSnapshot(), { ids: ['a', 'b', 'c'] }, 'off layout keeps stored tabs')
    await off.updateConfig({ tabsLayout: 'left' })
    await flush(20)
    assert.ok(tabBar(), 're-enabling left in a narrow window brings the fallback back')
    await off.updateConfig({ enabled: false })
    await flush(20)
    assert.equal(document.querySelector('[data-dsh-sc-tabs-layer]'), null, 'the plugin master switch disables the fallback')
    assert.equal(tabBar(), null)
    assert.deepEqual(off.stores.tabs.getSnapshot(), { ids: ['a', 'b', 'c'] })
  } finally {
    await off.dispose()
  }

  // An occupied global panel hides it; clearing the panel and restoring the
  // shell overlay bring it back. Removing the overlay must not fabricate DOM.
  const occluded = makeHarness({ tabs: ['a', 'b', 'c'], current: 'a', wide: false, config: { tabsLayout: 'left' } })
  await occluded.mount()
  try {
    assert.ok(tabBar())
    const panel = document.createElement('div')
    panel.setAttribute('data-global-panel', '')
    stubRect(panel, { left: 0, top: 0, right: 240, bottom: 700, width: 240, height: 700 })
    document.body.appendChild(panel)
    await act(async () => { dispatchResize() })
    await flush(30)
    assert.equal(document.querySelector('[data-dsh-sc-tabs-layer]'), null, 'an occupying global panel occludes the fallback')
    assert.equal(tabBar(), null)
    panel.remove()
    await act(async () => { dispatchResize() })
    await flush(30)
    assert.ok(tabBar(), 'closing the panel reveals the fallback again')
    document.querySelector('[data-shell-overlay]').remove()
    await act(async () => { dispatchResize() })
    await flush(30)
    assert.equal(document.querySelector('[data-dsh-sc-tabs-layer]'), null, 'without a shell overlay nothing is forced into the body')
    assert.equal(tabBar(), null)
    assert.equal(document.body.querySelector('.dsh-sc-tabs-layer'), null)
  } finally {
    await occluded.dispose()
  }

  // No tabs and no current session means no bar/layer is fabricated.
  const empty = makeHarness({ tabs: { ids: [] }, current: null, wide: false, config: { tabsLayout: 'left' } })
  await empty.mount()
  try {
    assert.equal(document.querySelector('[data-dsh-sc-tabs-layer]'), null, 'empty tab state renders no fallback DOM')
    assert.equal(tabBar(), null)
    assert.equal(document.querySelector('.dsh-sc-vtabs'), null)
    assert.deepEqual(empty.stores.tabs.getSnapshot(), { ids: [] })
  } finally {
    await empty.dispose()
  }

  // With no mount node for the enhanced sidebar, the temporary top entry is
  // still available; no portal root is invented for the missing slot.
  const missing = makeHarness({
    tabs: ['a', 'b'], current: 'a', wide: true, missingMount: true,
    config: { tabsLayout: 'left' },
  })
  await missing.mount()
  try {
    await flush(30)
    assert.ok(tabBar(), 'the missing-mount left layout uses the existing top strip')
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1)
    assert.equal(document.querySelector('.dsh-sc-vtabs'), null)
    assert.equal(document.querySelector('[data-dsh-session-control-root]'), null, 'no sidebar portal root is fabricated')
    assert.equal(missing.form.getSnapshot().value.tabsLayout, 'left')
    assert.deepEqual(missing.stores.tabs.getSnapshot(), { ids: ['a', 'b'] })
  } finally {
    await missing.dispose()
  }
})

test('an original top layout stays one top strip in every sidebar state and its settings hint is documented', async () => {
  const fx = makeHarness({
    sessions: [session('a', 'Alpha', NOW - 1 * MIN), session('b', 'Beta', NOW - 2 * MIN)],
    tabs: ['a', 'b'], current: 'a', config: { tabsLayout: 'top', animations: false },
  })
  await fx.mount()
  try {
    assert.ok(tabBar())
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1)
    assert.equal(document.querySelector('.dsh-sc-vtabs'), null)
    const layer = document.querySelector('[data-dsh-sc-tabs-layer]')
    await fx.setWide(false)
    await flush(20)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1, 'top layout never duplicates in wide=false')
    assert.equal(document.querySelector('[data-dsh-sc-tabs-layer]'), layer, 'it is the same top overlay, not a second one')
    await act(async () => { fx.stores.view.set({ ...fx.stores.view.getSnapshot(), sidebarMode: 'native' }) })
    await flush(20)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1)
    assert.equal(document.querySelector('.dsh-sc-vtabs'), null)
    assert.deepEqual(fx.stores.tabs.getSnapshot(), { ids: ['a', 'b'] })
    assert.match(core.DICTS.zh['setting.tabsLayoutDesc'], /临时复用顶部标签栏/)
    assert.match(core.DICTS.en['setting.tabsLayoutDesc'], /top strip is reused temporarily/)
    assert.match(core.DICTS.zh['setting.tabsSortDesc'], /自动排序时普通标签之间不拖动重排/)
    assert.match(core.DICTS.en['setting.tabsSortDesc'], /Automatic sorts do not drag-reorder ordinary tabs/)
  } finally {
    await fx.dispose()
  }
})

test('TabMenu rename leaves composing Escape to the IME in both capture and root key layers', async () => {
  const fx = makeHarness({
    sessions: [
      session('a', 'Alpha', NOW - 1 * MIN),
      session('b', 'Beta', NOW - 2 * MIN),
      session('c', 'Gamma', NOW - 3 * MIN),
    ],
    tabs: ['a', 'b', 'c'], current: 'a',
    config: { tabsLayout: 'left', tabsSort: 'open' },
  })
  await fx.mount()
  try {
    const mainB = () => vtabMain('b')
    await fx.contextMenu(mainB(), { x: 300, y: 250 })
    await fx.click(document.querySelector('[data-tab-action="rename"]'))
    const input = document.querySelector('[data-dsh-sc-tab-rename-input]')
    assert.ok(input)
    assert.equal(document.activeElement, input)
    await fx.change(input, 'Beta 拼音候选')

    for (const [name, init] of [['composition flag', { isComposing: true }], ['legacy 229', { keyCode: 229, which: 229 }]]) {
      let seenCapture = 0
      let seenBubble = 0
      let event
      const onCapture = () => { seenCapture += 1 }
      const onBubble = () => { seenBubble += 1 }
      document.addEventListener('keydown', onCapture, true)
      document.addEventListener('keydown', onBubble)
      try {
        await act(async () => { event = keyEvent(input, 'Escape', init) })
        await flush(0)
      } finally {
        document.removeEventListener('keydown', onCapture, true)
        document.removeEventListener('keydown', onBubble)
      }
      assert.equal(event.defaultPrevented, false, name + ': composing Escape is not prevented')
      assert.equal(seenCapture, 1, name + ': the key travels through the document capture layer')
      assert.equal(seenBubble, 1, name + ': the key is not stopped before the browser/IME handles it')
      assert.ok(tabMenu(), name + ': the menu stays open')
      assert.equal(document.querySelector('[data-dsh-sc-tab-rename-input]'), input)
      assert.equal(input.value, 'Beta 拼音候选', name + ': the IME text is preserved')
      assert.equal(document.activeElement, input)
      assert.deepEqual(fx.calls.rename, [])
    }

    const plain = await fx.key(input, 'Escape')
    assert.equal(plain.defaultPrevented, true, 'ordinary Escape still cancels the menu')
    assert.equal(tabMenu(), null)
    assert.equal(document.activeElement, mainB(), 'ordinary Escape returns focus to the triggering tab')
    assert.deepEqual(fx.calls.rename, [])
  } finally {
    await fx.dispose()
  }
})

test('global tab shortcuts and the quick switcher ignore IME-composing keys', async () => {
  const fx = makeHarness({
    sessions: [
      session('a', 'Alpha', NOW - 1 * MIN),
      session('b', 'Beta', NOW - 2 * MIN),
      session('c', 'Gamma', NOW - 3 * MIN),
    ],
    tabs: ['a', 'b', 'c'], current: 'a',
    config: { tabsLayout: 'left', tabsSort: 'open' },
  })
  await fx.mount()
  try {
    const send = async (key, options = {}) => {
      let event
      await act(async () => {
        event = keyEvent(document.body, key, options)
        clientWindow.listeners.get('keydown')?.forEach(fn => fn(event))
      })
      await flush(0)
      return event
    }
    const composingTab = await send('Tab', { ctrlKey: true, code: 'Tab', isComposing: true })
    assert.equal(composingTab.defaultPrevented, false)
    assert.equal(document.querySelector('[data-dsh-sc-switcher]'), null, 'Ctrl+Tab during composition does not open the switcher')
    const legacyTab = await send('Tab', { ctrlKey: true, code: 'Tab', keyCode: 229, which: 229 })
    assert.equal(legacyTab.defaultPrevented, false)
    assert.equal(document.querySelector('[data-dsh-sc-switcher]'), null, 'a legacy 229 key does not trigger the switcher')

    const opened = await send('Tab', { ctrlKey: true, code: 'Tab' })
    assert.equal(opened.defaultPrevented, true)
    assert.ok(document.querySelector('[data-dsh-sc-switcher]'), 'ordinary Ctrl+Tab still opens the quick switcher')

    for (const [name, init] of [['composition flag', { isComposing: true }], ['legacy 229', { keyCode: 229, which: 229 }]]) {
      const event = await send('Escape', init)
      assert.equal(event.defaultPrevented, false, name + ': composing Escape is left to the IME')
      assert.ok(document.querySelector('[data-dsh-sc-switcher]'), name + ': composing Escape does not cancel the switcher')
    }
    const cancelled = await send('Escape')
    assert.equal(cancelled.defaultPrevented, true)
    assert.equal(document.querySelector('[data-dsh-sc-switcher]'), null, 'ordinary Escape still cancels the switcher')
    assert.deepEqual(fx.calls.open, [], 'no composing key ever activated a session')
  } finally {
    await fx.dispose()
  }
})

test('vertical unread tabs localize their state label and host icon in Chinese and English', async () => {
  const cases = [
    { name: 'zh', locale: null, expected: '未读' },
    {
      name: 'en',
      locale: {
        subscribe: () => () => {},
        bind: () => key => core.DICTS.en[key] ?? key,
      },
      expected: 'Unread',
    },
  ]
  for (const entry of cases) {
    const fx = makeHarness({
      sessions: [
        session('a', 'Alpha', NOW - 1 * MIN),
        session('b', 'Beta', NOW - 2 * MIN),
        session('c', 'Gamma', NOW - 3 * MIN),
      ],
      tabs: ['a', 'b', 'c'], current: 'a', locale: entry.locale,
      config: { tabsLayout: 'left', tabsSort: 'open' },
    })
    await fx.mount()
    try {
      await act(async () => {
        const next = new Map(fx.statusStore.getSnapshot())
        next.set('b', { running: false, completionUnread: true, pendingInteraction: undefined })
        fx.statusStore.set(next)
      })
      await flush(20)

      const row = vtab('b')
      assert.ok(row, entry.name + ': the completed unread tab is rendered')
      assert.equal(row.getAttribute('data-state'), 'unread')
      const button = vtabMain('b')
      const title = button.getAttribute('title')
      const aria = button.getAttribute('aria-label')
      assert.ok(title.startsWith('Beta'), entry.name + ': the tooltip keeps the session title')
      assert.equal(title.split(' · ').at(-1), entry.expected)
      assert.equal(aria, title, entry.name + ': the accessible name matches the localized tooltip')
      for (const value of [title, aria]) {
        assert.equal(value.includes('state.unread'), false, entry.name + ': no raw dictionary key leaks into title or aria')
        assert.equal(value.includes('dock.unread'), false)
      }

      const leading = row.querySelector('.dsh-sc-vtab-leading')
      assert.equal(leading.getAttribute('title'), entry.expected)
      const glyph = leading.querySelector('[data-dsh-sc-status-icon="unread"]')
      assert.ok(glyph, entry.name + ': the semantic unread status wrapper is rendered')
      const hostIcon = glyph.querySelector('[data-icon]')
      assert.equal(hostIcon?.getAttribute('data-icon'), 'IconMailUnreadOutlineRegular',
        entry.name + ': unread uses the host mail-unread glyph, not a running or generic icon')
      assert.equal(glyph.querySelectorAll('[data-dsh-sc-status-icon="running"]').length, 0)
    } finally {
      await fx.dispose()
    }
  }
})
