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
const moSpy = { created: 0, observe: 0, disconnect: 0 }
class CountingMutationObserver extends dom.window.MutationObserver {
  constructor(callback) {
    super(callback)
    moSpy.created += 1
  }
  observe(...args) {
    moSpy.observe += 1
    return super.observe(...args)
  }
  disconnect(...args) {
    moSpy.disconnect += 1
    return super.disconnect(...args)
  }
}
globalThis.MutationObserver = CountingMutationObserver
const resizeSpy = []
class FakeResizeObserver {
  constructor(callback) {
    this.callback = callback
    this.targets = new Set()
    resizeSpy.push(this)
  }
  observe(target) { this.targets.add(target) }
  unobserve(target) { this.targets.delete(target) }
  disconnect() { this.targets.clear() }
  emit() { this.callback([], this) }
}
globalThis.ResizeObserver = FakeResizeObserver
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
  ResizeObserver: globalThis.ResizeObserver,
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
      items.map(item => {
        if (item.type === 'separator') return null
        if (item.submenu) {
          return React.createElement('div', { key: item.id, role: 'group' },
            item.submenu.map(child => React.createElement('button', {
              key: child.id, type: 'button', 'data-menu-item': child.id, disabled: Boolean(child.disabled),
              onClick: () => onSelect?.(child.id),
            }, child.label)),
          )
        }
        return React.createElement('button', {
          key: item.id, type: 'button', 'data-menu-item': item.id, disabled: Boolean(item.disabled),
          onClick: () => onSelect?.(item.id),
        }, item.label)
      }),
    ) : null,
  ),
  Modal: ({ open, title, description, children, footer }) => open
    ? React.createElement('div', { 'data-modal': title },
      React.createElement('h2', null, title),
      description,
      children,
      footer,
    )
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
const t = (key, vars) => core.translate(key, vars)
const noop = () => {}
const NOW = 1_800_000_000_000
const TABS_KEY = 'dsh-session-control:tabs:v1'
const TABS_LAYOUT_KEY = 'dsh-session-control:tabs-layout:v1'
const ANNOTATIONS_KEY = 'dsh-session-control:annotations:v1'

const baseList = {
  phase: 'ready',
  ids: ['a', 'b', 'c'],
  byId: {
    a: { id: 'a', displayTitle: 'Alpha', updatedAt: NOW - 60_000, running: true, blank: false, retainedBy: { mainView: 1 } },
    b: { id: 'b', displayTitle: 'Beta', updatedAt: NOW - 120_000, running: false, blank: false, retainedBy: {} },
    c: { id: 'c', displayTitle: 'Gamma', updatedAt: NOW - 180_000, running: false, blank: false, retainedBy: {} },
  },
  projectionsBySession: {},
}
const baseWorkspaces = {
  items: [{ workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a', 'b', 'c'] }],
  archivedSessionIds: [],
  pinnedSessionIds: [],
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
  // A decoy page-level header first: the environment query must never pick it.
  const decoy = document.createElement('header')
  decoy.setAttribute('data-window-drag', '')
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
  document.body.appendChild(decoy)
  document.body.appendChild(conversationRoot)
  document.body.appendChild(overlay)
  const container = document.createElement('div')
  document.body.appendChild(container)
  return container
}

const conversationHeader = () => document.querySelector('[data-conversation-header-leading]')?.closest('header[data-window-drag]')

function stubRect(el, rect) {
  Object.defineProperty(el, 'getBoundingClientRect', {
    value: () => ({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height, x: rect.left, y: rect.top }),
    configurable: true,
  })
}

function dispatchResize() {
  clientWindow.listeners.get('resize')?.forEach(fn => fn())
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

function click(element) {
  element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
}

async function flush(ms = 0) {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })
}

async function mount(element, container) {
  const root = createRoot(container)
  await act(async () => { root.render(element) })
  await flush(10)
  return root
}

async function unmount(root) {
  await act(async () => { root.unmount() })
}

function createHarness(options = {}) {
  const calls = { open: [], archive: [], cancel: [] }
  const workspaces = { ...baseWorkspaces, archivedSessionIds: options.archivedSessionIds || [] }
  const list = {
    ...baseList,
    byId: Object.fromEntries(Object.entries(options.byId || baseList.byId).map(([id, summary]) => [id, { ...baseList.byId[id], ...summary }])),
  }
  const statuses = options.statuses || new Map()
  const services = {
    uiWorkspace: {
      openSession: id => calls.open.push(id),
      pinSession: noop,
      unpinSession: noop,
      archiveSession: async () => { calls.archive.push(id => id) },
      cancelSession: () => { calls.cancel.push('cancel') },
      stopSession: () => { calls.cancel.push('stop') },
      unarchiveSession: async () => {},
      pickDirectory: async () => null,
      openWorkspace: async () => {},
      startSession: noop,
    },
    workspaces: { list: { getSnapshot: () => workspaces, subscribe: () => () => {} } },
    sessions: { list: { getSnapshot: () => list } },
    contextMenus: { open: noop },
  }
  const snapshot = { status: 'ready', value: core.normalizeConfig(options.config || {}), writable: true, revision: 1, base: {}, user: {} }
  const stores = {
    view: core.createStore(null, {
      viewMode: 'grouped', sortBy: 'updated', filter: 'all', workspaceId: null,
      sidebarMode: 'enhanced', allViewMode: 'grouped', workspaceSortBy: {}, collapsed: {},
      pinnedOrder: [], pinScopes: {}, pinnedWorkspaces: [], pinnedAreaCollapsed: false,
      workspacesCollapsed: false, functionsCollapsed: false, pluginsCollapsed: false,
      ...(options.view || {}),
    }),
    folders: core.createStore(null, { folders: [] }),
    selection: core.createStore(null, { active: false, ids: [] }),
    dock: core.createStore(null, { collapsed: false }),
    firstSeen: core.createStore(null, { seen: { a: NOW - 10, b: NOW - 20, c: NOW - 30 } }),
    visited: core.createStore(null, { seen: {} }),
    unread: core.createStore(null, { ids: [] }),
    workspaceIcons: core.createStore(null, { byWorkspace: {}, recent: [] }),
    colors: core.createStore(null, core.normalizeColorState(null)),
    annotations: core.createStore(ANNOTATIONS_KEY, { items: {} }, { deserialize: core.sanitizeAnnotations }),
    tabs: core.createStore(TABS_KEY, { ids: [] }, { deserialize: core.sanitizeTabsState }),
    mru: core.createStore(core.STORAGE.mru, { buckets: {} }, { deserialize: core.sanitizeMruState }),
    tabsLayout: core.createStore(TABS_LAYOUT_KEY, { pinned: true, x: null, y: null }, { deserialize: core.sanitizeTabsLayoutState }),
    confirm: core.createStore(null, { request: null }),
    dialog: core.createStore(null, { folder: false, archived: false, settings: false, iconWorkspaceId: null, colorTarget: null, annotations: null }),
    toast: core.createStore(null, { message: null, tone: 'info', seq: 0 }),
    runtime: core.createStore(null, { fallbackNative: false }),
  }
  const element = React.createElement(core.EnabledRuntime, {
    config: snapshot.value,
    form: {
      getSnapshot: () => snapshot,
      subscribe: () => () => {},
      set: async () => true,
      unset: async () => true,
    },
    locale: null,
    services,
    stores,
    stopController: { request: noop, confirm: async () => {}, cancel: noop },
    wide: options.wide !== false,
    useSessions: selector => selector(list),
    useSessionStatus: selector => selector(statuses),
    useWorkspaces: selector => selector(workspaces),
    useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
  })
  return { calls, stores, element }
}

const tabOpen = id => document.querySelector(`[data-dsh-sc-tab-open="${CSS.escape(id)}"]`)
const tabClose = id => document.querySelector(`[data-dsh-sc-tab-close="${CSS.escape(id)}"]`)
const tabBar = () => document.querySelector('[data-dsh-sc-tabs]')
const addCurrent = () => document.querySelector('[data-dsh-sc-tab-add]')

function listWithCurrent(id, base = baseList) {
  const byId = {}
  for (const [key, summary] of Object.entries(base.byId)) {
    byId[key] = { ...summary, retainedBy: key === id ? { mainView: 1 } : {} }
  }
  return { ...base, byId }
}

async function switchCurrent(root, element, id, overrides = null) {
  const base = element.props.services.sessions.list.getSnapshot()
  await act(async () => {
    root.render(React.createElement(core.EnabledRuntime, {
      ...element.props,
      ...(overrides || {}),
      useSessions: selector => selector(listWithCurrent(id, base)),
    }))
  })
  await flush(10)
}

test('sanitizeTabsState dedupes, trims, caps at 8, and rejects unsafe input', () => {
  assert.deepEqual(core.sanitizeTabsState(null), { ids: [] })
  assert.deepEqual(core.sanitizeTabsState('junk'), { ids: [] })
  assert.deepEqual(core.sanitizeTabsState({ ids: 'junk' }), { ids: [] })
  assert.deepEqual(core.sanitizeTabsState({ ids: [' a ', 'a', 42, '', null, '  b\t'] }), { ids: ['a', 'b'] })
  assert.deepEqual(core.sanitizeTabsState({ ids: ['__proto__', 'a\u0000b'] }), { ids: [] })
  assert.deepEqual(core.sanitizeTabsState({ ids: ['x'.repeat(core.TAB_LIMITS.maxIdLength + 1), 'ok'] }), { ids: ['ok'] })
  const many = Array.from({ length: 24 }, (_, index) => `s${index}`)
  assert.deepEqual(core.sanitizeTabsState({ ids: many }), { ids: many }, 'the legacy 8-tab ceiling no longer truncates ordinary tabs')
  const excessive = Array.from({ length: core.TAB_LIMITS.maxTabs + 12 }, (_, index) => `s${index}`)
  assert.deepEqual(core.sanitizeTabsState({ ids: excessive }).ids, excessive.slice(0, core.TAB_LIMITS.maxTabs))
  assert.equal(core.TAB_LIMITS.maxTabs, 100, 'the safety ceiling allows 20+ tabs')
})

test('addSessionTab dedupes, caps, and rejects invalid ids without mutating the input', () => {
  const full = Array.from({ length: core.TAB_LIMITS.maxTabs }, (_, index) => `s${index}`)
  assert.deepEqual(core.addSessionTab([], 'a'), { ok: true, reason: null, added: true, ids: ['a'] })
  assert.equal(core.addSessionTab(['a'], ' a ').added, false, 're-adding the same session is a no-op')
  const limited = core.addSessionTab(full, 'new')
  assert.equal(limited.ok, false)
  assert.equal(limited.reason, 'limit')
  assert.deepEqual(limited.ids, full, 'an over-limit add never drops older tabs')
  const invalid = core.addSessionTab(['a'], '  ')
  assert.equal(invalid.ok, false)
  assert.equal(invalid.reason, 'invalid')
  assert.deepEqual(core.removeSessionTab(['a', 'b'], 'a'), ['b'])
  assert.deepEqual(core.removeSessionTab(null, 'a'), [])
})

test('the tabs store sanitizes corrupt storage and persists through localStorage', () => {
  dom.window.localStorage.clear()
  dom.window.localStorage.setItem(TABS_KEY, 'not-json')
  const recovered = core.createStore(TABS_KEY, { ids: [] }, { deserialize: core.sanitizeTabsState })
  assert.deepEqual(recovered.getSnapshot(), { ids: [] }, 'a corrupt payload falls back to empty tabs')
  assert.equal(dom.window.localStorage.getItem(TABS_KEY), 'not-json', 'a corrupt read never overwrites the stored value')
  dom.window.localStorage.setItem(TABS_KEY, JSON.stringify({ ids: ['a', 'a', 7, '', 'b'] }))
  const reloaded = core.createStore(TABS_KEY, { ids: [] }, { deserialize: core.sanitizeTabsState })
  assert.deepEqual(reloaded.getSnapshot(), { ids: ['a', 'b'] }, 'reload sanitizes duplicates and junk entries')
  reloaded.set({ ids: ['c'] })
  assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(TABS_KEY)), { ids: ['c'] }, 'a sanitized store persists changes')
  dom.window.localStorage.removeItem(TABS_KEY)
})

