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
class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = NoopResizeObserver
globalThis.requestAnimationFrame = callback => setTimeout(() => callback(Date.now()), 0)
globalThis.cancelAnimationFrame = id => clearTimeout(id)
globalThis.IS_REACT_ACT_ENVIRONMENT = true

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
const noop = () => {}
const MIN = 60_000
const DAY = 86_400_000
const NOW = Date.now()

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
  document.body.appendChild(native)
  const container = document.createElement('div')
  document.body.appendChild(container)
  return container
}

function session(id, title, workspaceId, updatedAt, extra = {}) {
  return { id, title, workspaceId, updatedAt, ...extra }
}

function fixture({ workspaces, sessions, pinned = [], archived = [], folders = [] }) {
  return {
    workspaces: {
      items: workspaces.map(ws => ({ ...ws, sessionIds: ws.sessionIds || sessions.filter(item => item.workspaceId === ws.workspaceId).map(item => item.id) })),
      archivedSessionIds: archived,
      pinnedSessionIds: pinned,
    },
    list: {
      phase: 'ready',
      ids: sessions.map(item => item.id),
      byId: Object.fromEntries(sessions.map(item => [item.id, {
        id: item.id,
        displayTitle: item.title,
        updatedAt: item.updatedAt,
        running: false,
        blank: false,
        retainedBy: {},
        ...item,
      }])),
      projectionsBySession: {},
    },
    folders: { folders },
  }
}

function withCurrent(data, currentId) {
  return {
    ...data,
    list: {
      ...data.list,
      byId: Object.fromEntries(Object.entries(data.list.byId).map(([id, summary]) => [
        id,
        { ...summary, retainedBy: id === currentId ? { mainView: 1 } : {} },
      ])),
    },
  }
}

function createHarness(options) {
  const data = options.data
  const config = core.normalizeConfig({ tabsLayout: 'left', ...(options.config || {}) })
  let workspaces = data.workspaces
  let list = data.list
  let statuses = options.statuses || new Map()
  const folders = data.folders
  const calls = { open: [], pin: [], unpin: [], archive: [], unarchive: [] }
  const services = {
    uiWorkspace: {
      openSession: id => calls.open.push(id),
      pinSession: async id => { calls.pin.push(id) },
      unpinSession: async id => { calls.unpin.push(id) },
      archiveSession: async id => calls.archive.push(id),
      unarchiveSession: async id => calls.unarchive.push(id),
      pickDirectory: async () => null,
      openWorkspace: async () => {},
      startSession: noop,
    },
    workspaces: { list: { getSnapshot: () => workspaces, subscribe: () => () => {} } },
    sessions: { list: { getSnapshot: () => list } },
    contextMenus: { open: noop },
  }
  const stores = {
    view: core.createStore(null, {
      viewMode: 'grouped', sortBy: 'updated', filter: 'all', workspaceId: null,
      sidebarMode: 'enhanced', allViewMode: 'grouped', workspaceSortBy: {}, collapsed: {},
      pinnedOrder: [], pinScopes: {}, pinnedWorkspaces: [], pinnedAreaCollapsed: false,
      workspacesCollapsed: false, functionsCollapsed: false, pluginsCollapsed: false,
      ...(options.view || {}),
    }),
    folders: core.createStore(null, folders),
    selection: core.createStore(null, { active: false, ids: [] }),
    dock: core.createStore(null, { collapsed: false }),
    firstSeen: core.createStore(null, { seen: {} }),
    visited: core.createStore(null, { seen: {} }),
    unread: core.createStore(null, { ids: [] }),
    workspaceIcons: core.createStore(null, { byWorkspace: {}, recent: [] }),
    colors: core.createStore(null, core.normalizeColorState(null)),
    tabs: core.createStore(null, { ids: options.tabs || [] }),
    tabsUi: core.createStore(null, { collapsed: false, closed: [] }),
    mru: core.createStore(null, { buckets: {} }),
    tabsLayout: core.createStore(null, { pinned: true, x: null, y: null }),
    confirm: core.createStore(null, { request: null }),
    dialog: core.createStore(null, { folder: false, archived: false, settings: false, iconWorkspaceId: null, colorTarget: null, annotations: null }),
    toast: core.createStore(null, { message: null, tone: 'info', seq: 0 }),
    runtime: core.createStore(null, { fallbackNative: false }),
  }
  const form = { getSnapshot: () => ({ status: 'ready', value: config, writable: true, revision: 1, base: {}, user: {} }), subscribe: () => () => {}, set: async () => true, unset: async () => true }
  const element = React.createElement(core.EnabledRuntime, {
    config,
    form,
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
  return {
    config, stores, services, calls, element,
    setList(next) { list = next },
    setWorkspaces(next) { workspaces = next },
    getWorkspaces() { return workspaces },
    getList() { return list },
  }
}

async function flush(ms = 0) {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })
}

