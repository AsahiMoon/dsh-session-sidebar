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
vm.runInNewContext(source, {
  window: { __ModuleLoader__: { load(value) { definition = value } } },
  console,
  Date,
  setInterval,
  clearInterval,
  setTimeout,
  clearTimeout,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
  MutationObserver: globalThis.MutationObserver,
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
  const container = document.createElement('div')
  document.body.appendChild(container)
  return container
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
  const statuses = new Map()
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
    wide: true,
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

test('sanitizeTabsState dedupes, trims, caps at 8, and rejects unsafe input', () => {
  assert.deepEqual(core.sanitizeTabsState(null), { ids: [] })
  assert.deepEqual(core.sanitizeTabsState('junk'), { ids: [] })
  assert.deepEqual(core.sanitizeTabsState({ ids: 'junk' }), { ids: [] })
  assert.deepEqual(core.sanitizeTabsState({ ids: [' a ', 'a', 42, '', null, '  b\t'] }), { ids: ['a', 'b'] })
  assert.deepEqual(core.sanitizeTabsState({ ids: ['__proto__', 'a\u0000b'] }), { ids: [] })
  assert.deepEqual(core.sanitizeTabsState({ ids: ['x'.repeat(core.TAB_LIMITS.maxIdLength + 1), 'ok'] }), { ids: ['ok'] })
  const many = Array.from({ length: 12 }, (_, index) => `s${index}`)
  assert.deepEqual(core.sanitizeTabsState({ ids: many }), { ids: many.slice(0, core.TAB_LIMITS.maxTabs) })
  assert.equal(core.sanitizeTabsState({ ids: many }).ids.length, core.TAB_LIMITS.maxTabs)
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

test('the bar renders with an empty state and the add-current button; adding pins the current session', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { calls, stores, element } = createHarness()
  const root = await mount(element, container)
  try {
    const bar = tabBar()
    assert.ok(bar, 'the tabs bar renders while the feature is enabled')
    assert.equal(bar.getAttribute('role'), 'tablist')
    assert.ok(bar.textContent.includes(t('tabs.empty')), 'an empty bar shows its empty-state hint')
    assert.ok(addCurrent(), 'the add-current button shows while the current session is unpinned')
    await act(async () => { click(addCurrent()) })
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a'], 'the current session is pinned without switching')
    assert.deepEqual(calls.open, [], 'adding a tab never calls openSession')
    assert.equal(addCurrent(), null, 'the add button hides once the current session is pinned')
    assert.ok(tabOpen('a'))
    assert.equal(tabOpen('a').getAttribute('aria-selected'), 'true', 'the current tab is highlighted')
    await act(async () => { stores.tabs.set({ ids: ['a', 'b'] }) })
    await flush()
    assert.equal(tabOpen('b').getAttribute('aria-selected'), 'false', 'non-current tabs are not highlighted')
    assert.ok(tabOpen('a').querySelector('.dsh-sc-tab-dot'), 'the running tab shows its status dot')
    assert.equal(tabOpen('a').textContent.includes('Alpha'), true, 'titles derive from live rows')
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
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b'], 'the menu entry pins the row session')
    assert.deepEqual(calls.open, ['b'], 'the session opens immediately')
    assert.equal(document.querySelector('[data-menu-item="openTab"]'), null, 'menus close after selection')
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="b"] .dsh-sc-row-more')) })
    await act(async () => { click(document.querySelector('[data-menu-item="openTab"]')) })
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b'], 're-adding dedupes')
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
    await act(async () => { click(tabClose('a')) })
    await flush()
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
  stores.tabs.set({ ids: ['a'] })
  const root = await mount(element, container)
  try {
    assert.equal(addCurrent(), null, 'no add button while the current session is pinned')
    await act(async () => { click(tabClose('a')) })
    await flush()
    assert.ok(addCurrent(), 'the add button returns after the current tab is closed')
    await act(async () => { click(addCurrent()) })
    await flush()
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['a'], 'the session can be pinned back')
    assert.deepEqual(calls.open, [], 'pinning back never switches sessions')
  } finally {
    await unmount(root)
  }
})

test('the ninth tab is refused with a bilingual toast and no silent eviction', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { calls, stores, element } = createHarness()
  stores.tabs.set({ ids: ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'] })
  const root = await mount(element, container)
  try {
    assert.deepEqual(Array.from(document.querySelectorAll('[data-dsh-sc-tab]')).map(node => node.getAttribute('data-dsh-sc-tab')).length, 8)
    await act(async () => { click(addCurrent()) })
    await flush()
    assert.equal(stores.toast.getSnapshot().message, t('toast.tabsLimit'), 'an over-limit add shows the limit toast')
    assert.equal(stores.tabs.getSnapshot().ids.length, 8, 'no existing tab is evicted')
    assert.deepEqual(calls.open, [], 'a refused add neither opens nor pins')
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="b"] .dsh-sc-row-more')) })
    await act(async () => { click(document.querySelector('[data-menu-item="openTab"]')) })
    await flush()
    assert.equal(stores.tabs.getSnapshot().ids.length, 8, 'the row-menu path is limited too')
    assert.equal(stores.toast.getSnapshot().message, t('toast.tabsLimit'))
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
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b'], 'closing the archived tab only removes the entry')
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
    assert.equal(tabOpen('a').getAttribute('aria-selected'), 'true', 'the restored current session is highlighted')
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
    assert.deepEqual(stores.tabs.getSnapshot().ids, ['b'], 'stored tabs survive the switch')
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(TABS_KEY)), { ids: ['b'] }, 'stored tabs survive in localStorage')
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