test('the pinned bar auto-collects without taking space until there is a second session', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { calls, stores, element } = createHarness()
  const root = await mount(element, container)
  try {
    const scroll = document.querySelector('[data-conversation-scroll]')
    assert.equal(tabBar(), null, 'no duplicate of the host title for a single current session')
    assert.equal(scroll.style.paddingTop, '')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a'], 'the initial current session joins the bar automatically')
    assert.deepEqual(calls.open, [], 'auto-collect never calls openSession')
    scroll.style.paddingTop = '6px'
    await switchCurrent(root, element, 'b')
    const bar = tabBar()
    assert.ok(bar, 'opening a second session reveals the bar')
    assert.equal(bar.tagName, 'NAV', 'the bar uses nav semantics instead of an over-broad tablist')
    assert.equal(bar.getAttribute('aria-label'), t('tabs.label'))
    Object.defineProperty(tabsLayer(), 'offsetHeight', { value: 30, configurable: true })
    await act(async () => { resizeSpy.find(item => item.targets.has(tabsLayer())).emit() })
    assert.equal(scroll.style.paddingTop, '30px')
    await switchCurrent(root, element, 'a')
    assert.equal(addCurrent(), null, 'the add button hides once the current session is pinned')
    assert.ok(tabOpen('a'))
    assert.equal(tabOpen('a').getAttribute('aria-current'), 'true', 'the current tab is highlighted')
    assert.equal(tabOpen('b').getAttribute('aria-current'), null, 'non-current tabs are not highlighted')
    assert.ok(tabOpen('a').querySelector('.dsh-sc-status-glyph[data-dsh-sc-status-icon="running"]'), 'the running tab shows the host loading glyph')
    assert.equal(tabOpen('a').textContent.includes('Alpha'), true, 'titles derive from live rows')
    await act(async () => { click(tabClose('b')) })
    assert.equal(tabsLayer(), null)
    assert.equal(scroll.style.paddingTop, '6px', 'collapse restores the previous inline padding')
    await switchCurrent(root, element, 'c')
    assert.ok(tabOpen('c'), 'the bar can be shown again')
  } finally {
    await unmount(root)
  }
})

test('the row menu "open in new tab" entry uses the production openSessionInTab path', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { calls, stores, element } = createHarness()
  const root = await mount(element, container)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="b"] .dsh-sc-row-more')) })
    const entry = document.querySelector('[data-menu-item="openTab"]')
    assert.ok(entry, 'the row menu exposes an open-in-new-tab entry')
    assert.equal(entry.textContent, t('row.openInTab'))
    await act(async () => { click(entry) })
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a', 'b'], 'the menu entry pins the row session next to the auto-collected current tab')
    assert.deepEqual(calls.open, ['b'], 'the session opens immediately')
    assert.equal(document.querySelector('[data-menu-item="openTab"]'), null, 'menus close after selection')
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="b"] .dsh-sc-row-more')) })
    await act(async () => { click(document.querySelector('[data-menu-item="openTab"]')) })
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a', 'b'], 're-adding dedupes')
    assert.deepEqual(calls.open, ['b', 'b'], 'an existing tab still opens its session')
  } finally {
    await unmount(root)
  }
})

test('clicking a tab opens that session; closing a tab never archives, stops, or navigates', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { calls, stores, element } = createHarness()
  stores.tabs.set({ ids: ['b', 'a'] })
  const root = await mount(element, container)
  try {
    assert.deepEqual(Array.from(document.querySelectorAll('[data-dsh-sc-tab-open]')).map(node => node.getAttribute('data-dsh-sc-tab-open')), ['b', 'a'],
      'saved order is preserved')
    await act(async () => { click(tabOpen('b')) })
    assert.deepEqual(calls.open, ['b'], 'tab clicks open the tab session')
    assert.deepEqual(calls.archive, [], 'opening never archives')
    await act(async () => { click(tabClose('b')) })
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a'], 'closing removes only the tab entry')
    assert.deepEqual(calls.archive, [], 'closing never archives a session')
    assert.deepEqual(calls.cancel, [], 'closing never stops or cancels a session')
    assert.deepEqual(calls.open, ['b'], 'closing the non-current tab does not open anything else')
    assert.equal(tabBar(), null, 'one current tab collapses while pinned')
    await act(async () => { stores.tabsLayout.set({ pinned: false, x: 20, y: 60 }) })
    assert.ok(tabOpen('a'), 'a single floating tab can still be closed or re-pinned')
    await act(async () => { click(tabClose('a')) })
    await flush()
    assert.equal(tabBar(), null, 'empty floating bars collapse too')
    assert.deepEqual(stores.tabs.getSnapshot().ids, [], 'closing the current tab also just removes the entry')
    assert.deepEqual(calls.open, ['b'], 'closing the current tab keeps the current page and does not switch')
    assert.deepEqual(calls.archive, [])
    assert.deepEqual(calls.cancel, [])
  } finally {
    await unmount(root)
  }
})

test('closing the current tab lets the add button come back and re-pin it', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { calls, stores, element } = createHarness()
  stores.tabs.set({ ids: ['a', 'b'] })
  const root = await mount(element, container)
  try {
    assert.equal(addCurrent(), null, 'no add button while the current session is pinned')
    await act(async () => { click(tabClose('a')) })
    await flush()
    assert.ok(addCurrent(), 'the add button returns after the current tab is closed')
    assert.ok(tabOpen('b'), 'the sole non-current shortcut remains usable')
    await act(async () => { click(addCurrent()) })
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b', 'a'], 'the session can be pinned back')
    assert.deepEqual(calls.open, ['b'], 'closing the current tab returns to the most recent valid other tab; adding back never switches sessions')
  } finally {
    await unmount(root)
  }
})

test('tabs beyond the legacy eight stay available up to the raised safety ceiling', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const saved = Array.from({ length: 8 }, (_, index) => `s${index + 1}`)
  const byId = { ...baseList.byId, ...Object.fromEntries(saved.map(id => [id, { displayTitle: id.toUpperCase(), blank: false }])) }
  const { calls, stores, element } = createHarness({ byId })
  stores.tabs.set({ ids: saved })
  const root = await mount(element, container)
  try {
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, [...saved, 'a'], 'the ninth tab is auto-collected instead of being refused')
    assert.equal(stores.toast.getSnapshot().message, null, 'no obsolete 8-tab limit toast appears')
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="b"] .dsh-sc-row-more')) })
    await act(async () => { click(document.querySelector('[data-menu-item="openTab"]')) })
    await flush()
    assert.equal(stores.tabs.getSnapshot().ids.length, 10, 'both the + and row-menu paths accept a tenth tab')
    assert.deepEqual(calls.open, ['b'])
  } finally {
    await unmount(root)
  }
})

test('archived tabs cannot be opened and archived sessions cannot be added', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { calls, stores, element } = createHarness({ archivedSessionIds: ['c'] })
  stores.tabs.set({ ids: ['c', 'b'] })
  const root = await mount(element, container)
  try {
    const archived = tabOpen('c')
    assert.equal(archived.disabled, true, 'a saved archived tab renders disabled')
    await act(async () => { click(archived) })
    assert.deepEqual(calls.open, [], 'clicking an archived tab never calls openSession')
    assert.ok(document.querySelector('[data-dsh-sc-tab-close="c"]'), 'archived entries keep their close control available')
    await act(async () => { click(document.querySelector('[data-dsh-sc-tab-close="c"]')) })
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b', 'a'], 'closing the archived tab only removes the entry (the current session auto-collected on mount)')
    assert.deepEqual(calls.archive, [], 'closing an archived tab never archives the session')
    await act(async () => { click(tabOpen('b')) })
    assert.deepEqual(calls.open, ['b'], 'normal tabs stay openable alongside archived ones')
  } finally {
    await unmount(root)
  }
})

test('tabs persist across a reload and restore their saved order', async () => {
  dom.window.localStorage.clear()
  dom.window.localStorage.setItem(TABS_KEY, JSON.stringify({ ids: ['c', 'a'] }))
  const container = setupDom()
  const { stores, element } = createHarness()
  const root = await mount(element, container)
  try {
    assert.deepEqual(Array.from(document.querySelectorAll('[data-dsh-sc-tab-open]')).map(node => node.getAttribute('data-dsh-sc-tab-open')), ['c', 'a'],
      'reloaded tabs restore in stored order')
    assert.equal(tabOpen('a').getAttribute('aria-current'), 'true', 'the restored current session is highlighted')
    assert.ok(tabOpen('c').textContent.includes('Gamma'), 'reloaded tabs resolve titles from live rows')
  } finally {
    await unmount(root)
  }
})

test('turning the switch off hides the bar and menu entries but keeps data; re-enabling restores', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness()
  stores.tabs.set({ ids: ['b'] })
  const root = await mount(element, container)
  try {
    assert.ok(tabBar(), 'the bar shows while enabled')
    await act(async () => {
      root.render(React.createElement(core.EnabledRuntime, {
        ...element.props,
        config: core.normalizeConfig({ sessionTabs: false }),
      }))
    })
    await flush(10)
    assert.equal(tabBar(), null, 'the bar hides immediately when the switch turns off')
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="b"] .dsh-sc-row-more')) })
    assert.equal(document.querySelector('[data-menu-item="openTab"]'), null, 'the open-in-tab menu entry hides too')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b', 'a'], 'stored tabs survive the switch (the current session auto-collected on mount)')
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(TABS_KEY)), { ids: ['b', 'a'] }, 'stored tabs survive in localStorage')
    await act(async () => {
      root.render(React.createElement(core.EnabledRuntime, {
        ...element.props,
        config: core.normalizeConfig({ sessionTabs: true }),
      }))
    })
    await flush(10)
    assert.ok(tabBar(), 're-enabling restores the bar')
    assert.ok(tabOpen('b'), 'previously saved tabs come back')
  } finally {
    await unmount(root)
  }
})

test('tab state ignores annotations, filters, and searches; config reset restores defaults', () => {
  dom.window.localStorage.clear()
  assert.equal(core.normalizeConfig({}).sessionTabs, true, 'sessionTabs defaults to on')
  assert.equal(core.normalizeConfig({ sessionTabs: false }).sessionTabs, false)
  assert.equal(core.normalizeConfig({ sessionTabs: 'nope' }).sessionTabs, true, 'invalid values fall back to the default')
  const reset = core.normalizeConfig({})
  assert.equal(reset.sessionTabs, true, 'reset restores the enabled default')
  assert.equal(core.SETTINGS_CATEGORIES.flatMap(group => group.items).some(item => item.key === 'sessionTabs'), true,
    'the settings page exposes the sessionTabs switch')
  const config = core.normalizeConfig({ sessionTabs: false })
  const annotations = { items: { b: { favorite: true } } }
  const rows = core.buildAllRows({
    list: baseList,
    statuses: new Map(),
    workspaces: baseWorkspaces,
    rememberedUnread: new Set(),
    config,
    folders: { folders: [] },
    firstSeen: { seen: {} },
    visited: { seen: {} },
    t,
    annotations,
  })
  const filtered = core.selectRows(rows, { viewMode: 'flat', filter: 'favorite', archivedFilter: 'hide' }, config)
  assert.deepEqual(filtered.rows.map(row => row.id), ['b'], 'annotations keep filtering rows independently of tabs')
  const cache = { rows: new Map(), meta: null, result: null }
  const first = core.buildAllRows({
    list: baseList, statuses: new Map(), workspaces: baseWorkspaces, rememberedUnread: new Set(),
    config, folders: { folders: [] }, firstSeen: { seen: {} }, visited: { seen: {} }, t, annotations, cache,
  })
  const second = core.buildAllRows({
    list: baseList, statuses: new Map(), workspaces: baseWorkspaces, rememberedUnread: new Set(),
    config, folders: { folders: [] }, firstSeen: { seen: {} }, visited: { seen: {} }, t, annotations, cache,
  })
  assert.equal(first, second, 'the row cache stays stable with the tabs feature present')
  dom.window.localStorage.removeItem(TABS_KEY)
})