async function mount(element, container) {
  const root = createRoot(container)
  await act(async () => { root.render(element) })
  await flush(20)
  return root
}

async function unmount(root) {
  await act(async () => { root.unmount() })
}

function click(element) {
  assert.ok(element, 'expected clickable element')
  element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
}

async function locateFromTab(id) {
  const vtab = document.querySelector(`.dsh-sc-vtab[data-dsh-sc-vtab="${id}"]`)
  assert.ok(vtab, `vertical tab for ${id} should be mounted`)
  assert.equal(vtab.closest('.dsh-sc-vtabs') != null, true)
  await act(async () => {
    vtab.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 12, clientY: 12 }))
  })
  const item = document.querySelector('[data-tab-action="locate"]')
  assert.ok(item, 'tab menu should expose the workspace locate action')
  assert.equal(item.textContent, '定位到工作区')
  await act(async () => { click(item) })
  await flush(40)
}

function rect(top, height) {
  return { top, bottom: top + height, left: 0, right: 300, width: 300, height, x: 0, y: top, toJSON() {} }
}

function stubElementRect(element, top, height = 32) {
  Object.defineProperty(element, 'getBoundingClientRect', { configurable: true, value: () => rect(top, height) })
}

function workspaceSection(id) {
  return document.querySelector(`.dsh-sc-group-section[data-dsh-sc-workspace-id="${id}"]`)
}

function workspaceHead(id) {
  const section = workspaceSection(id)
  if (!section) return null
  for (const child of section.children) {
    if (child.classList && child.classList.contains('dsh-sc-group-head')) return child
  }
  return null
}

function inExcludedChrome(element) {
  return Boolean(element && element.closest('.dsh-sc-pinned-section, .dsh-sc-dock, .dsh-sc-vtabs, .dsh-sc-tabs-layer'))
}

function assertPinningUntouched(c, before) {
  const view = c.stores.view.getSnapshot()
  assert.deepEqual(c.calls.pin, [], 'locate must not pin')
  assert.deepEqual(c.calls.unpin, [], 'locate must not unpin')
  assert.deepEqual(view.pinnedOrder, before.pinnedOrder, 'locate must not reorder pins')
  assert.deepEqual({ ...view.pinScopes }, before.pinScopes, 'locate must not change pin scopes')
  assert.deepEqual(c.getWorkspaces().pinnedSessionIds, before.pinnedSessionIds, 'native pinned ids must stay untouched')
}

const simple = fixture({
  workspaces: [
    { workspaceId: 'w1', title: 'One', path: '/one' },
    { workspaceId: 'w2', title: 'Two', path: '/two' },
  ],
  sessions: [
    session('a', 'Alpha', 'w1', NOW - 4 * MIN),
    session('b', 'Beta', 'w1', NOW - 5 * MIN),
    session('c', 'Gamma', 'w2', NOW - 6 * MIN),
  ],
  pinned: ['a'],
})

test('定位到工作区 opens the real workspace header for a globally pinned session (merged tabs)', async () => {
  setupDom()
  const data = withCurrent(simple, 'b')
  const c = createHarness({
    data,
    config: { animations: false },
    view: { viewMode: 'grouped', workspaceId: null, pinScopes: { a: 'global' }, pinnedOrder: ['a'] },
    tabs: ['a', 'c'],
  })
  const before = { pinnedOrder: [...c.stores.view.getSnapshot().pinnedOrder], pinScopes: { ...c.stores.view.getSnapshot().pinScopes }, pinnedSessionIds: [...c.getWorkspaces().pinnedSessionIds] }
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    assert.equal(document.querySelector('.dsh-sc-pinned-section'), null, 'merged tab mode folds the separate pinned area into tabs')
    assert.ok(workspaceSection('w1'), 'the workspace group is visible')
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="a"]'), null, 'the deduplicated global pin has no workspace row yet')
    await locateFromTab('a')
    assert.equal(document.querySelector('[data-toast]'), null, 'locate should not fail or notify')
    const head = workspaceHead('w1')
    assert.ok(head && head.classList.contains('is-located'), 'the workspace header carries the locate highlight')
    assert.equal(inExcludedChrome(document.querySelector('.is-located')), false)
    assert.equal(document.querySelector('.dsh-sc-vtabs .is-located'), null, 'the merged tab is never highlighted')
    assert.equal(document.querySelector('.dsh-sc-row.is-located'), null, 'no session row is highlighted for a header target')
    assert.equal(document.querySelectorAll('.dsh-sc-row[data-session-id="a"]').length, 0, 'locate must not create a duplicate row')
    assert.equal(workspaceSection('w1').getAttribute('data-dsh-sc-workspace-id'), 'w1')
    assertPinningUntouched(c, before)
    assert.equal(c.getList().byId.a.displayTitle, 'Alpha')
  } finally {
    await unmount(root)
  }
})

test('定位到工作区 scrolls to and highlights the workspace copy when pinned copies also exist', async () => {
  setupDom()
  const data = withCurrent(simple, 'b')
  const c = createHarness({
    data,
    config: { animations: false, tabsPresentation: 'separate' },
    view: { viewMode: 'grouped', workspaceId: null, pinScopes: { a: 'both' }, pinnedOrder: ['a'] },
    tabs: ['a', 'b'],
  })
  const before = { pinnedOrder: [...c.stores.view.getSnapshot().pinnedOrder], pinScopes: { ...c.stores.view.getSnapshot().pinScopes }, pinnedSessionIds: [...c.getWorkspaces().pinnedSessionIds] }
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const pinnedCopy = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="a"]')
    const workspaceCopy = document.querySelector('.dsh-sc-group-section[data-dsh-sc-workspace-id="w1"] .dsh-sc-row[data-session-id="a"]')
    assert.ok(pinnedCopy && workspaceCopy, 'a dual-pinned session is visible in both the pinned area and its workspace')
    assert.ok(document.querySelector('.dsh-sc-vtabs .dsh-sc-vtab[data-dsh-sc-vtab="a"]'), 'the merged tab copy also exists')
    assert.equal(document.querySelectorAll('.dsh-sc-row[data-session-id="a"]').length, 2)
    const sidebar = document.querySelector('.dsh-sc-sidebar')
    stubElementRect(sidebar, 0, 400)
    stubElementRect(pinnedCopy, 12, 28)
    stubElementRect(workspaceCopy, 520, 28)
    sidebar.scrollTop = 0
    await locateFromTab('a')
    assert.equal(document.querySelector('[data-toast]'), null)
    assert.ok(workspaceCopy.classList.contains('is-located'), 'the workspace row is the highlighted target')
    assert.equal(pinnedCopy.classList.contains('is-located'), false, 'the global pinned copy must not be highlighted')
    assert.equal(document.querySelectorAll('.is-located').length, 1)
    assert.ok(document.querySelector('.dsh-sc-vtabs').querySelectorAll('.is-located').length === 0)
    assert.equal(sidebar.scrollTop, 520 + 28 - 400 + 6, 'scrolling follows the workspace row rect, not the pinned copy rect')
    assert.equal(document.querySelectorAll('.dsh-sc-row[data-session-id="a"]').length, 2, 'no extra persistent row is generated')
    assertPinningUntouched(c, before)
  } finally {
    await unmount(root)
  }
})