test('switching the current session auto-collects it, preserves order, and never duplicates', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness()
  const root = await mount(element, container)
  try {
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a'], 'the initial current session is collected')
    await switchCurrent(root, element, 'b')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a', 'b'], 'an externally switched session appends')
    await switchCurrent(root, element, 'c')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a', 'b', 'c'], 'each newly opened session appends in order')
    await switchCurrent(root, element, 'b')
    await switchCurrent(root, element, 'a')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a', 'b', 'c'], 'switching to sessions already in the bar changes nothing')
    assert.equal(document.querySelectorAll('[data-dsh-sc-tab-open]').length, 3, 'no duplicates appear in the DOM')
  } finally {
    await unmount(root)
  }
})

test('closing the current tab stays closed across same-current rerenders; reopening elsewhere re-adds it', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness()
  const root = await mount(element, container)
  try {
    await switchCurrent(root, element, 'b')
    await switchCurrent(root, element, 'a')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a', 'b'])
    await act(async () => { click(tabClose('a')) })
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b'], 'closing the current tab removes it')
    await switchCurrent(root, element, 'a')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b'], 'a same-current rerender does not re-add the closed tab')
    assert.ok(addCurrent(), 'the manual + fallback stays available while the session is unpinned')
    await act(async () => { click(tabClose('b')) })
    assert.equal(tabBar(), null, 'no empty row')
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="b"] .dsh-sc-row-more')) })
    assert.ok(document.querySelector('[data-menu-item="openTab"]'), 'the row menu remains available')
    await switchCurrent(root, element, 'b')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b'], 'opening another session collects it')
    await switchCurrent(root, element, 'a')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b', 'a'], 'opening the closed session again re-adds it')
  } finally {
    await unmount(root)
  }
})

test('closing a non-current tab never reopens it until the session is opened again', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness()
  const root = await mount(element, container)
  try {
    await act(async () => { stores.tabs.set({ ids: ['a', 'b'] }) })
    await flush()
    await act(async () => { click(tabClose('b')) })
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a'])
    await switchCurrent(root, element, 'a')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a'], 'rerenders with the unchanged current session do not resurrect closed tabs')
    await switchCurrent(root, element, 'b')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a', 'b'], 'opening the closed non-current session re-adds it')
  } finally {
    await unmount(root)
  }
})

test('a disabled switch never auto-collects; re-enabling adds the current session back', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness()
  const root = await mount(element, container)
  try {
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a'])
    await act(async () => {
      root.render(React.createElement(core.EnabledRuntime, {
        ...element.props,
        config: core.normalizeConfig({ sessionTabs: false }),
      }))
    })
    await flush(10)
    assert.equal(tabBar(), null)
    await switchCurrent(root, element, 'c', { config: core.normalizeConfig({ sessionTabs: false }) })
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a'], 'a disabled switch never auto-collects and keeps saved tabs')
    await act(async () => {
      root.render(React.createElement(core.EnabledRuntime, {
        ...element.props,
        config: core.normalizeConfig({}),
        useSessions: selector => selector(listWithCurrent('c')),
      }))
    })
    await flush(10)
    assert.ok(tabBar(), 're-enabling restores the bar')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a', 'c'], 're-enabling auto-adds the current session when it is missing')
  } finally {
    await unmount(root)
  }
})

test('a full bar refuses auto-collect with a single toast and no eviction, then succeeds after a tab closes', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const full = Array.from({ length: core.TAB_LIMITS.maxTabs }, (_, index) => `s${index + 1}`)
  const byId = { ...baseList.byId, ...Object.fromEntries(full.map(id => [id, { displayTitle: id.toUpperCase(), blank: false }])) }
  const { stores, element } = createHarness({ byId })
  stores.tabs.set({ ids: full })
  const root = await mount(element, container)
  try {
    await flush()
    assert.equal(stores.toast.getSnapshot().message, t('toast.tabsLimit'), 'a full bar toasts once on auto-collect')
    const toastSeq = stores.toast.getSnapshot().seq
    assert.equal(stores.tabs.getSnapshot().ids.length, core.TAB_LIMITS.maxTabs, 'no existing tab is evicted')
    await switchCurrent(root, element, 'a')
    assert.equal(stores.tabs.getSnapshot().ids.length, core.TAB_LIMITS.maxTabs, 'the switched session is refused too')
    await switchCurrent(root, element, 'a')
    assert.equal(stores.toast.getSnapshot().seq, toastSeq, 'repeated rerenders of the same full current session do not re-toast')
    const firstClose = document.querySelector('[data-dsh-sc-tab-close]')
    assert.ok(firstClose, 'the horizontal strip exposes a visible close control')
    const firstId = firstClose.getAttribute('data-dsh-sc-tab-close')
    await act(async () => { click(firstClose) })
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, full.filter(id => id !== firstId), 'closing a tab frees a slot without toasting again')
    await act(async () => { click(addCurrent()) })
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, [...full.filter(id => id !== firstId), 'a'], 'the + fallback joins the current session once a slot is free')
    await switchCurrent(root, element, 'b')
    await switchCurrent(root, element, 'a')
    assert.equal(stores.toast.getSnapshot().message, t('toast.tabsLimit'), 'switching to a new session while full toasts again for that session')
    const seqAfterB = stores.toast.getSnapshot().seq
    await switchCurrent(root, element, 'a')
    assert.equal(stores.toast.getSnapshot().seq, seqAfterB, 'switching back to a session already in the bar never re-toasts')
  } finally {
    await unmount(root)
  }
})

test('an archived current session is never auto-collected', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness({ archivedSessionIds: ['a'] })
  const root = await mount(element, container)
  try {
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, [], 'an archived current session stays out of the bar')
    assert.equal(tabBar(), null)
    assert.equal(stores.toast.getSnapshot().message, null, 'no limit toast fires for an archived current session')
    await switchCurrent(root, element, 'a')
    assert.deepEqual(stores.tabs.getSnapshot().ids, [], 'archived sessions are never auto-added on rerender either')
  } finally {
    await unmount(root)
  }
})

const tabsLayer = () => document.querySelector('[data-dsh-sc-tabs-layer]')
const pinButton = () => document.querySelector('[data-dsh-sc-tab-pin]')
const gripButton = () => document.querySelector('[data-dsh-sc-tabs-grip]')
const allTabs = () => document.querySelector('[data-dsh-sc-tabs-all]')
const popup = () => document.querySelector('[data-dsh-sc-tabs-popup]')
const option = id => popup()?.querySelector(`[data-dsh-sc-option-open="${id}"]`)
const optionClose = id => popup()?.querySelector(`[data-dsh-sc-option-close="${id}"]`)
const press = (node, key) => node.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))

const visibleIds = () => Array.from(document.querySelectorAll('[data-dsh-sc-tab]'), node => node.dataset.dshScTab)
const child = { id: 'child', displayTitle: 'Worker', origin: 'subagent', parentId: 'a', cwd: '/isolated' }
const showChildren = { showSubagentTabs: true }

async function renderTabs(root, element, list, config = {}) {
  await act(async () => root.render(React.cloneElement(element, {
    config: core.normalizeConfig(config), useSessions: select => select(list),
  })))
  await flush(10)
}

test('Activity switch changes the live runtime, respects the master switch and resets to hidden', async () => {
  dom.window.localStorage.clear()
  assert.equal(core.normalizeConfig({ showSubagentTabs: 'true' }).showSubagentTabs, false)
  assert.equal(core.DICTS.en['setting.showSubagentTabs'], 'Show subagent tabs')
  const { element, stores, calls } = createHarness({ byId: { ...baseList.byId, a: { origin: 'subagent' } } })
  stores.tabs.set({ ids: ['b'] })
  const snapshot = core.createStore(null, element.props.form.getSnapshot())
  let resets
  const form = {
    ...snapshot,
    set(key, value) {
      snapshot.set(prev => ({ ...prev, value: { ...prev.value, [key]: value } }))
      return true
    },
    mutate(ops) {
      resets = ops
      snapshot.set(prev => ({ ...prev, value: {} }))
      return true
    },
  }
  const root = await mount(React.createElement(React.Fragment, null,
    React.createElement(core.SettingsPage, { form, stores, initialCategory: 'activity' }),
    React.createElement(core.SessionControlRuntime, { ...element.props, form }),
  ), setupDom())
  const toggle = key => document.querySelector(`[data-dsh-sc-setting="${key}"] [role=switch]`)
  try {
    const control = toggle('showSubagentTabs')
    assert.equal(control.getAttribute('aria-checked'), 'false')
    assert.equal(control.getAttribute('aria-label'), '显示子代理标签页')
    assert.equal(control.closest('[data-dsh-sc-setting]').previousElementSibling.dataset.dshScSetting, 'sessionTabs')
    assert.deepEqual(visibleIds(), ['b'])
    assert.equal(addCurrent(), null)
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(TABS_KEY)), { ids: ['b'] }, 'mounting with a hidden subagent does not rewrite tabs')
    await act(async () => click(control))
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(TABS_KEY)), { ids: ['b', 'a'] }, 'enabling collects the current uncollected subagent and persists it')
    assert.equal(tabOpen('a').getAttribute('aria-current'), 'true')
    await act(async () => click(tabClose('a')))
    assert.ok(addCurrent())
    await act(async () => click(toggle('showSubagentTabs')))
    assert.equal(addCurrent(), null)
    await act(async () => click(toggle('showSubagentTabs')))
    assert.equal(tabOpen('a'), null, 'a closed shortcut is not restored by a preference change')
    await act(async () => click(addCurrent()))
    await act(async () => click(toggle('sessionTabs')))
    assert.equal(tabBar(), null)
    assert.equal(toggle('showSubagentTabs'), null)
    await act(async () => click(toggle('sessionTabs')))
    assert.ok(tabOpen('a'))
    await act(async () => click([...document.querySelectorAll('[data-segmented] button')].find(el => el.textContent === '高级设置')))
    await act(async () => click(document.querySelector('[data-dsh-sc-setting="reset"] button')))
    assert.ok(resets.some(item => item.op === 'unset' && item.path[0] === 'showSubagentTabs'))
    assert.deepEqual(visibleIds(), ['b'])
    assert.deepEqual(stores.tabs.getSnapshot(), { ids: ['b', 'a'] })
    assert.deepEqual(calls, { open: ['b'], archive: [], cancel: [] })
  } finally { await unmount(root) }
})