test('定位到工作区 switches a pruned singleton workspace into its own view and highlights the workspace title', async () => {
  setupDom()
  const data = withCurrent(fixture({
    workspaces: [{ workspaceId: 'w1', title: 'One', path: '/one' }, { workspaceId: 'w2', title: 'Two', path: '/two' }],
    sessions: [session('a', 'Alpha', 'w1', NOW - 4 * MIN), session('c', 'Gamma', 'w2', NOW - 6 * MIN)],
    pinned: ['a'],
  }), 'c')
  const c = createHarness({
    data,
    config: { animations: false },
    view: { viewMode: 'grouped', workspaceId: null, pinScopes: { a: 'global' }, pinnedOrder: ['a'] },
    tabs: ['a', 'c'],
  })
  const before = { pinnedOrder: [...c.stores.view.getSnapshot().pinnedOrder], pinScopes: { ...c.stores.view.getSnapshot().pinScopes }, pinnedSessionIds: [...c.getWorkspaces().pinnedSessionIds] }
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    assert.equal(workspaceSection('w1'), null, 'the only workspace session is deduplicated away, so the group is pruned')
    await locateFromTab('a')
    await flush(60)
    assert.equal(document.querySelector('[data-toast]'), null)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.viewMode, 'grouped')
    assert.equal(view.workspaceId, 'w1', 'locate enters the workspace whose group is not rendered')
    const title = document.querySelector('.dsh-sc-topbar .dsh-sc-workspace-btn')
    assert.ok(title && title.classList.contains('is-located'), 'the workspace title is highlighted')
    assert.equal(title.getAttribute('title'), 'One')
    assert.equal(inExcludedChrome(title), false)
    assert.equal(document.querySelector('.dsh-sc-row.is-located'), null)
    assert.equal(document.querySelectorAll('.dsh-sc-row[data-session-id="a"]').length, 0, 'the globally pinned session is still not duplicated')
    assertPinningUntouched(c, before)

    const sidebar = document.querySelector('.dsh-sc-sidebar')
    stubElementRect(sidebar, 0, 400)
    const freshTitle = document.querySelector('.dsh-sc-topbar .dsh-sc-workspace-btn')
    stubElementRect(freshTitle, 600, 28)
    sidebar.scrollTop = 0
    await locateFromTab('a')
    assert.ok(freshTitle.classList.contains('is-located'))
    assert.equal(sidebar.scrollTop, 600 + 28 - 400 + 6, 'the workspace title rect drives scrolling')
  } finally {
    await unmount(root)
  }
})

test('定位到工作区 can still reach an empty visible workspace header when the workspace itself is pinned', async () => {
  setupDom()
  const data = withCurrent(fixture({
    workspaces: [{ workspaceId: 'w1', title: 'One', path: '/one' }, { workspaceId: 'w2', title: 'Two', path: '/two' }],
    sessions: [session('a', 'Alpha', 'w1', NOW - 4 * MIN), session('c', 'Gamma', 'w2', NOW - 6 * MIN)],
    pinned: ['a'],
  }), 'c')
  const c = createHarness({
    data,
    config: { animations: false },
    view: { viewMode: 'grouped', workspaceId: null, pinScopes: { a: 'global' }, pinnedOrder: ['a'], pinnedWorkspaces: ['w1'] },
    tabs: ['a', 'c'],
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const head = workspaceHead('w1')
    assert.ok(head, 'pinned workspaces stay visible even with zero ordinary rows')
    await locateFromTab('a')
    await flush(40)
    assert.equal(c.stores.view.getSnapshot().workspaceId, null, 'a visible workspace header is used without leaving the all-workspaces view')
    assert.ok(workspaceHead('w1').classList.contains('is-located'))
    assert.equal(document.querySelector('.dsh-sc-row.is-located'), null)
  } finally {
    await unmount(root)
  }
})

test('定位到工作区 expands top-level, time-group and nested ancestor collapses before revealing the workspace', async () => {
  setupDom()
  const old = NOW - 40 * DAY
  const data = withCurrent(fixture({
    workspaces: [
      { workspaceId: 'wP', title: 'Parent', path: '/root', sessionIds: ['p'] },
      { workspaceId: 'wC', title: 'Child', path: '/root/child', sessionIds: ['a', 'b'] },
      { workspaceId: 'wO', title: 'Other', path: '/other', sessionIds: ['o'] },
    ],
    sessions: [
      session('a', 'Alpha', 'wC', old + 3000),
      session('b', 'Beta', 'wC', old),
      session('p', 'Parent Session', 'wP', old + 1000),
      session('o', 'Other Session', 'wO', old + 2000),
    ],
    pinned: ['a'],
  }), 'b')
  const c = createHarness({
    data,
    config: { animations: false, timeGroupsMode: 'all', timeGroupsCollapsible: true },
    view: {
      viewMode: 'grouped', workspaceId: null, pinScopes: { a: 'global' }, pinnedOrder: ['a'],
      workspacesCollapsed: true,
      collapsed: { 'time-group:earlier': true, 'workspace:wP': true, 'workspace:wC': true },
    },
    tabs: ['a', 'b'],
  })
  const before = { pinnedOrder: [...c.stores.view.getSnapshot().pinnedOrder], pinScopes: { ...c.stores.view.getSnapshot().pinScopes }, pinnedSessionIds: [...c.getWorkspaces().pinnedSessionIds] }
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    await locateFromTab('a')
    await flush(60)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.workspacesCollapsed, false, 'the top-level list is expanded')
    assert.equal(view.collapsed['time-group:earlier'], undefined, 'the folder time bucket is expanded')
    assert.equal(view.collapsed['workspace:wP'], undefined, 'the outer ancestor workspace is expanded')
    assert.equal(view.collapsed['workspace:wC'], undefined, 'the target workspace itself is expanded')
    const parent = workspaceSection('wP')
    const child = workspaceSection('wC')
    assert.ok(parent && child)
    assert.ok(parent.contains(child), 'the child workspace is rendered inside its ancestor')
    const head = workspaceHead('wC')
    assert.ok(head.classList.contains('is-located'))
    assert.equal(inExcludedChrome(head), false)
    assert.equal(document.querySelector('.dsh-sc-row.is-located'), null)
    assert.equal(document.querySelector('[data-toast]'), null)
    assertPinningUntouched(c, before)
  } finally {
    await unmount(root)
  }
})

test('定位到工作区 reveals a preview-truncated global pin kept inside its workspace and highlights only that row', async () => {
  setupDom()
  const sessions = [session('a', 'Alpha', 'w1', NOW - 6 * 60 * MIN)]
  for (let index = 1; index <= 6; index++) {
    sessions.push(session(`s${index}`, `Session ${index}`, 'w1', NOW - index * MIN))
  }
  const data = withCurrent(fixture({
    workspaces: [{ workspaceId: 'w1', title: 'One', path: '/one' }],
    sessions,
    pinned: ['a'],
  }), 's1')
  const c = createHarness({
    data,
    config: { animations: false, pinKeepGlobalDuplicates: true, previewSessionLimit: '5', tabsPresentation: 'separate' },
    view: { viewMode: 'grouped', workspaceId: null, pinScopes: { a: 'global' }, pinnedOrder: ['a'] },
    tabs: ['a', 's1'],
  })
  const before = { pinnedOrder: [...c.stores.view.getSnapshot().pinnedOrder], pinScopes: { ...c.stores.view.getSnapshot().pinScopes }, pinnedSessionIds: [...c.getWorkspaces().pinnedSessionIds] }
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="a"]'))
    assert.equal(workspaceSection('w1').querySelector('.dsh-sc-row[data-session-id="a"]'), null, 'the kept duplicate is initially past the preview limit')
    await locateFromTab('a')
    await flush(100)
    assert.equal(document.querySelector('[data-toast]'), null)
    const workspaceCopy = workspaceSection('w1').querySelector('.dsh-sc-row[data-session-id="a"]')
    assert.ok(workspaceCopy, 'the workspace group expands its preview limit')
    assert.ok(workspaceCopy.classList.contains('is-located'))
    const pinnedCopy = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="a"]')
    assert.equal(pinnedCopy.classList.contains('is-located'), false)
    assert.equal(document.querySelectorAll('.is-located').length, 1)
    assert.equal(document.querySelectorAll('.dsh-sc-row[data-session-id="a"]').length, 2, 'only the pre-existing pinned and workspace copies exist')
    assertPinningUntouched(c, before)
  } finally {
    await unmount(root)
  }
})