test('only opted-in tabs discover a retained byId-only child; refresh uses the last match without a catalog scan', async () => {
  dom.window.localStorage.clear()
  const { element, stores, calls } = createHarness()
  const root = await mount(element, setupDom())
  let scans = 0
  const retained = () => {
    const list = listWithCurrent(null)
    list.byId.child = { ...child, retainedBy: { mainView: 1 }, running: true }
    list.byId = new Proxy(list.byId, { ownKeys(target) { scans++; return Reflect.ownKeys(target) } })
    return list
  }
  try {
    await renderTabs(root, element, retained())
    assert.equal(addCurrent(), null)
    assert.deepEqual(stores.tabs.getSnapshot(), { ids: ['a'] })
    await renderTabs(root, element, retained(), { ...showChildren, sessionTabs: false })
    assert.equal(scans, 0, 'tabs do not scan byId for hidden child sessions unless opted in')
    assert.equal(tabBar(), null)
    await renderTabs(root, element, retained(), showChildren)
    assert.equal(tabOpen('child').getAttribute('aria-current'), 'true')
    assert.ok(tabOpen('child').textContent.includes('Worker'))
    assert.ok(tabOpen('child').querySelector('.dsh-sc-status-glyph'))
    assert.equal(stores.visited.getSnapshot().seen.child, undefined)
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="child"]'), null)
    await act(async () => click(allTabs()))
    await renderTabs(root, element, retained(), showChildren)
    assert.equal(scans, 1, 'opt-in discovery scans once; the last-match refresh reuses the retained child')
    assert.equal(option('child').getAttribute('aria-current'), 'true', 'a metadata refresh does not dismiss All tabs')
    await renderTabs(root, element, retained())
    assert.equal(popup(), null)
    assert.deepEqual(visibleIds(), ['a'])
    assert.equal(addCurrent(), null)
    assert.deepEqual(calls, { open: [], archive: [], cancel: [] })
  } finally { await unmount(root) }
})

test('legacy saved tabs use exact origin first, local address only for missing origin and retain unknown IDs', async () => {
  dom.window.localStorage.clear()
  const ids = ['a', 'child', 'nested', 'b', 'c', 'side', 'absent', 'fallback']
  dom.window.localStorage.setItem(TABS_KEY, JSON.stringify({ ids }))
  const { element, stores } = createHarness({ byId: {
    a: { origin: 'fork', parentId: 'p' }, b: { origin: 'rewind', parentId: 'a' },
    c: { parentId: 'b', displayTitle: 'agent-43' }, side: { origin: 'side', parentId: 'a' },
    child, nested: { ...child, id: 'nested', parentId: 'child' }, unrelated: { id: 'unrelated' },
    absent: { displayTitle: 'Absent', blank: false }, fallback: { displayTitle: 'Fallback', blank: false },
  } })
  const queried = new Set()
  element.props.services.sessions.subagentAddress = id => {
    queried.add(id)
    if (id === 'absent') throw new Error('temporarily unavailable')
    return { parentSessionId: 'p', childSessionId: id === 'c' ? 'another' : id, mode: 'unknown' }
  }
  let writes = 0
  stores.tabs.subscribe(() => writes++)
  const root = await mount(element, setupDom())
  try {
    assert.deepEqual(visibleIds(), ['a', 'b', 'c', 'side', 'absent'])
    assert.deepEqual(queried, new Set(['c', 'absent', 'fallback']))
    await act(async () => click(allTabs()))
    assert.deepEqual(Array.from(popup().querySelectorAll('[data-dsh-sc-option]'), node => node.dataset.dshScOption), visibleIds())
    const list = element.props.services.sessions.list.getSnapshot()
    await renderTabs(root, element, list, showChildren)
    assert.deepEqual(visibleIds(), ids)
    await renderTabs(root, element, list)
    assert.equal(writes, 0)
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(TABS_KEY)), { ids })
  } finally { await unmount(root) }
})

test('a late subagent origin collapses a lone current tab, without restoring an explicitly closed main tab', async () => {
  dom.window.localStorage.clear()
  const { element, stores } = createHarness()
  stores.tabs.set({ ids: ['a', 'b'] })
  const root = await mount(element, setupDom())
  try {
    assert.ok(tabOpen('b'))
    const late = listWithCurrent('a')
    late.byId.b.origin = 'subagent'
    await renderTabs(root, element, late)
    assert.equal(tabBar(), null)
    assert.deepEqual(stores.tabs.getSnapshot(), { ids: ['a', 'b'] })
    await renderTabs(root, element, late, showChildren)
    await act(async () => click(tabClose('a')))
    await renderTabs(root, element, late)
    await renderTabs(root, element, late, showChildren)
    assert.deepEqual(visibleIds(), ['b'])
    assert.ok(addCurrent())
  } finally { await unmount(root) }
})

test('hidden tabs free capacity before auto-collect; parked shortcuts survive reload and join without evicting main tabs', async () => {
  dom.window.localStorage.clear()
  const seven = ['b', 'c', 'd', 'e', 'f', 'g', 'h']
  const eight = [...seven, 'a']
  dom.window.localStorage.setItem(TABS_KEY, JSON.stringify({ ids: ['child', ...seven] }))
  const byId = { ...Object.fromEntries(seven.map(id => [id, { displayTitle: id.toUpperCase(), blank: false }])), ...baseList.byId, child }
  const { element, stores } = createHarness({ byId })
  let writes = 0
  stores.tabs.subscribe(() => writes++)
  const root = await mount(element, setupDom())
  try {
    assert.deepEqual(visibleIds(), eight)
    assert.equal(stores.toast.getSnapshot().message, null)
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(TABS_KEY)), { ids: eight, parked: ['child'] })
    await renderTabs(root, element, element.props.services.sessions.list.getSnapshot(), showChildren)
    assert.deepEqual(visibleIds(), [...eight, 'child'], 'the raised ceiling lets the parked shortcut join without evicting main tabs')
    assert.equal(writes, 1)
  } finally { await unmount(root) }
  const reload = createHarness({ byId, config: showChildren })
  const next = await mount(reload.element, setupDom())
  try {
    assert.deepEqual(visibleIds(), [...eight, 'child'], 'the parked shortcut survives reload alongside the main tabs')
    await act(async () => click(tabClose('b')))
    assert.deepEqual(visibleIds(), [...eight.slice(1), 'child'])
    await act(async () => click(allTabs()))
    await act(async () => click(optionClose('child')))
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(TABS_KEY)), { ids: eight.slice(1) })
    const list = reload.element.props.services.sessions.list.getSnapshot()
    await renderTabs(next, reload.element, list)
    await renderTabs(next, reload.element, list, showChildren)
    assert.equal(tabOpen('child'), null)
    assert.deepEqual(reload.calls, { open: [], archive: [], cancel: [] })
  } finally { await unmount(next) }
})

test('hidden current and menu targets cannot add, navigate or toast on a full bar; native right-click remains available', async () => {
  dom.window.localStorage.clear()
  const ids = Array.from({ length: core.TAB_LIMITS.maxTabs }, (_, index) => `s${index + 1}`)
  const byId = { ...baseList.byId, ...Object.fromEntries(ids.map(id => [id, { displayTitle: id.toUpperCase(), blank: false }])) }
  const { element, stores, calls } = createHarness({ byId })
  stores.tabs.set({ ids })
  const targets = []
  let childId = 'a'
  const queried = new Set()
  element.props.services.sessions.subagentAddress = id => {
    queried.add(id)
    if (id === childId) return { parentSessionId: 'p', childSessionId: id, mode: 'unknown' }
  }
  const root = await mount(React.cloneElement(element, {
    useContextMenu: () => ({ getTriggerProps: (target, handlers) => ({ ...handlers,
      onContextMenu: event => { event.stopPropagation(); targets.push(target) },
    }) }),
  }), setupDom())
  const more = id => document.querySelector(`.dsh-sc-row[data-session-id="${id}"] .dsh-sc-row-more`)
  const entry = () => document.querySelector('[data-menu-item="openTab"]')
  try {
    assert.equal(queried.has('b'), false, 'no lookup for unrelated rows')
    assert.equal(addCurrent(), null)
    await act(async () => click(more('a')))
    assert.equal(entry(), null)
    assert.ok(document.querySelector('[data-menu-item="annotations"]'))
    await act(async () => click(more('a')))
    await act(async () => more('a').dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true })))
    assert.deepEqual(targets, [{ kind: 'session', value: { sessionId: 'a', displayTitle: 'Alpha' } }])
    await act(async () => click(more('b')))
    assert.ok(entry())
    childId = 'b'
    await act(async () => click(entry()))
    assert.deepEqual(stores.tabs.getSnapshot(), { ids })
    assert.equal(stores.toast.getSnapshot().message, null)
    assert.deepEqual(calls, { open: [], archive: [], cancel: [] })
    await renderTabs(root, element, baseList, showChildren)
    await act(async () => click(more('b')))
    assert.ok(entry())
  } finally { await unmount(root) }
})

function stubViewport(width, height) {
  Object.defineProperty(document.documentElement, 'clientWidth', { value: width, configurable: true })
  Object.defineProperty(document.documentElement, 'clientHeight', { value: height, configurable: true })
}

test('compact tabs reserve the close target, reveal it on hover/focus or touch, and accept middle clicks', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element, calls } = createHarness()
  stores.tabs.set({ ids: ['b', 'a', 'c'] })
  const root = await mount(element, container)
  try {
    const css = source.slice(source.indexOf('.dsh-sc-tabs-layer {'), source.indexOf('.dsh-sc-icon-btn {', source.indexOf('.dsh-sc-tabs-layer {')))
    assert.match(css, /dsh-sc-strip-tab\.is-active \.dsh-sc-tab-btn[^{}]+\{ font-weight: 400/)
    assert.match(css, /\.dsh-sc-strip-tab\.is-active, \.dsh-sc-tabs-option\.is-active \{ color: var\(--dsh-sc-text\); background: var\(--dsh-sc-hover\); \}/)
    assert.doesNotMatch(css, /inset 0 -2px var\(--tab-accent\)/, 'the active tab uses the neutral hover fill instead of a persistent accent underline')
    assert.match(css, /\.dsh-sc-strip-tab \.dsh-sc-tab-close \{ opacity: 0; pointer-events: none;/)
    assert.match(css, /:is\(\.is-active, :hover, :focus-within\) \.dsh-sc-tab-close \{ opacity: 1; pointer-events: auto;/)
    assert.match(css, /\(hover: none\), \(pointer: coarse\)[\s\S]+opacity: 1; pointer-events: auto/)
    assert.doesNotMatch(css, /scrollbar-width: none/)
    assert.match(css, /overflow-x: auto; overflow-y: hidden;[\s\S]*scrollbar-width: thin;/)
    tabOpen('b').focus()
    press(tabOpen('b'), 'ArrowRight')
    assert.equal(document.activeElement, tabOpen('a'))
    tabClose('b').focus()
    assert.equal(document.activeElement, tabClose('b'), 'secondary action stays keyboard reachable')
    assert.ok(tabClose('b').getAttribute('aria-label').includes('Beta'))
    assert.ok(pinButton().querySelector('svg') && gripButton().querySelector('svg') && allTabs().querySelector('svg'))
    await act(async () => {
      tabOpen('c').dispatchEvent(pointerEvent('auxclick', { button: 2 }))
      const down = pointerEvent('mousedown', { button: 1 })
      tabOpen('a').dispatchEvent(down)
      assert.equal(down.defaultPrevented, true, 'no native middle-click auto-scroll')
      tabOpen('a').dispatchEvent(pointerEvent('auxclick', { button: 1 }))
    })
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b', 'c'])
    assert.ok(addCurrent())
    assert.deepEqual(calls, { open: ['b'], archive: [], cancel: [] }, 'closing the current tab prefers returning to the most recent valid other tab')
  } finally {
    await unmount(root)
  }
})

test('keyboard strip closes move focus to a visible neighbor, switch only after closing current, and never steal pointer focus', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element, calls } = createHarness()
  stores.tabs.set({ ids: ['b', 'a', 'c'] })
  const root = await mount(element, container)
  const activate = async (id, key) => {
    const button = tabClose(id)
    button.focus()
    await act(async () => {
      // jsdom doesn't synthesize a button's detail=0 click on Enter down / Space up.
      const down = press(button, key)
      if (key === 'Enter' && down) click(button)
      const up = button.dispatchEvent(new dom.window.KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }))
      if (key === ' ' && down && up) click(button)
    })
  }
  try {
    await activate('a', 'Enter')
    assert.equal(document.activeElement, tabOpen('c'))
    assert.deepEqual(calls.open, ['b'], 'closing the current shortcut returns to a valid other tab')
    assert.ok(addCurrent(), 'the closed shortcut can be added back')
    await activate('c', ' ')
    assert.equal(document.activeElement, tabOpen('b'), 'the last remaining shortcut is still reachable')
    await activate('b', 'Enter')
    assert.equal(tabBar(), null)

    await act(async () => { stores.tabs.set({ ids: ['b', 'a', 'c'] }) })
    tabClose('b').focus()
    await act(async () => { tabClose('b').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 })) })
    assert.ok(!tabBar().contains(document.activeElement), 'a pointer click does not redirect focus to the strip')
    const editor = document.createElement('textarea')
    document.querySelector('[data-conversation-content]').appendChild(editor)
    editor.focus()
    await act(async () => { click(tabClose('a')) })
    assert.equal(document.activeElement, editor, 'an unfocused synthetic click leaves the editor alone')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['c'])
    assert.deepEqual(calls, { open: ['b', 'c'], archive: [], cancel: [] }, 'closing the current shortcut again returns to the remaining valid tab')
  } finally {
    await unmount(root)
  }
})