test('定位到工作区 clears only filters or search that actually hide the workspace header target', async () => {
  setupDom()
  const data = withCurrent(simple, 'b')
  const c = createHarness({
    data,
    config: { animations: false },
    view: { viewMode: 'grouped', workspaceId: null, filter: 'running', pinScopes: { a: 'global' }, pinnedOrder: ['a'] },
    tabs: ['a', 'b'],
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await flush(10)
    const search = document.querySelector('.dsh-sc-search-input')
    assert.ok(search)
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set
      setter.call(search, 'zzz-no-match')
      search.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
      search.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
    })
    await flush(10)
    assert.equal(workspaceSection('w1'), null, 'the active filter and search hide the workspace group')
    await locateFromTab('a')
    await flush(60)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.filter, 'all', 'the hiding status filter is cleared')
    assert.equal(document.querySelector('.dsh-sc-search-input').value, '', 'the hiding search query is cleared')
    assert.ok(workspaceHead('w1').classList.contains('is-located'))
    assert.equal(document.querySelector('[data-toast]'), null)
  } finally {
    await unmount(root)
  }

  setupDom()
  const data2 = withCurrent(fixture({
    workspaces: [{ workspaceId: 'w1', title: 'One', path: '/one' }],
    sessions: [session('a', 'Alpha', 'w1', NOW - 4 * MIN), session('b', 'Beta', 'w1', NOW - 5 * MIN, { running: true })],
    pinned: ['a'],
  }), 'b')
  const c2 = createHarness({
    data: data2,
    config: { animations: false },
    view: { viewMode: 'grouped', workspaceId: null, filter: 'running', pinScopes: { a: 'global' }, pinnedOrder: ['a'] },
    tabs: ['a', 'b'],
  })
  const host2 = document.getElementById('native-parent').nextElementSibling
  const root2 = await mount(c2.element, host2)
  try {
    assert.ok(workspaceSection('w1'), 'the running sibling keeps the workspace group visible under the filter')
    await locateFromTab('a')
    await flush(40)
    assert.equal(c2.stores.view.getSnapshot().filter, 'running', 'a filter that does not hide the target group is preserved')
    assert.ok(workspaceHead('w1').classList.contains('is-located'))
  } finally {
    await unmount(root2)
  }
})

test('定位到工作区 handles single-workspace mode for a hidden global pin, a visible workspace pin, and blocked switching', async () => {
  setupDom()
  const data = withCurrent(simple, 'b')
  const c = createHarness({
    data,
    config: { animations: false },
    view: {
      viewMode: 'grouped', workspaceId: 'w1', allViewMode: 'grouped', pinScopes: { a: 'global' }, pinnedOrder: ['a'],
      collapsed: { 'single-workspace:w1': true },
    },
    tabs: ['a', 'b'],
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="a"]'), null)
    await locateFromTab('a')
    await flush(60)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.workspaceId, 'w1')
    assert.equal(view.collapsed['single-workspace:w1'], undefined, 'the single workspace body is expanded')
    const title = document.querySelector('.dsh-sc-topbar .dsh-sc-workspace-btn')
    assert.ok(title.classList.contains('is-located'), 'the visible workspace title is highlighted instead of an absent row')
    assert.equal(document.querySelector('.dsh-sc-row.is-located'), null)
    assert.equal(document.querySelector('[data-toast]'), null)
  } finally {
    await unmount(root)
  }

  setupDom()
  const data2 = withCurrent(simple, 'b')
  const c2 = createHarness({
    data: data2,
    config: { animations: false },
    view: {
      viewMode: 'grouped', workspaceId: 'w1', allViewMode: 'grouped', pinScopes: { a: 'both' }, pinnedOrder: ['a'],
      collapsed: { 'single-workspace:w1': true, 'time-group:today': true },
    },
    tabs: ['a', 'b'],
  })
  const host2 = document.getElementById('native-parent').nextElementSibling
  const root2 = await mount(c2.element, host2)
  try {
    assert.equal(document.querySelector('.dsh-sc-single-workspace-list .dsh-sc-row[data-session-id="a"]'), null)
    await locateFromTab('a')
    await flush(80)
    const view = c2.stores.view.getSnapshot()
    assert.equal(view.collapsed['single-workspace:w1'], undefined)
    assert.equal(view.collapsed['time-group:today'], true, 'a workspace-scoped pin lives outside the time buckets and does not expand them')
    const row = document.querySelector('.dsh-sc-single-workspace-list .dsh-sc-row[data-session-id="a"]')
    assert.ok(row && row.classList.contains('is-located'), 'the real single-workspace row is highlighted')
    assert.equal(document.querySelector('[data-toast]'), null)
  } finally {
    await unmount(root2)
  }

  setupDom()
  const data3 = withCurrent(simple, 'b')
  const c3 = createHarness({
    data: data3,
    config: { animations: false, locateSwitchWorkspace: false },
    view: { viewMode: 'grouped', workspaceId: 'w2', allViewMode: 'grouped', pinScopes: { a: 'global' }, pinnedOrder: ['a'] },
    tabs: ['a', 'b'],
  })
  const host3 = document.getElementById('native-parent').nextElementSibling
  const root3 = await mount(c3.element, host3)
  try {
    await locateFromTab('a')
    await flush(60)
    assert.equal(c3.stores.view.getSnapshot().workspaceId, 'w2', 'automatic workspace switching stays disabled')
    assert.equal(c3.stores.toast.getSnapshot().message, '当前会话在其他工作区；已关闭定位时自动切换工作区。')
    assert.equal(document.querySelector('.is-located'), null)
  } finally {
    await unmount(root3)
  }
})

test('定位到工作区 moves a hidden global pin out of Recent into its workspace, while a visible Recent pin stays in place', async () => {
  setupDom()
  const data = withCurrent(simple, 'b')
  const c = createHarness({
    data,
    config: { animations: false },
    view: { viewMode: 'flat', workspaceId: null, allViewMode: 'flat', pinScopes: { a: 'global' }, pinnedOrder: ['a'] },
    tabs: ['a', 'b'],
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="a"]'), null, 'Recent hides the globally pinned duplicate')
    await locateFromTab('a')
    await flush(60)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.viewMode, 'grouped', 'Recent has no workspace title, so the target workspace is entered')
    assert.equal(view.workspaceId, 'w1')
    assert.equal(view.allViewMode, 'flat', 'the previous Recent mode is kept as the return mode')
    assert.ok(document.querySelector('.dsh-sc-topbar .dsh-sc-workspace-btn').classList.contains('is-located'))
    assert.equal(document.querySelector('[data-toast]'), null)
  } finally {
    await unmount(root)
  }

  setupDom()
  const data2 = withCurrent(simple, 'b')
  const c2 = createHarness({
    data: data2,
    config: { animations: false, pinKeepGlobalDuplicates: true },
    view: {
      viewMode: 'flat', workspaceId: null, allViewMode: 'flat', pinScopes: { a: 'global' }, pinnedOrder: ['a'],
      collapsed: { 'time-group:today': true },
    },
    tabs: ['a', 'b'],
  })
  const host2 = document.getElementById('native-parent').nextElementSibling
  const root2 = await mount(c2.element, host2)
  try {
    await locateFromTab('a')
    await flush(80)
    const view = c2.stores.view.getSnapshot()
    assert.equal(view.viewMode, 'flat', 'a visible ordinary Recent row is located without changing the view')
    assert.equal(view.workspaceId, null)
    assert.equal(view.collapsed['time-group:today'], undefined, 'the Recent time bucket is expanded')
    const row = document.querySelector('.dsh-sc-sidebar .dsh-sc-row[data-session-id="a"]')
    assert.ok(row && row.classList.contains('is-located'))
    assert.equal(document.querySelector('[data-toast]'), null)
  } finally {
    await unmount(root2)
  }
})

test('locate-current keeps its existing global-pin priority and notification contracts', async () => {
  setupDom()
  const data = withCurrent(simple, 'a')
  const c = createHarness({
    data,
    config: { animations: false, tabsPresentation: 'separate' },
    view: { viewMode: 'grouped', workspaceId: null, pinScopes: { a: 'global' }, pinnedOrder: ['a'] },
    tabs: ['a', 'b'],
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const button = document.querySelector('.dsh-sc-locate-btn')
    assert.ok(button && !button.disabled)
    await act(async () => { click(button) })
    await flush(40)
    const pinnedCopy = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="a"]')
    assert.ok(pinnedCopy.classList.contains('is-located'), 'the toolbar button keeps locating globally pinned current sessions in the pin area')
    assert.equal(workspaceSection('w1').querySelector('.is-located'), null)
  } finally {
    await unmount(root)
  }
})