test('narrow measured track prioritizes the current tab and lists all titles and states in saved order', async () => {
  dom.window.localStorage.clear()
  stubViewport(1000, 680)
  const container = setupDom()
  const long = 'Beta · ' + 'long-title-'.repeat(16)
  const extras = Object.fromEntries(['s3', 's4', 's5', 's6', 's7'].map(id => [id, { displayTitle: id.toUpperCase(), blank: false }]))
  const { stores, element, calls } = createHarness({
    byId: { ...extras, a: {}, b: { displayTitle: long }, c: {} },
    statuses: new Map([['b', { pendingInteraction: { kind: 'approval' }, running: true }]]),
    archivedSessionIds: ['c'],
  })
  const saved = ['c', 'b', 's3', 's4', 's5', 's6', 's7', 'a']
  stores.tabs.set({ ids: saved })
  stubRect(conversationHeader(), { left: 200, top: 32, right: 420, bottom: 72, width: 220, height: 40 })
  const root = await mount(element, container)
  try {
    assert.equal(tabBar().querySelectorAll('[data-dsh-sc-tab]').length, 1)
    assert.equal(tabOpen('a').getAttribute('aria-current'), 'true')
    assert.equal(tabOpen('b'), null)
    assert.ok(allTabs().classList.contains('has-overflow'))
    assert.ok(allTabs().getAttribute('aria-label').includes('7'))
    tabOpen('a').focus()
    press(tabOpen('a'), 'ArrowRight')
    assert.equal(document.activeElement, allTabs())
    await act(async () => { press(allTabs(), 'ArrowDown') })
    assert.equal(allTabs().getAttribute('aria-expanded'), 'true')
    assert.ok(document.querySelector('[data-shell-overlay]').contains(popup()))
    assert.equal(popup().closest('.dsh-sc-strip-tabs'), null)
    assert.equal(document.activeElement, option('a'))
    assert.deepEqual(Array.from(popup().querySelectorAll('[data-dsh-sc-option]'), el => el.dataset.dshScOption), saved)
    assert.equal(option('b').textContent, long)
    assert.ok(option('b').querySelector('.dsh-sc-status-glyph[data-dsh-sc-status-icon="pending"]'))
    assert.ok(option('b').getAttribute('aria-label').includes(t('dock.pending')))
    assert.ok(option('a').getAttribute('aria-label').includes(t('state.running')))
    assert.equal(option('a').getAttribute('aria-current'), 'true')
    assert.equal(option('c').disabled, true)
    assert.equal(option('c').textContent, 'Gamma', 'archived shortcuts keep their available title even when the sidebar hides them')
    press(option('a'), 'Home')
    assert.equal(document.activeElement, option('b'), 'keyboard navigation skips disabled archived switches')
    press(option('b'), 'ArrowDown')
    assert.equal(document.activeElement, option('s3'))
    await act(async () => { press(option('s3'), 'Escape') })
    assert.equal(popup(), null)
    assert.equal(document.activeElement, allTabs())
    await act(async () => { click(allTabs()) })
    await act(async () => { click(option('c')); click(optionClose('c')) })
    assert.deepEqual(calls.open, [], 'closing an archived shortcut does not switch sessions')
    assert.deepEqual(stores.tabs.getSnapshot().ids, saved.slice(1))
    assert.equal(popup(), null)
    assert.equal(document.activeElement, allTabs())
    await act(async () => { click(allTabs()) })
    await act(async () => { click(option('b')) })
    assert.deepEqual(calls.open, ['b'])
    assert.equal(popup(), null)
    await switchCurrent(root, element, 'b')
    assert.equal(tabOpen('b').getAttribute('aria-current'), 'true')
    assert.deepEqual(stores.tabs.getSnapshot().ids, saved.slice(1), 'making a hidden item visible never reorders the store')
    const observer = resizeSpy.find(item => item.targets.has(tabsLayer()))
    Object.defineProperty(tabsLayer(), 'offsetWidth', { value: 790, configurable: true })
    await act(async () => { observer.emit() })
    assert.equal(tabBar().querySelectorAll('[data-dsh-sc-tab]').length, 7)
    assert.equal(allTabs().classList.contains('has-overflow'), false)
    assert.equal(resizeSpy.find(item => item.targets.has(tabsLayer())), observer)
  } finally {
    await unmount(root)
  }
})

test('all-tabs popup flips and clamps on resize, dismisses outside, and cleans up on navigation, drag and disable', async () => {
  dom.window.localStorage.clear()
  stubViewport(320, 400)
  const container = setupDom()
  const { stores, element } = createHarness()
  stores.tabs.set({ ids: ['b', 'c', 'a'] })
  stores.tabsLayout.set({ pinned: false, x: 800, y: 800 })
  const root = await mount(element, container)
  const open = async () => {
    await act(async () => { click(allTabs()) })
    assert.ok(popup())
  }
  const blurCount = () => clientWindow.listeners.get('blur')?.size || 0
  const baseline = blurCount()
  try {
    await open()
    assert.equal(blurCount(), baseline + 1)
    assert.ok(popup().style.bottom, 'a bottom-edge popup opens upward')
    assert.equal(popup().style.width, '304px')
    assert.equal(parseFloat(popup().style.left) + parseFloat(tabsLayer().style.left), 8)
    assert.ok(parseFloat(popup().style.maxHeight) < 370)
    stubViewport(280, 320)
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(popup().style.width, '264px')
    await act(async () => { document.body.dispatchEvent(pointerEvent('pointerdown')) })
    assert.equal(popup(), null)
    assert.equal(blurCount(), baseline)
    await open()
    await act(async () => { pinButton().focus() })
    assert.equal(popup(), null)
    assert.equal(document.activeElement, pinButton(), 'outside focus is not stolen')
    await open()
    await act(async () => { clientWindow.listeners.get('blur').forEach(fn => fn()) })
    assert.equal(popup(), null)
    await open()
    await switchCurrent(root, element, 'b')
    assert.equal(popup(), null)
    await open()
    const width = parseFloat(tabsLayer().style.width)
    stubRect(tabsLayer(), { left: 280 - width, top: 290, right: 280, bottom: 320, width, height: 30 })
    await act(async () => {
      gripButton().dispatchEvent(pointerEvent('pointerdown', { clientX: 265, clientY: 305 }))
      gripButton().dispatchEvent(pointerEvent('pointermove', { clientX: 305, clientY: 340 }))
      gripButton().dispatchEvent(pointerEvent('pointerup'))
    })
    assert.equal(popup(), null)
    assert.equal(blurCount(), baseline)
    assert.equal(stores.tabsLayout.getSnapshot().x + parseFloat(tabsLayer().style.width), 280, 'same-frame drag commits clamped coordinates')
    await open()
    await switchCurrent(root, element, 'b', { config: core.normalizeConfig({ sessionTabs: false }) })
    assert.equal(popup(), null)
    assert.equal(blurCount(), baseline)
    assert.equal(tabBar(), null)
  } finally {
    await unmount(root)
    stubViewport(1200, 800)
  }
})

test('the pinned strip renders into the shell overlay outside the sidebar and follows the header rect', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const container = setupDom()
  const { stores, element } = createHarness()
  stores.tabs.set({ ids: ['b'] })
  const root = await mount(element, container)
  try {
    const layer = tabsLayer()
    assert.ok(layer, 'the strip renders while pinned and a header exists')
    const overlay = document.querySelector('[data-shell-overlay]')
    assert.ok(overlay.contains(layer), 'the strip lives inside the shell overlay portal')
    assert.equal(layer.closest('.dsh-sc-sidebar'), null, 'the strip is no longer inside the sidebar')
    const header = conversationHeader()
    const decoy = document.querySelectorAll('body > header[data-window-drag]')[0]
    assert.notEqual(decoy, header, 'the fake DOM places an unrelated page header before the conversation one')
    stubRect(decoy, { left: 0, top: 0, right: 1200, bottom: 40, width: 1200, height: 40 })
    stubRect(header, { left: 200, top: 40, right: 800, bottom: 72, width: 600, height: 32 })
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(layer.style.left, '200px', 'the strip left edge follows the header left edge')
    assert.notEqual(layer.style.left, '0px', 'the strip tracks the conversation header, not the decoy page header')
    assert.equal(layer.style.top, '72px', 'the strip top edge follows the header bottom edge')
    assert.equal(layer.style.width, '600px', 'the strip spans the main column width')
    const scroller = document.querySelector('[data-conversation-scroll]')
    assert.equal(scroller.style.paddingTop, '', 'no reservation while the measured height is unknown')
    Object.defineProperty(layer, 'offsetHeight', { value: 32, configurable: true })
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(scroller.style.paddingTop, '32px', 'the pinned strip reserves its real height on the conversation scroller')
    stubRect(header, { left: 320, top: 40, right: 900, bottom: 72, width: 580, height: 32 })
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(layer.style.left, '320px', 'header moves are tracked')
    await unmount(root)
    assert.equal(scroller.style.paddingTop, '', 'unmounting restores the original scroller padding')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b', 'a'], 'auto-collected tab data is untouched by the layout layer')
  } finally {
    await unmount(root)
  }
})

test('unpinning floats the strip, persists layout, clamps on reload, and pins back to the top', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const container = setupDom()
  const { stores, element } = createHarness()
  stores.tabs.set({ ids: ['b'] })
  stubRect(conversationHeader(), { left: 250, top: 32, right: 1100, bottom: 72, width: 850, height: 40 })
  stubRect(document.querySelector('[data-conversation-scroll]'), { left: 250, top: 72, right: 1100, bottom: 620, width: 850, height: 548 })
  const root = await mount(element, container)
  try {
    const layer = tabsLayer()
    assert.ok(layer.classList.contains('is-pinned'), 'the strip starts pinned')
    assert.equal(pinButton().getAttribute('aria-pressed'), 'true')
    await act(async () => { click(pinButton()) })
    await flush()
    const layout = stores.tabsLayout.getSnapshot()
    assert.equal(layout.pinned, false, 'the pin button unpins into floating mode')
    assert.equal(typeof layout.x, 'number', 'a floating position is stored')
    assert.equal(layout.x + parseFloat(tabsLayer().style.width), 1092, 'initial float aligns with the column right inset')
    assert.equal(layout.y, 84, 'first float clears the native header and stays high above the input')
    assert.ok(tabsLayer().classList.contains('is-floating'), 'the strip renders as floating')
    assert.equal(pinButton().getAttribute('aria-pressed'), 'false')
    await act(async () => { click(pinButton()) })
    await flush()
    assert.equal(stores.tabsLayout.getSnapshot().pinned, true, 'the pin button pins the strip back to the top')
    assert.equal(stores.tabsLayout.getSnapshot().x, layout.x, 'the last floating position is kept for the next unpin')
    assert.equal(JSON.parse(dom.window.localStorage.getItem(TABS_LAYOUT_KEY)).pinned, true, 'layout persists in localStorage')
    await unmount(root)

    dom.window.localStorage.setItem(TABS_LAYOUT_KEY, JSON.stringify({ pinned: false, x: 99999, y: 99999 }))
    const second = createHarness()
    const root2 = await mount(second.element, setupDom())
    try {
      const floating = tabsLayer()
      assert.ok(floating.classList.contains('is-floating'), 'a saved floating layout restores as floating')
      assert.equal(parseFloat(floating.style.left) + parseFloat(floating.style.width), 1200, 'the entire strip stays on screen')
      assert.equal(floating.style.top, '770px', 'an out-of-window y clamps to the viewport minus the bar height')
      stubViewport(320, 250)
      await act(async () => { dispatchResize() })
      await flush()
      assert.equal(parseFloat(floating.style.left) + parseFloat(floating.style.width), 320, 're-clamps after viewport-only changes')
      assert.equal(floating.style.top, '220px')
      stubViewport(1200, 800)
    } finally {
      await unmount(root2)
    }
  } finally {
    await unmount(root)
  }
})

test('dragging the grip converts the pinned strip into a clamped floating strip; tiny moves do not', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const container = setupDom()
  const { stores, element } = createHarness()
  stores.tabs.set({ ids: ['b'] })
  const root = await mount(element, container)
  try {
    const grip = gripButton()
    assert.ok(grip, 'the strip exposes a drag grip')
    await act(async () => {
      grip.dispatchEvent(pointerEvent('pointerdown', { clientX: 10, clientY: 10 }))
      grip.dispatchEvent(pointerEvent('pointermove', { clientX: 11, clientY: 11 }))
      grip.dispatchEvent(pointerEvent('pointerup', { clientX: 11, clientY: 11 }))
    })
    await flush()
    assert.equal(stores.tabsLayout.getSnapshot().pinned, true, 'a sub-threshold drag never converts the strip')
    await act(async () => {
      grip.dispatchEvent(pointerEvent('pointerdown', { clientX: 10, clientY: 10 }))
      grip.dispatchEvent(pointerEvent('pointermove', { clientX: 60, clientY: 40 }))
    })
    await flush()
    assert.ok(tabsLayer().classList.contains('is-floating'), 'a real drag converts the pinned strip to floating live')
    await act(async () => {
      grip.dispatchEvent(pointerEvent('pointerup', { clientX: 60, clientY: 40 }))
    })
    await flush()
    const layout = stores.tabsLayout.getSnapshot()
    assert.equal(layout.pinned, false, 'the converted position persists on pointer up')
    assert.equal(layout.x, 50, 'the stored x follows the drag delta from the strip origin')
    assert.equal(layout.y, 30, 'the stored y follows the drag delta from the strip origin')
    assert.equal(JSON.parse(dom.window.localStorage.getItem(TABS_LAYOUT_KEY)).x, 50, 'the floating position persists')
    await act(async () => { click(pinButton()) })
    await flush()
    assert.equal(stores.tabsLayout.getSnapshot().pinned, true, 'pinning back still works after a drag')
    await act(async () => { click(pinButton()) })
    assert.equal(tabsLayer().style.left, '50px', 'unpinning again restores the user-selected location')
    assert.equal(tabsLayer().style.top, '30px')
    const width = parseFloat(tabsLayer().style.width)
    await act(async () => { click(tabClose('b')) })
    assert.ok(parseFloat(tabsLayer().style.width) < width, 'floating width adapts to a single remaining tab')
    await act(async () => { click(pinButton()) })
    assert.equal(tabBar(), null, 're-pinning a single current tab collapses the strip')
  } finally {
    await unmount(root)
  }
})

test('Escape during a drag cancels the move without corrupting layout', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const container = setupDom()
  const { stores, element } = createHarness()
  stores.tabs.set({ ids: ['b'] })
  const root = await mount(element, container)
  try {
    const grip = gripButton()
    await act(async () => {
      grip.dispatchEvent(pointerEvent('pointerdown', { clientX: 10, clientY: 10 }))
      grip.dispatchEvent(pointerEvent('pointermove', { clientX: 90, clientY: 60 }))
    })
    await flush()
    const escape = new dom.window.Event('keydown', { bubbles: true })
    Object.defineProperty(escape, 'key', { value: 'Escape' })
    await act(async () => {
      clientWindow.listeners.get('keydown')?.forEach(fn => fn(escape))
      grip.dispatchEvent(pointerEvent('pointerup', { clientX: 90, clientY: 60 }))
    })
    await flush()
    assert.equal(stores.tabsLayout.getSnapshot().pinned, true, 'an Escape-cancelled drag keeps the strip pinned')
    assert.ok(tabsLayer().classList.contains('is-pinned'), 'the strip snaps back to its pinned position')
    await act(async () => {
      grip.dispatchEvent(pointerEvent('pointerdown', { clientX: 10, clientY: 10 }))
      grip.dispatchEvent(pointerEvent('pointermove', { clientX: 60, clientY: 40 }))
      grip.dispatchEvent(pointerEvent('pointerup', { clientX: 60, clientY: 40 }))
    })
    await flush()
    assert.equal(stores.tabsLayout.getSnapshot().pinned, false, 'the grip still works after a cancelled drag')
  } finally {
    await unmount(root)
  }
})

test('only an open AppFrame drawer blocks the strip; attribute-only toggles release and restore padding', async () => {
  dom.window.localStorage.clear()
  stubViewport(640, 800)
  const container = setupDom()
  const frame = document.createElement('div')
  frame.setAttribute('data-sidebar-drawer', 'true')
  frame.setAttribute('data-sidebar-collapsed', 'true')
  frame.innerHTML = '<div data-sidebar-mask aria-hidden="true"></div>'
  frame.append(document.querySelector('#native-parent'), conversationHeader().parentElement, document.querySelector('[data-shell-overlay]'))
  document.body.appendChild(frame)
  stubRect(frame, { left: 0, top: 0, right: 640, bottom: 800, width: 640, height: 800 })
  stubRect(conversationHeader(), { left: 0, top: 0, right: 640, bottom: 40, width: 640, height: 40 })
  const scroller = document.querySelector('[data-conversation-scroll]')
  scroller.style.paddingTop = '6px'
  const { stores, element } = createHarness()
  stores.tabs.set({ ids: ['b', 'a'] })
  // SidebarRoot keeps wide=true for drawer content even when the drawer is closed.
  const root = await mount(element, container)
  const measure = async () => {
    assert.ok(tabsLayer(), 'a collapsed drawer leaves the strip visible')
    Object.defineProperty(tabsLayer(), 'offsetHeight', { value: 30, configurable: true })
    await act(async () => { resizeSpy.find(item => item.targets.has(tabsLayer())).emit() })
    assert.equal(scroller.style.paddingTop, '30px')
    await flush(10)
  }
  try {
    await measure()
    frame.removeAttribute('data-sidebar-collapsed')
    await flush(10)
    assert.equal(tabsLayer(), null)
    assert.equal(scroller.style.paddingTop, '6px')
    await flush(10)
    frame.setAttribute('data-sidebar-collapsed', 'true')
    await flush(10)
    await measure()
    frame.removeAttribute('data-sidebar-collapsed')
    await flush(10)
    assert.equal(tabsLayer(), null)
    await flush(10)
    frame.removeAttribute('data-sidebar-drawer')
    await flush(10)
    assert.ok(tabsLayer(), 'an expanded non-drawer sidebar never blocks the strip')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b', 'a'])
  } finally {
    await unmount(root)
    stubViewport(1200, 800)
  }
  assert.equal(scroller.style.paddingTop, '6px')
})

test('an active global panel hides the strip and clears the scroll reservation', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const container = setupDom()
  const { stores, element } = createHarness()
  stores.tabs.set({ ids: ['b'] })
  const root = await mount(element, container)
  try {
    const layer = tabsLayer()
    assert.ok(layer)
    const panel = document.createElement('div')
    panel.setAttribute('data-global-panel', '')
    stubRect(panel, { left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800 })
    document.body.appendChild(panel)
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(tabsLayer(), null, 'the strip hides while the global panel is active')
    assert.equal(document.querySelector('[data-conversation-scroll]').style.paddingTop, '', 'the scroll reservation clears too')
    panel.remove()
    await act(async () => { dispatchResize() })
    await flush()
    assert.ok(tabsLayer(), 'the strip returns when the panel closes')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b', 'a'], 'tab data survives the hide/restore cycle')
  } finally {
    await unmount(root)
  }
})

test('a missing overlay or header hides the strip safely; floating mode survives without a header', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const container = setupDom()
  const { stores, element } = createHarness()
  stores.tabs.set({ ids: ['b'] })
  const root = await mount(element, container)
  try {
    assert.ok(tabsLayer())
    const overlay = document.querySelector('[data-shell-overlay]')
    overlay.remove()
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(tabsLayer(), null, 'no overlay means no strip and no crash')
    overlay.setAttribute('data-shell-overlay', '')
    document.body.appendChild(overlay)
    conversationHeader().remove()
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(tabsLayer(), null, 'a pinned strip without a header hides instead of guessing a position')
    await act(async () => { stores.tabsLayout.set({ pinned: false, x: 100, y: 100 }) })
    await flush()
    assert.ok(tabsLayer(), 'a floating strip still renders without a header')
    assert.equal(tabsLayer().style.left, '100px')
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b', 'a'], 'tabs data is untouched')
  } finally {
    await unmount(root)
  }
})

test('the layout store sanitizes corrupt data and defaults to pinned', () => {
  dom.window.localStorage.clear()
  assert.deepEqual(core.sanitizeTabsLayoutState(null), { pinned: true, x: null, y: null })
  assert.deepEqual(core.sanitizeTabsLayoutState('junk'), { pinned: true, x: null, y: null })
  assert.deepEqual(core.sanitizeTabsLayoutState({ pinned: 'yes', x: '12', y: Number.NaN }), { pinned: true, x: null, y: null })
  assert.deepEqual(core.sanitizeTabsLayoutState({ pinned: false, x: 12.5, y: -3 }), { pinned: false, x: 12.5, y: -3 })
  const recovered = core.createStore(TABS_LAYOUT_KEY, { pinned: true, x: null, y: null }, { deserialize: core.sanitizeTabsLayoutState })
  assert.deepEqual(recovered.getSnapshot(), { pinned: true, x: null, y: null }, 'an unreadable layout falls back to pinned')
})

function isolatedLayer(store) {
  return React.createElement(core.SessionTabsOverlayLayer, {
    tabs: {
      ids: ['a', 'b'],
      rowsById: new Map([['a', { id: 'a', title: 'Alpha', running: true }]]),
      archivedIds: new Set(),
      runningIds: new Set(['a']),
      currentId: 'a',
      canAddCurrent: false,
    },
    t,
    layoutStore: store,
  })
}

const isolatedStore = () => core.createStore(
  TABS_LAYOUT_KEY,
  { pinned: true, x: null, y: null },
  { deserialize: core.sanitizeTabsLayoutState },
)