test('定位到工作区 uses the latest recorded visit time for a visited-sorted target workspace', async () => {
  const old = NOW - 40 * DAY
  const dataFor = current => withCurrent(fixture({
    workspaces: [
      { workspaceId: 'w1', title: 'One', path: '/one' },
      { workspaceId: 'w2', title: 'Two', path: '/two' },
    ],
    sessions: [
      session('s', 'Current in One', 'w1', NOW - MIN),
      session('t', 'Target in Two', 'w2', old),
      session('u', 'Older sibling in Two', 'w2', old - 2 * MIN),
    ],
  }), current)
  const viewFor = collapsed => ({
    viewMode: 'grouped', workspaceId: 'w1', allViewMode: 'grouped',
    sortBy: 'updated', workspaceSortBy: { w2: 'visited' }, collapsed,
  })

  // The view stays on the updated-sorted workspace while the tab click already
  // records a fresh visit for the visited-sorted target workspace. Locating T
  // must use that store value for the target row, its time bucket and its
  // collapse key instead of the reused non-visited row snapshot.
  setupDom()
  const c = createHarness({
    data: dataFor('s'),
    config: { animations: false, timeGroupsMode: 'all', timeGroupEarlier: false, timeGroupToday: true },
    view: viewFor({ 'time-group:today': true }),
    tabs: ['s', 't'],
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    assert.equal(c.stores.view.getSnapshot().workspaceId, 'w1')
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="t"]'), null, 'the target workspace is not visible yet')
    await act(async () => { click(document.querySelector('[data-dsh-sc-vtab-open="t"]')) })
    await flush(10)
    assert.deepEqual(c.calls.open, ['t'])
    assert.equal(c.stores.view.getSnapshot().workspaceId, 'w1', 'the deferred host switch keeps the old workspace rendered')
    const recorded = c.stores.visited.getSnapshot().seen.t
    assert.ok(recorded >= NOW - 1000 && recorded > old + DAY, 'the tab click pre-recorded a fresh visit for T')
    await locateFromTab('t')
    await flush(80)
    assert.equal(c.stores.toast.getSnapshot().message, null, 'the fresh visit moved T into an enabled time bucket')
    assert.equal(document.querySelector('[data-toast]'), null)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.workspaceId, 'w2', 'locate enters the visited-sorted target workspace')
    assert.deepEqual({ ...view.workspaceSortBy }, { w2: 'visited' }, 'the per-workspace sort override is preserved')
    assert.equal(view.collapsed['time-group:today'], undefined, 'the enabled today bucket is revealed using the fresh visit time')
    const row = document.querySelector('.dsh-sc-row[data-session-id="t"]')
    assert.ok(row && row.classList.contains('is-located'), 'the target row is highlighted in its real workspace')
    assert.ok(document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="today"]')?.contains(row),
      'T is bucketed by its fresh visit time, not its old updatedAt')
    assert.equal(document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="earlier"]'), null,
      'T does not need the disabled earlier bucket that its stale updatedAt would have selected')
  } finally {
    await unmount(root)
  }

  // The same freshness rule must not defeat a genuinely disabled destination
  // bucket: stale earlier sorting would have looked enabled, but the fresh
  // visit puts T into today, which is disabled here.
  setupDom()
  const blocked = createHarness({
    data: dataFor('s'),
    config: { animations: false, timeGroupsMode: 'all', timeGroupEarlier: true, timeGroupToday: false },
    view: viewFor({}),
    tabs: ['s', 't'],
  })
  const blockedHost = document.getElementById('native-parent').nextElementSibling
  const blockedRoot = await mount(blocked.element, blockedHost)
  try {
    await act(async () => { click(document.querySelector('[data-dsh-sc-vtab-open="t"]')) })
    await flush(10)
    await locateFromTab('t')
    await flush(40)
    assert.equal(blocked.stores.view.getSnapshot().workspaceId, 'w1', 'locate does not enter a workspace whose fresh bucket is disabled')
    assert.equal(blocked.stores.toast.getSnapshot().message, '当前会话所在的时间维度已关闭；请在会话列表设置中启用。')
  } finally {
    await unmount(blockedRoot)
  }

  // The toolbar entry shares the new locate implementation and also refreshes
  // a stale target row when the host has already made T current in W2.
  setupDom()
  const toolbar = createHarness({
    data: dataFor('t'),
    config: { animations: false, timeGroupsMode: 'all', timeGroupEarlier: false, timeGroupToday: true },
    view: viewFor({}),
    tabs: ['s', 't'],
  })
  const toolbarHost = document.getElementById('native-parent').nextElementSibling
  const toolbarRoot = await mount(toolbar.element, toolbarHost)
  try {
    const button = document.querySelector('.dsh-sc-locate-btn')
    assert.ok(button && !button.disabled, 'the toolbar locate-current action is available')
    await act(async () => { click(button) })
    await flush(80)
    assert.equal(document.querySelector('[data-toast]'), null, 'toolbar locate also reads the fresh visit time')
    assert.equal(toolbar.stores.view.getSnapshot().workspaceId, 'w2')
    assert.ok(document.querySelector('.dsh-sc-row[data-session-id="t"]')?.classList.contains('is-located'))
  } finally {
    await unmount(toolbarRoot)
  }
})