test('the strip never follows an unrelated page header in floating or pinned mode', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  setupDom()
  const store = isolatedStore()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = await mount(isolatedLayer(store), container)
  try {
    stubRect(conversationHeader(), { left: 240, top: 30, right: 840, bottom: 62, width: 600, height: 32 })
    await act(async () => { dispatchResize() })
    await flush()
    const layer = tabsLayer()
    assert.ok(layer, 'the pinned strip renders against the conversation header')
    assert.equal(layer.style.left, '240px', 'the pinned strip uses the conversation header rect')
    assert.equal(layer.getAttribute('data-window-drag-exclude'), '', 'the strip opts out of the macOS window-drag region')
    await act(async () => { store.set({ pinned: false, x: 100, y: 100 }) })
    await flush()
    assert.ok(tabsLayer(), 'floating still renders on a session page')
    // A page without conversation content (global settings etc.) must hide
    // the strip in both modes.
    document.querySelector('[data-conversation-content]').remove()
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(tabsLayer(), null, 'floating hides on a non-session page')
    await act(async () => { store.set({ pinned: true, x: null, y: null }) })
    await flush()
    assert.equal(tabsLayer(), null, 'pinned hides on a non-session page too')
  } finally {
    await unmount(root)
  }
})

test('dragging never reinstalls observers or rescans the document', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  setupDom()
  const store = isolatedStore()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = await mount(isolatedLayer(store), container)
  try {
    await flush(10)
    const before = { ...moSpy }
    assert.ok(before.observe > 0, 'the strip installs its observers on mount')
    const grip = gripButton()
    await act(async () => {
      grip.dispatchEvent(pointerEvent('pointerdown', { clientX: 10, clientY: 10 }))
      for (let step = 0; step < 6; step += 1) {
        grip.dispatchEvent(pointerEvent('pointermove', { clientX: 20 + step * 10, clientY: 15 + step * 5 }))
      }
    })
    await flush()
    assert.equal(moSpy.created, before.created, 'no new MutationObserver is created during pointermove frames')
    assert.equal(moSpy.observe, before.observe, 'pointermove frames never re-observe the document')
    assert.equal(moSpy.disconnect, before.disconnect, 'pointermove frames never disconnect the observers')
    await act(async () => { grip.dispatchEvent(pointerEvent('pointerup', { clientX: 80, clientY: 45 })) })
    await flush()
    assert.equal(store.getSnapshot().pinned, false, 'the drag itself still commits its layout')
  } finally {
    await unmount(root)
    container.remove()
  }
})

test('the strip follows header size changes via ResizeObserver and transitions via transitionend', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  setupDom()
  const store = isolatedStore()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = await mount(isolatedLayer(store), container)
  try {
    const header = conversationHeader()
    const scroller = document.querySelector('[data-conversation-scroll]')
    const observer = resizeSpy.filter(item => item.targets.has(header) && item.targets.has(scroller)).at(-1)
    assert.ok(observer, 'the strip observes both the conversation header and its scroller')
    stubRect(header, { left: 300, top: 30, right: 900, bottom: 70, width: 600, height: 40 })
    await act(async () => { observer.emit() })
    await flush()
    const layer = tabsLayer()
    assert.ok(layer)
    assert.equal(layer.style.left, '300px', 'a ResizeObserver callback re-anchors the strip')
    stubRect(header, { left: 420, top: 30, right: 1000, bottom: 64, width: 580, height: 34 })
    await act(async () => {
      header.dispatchEvent(new dom.window.Event('transitionend', { bubbles: true }))
    })
    await flush()
    assert.equal(tabsLayer().style.left, '420px', 'a transitionend re-anchors the strip without polling')
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(tabsLayer().style.width, '580px', 'the strip keeps tracking after the transition burst ends')
  } finally {
    await unmount(root)
    container.remove()
  }
})

test('a host padding write during the reservation is never overwritten by the stale previous value', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  setupDom()
  const store = isolatedStore()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = await mount(isolatedLayer(store), container)
  let mounted = true
  try {
    const scroller = document.querySelector('[data-conversation-scroll]')
    Object.defineProperty(tabsLayer(), 'offsetHeight', { value: 38, configurable: true })
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(scroller.style.paddingTop, '38px', 'the strip reserves its height on its own scroller')
    scroller.style.paddingTop = '12px'
    const panel = document.createElement('div')
    panel.setAttribute('data-global-panel', '')
    stubRect(panel, { left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800 })
    document.body.appendChild(panel)
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(tabsLayer(), null, 'the strip hides while the panel is open')
    assert.equal(scroller.style.paddingTop, '12px', 'the host override survives the release')
    panel.remove()
    await act(async () => { dispatchResize() })
    await flush()
    Object.defineProperty(tabsLayer(), 'offsetHeight', { value: 38, configurable: true })
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(scroller.style.paddingTop, '38px', 'the reservation re-applies to the same scroller')
    await unmount(root)
    mounted = false
    assert.equal(scroller.style.paddingTop, '12px', 'unmount restores the value present before our last write')
  } finally {
    if (mounted) await unmount(root)
  }
})

test('unmounting mid-drag drops every listener and never corrupts state or remounts', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  setupDom()
  const store = isolatedStore()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = await mount(isolatedLayer(store), container)
  const grip = gripButton()
  await act(async () => {
    grip.dispatchEvent(pointerEvent('pointerdown', { clientX: 10, clientY: 10 }))
    grip.dispatchEvent(pointerEvent('pointermove', { clientX: 70, clientY: 40 }))
  })
  await flush()
  await unmount(root)
  container.remove()
  const keydownBefore = clientWindow.listeners.get('keydown')?.size ?? 0
  let threw = null
  try {
    grip.dispatchEvent(pointerEvent('pointerup', { clientX: 70, clientY: 40 }))
    const escape = new dom.window.Event('keydown', { bubbles: true })
    Object.defineProperty(escape, 'key', { value: 'Escape' })
    clientWindow.listeners.get('keydown')?.forEach(fn => fn(escape))
  } catch (error) {
    threw = error
  }
  assert.equal(threw, null, 'events after an unmount mid-drag never throw')
  assert.deepEqual(store.getSnapshot(), { pinned: true, x: null, y: null }, 'an unmounted drag never commits a layout')
  const keydownAfter = clientWindow.listeners.get('keydown')?.size ?? 0
  assert.equal(keydownAfter, keydownBefore, 'the Escape listener did not leak past the unmount')
  const second = await mount(isolatedLayer(store), setupDomContainer())
  try {
    const freshGrip = gripButton()
    await act(async () => {
      freshGrip.dispatchEvent(pointerEvent('pointerdown', { clientX: 10, clientY: 10 }))
      freshGrip.dispatchEvent(pointerEvent('pointermove', { clientX: 60, clientY: 40 }))
      freshGrip.dispatchEvent(pointerEvent('pointerup', { clientX: 60, clientY: 40 }))
    })
    await flush()
    assert.equal(store.getSnapshot().pinned, false, 'a remounted strip drags normally without stale listeners')
  } finally {
    await unmount(second)
  }
})

function setupDomContainer() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  return container
}

test('the grip moves a floating strip with the keyboard and stays inert while pinned', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  setupDom()
  const store = isolatedStore()
  const container = setupDomContainer()
  const root = await mount(isolatedLayer(store), container)
  const key = (keyName, shift = false) => {
    const event = new dom.window.KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true, shiftKey: shift })
    gripButton().dispatchEvent(event)
    return event
  }
  try {
    await act(async () => { key('ArrowRight') })
    await flush()
    assert.equal(store.getSnapshot().pinned, true, 'arrow keys do nothing while the strip is pinned')
    await act(async () => { click(pinButton()) })
    await flush()
    await act(async () => { key('ArrowRight') })
    await flush()
    assert.equal(store.getSnapshot().x, 8, 'ArrowRight nudges the floating strip by 8px from the strip rect')
    await act(async () => { key('ArrowRight') })
    await flush()
    assert.equal(store.getSnapshot().x, 8, 'nudges stay anchored to the live strip rect, not stored coordinates')
    await act(async () => { store.set({ pinned: false, x: 50, y: 50 }) })
    await flush()
    await act(async () => { key('ArrowRight') })
    await flush()
    assert.equal(store.getSnapshot().x, 8, 'a stored floating position does not bias keyboard nudges')
    await act(async () => { key('ArrowLeft', true) })
    await flush()
    assert.equal(store.getSnapshot().x, 0, 'Shift+ArrowLeft nudges by 32px and clamps at the window edge')
    await act(async () => { key('ArrowDown') })
    await flush()
    assert.equal(store.getSnapshot().y, 8, 'ArrowDown nudges the floating strip down by 8px')
    await act(async () => { key('ArrowUp') })
    await flush()
    assert.equal(store.getSnapshot().y, 0, 'ArrowUp nudges back and clamps at the top clearance')
    await act(async () => { key('Home') })
    await flush()
    assert.equal(store.getSnapshot().pinned, false, 'non-arrow keys never move or re-pin the strip')
    assert.equal(store.getSnapshot().x, 0, 'non-arrow keys leave the floating position untouched')
  } finally {
    await unmount(root)
  }
})

async function exerciseTabsStrip(label, stores, calls) {
  assert.ok(tabBar(), `${label}: the strip renders`)
  assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1, `${label}: exactly one strip layer`)
  assert.equal(document.querySelectorAll('[data-dsh-sc-tabs]').length, 1, `${label}: exactly one strip`)
  await act(async () => { click(tabOpen('b')) })
  assert.deepEqual(calls.open, ['b'], `${label}: clicking a tab opens that session`)
  await act(async () => { click(pinButton()) })
  await flush()
  assert.equal(stores.tabsLayout.getSnapshot().pinned, false, `${label}: the pin control floats the strip`)
  const grip = gripButton()
  await act(async () => {
    grip.dispatchEvent(pointerEvent('pointerdown', { clientX: 10, clientY: 10 }))
    grip.dispatchEvent(pointerEvent('pointermove', { clientX: 60, clientY: 40 }))
    grip.dispatchEvent(pointerEvent('pointerup', { clientX: 60, clientY: 40 }))
  })
  await flush()
  const layout = stores.tabsLayout.getSnapshot()
  assert.equal(layout.pinned, false, `${label}: dragging keeps the strip floating`)
  assert.equal(layout.x, 50, `${label}: the drag commits its horizontal delta`)
  assert.equal(layout.y, 30, `${label}: the drag commits its vertical delta`)
}

test('the strip renders once alongside the enhanced sidebar', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const { stores, element } = createHarness()
  stores.tabs.set({ ids: ['b', 'c'] })
  const root = await mount(element, setupDom())
  try {
    assert.ok(document.querySelector('.dsh-sc-sidebar'), 'the enhanced sidebar is mounted')
    assert.ok(tabBar(), 'the strip is mounted with the enhanced sidebar')
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1, 'the strip is not mounted twice')
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs]').length, 1)
  } finally {
    await unmount(root)
  }
})

test('the strip stays interactive when the sidebar is collapsed (wide:false)', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const { stores, element, calls } = createHarness({ wide: false })
  stores.tabs.set({ ids: ['b', 'c'] })
  const root = await mount(element, setupDom())
  try {
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null, 'the enhanced sidebar is not mounted')
    assert.equal(stores.runtime.getSnapshot().fallbackNative, true)
    await exerciseTabsStrip('wide:false', stores, calls)
  } finally {
    await unmount(root)
  }
})

test('the strip stays interactive in native sidebar mode', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const { stores, element, calls } = createHarness({ view: { sidebarMode: 'native' } })
  stores.tabs.set({ ids: ['b', 'c'] })
  const root = await mount(element, setupDom())
  try {
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null, 'the enhanced sidebar is not mounted')
    assert.ok(document.querySelector('[data-dsh-sc-native-entry="native"]'), 'the native mode entry is present')
    assert.equal(stores.runtime.getSnapshot().fallbackNative, true)
    await exerciseTabsStrip('native', stores, calls)
  } finally {
    await unmount(root)
  }
})

test('the strip stays interactive while the native search override is active', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const container = setupDom()
  const slot = document.querySelector('[data-slot="sidebar.workspaces"]')
  const header = document.createElement('div')
  header.setAttribute('data-sidebar-workspace-header', '')
  const input = document.createElement('input')
  input.setAttribute('type', 'text')
  input.setAttribute('tabindex', '0')
  header.appendChild(input)
  slot.appendChild(header)
  const { stores, element, calls } = createHarness()
  stores.tabs.set({ ids: ['b', 'c'] })
  const root = await mount(element, container)
  try {
    await flush(10)
    assert.equal(stores.runtime.getSnapshot().fallbackNative, true, 'the native search override is active')
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null, 'the enhanced sidebar left the tree')
    await exerciseTabsStrip('searchOverride', stores, calls)
  } finally {
    await unmount(root)
  }
})

test('the strip stays interactive when the sidebar mount node is missing', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const container = setupDom()
  document.querySelector('[data-slot="sidebar.workspaces"]').remove()
  const { stores, element, calls } = createHarness()
  stores.tabs.set({ ids: ['b', 'c'] })
  const root = await mount(element, container)
  try {
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null, 'there is no mount node for the enhanced sidebar')
    assert.equal(document.querySelector('[data-dsh-session-control-root]'), null)
    await exerciseTabsStrip('missingMountNode', stores, calls)
  } finally {
    await unmount(root)
  }
})

test('turning sessionTabs off or disabling the plugin unmounts the strip, clears observers, and restores padding', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const container = setupDom()
  const { stores, element } = createHarness()
  stores.tabs.set({ ids: ['b', 'c'] })
  const scroller = document.querySelector('[data-conversation-scroll]')
  scroller.style.paddingTop = '5px'
  const resizeBaseline = clientWindow.listeners.get('resize')?.size || 0
  const root = await mount(element, container)
  try {
    const header = conversationHeader()
    Object.defineProperty(tabsLayer(), 'offsetHeight', { value: 31, configurable: true })
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(scroller.style.paddingTop, '31px', 'the mounted strip reserves its measured height')
    const envObserver = resizeSpy.find(item => item.targets.has(header) && item.targets.has(scroller))
    assert.ok(envObserver, 'the strip observes the session header and scroller')
    assert.equal(clientWindow.listeners.get('resize')?.size || 0, resizeBaseline + 1)
    const list = element.props.services.sessions.list.getSnapshot()
    await renderTabs(root, element, list, { sessionTabs: false })
    assert.equal(tabBar(), null, 'turning sessionTabs off hides the strip')
    assert.equal(scroller.style.paddingTop, '5px', 'turning sessionTabs off restores the host padding')
    assert.equal(envObserver.targets.size, 0, 'turning sessionTabs off disconnects the strip observers')
    assert.equal(clientWindow.listeners.get('resize')?.size || 0, resizeBaseline)
    assert.deepEqual(stores.tabs.getSnapshot(), { ids: ['b', 'c', 'a'] }, 'turning sessionTabs off leaves tab data intact')
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(tabBar(), null)
    assert.equal(scroller.style.paddingTop, '5px', 'a resize after disabling never re-applies the reservation')
    await renderTabs(root, element, list, { sessionTabs: true })
    assert.ok(tabBar(), 're-enabling sessionTabs brings the strip back')
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1, 're-enabling mounts exactly one strip')
    Object.defineProperty(tabsLayer(), 'offsetHeight', { value: 29, configurable: true })
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(scroller.style.paddingTop, '29px')
    const secondObserver = resizeSpy.find(item => item.targets.has(header) && item.targets.has(scroller))
    assert.ok(secondObserver)
    await renderTabs(root, element, list, { enabled: false })
    assert.equal(tabBar(), null, 'disabling the plugin hides the strip')
    assert.equal(scroller.style.paddingTop, '5px', 'disabling the plugin restores the host padding')
    assert.equal(secondObserver.targets.size, 0, 'disabling the plugin disconnects the strip observers')
    assert.equal(clientWindow.listeners.get('resize')?.size || 0, resizeBaseline)
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(tabBar(), null)
    assert.equal(scroller.style.paddingTop, '5px')
  } finally {
    await unmount(root)
  }
  assert.equal(scroller.style.paddingTop, '5px')
})

test('an initially disabled plugin never mounts the strip or attaches its observers', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const { stores, element } = createHarness({ config: { enabled: false } })
  stores.tabs.set({ ids: ['b', 'c'] })
  const container = setupDom()
  const scroller = document.querySelector('[data-conversation-scroll]')
  scroller.style.paddingTop = '5px'
  const before = { created: moSpy.created, observe: moSpy.observe, resize: resizeSpy.length }
  const resizeBaseline = clientWindow.listeners.get('resize')?.size || 0
  const root = await mount(element, container)
  try {
    assert.equal(tabBar(), null)
    assert.equal(scroller.style.paddingTop, '5px')
    assert.equal(moSpy.created, before.created, 'no MutationObserver is created for a disabled plugin')
    assert.equal(moSpy.observe, before.observe, 'no observer is attached for a disabled plugin')
    assert.equal(resizeSpy.length, before.resize, 'no ResizeObserver is created for a disabled plugin')
    assert.equal(clientWindow.listeners.get('resize')?.size || 0, resizeBaseline)
  } finally {
    await unmount(root)
  }
})

test('subagent origin wins over the official address and only a missing origin can fall back to it', async () => {
  dom.window.localStorage.clear()
  dom.window.localStorage.setItem(TABS_KEY, JSON.stringify({
    ids: ['a', 'forked', 'explicitChild', 'nullOrigin', 'mismatch', 'noAddress', 'emptyParent', 'validAddress'],
  }))
  const { element } = createHarness({ byId: {
    a: { origin: 'fork', parentId: 'p' },
    forked: { origin: 'fork', parentId: 'p' },
    explicitChild: { origin: 'subagent', parentId: 'p' },
    nullOrigin: { origin: null, parentId: 'p' },
    mismatch: { displayTitle: 'Mismatch', blank: false }, noAddress: { displayTitle: 'NoAddress', blank: false },
    emptyParent: { displayTitle: 'EmptyParent', blank: false }, validAddress: { displayTitle: 'ValidAddress', blank: false },
  } })
  const queried = new Set()
  element.props.services.sessions.subagentAddress = id => {
    queried.add(id)
    if (id === 'a' || id === 'forked') return { parentSessionId: 'p', childSessionId: id, mode: 'unknown' }
    if (id === 'explicitChild') throw new Error('an explicit subagent origin must not consult the address')
    if (id === 'nullOrigin' || id === 'validAddress') return { parentSessionId: 'p', childSessionId: id, mode: 'unknown' }
    if (id === 'mismatch') return { parentSessionId: 'p', childSessionId: 'other', mode: 'unknown' }
    if (id === 'emptyParent') return { parentSessionId: '', childSessionId: id, mode: 'unknown' }
    return undefined
  }
  const root = await mount(element, setupDom())
  try {
    assert.deepEqual(visibleIds(), ['a', 'forked', 'mismatch', 'noAddress', 'emptyParent'],
      'non-subagent origins and unproven unknown ids stay visible')
    assert.equal(queried.has('a'), false, 'a concrete non-subagent origin never falls back')
    assert.equal(queried.has('forked'), false, 'a concrete fork origin never falls back')
    assert.equal(queried.has('explicitChild'), false, 'an explicit subagent origin never consults the address')
    assert.ok(queried.has('nullOrigin'), 'an explicit null origin falls back to the official address')
    assert.ok(queried.has('validAddress'), 'an unknown id resolves through a matching official address')
    assert.ok(queried.has('mismatch') && queried.has('noAddress') && queried.has('emptyParent'))
    await renderTabs(root, element, element.props.services.sessions.list.getSnapshot(), showChildren)
    assert.deepEqual(visibleIds(), ['a', 'forked', 'explicitChild', 'nullOrigin', 'mismatch', 'noAddress', 'emptyParent', 'validAddress'])
  } finally {
    await unmount(root)
  }
})

test('a sidebar render failure unmounts the strip, releases its observers and padding, and retry mounts one strip again', async () => {
  dom.window.localStorage.clear()
  stubViewport(1200, 800)
  const container = setupDom()
  const { stores, element, calls } = createHarness()
  stores.tabs.set({ ids: ['b', 'c'] })
  const scroller = document.querySelector('[data-conversation-scroll]')
  scroller.style.paddingTop = '6px'
  const resizeBaseline = clientWindow.listeners.get('resize')?.size || 0
  const originalError = console.error
  console.error = () => {}
  const root = await mount(element, container)
  const renderWithList = async (list) => {
    await act(async () => {
      root.render(React.createElement(core.EnabledRuntime, {
        ...element.props,
        useSessions: selector => selector(list),
      }))
    })
  }
  try {
    const header = conversationHeader()
    Object.defineProperty(tabsLayer(), 'offsetHeight', { value: 33, configurable: true })
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(scroller.style.paddingTop, '33px', 'the healthy strip reserves its height')
    const envObserver = resizeSpy.find(item => item.targets.has(header) && item.targets.has(scroller))
    assert.ok(envObserver, 'the strip observes the header and scroller before the crash')
    assert.equal(clientWindow.listeners.get('resize')?.size || 0, resizeBaseline + 1)
    assert.ok(document.querySelector('.dsh-sc-sidebar'))
    const healthyList = listWithCurrent('a')
    const brokenList = {
      ...healthyList,
      byId: {
        ...healthyList.byId,
        a: { ...healthyList.byId.a, displayTitle: { broken: true } },
      },
    }
    await renderWithList(brokenList)
    await flush(30)
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null, 'the crashing sidebar unmounted')
    assert.equal(tabBar(), null, 'the strip unmounts when the enhanced sidebar crashed')
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 0)
    assert.equal(scroller.style.paddingTop, '6px', 'the crash releases the strip padding reservation')
    assert.equal(envObserver.targets.size, 0, 'the crash disconnects the strip ResizeObserver')
    assert.equal(clientWindow.listeners.get('resize')?.size || 0, resizeBaseline, 'the crash removes the strip resize listener')
    assert.equal(stores.runtime.getSnapshot().fallbackNative, true)
    assert.ok(document.querySelector('[data-dsh-sc-native-entry="fallback"]'), 'the native fallback entry is offered')
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(tabBar(), null, 'a resize after the crash never remounts the strip')
    assert.equal(scroller.style.paddingTop, '6px')
    await renderWithList(healthyList)
    const retryButton = document.querySelector('[data-dsh-sc-native-entry="fallback"] .dsh-sc-native-entry-action')
    assert.ok(retryButton)
    await act(async () => { click(retryButton) })
    await flush(30)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1, 'retry mounts exactly one strip')
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs]').length, 1)
    assert.ok(document.querySelector('.dsh-sc-sidebar'), 'retry restores the enhanced sidebar')
    assert.equal(document.querySelector('[data-dsh-sc-native-entry]'), null)
    assert.equal(stores.runtime.getSnapshot().fallbackNative, false)
    assert.equal(clientWindow.listeners.get('resize')?.size || 0, resizeBaseline + 1, 'retry restores one strip resize listener')
    Object.defineProperty(tabsLayer(), 'offsetHeight', { value: 31, configurable: true })
    await act(async () => { dispatchResize() })
    await flush()
    assert.equal(scroller.style.paddingTop, '31px', 'the restored strip reserves its height again')
    assert.ok(resizeSpy.some(item => item.targets.has(header) && item.targets.has(scroller)),
      'a fresh observer follows the restored strip')
    await exerciseTabsStrip('after retry', stores, calls)
  } finally {
    console.error = originalError
    await unmount(root)
  }
  assert.equal(scroller.style.paddingTop, '6px', 'unmounting the recovered runtime restores the host padding')
})
