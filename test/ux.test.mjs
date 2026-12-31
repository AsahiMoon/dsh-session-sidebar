import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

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

// Load react-dom only after the DOM globals exist, as in a real browser page.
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
  Menu: ({ open, anchor, items, onSelect, selectedId, search }) => React.createElement('div', { className: 'test-menu', 'data-selected-id': selectedId || undefined },
    anchor,
    open ? React.createElement('div', { role: 'menu' },
      search ? React.createElement('input', {
        type: 'text', className: 'test-menu-search', value: search.value,
        'aria-label': search.label, placeholder: search.label,
        onChange: event => search.onChange?.(event.target.value),
      }) : null,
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

function fakeForm(value = core.DEFAULTS, user = {}) {
  const snapshot = { status: 'ready', value, writable: true, revision: 1, base: {}, user }
  return {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    set: async () => true,
    unset: async () => true,
    mutate: async () => true,
  }
}

function statefulForm(initial = core.DEFAULTS) {
  let snapshot = {
    status: 'ready', value: { ...core.DEFAULTS, ...initial }, writable: true,
    revision: 1, base: {}, user: { ...initial },
  }
  const listeners = new Set()
  const emit = () => { for (const listener of [...listeners]) listener() }
  return {
    getSnapshot: () => snapshot,
    subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener) },
    async set(field, value) {
      snapshot = {
        ...snapshot,
        value: { ...snapshot.value, [field]: value },
        user: { ...snapshot.user, [field]: value },
        revision: snapshot.revision + 1,
      }
      emit()
      return true
    },
    async unset(field) {
      const value = { ...snapshot.value }
      const user = { ...snapshot.user }
      delete value[field]
      delete user[field]
      snapshot = { ...snapshot, value, user, revision: snapshot.revision + 1 }
      emit()
      return true
    },
    async mutate(ops) {
      const value = { ...snapshot.value }
      const user = { ...snapshot.user }
      for (const op of ops) {
        const field = op.path?.[0]
        if (!field) continue
        if (op.op === 'unset') {
          delete value[field]
          delete user[field]
        }
        else if (op.op === 'set') {
          value[field] = op.value
          user[field] = op.value
        }
      }
      snapshot = { ...snapshot, value, user, revision: snapshot.revision + 1 }
      emit()
      return true
    },
  }
}

function click(element, init = {}) {
  element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true, ...init }))
}

function keydown(element, key, init = {}) {
  element.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
}

function input(element, value) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set
  setter.call(element, value)
  element.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  element.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
}

function dispatchDrag(element, type, { clientY = 0 } = {}) {
  const event = new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, clientY })
  const data = { effectAllowed: '', dropEffect: '', setData() {}, getData() { return '' } }
  Object.defineProperty(event, 'dataTransfer', { configurable: true, value: data })
  element.dispatchEvent(event)
  return event
}

function stubRect(element, top, height = 32) {
  element.getBoundingClientRect = () => ({ top, bottom: top + height, left: 0, right: 300, width: 300, height, x: 0, y: top, toJSON() {} })
}

function selectValue(element, value) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value').set
  setter.call(element, value)
  element.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
}

async function flush(ms = 0) {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })
}

function setupDom({ header = true } = {}) {
  document.body.innerHTML = ''
  const native = document.createElement('div')
  native.id = 'native-parent'
  const slot = document.createElement('div')
  slot.setAttribute('data-slot', 'sidebar.workspaces')
  slot.innerHTML = '<div class="native-workspace-browser">Native browser</div>'
  native.appendChild(slot)
  let headerNode = null
  if (header) {
    headerNode = document.createElement('header')
    headerNode.setAttribute('data-sidebar-workspace-header', '')
    headerNode.innerHTML = '<button type="button" aria-label="Search" aria-expanded="false">search</button><input type="text" tabindex="-1" aria-label="Native search">'
    slot.appendChild(headerNode)
  }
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
  return { native, slot, header: headerNode, container }
}

function createHarness(options = {}) {
  const config = core.normalizeConfig(options.config || {})
  let workspaces = options.workspaces || {
    items: [
      { workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a', 'b'] },
      { workspaceId: 'w2', title: 'Two', path: '/two', sessionIds: ['c', 'd'] },
    ],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  }
  let list = options.list || {
    phase: 'ready',
    ids: ['a', 'b', 'c', 'd'],
    byId: {
      a: { id: 'a', displayTitle: 'Alpha', updatedAt: NOW - 60_000, running: true, blank: false, retainedBy: {} },
      b: { id: 'b', displayTitle: 'Beta', updatedAt: NOW - 120_000, running: false, blank: false, retainedBy: {} },
      c: { id: 'c', displayTitle: 'Gamma', updatedAt: NOW - 180_000, running: false, blank: false, retainedBy: {} },
      d: { id: 'd', displayTitle: 'Delta', updatedAt: NOW - 240_000, running: false, blank: false, retainedBy: {} },
    },
    projectionsBySession: {},
  }
  let statuses = options.statuses || new Map([
    ['a', { running: true, completionUnread: false, pendingInteraction: undefined }],
    ['b', { running: false, completionUnread: true, pendingInteraction: undefined }],
    ['c', { running: false, completionUnread: false, pendingInteraction: { kind: 'approval' } }],
    ['d', { running: false, completionUnread: false, pendingInteraction: undefined }],
  ])
  const calls = { open: [], pin: [], unpin: [], archive: [], unarchive: [], start: [], cancel: [], interrupt: [], contextMenu: [] }
  const services = {
    uiWorkspace: {
      openSession: id => calls.open.push(id),
      pinSession: options.pinSession || (async (id) => { calls.pin.push(id); if (!workspaces.pinnedSessionIds.includes(id)) workspaces.pinnedSessionIds.unshift(id) }),
      unpinSession: options.unpinSession || (async (id) => { calls.unpin.push(id); workspaces.pinnedSessionIds = workspaces.pinnedSessionIds.filter(item => item !== id) }),
      archiveSession: async id => calls.archive.push(id),
      unarchiveSession: async id => calls.unarchive.push(id),
      pickDirectory: async () => null,
      openWorkspace: async () => {},
      startSession: id => calls.start.push(id),
    },
    workspaces: {
      create: async () => ({ workspaceId: 'w3' }),
      list: { getSnapshot: () => workspaces, subscribe: () => () => {} },
    },
    sessions: { list: { getSnapshot: () => list } },
  }
  if (options.pinAllowed) services.pinAllowed = options.pinAllowed
  if (options.sessionCreateAllowed) services.sessionCreateAllowed = options.sessionCreateAllowed
  if (options.sessionUsing) services.sessions.using = options.sessionUsing
  if (options.modelDirectories) services.modelDirectories = options.modelDirectories
  services.contextMenus = {
    open: (target, point, openOptions) => calls.contextMenu.push({ target, point, options: openOptions }),
  }
  const stores = {
    view: core.createStore(null, {
      viewMode: options.viewMode || 'grouped',
      sortBy: options.sortBy || 'updated',
      filter: options.filter || 'all',
      workspaceId: options.workspaceId || null,
      sidebarMode: 'enhanced',
      allViewMode: options.allViewMode || 'grouped',
      workspaceSortBy: options.workspaceSortBy || {},
      collapsed: {},
      pinnedOrder: [],
      pinScopes: {},
      pinnedWorkspaces: [],
      pinnedAreaCollapsed: false,
      workspacesCollapsed: false,
      functionsCollapsed: false,
      pluginsCollapsed: false,
      ...(options.view || {}),
    }),
    folders: core.createStore(null, { folders: [] }),
    selection: core.createStore(null, { active: false, ids: [] }),
    dock: core.createStore(null, { collapsed: false }),
    firstSeen: core.createStore(null, { seen: options.firstSeen || { a: NOW - 10, b: NOW - 20, c: NOW - 30, d: NOW - 40 } }),
    visited: core.createStore(null, { seen: options.visited || {} }),
    unread: core.createStore(null, { ids: [] }),
    workspaceIcons: core.createStore(null, { byWorkspace: {}, recent: [] }),
    colors: core.createStore(null, core.normalizeColorState(options.colors)),
    confirm: core.createStore(null, { request: null }),
    dialog: core.createStore(null, { folder: false, archived: false, settings: false, iconWorkspaceId: null, colorTarget: null }),
    toast: core.createStore(null, { message: null, tone: 'info', seq: 0 }),
    runtime: core.createStore(null, { fallbackNative: false }),
  }
  const contextTargets = []
  const useContextMenu = options.useContextMenu || (() => ({
    getTriggerProps: (target, handlers = {}) => {
      contextTargets.push(target)
      return handlers
    },
  }))
  const form = options.form || fakeForm(config)
  const stopController = { request: noop, confirm: async () => {}, cancel: noop }
  const runtimeProps = {
    form, locale: options.locale || null, services, stores, stopController, wide: options.wide !== false,
    useSessions: selector => selector(list),
    useSessionStatus: selector => selector(statuses),
    useWorkspaces: selector => selector(workspaces),
    useContextMenu,
  }
  const element = options.liveConfig
    ? React.createElement(core.SessionControlRuntime, runtimeProps)
    : React.createElement(core.EnabledRuntime, { ...runtimeProps, config })
  return {
    config, form, stores, services, calls, element, workspaces, contextTargets,
    setList(next) { list = next },
    getList() { return list },
    setStatuses(next) { statuses = next },
    getStatuses() { return statuses },
    setWorkspaces(next) { workspaces = next },
    getWorkspaces() { return workspaces },
  }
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

async function switchSidebarModeFromDialog() {
  await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
  await act(async () => { click(document.querySelector('[data-menu-item="settings"]')) })
  const modal = document.querySelector('[data-modal="会话侧栏设置"]')
  assert.ok(modal, 'the sidebar settings dialog is open')
  const row = modal.querySelector('[data-dsh-sc-sidebar-mode]')
  assert.ok(row, 'the settings dialog exposes the sidebar mode control')
  await act(async () => { click(row.querySelector('button')) })
}

function singleWorkspaceFixture() {
  const workspaces = {
    items: [
      { workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a', 'b', 'e'] },
      { workspaceId: 'w2', title: 'Two', path: '/two', sessionIds: ['c', 'd'] },
    ],
    archivedSessionIds: [],
    pinnedSessionIds: ['b', 'c'],
  }
  const list = {
    phase: 'ready',
    ids: ['a', 'b', 'e', 'c', 'd'],
    byId: {
      a: { id: 'a', displayTitle: 'Alpha', updatedAt: NOW - 40_000, running: true, blank: false, retainedBy: { mainView: 1 } },
      b: { id: 'b', displayTitle: 'Beta', updatedAt: NOW - 60_000, running: false, blank: false, retainedBy: {} },
      e: { id: 'e', displayTitle: 'Epsilon', updatedAt: NOW - 100_000, running: false, blank: false, retainedBy: {} },
      c: { id: 'c', displayTitle: 'Gamma', updatedAt: NOW - 20_000, running: false, blank: false, retainedBy: {} },
      d: { id: 'd', displayTitle: 'Delta', updatedAt: NOW - 80_000, running: false, blank: false, retainedBy: {} },
    },
    projectionsBySession: {},
  }
  const statuses = new Map([
    ['a', { running: true, completionUnread: false, pendingInteraction: undefined }],
    ['b', { running: false, completionUnread: true, pendingInteraction: undefined }],
    ['e', { running: false, completionUnread: false, pendingInteraction: undefined }],
    ['c', { running: false, completionUnread: false, pendingInteraction: { kind: 'approval' } }],
    ['d', { running: false, completionUnread: false, pendingInteraction: undefined }],
  ])
  const firstSeen = {
    a: NOW - 50_000,
    b: NOW - 60_000,
    e: NOW - 10_000,
    c: NOW - 40_000,
    d: NOW - 70_000,
  }
  return { workspaces, list, statuses, firstSeen }
}

function withCurrentSession(fixture, currentId) {
  return {
    ...fixture,
    list: {
      ...fixture.list,
      byId: Object.fromEntries(Object.entries(fixture.list.byId).map(([id, summary]) => [
        id,
        { ...summary, retainedBy: id === currentId ? { mainView: 1 } : {} },
      ])),
    },
  }
}

const visualCSS = source.slice(source.indexOf('const CSS_TEXT ='), source.indexOf('\n`', source.indexOf('const CSS_TEXT =')))

test('CSS tokens, stable action rails, readable metadata, and calm typography share one visual system', () => {
  assert.ok(visualCSS.includes('@media (hover: none), (pointer: coarse)'), 'touch fallback applies when hover is unavailable or the primary pointer is coarse')
  assert.ok(!visualCSS.includes('(any-pointer: coarse)'), 'hybrid mouse and touch desktops keep hover-only inactive controls')
  assert.ok(visualCSS.includes('--dsh-sc-accent: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary, #4176e6));'), 'local accent resolves through compatible host aliases')
  assert.ok(visualCSS.includes('--dsh-sc-hover: var(--dsw-alias-interactive-bg-hover, color-mix(') && visualCSS.includes('--dsh-sc-overlay: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1, #ffffff));'), 'unpublished host aliases have reliable theme fallbacks')
  assert.ok(visualCSS.includes('--dsh-sc-warn-ink: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #f59e0b) 60%, var(--dsw-alias-label-primary, #0f1115));') && !visualCSS.includes('state-warning-primary'), 'warning icons mix with primary text instead of relying on low-contrast amber')
  assert.ok(visualCSS.includes('--dsh-sc-success-ink: color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 55%, var(--dsw-alias-label-primary, #0f1115));'), 'success ink stays readable on light selected rows and dark themes')
  assert.ok(visualCSS.includes('.dsh-sc-row-action { flex: none; opacity: 0; pointer-events: none; width: 0; min-width: 0; height: 24px; padding: 0; overflow: hidden;'), 'inactive row controls collapse to zero width without reserving a hidden rail')
  assert.ok(visualCSS.includes('.dsh-sc-row:hover .dsh-sc-row-action, .dsh-sc-row:has(:focus-visible) .dsh-sc-row-action, .dsh-sc-row:has(.dsh-sc-row-more[aria-expanded="true"]) .dsh-sc-row-action { width: 24px; opacity: 1; pointer-events: auto; }') && visualCSS.includes('.dsh-sc-row-action svg { visibility: hidden; }') && visualCSS.includes('.dsh-sc-row:hover .dsh-sc-row-action svg, .dsh-sc-row:has(:focus-visible) .dsh-sc-row-action svg, .dsh-sc-row:has(.dsh-sc-row-more[aria-expanded="true"]) .dsh-sc-row-action svg, .dsh-sc-row-action.is-active svg { visibility: visible; }'), 'hover, keyboard-visible focus, an open menu, and active pins restore the real control width and glyphs')
  assert.ok(visualCSS.includes('.dsh-sc-row-pin.is-active { width: 24px; opacity: 1; pointer-events: auto; color: var(--dsh-sc-secondary); }'), 'active pins stay visible in quiet neutral ink')
  assert.ok(/\.dsh-sc-row-actions \{\n  position: static; flex: none; display: flex;/.test(visualCSS) && !visualCSS.includes('position: absolute; right: 4px; top: 50%; transform: translateY(-50%);'), 'row action rail is in normal flow and no longer overlays titles')
  assert.ok(/\.dsh-sc-group-actions \{ display: flex; flex: none;/.test(visualCSS) && !/\.dsh-sc-group-actions \{[^}]*position: absolute/.test(visualCSS), 'folder actions reserve their own slots in the header flex row')
  assert.ok(visualCSS.includes('.dsh-sc-row-meta {\n  display: flex; flex: 0 0 auto; align-items: center; justify-content: flex-end; gap: 4px; min-width: 0; max-width: none; overflow: hidden;'), 'metadata cannot shrink or lose time and status to the title flex track')
  assert.ok(visualCSS.includes('.dsh-sc-row-meta > span { flex: 0 0 auto; }') && visualCSS.includes('.dsh-sc-row-meta > .dsh-sc-row-ws, .dsh-sc-row-meta > .dsh-sc-row-folder, .dsh-sc-row-meta > .dsh-sc-row-snippet, .dsh-sc-row-meta > .dsh-sc-row-branch, .dsh-sc-row-meta > .dsh-sc-row-tags { flex: 0 1 auto; min-width: 0; overflow: hidden; }'), 'time and status stay intact while optional metadata shrinks first')
  assert.ok(visualCSS.includes('@container (max-width: 400px) {') && visualCSS.includes('@container (max-width: 340px) {') && visualCSS.includes('@container (max-width: 250px) {\n  .dsh-sc-sidebar .dsh-sc-global-pin-row .dsh-sc-row-aux { display: none; }\n}') && !visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row-time { display: none; }'), 'normal-row time and status stay intact at every width; only the pinned workspace subtitle folds away whole at the narrowest size')
  assert.ok(visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row:not(:has(.dsh-sc-row-action[data-dsh-sc-row-pin]:focus-visible)) .dsh-sc-row-action[data-dsh-sc-row-pin]:not(.is-active) {\n    width: 0; opacity: 0; pointer-events: none;\n  }') && visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row .dsh-sc-row-action { width: 28px; height: 28px; opacity: 1; pointer-events: auto; }') && !visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row .dsh-sc-row-action[data-dsh-sc-row-pin]:not(.is-active) { width: 24px; opacity: 1; pointer-events: auto; }'), 'narrow pointer and touch rows keep inactive pins folded into the More menu, while those zero-width controls remain in keyboard order and expand on focus; touch actions use 28px targets')
  assert.ok(!visualCSS.includes('.dsh-sc-row.has-1-active-pin { padding-right') && !visualCSS.includes('min-height: var(--dsh-sc-row-height, 28px) !important') && !visualCSS.includes('min-height: var(--dsh-sc-row-height, 32px) !important'), 'no late padding hacks or !important height overrides remain')
  assert.ok(!visualCSS.includes('.dsh-sc-row.is-current::before') && !visualCSS.includes('.dsh-sc-row.is-current .dsh-sc-row-title') && visualCSS.includes('.dsh-sc-row.is-current, .dsh-sc-row.is-selected { background: var(--dsh-sc-hover); }'), 'current and selected rows share the native neutral hover fill, without an accent bar or bold title')
  assert.ok(visualCSS.includes('.dsh-sc-row.is-located {\n  background: var(--dsh-sc-hover);\n  box-shadow: inset 0 0 0 2px var(--dsh-sc-accent);'), 'located highlight ring takes precedence in the base state')
  assert.ok(visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row.dsh-sc-has-tint.is-located {\n  background-color: color-mix(in srgb, var(--dsh-sc-tint) 8%, var(--dsh-sc-hover));\n  box-shadow: inset 0 0 0 2px var(--dsh-sc-accent);\n}'), 'a tinted row keeps its tint and located ring instead of overpainting either')
  assert.ok(visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row.dsh-sc-has-tint {\n  background-color: color-mix(in srgb, var(--dsh-sc-tint) 8%, transparent);\n}') && visualCSS.includes('background-color: color-mix(in srgb, var(--dsh-sc-tint) 4%, transparent);') && visualCSS.includes('background-color: color-mix(in srgb, var(--dsh-sc-tint) 7%, transparent);'), 'user colour tags stay visible through weaker row and group tint layers')
  assert.ok(visualCSS.includes('.dsh-sc-status-glyph[data-dsh-sc-status-icon="running"] {\n  color: var(--dsh-sc-running-ink);') && visualCSS.includes('.dsh-sc-status-glyph[data-dsh-sc-status-icon="pending"] { color: var(--dsh-sc-warn-ink); }') && visualCSS.includes('.dsh-sc-status-glyph[data-dsh-sc-status-icon="unread"] { color: var(--dsh-sc-success-ink); }') && visualCSS.includes('--dsh-sc-running-ink: var(--dsw-alias-label-secondary, #61666b);'), 'activity status glyphs share the readable ink scale: neutral running, amber pending, success unread')
  assert.ok(visualCSS.includes('.dsh-sc-status-glyph > svg { display: block; flex: none; }') && visualCSS.includes('animation: dsh-sc-spin 900ms linear infinite;') && !visualCSS.includes('.dsh-sc-status-glyph[data-dsh-sc-status-icon="running"] > svg { display: none; }') && !visualCSS.includes('.dsh-sc-status-glyph[data-dsh-sc-status-icon="pending"] > svg') && !visualCSS.includes('.dsh-sc-status-glyph[data-dsh-sc-status-icon="pending"]::before') && !visualCSS.includes('border-top-color: currentColor; border-right-color: currentColor;') && !visualCSS.includes('.dsh-sc-dot {') && !visualCSS.includes('.dsh-sc-tab-dot {') && !visualCSS.includes('.dsh-sc-vtab-state-dot {'), 'host SVG status glyphs stay visible: no display:none override, CSS ring, pseudo-element dot, or legacy status dot remains; only the real loading glyph rotates')
  assert.ok(visualCSS.includes('.dsh-sc-status-count--running, .dsh-sc-status-hint--running .dsh-sc-status-count { color: var(--dsh-sc-running-ink); }') && visualCSS.includes('.dsh-sc-status-count--pending, .dsh-sc-status-hint--pending .dsh-sc-status-count { color: var(--dsh-sc-warn-ink); }') && visualCSS.includes('.dsh-sc-status-count--unread, .dsh-sc-status-hint--unread .dsh-sc-status-count { color: var(--dsh-sc-success-ink); }'), 'status counts keep the neutral, amber and success ink scale next to their host glyphs')
  assert.ok(visualCSS.includes('.dsh-sc-workspace-name { font-size: 14px; font-weight: 400; line-height: 20px;') && visualCSS.includes('color: var(--dsh-sc-text); font-size: 14px; line-height: 20px; font-weight: 400;'), 'workspace switcher and group headers use the native 14/20 regular hierarchy')
  assert.ok(visualCSS.includes('color: var(--dsh-sc-text); font-size: 14px; line-height: 20px; font-weight: 400;') && visualCSS.includes('--dsh-sc-region-title-size: 12px;') && visualCSS.includes('font-size: 11px; line-height: 16px;'), 'row bodies, region titles, and auxiliary copy follow the 14 / 12 / 11 scale')
  for (const value of ['--dsh-sc-row-height: 32px; --dsh-sc-workspace-height: 32px; --dsh-sc-region-height: 32px;', '--dsh-sc-row-height: 34px; --dsh-sc-workspace-height: 36px; --dsh-sc-region-height: 34px;', '--dsh-sc-row-height: 42px; --dsh-sc-workspace-height: 42px; --dsh-sc-region-height: 38px;']) {
    assert.ok(visualCSS.includes(value), 'missing unified density token set: ' + value)
  }
  assert.ok(visualCSS.includes('.dsh-sc-density-compact {') && visualCSS.includes('.dsh-sc-density-standard {') && visualCSS.includes('.dsh-sc-density-relaxed {'))
  assert.equal(visualCSS.split('--dsh-sc-row-indent: 26px; --dsh-sc-row-child-indent: 26px;').length - 1, 3, 'all densities share the same 26px leading grid from the row edge')
  assert.ok(visualCSS.includes('.dsh-sc-row {\n  position: relative; display: flex; align-items: center; gap: 0; min-height: var(--dsh-sc-row-height, 32px); box-sizing: border-box;\n  padding: 0 8px 0 calc(var(--dsh-sc-row-indent, 26px) - 3px);\n  border-inline: 3px solid transparent; border-radius: var(--dsw-radius-md, 12px); background: transparent; background-clip: padding-box; box-shadow: none;'), 'rows use native 32px geometry, an inset neutral fill with 12px host radius, and no fixed height')
  assert.ok(visualCSS.includes('.dsh-sc-rows { display: flex; flex-direction: column; gap: var(--dsh-sc-list-gap, 2px); }') && visualCSS.includes('.dsh-sc-group-section + .dsh-sc-group-section { margin-top: var(--dsh-sc-section-gap, 4px); }') && visualCSS.includes('margin-top: var(--dsh-sc-time-gap, 8px);'))
  assert.ok(visualCSS.includes('.dsh-sc-show-more {\n  display: inline-flex; align-self: flex-start; align-items: center; gap: 4px; min-height: var(--dsh-sc-row-height, 32px);\n  margin: 2px 0 2px var(--dsh-sc-row-child-indent, 26px);'), 'show-more aligns with child rows')
  assert.ok(!visualCSS.includes('.dsh-sc-workspace-group-body::before') && !visualCSS.includes('--dsh-sc-tree-x') && visualCSS.includes('.dsh-sc-workspace-children { display: flex; flex-direction: column; gap: 0; min-width: 0; padding-left: 12px; }') && !visualCSS.includes('.dsh-sc-workspace-group-body .dsh-sc-rows .dsh-sc-row {'), 'no trunk guide or extra child indent; nesting is carried only by the 12px workspace-children indent')
  assert.ok(visualCSS.includes('.dsh-sc-group-leading { position: relative; display: inline-flex; flex: none; align-items: center; justify-content: center; width: 16px; height: 20px;') && visualCSS.includes('.dsh-sc-group-head:has(.dsh-sc-group-leading .dsh-sc-chevron):hover .dsh-sc-group-leading .dsh-sc-chevron,') && visualCSS.includes('.dsh-sc-group-head:has(.dsh-sc-group-leading .dsh-sc-chevron):focus-within .dsh-sc-group-folder,') && visualCSS.includes('.dsh-sc-group-arrow-placeholder { display: none; }'), 'one compact 16x20 workspace slot shows the folder or emoji at rest and only collapsible workspaces reveal the arrow on hover or focus')
  assert.ok(visualCSS.includes('.dsh-sc-dock {\n  display: flex; flex: 0 0 100%; flex-direction: column; gap: 4px; box-sizing: border-box; container-type: inline-size;\n  width: 100%; max-height: min(28vh, 200px);') && visualCSS.includes('background: transparent; box-shadow: none;'), 'activity region keeps its bounded height, transparent base, and no shadow')
  assert.ok(visualCSS.includes('.dsh-sc-tabs-popup, .dsh-sc-tab-menu, .dsh-sc-switcher { background: var(--dsh-sc-overlay);'), 'menus and popovers use opaque overlay surfaces')
  assert.ok(!visualCSS.includes('background: color-mix(in srgb, var(--dsh-sc-surface, var(--dsw-alias-bg-layer-1)) 95%, transparent)'), 'overlays are not affected by user tab opacity')
  assert.ok(visualCSS.includes('.dsh-sc-pin-menu-action:focus-visible { background: var(--dsh-sc-accent-soft); outline: var(--dsh-sc-focus-ring); outline-offset: -2px; }'), 'pin menu keeps a clear focus ring')
  assert.ok(!visualCSS.includes('.dsh-sc-pin-menu-action:hover, .dsh-sc-pin-menu-action:focus-visible { background: var(--dsh-sc-hover); outline: none; }'), 'focus is never cleared on pin menu actions')
  assert.ok(visualCSS.includes('.dsh-sc-tab-menu-item:focus-visible, .dsh-sc-tab-menu-button:focus-visible { background: var(--dsh-sc-hover); outline: var(--dsh-sc-focus-ring); outline-offset: -2px; }'))
  assert.ok(visualCSS.includes('@container (max-width: 360px)') && visualCSS.includes('.dsh-sc-sidebar .dsh-sc-status-name { display: none; }'), 'medium-width folders switch status labels to semantic icon plus count')
  assert.ok(visualCSS.includes('.dsh-sc-status-hints[data-dsh-sc-primary="pending"] .dsh-sc-status-hint--pending') && visualCSS.includes('.dsh-sc-status-count { display: none; }'), 'very narrow folders keep only the highest-priority status glyph')
  assert.ok(visualCSS.includes('@container (max-width: 320px) {\n  .dsh-sc-dock .dsh-sc-dock-counts { gap: 4px; }\n  .dsh-sc-dock .dsh-sc-dock-count-name { display: none; }\n}'))
  assert.ok(visualCSS.includes('@media (prefers-reduced-motion: reduce)') && visualCSS.includes('.dsh-sc-no-anim *, .dsh-sc-no-anim *::before, .dsh-sc-no-anim *::after { animation: none !important; transition: none !important; }') && visualCSS.includes('html[data-dsh-sc-animations="off"] .dsh-sc-status-glyph[data-dsh-sc-status-icon="running"] { animation: none !important; }'), 'reduced motion and animation toggles stop the rotating loading glyph without timers')
  assert.ok(visualCSS.includes('.dsh-sc-portal-root, .dsh-sc-dock-root { background: transparent; }') && !visualCSS.includes('--dsh-sc-row-surface'), 'transparent theme surfaces remain intact')
  assert.ok(!visualCSS.includes('.dsh-sc-compact .dsh-sc-row {') && !visualCSS.includes('.dsh-sc-compact .dsh-sc-group-head'), 'legacy compact specificity overrides are gone instead of being stacked under the density tokens')
})

test('session row markup places title alone, state on the right of the meta line, and actions outside the open control', () => {
  const row = {
    id: 'a', title: 'A very long session title that can ellipsize', workspaceName: 'A long workspace name', branch: 'feature/sidebar', updatedAt: NOW - 60_000,
    state: { primary: 'pending', running: true, childRunning: false, childIds: [], pending: { kind: 'plan' }, unread: false, live: true, labelKey: 'state.plan', tone: 'pending' },
    pinnedSession: false, folderId: null, folderName: '',
  }
  const html = renderToStaticMarkup(React.createElement(core.SidebarNowContext.Provider, { value: NOW },
    React.createElement(core.SessionRow, {
      row, config: core.normalizeConfig({}), t, current: false, selection: { active: false, ids: [] },
      onToggleSelect: noop, onOpen: noop, onPin: noop, onArchive: noop, onMove: noop,
      useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
      showWorkspace: true, folders: [],
    })))
  const openStart = html.indexOf('dsh-sc-row-open')
  const titleAt = html.indexOf('dsh-sc-row-title')
  const metaAt = html.indexOf('dsh-sc-row-meta')
  const stateAt = html.indexOf('dsh-sc-row-state')
  const actionsAt = html.indexOf('dsh-sc-row-actions')
  assert.ok(openStart >= 0 && titleAt > openStart && metaAt > titleAt && stateAt > metaAt && actionsAt > stateAt)
  assert.ok(!html.includes('dsh-sc-row-sub'), 'session rows use one title line with right-side auxiliary info and no repeated subtitle')
  assert.ok(html.includes('title="计划待审"'), 'full state is kept as the tooltip')
  assert.ok(html.includes('dsh-sc-row-state-full'))
  assert.ok(html.includes('dsh-sc-row-state-short'))
  assert.ok(html.includes('dsh-sc-row-status dsh-sc-row-status--pending'))
  assert.ok(html.includes('dsh-sc-row-branch') && html.includes('dsh-sc-branch-icon') && html.includes('feature/sidebar'))
  assert.ok(html.includes('title="分支：feature/sidebar"'))
  assert.ok(html.includes('dsh-sc-row-time'), 'relative time is rendered on the right when the time strategy shows it')
  assert.ok(html.includes('title="A long workspace name"'), 'truncated workspace names stay readable on hover')
  assert.ok(html.includes('data-icon="pin"') && html.includes('data-icon="workspace-tree"'))
  assert.ok(html.includes('dsh-sc-row-pin--global') && html.includes('dsh-sc-row-pin--workspace'))
  assert.ok(html.includes('title="置顶到全局"') && html.includes('title="置顶到工作区"'))
  assert.ok(html.includes('aria-pressed="false"'))
  assert.ok(!/class="dsh-sc-row[^"]*"[^>]*tabindex="0"/.test(html), 'the outer row is no longer the keyboard target')
  assert.ok(html.includes('class="dsh-sc-row-open"'))
  const pinnedHtml = renderToStaticMarkup(React.createElement(core.SidebarNowContext.Provider, { value: NOW },
    React.createElement(core.SessionRow, {
      row: { ...row, pinnedSession: true }, config: core.normalizeConfig({}), t, current: false, selection: { active: false, ids: [] },
      onToggleSelect: noop, onOpen: noop, onPin: noop, onArchive: noop, onMove: noop,
      useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
      showWorkspace: true, folders: [],
    })))
  assert.ok(pinnedHtml.includes('class="dsh-sc-row-actions"'))
  assert.ok(pinnedHtml.includes('has-1-active-pin'), 'an active pin reserves stable action space')
  assert.ok(/class="[^"]*dsh-sc-row-pin--global is-active/.test(pinnedHtml), 'the active pin button stays visible and accented')
  assert.ok(!/class="[^"]*dsh-sc-row-pin--workspace is-active/.test(pinnedHtml))
})

test('row pin buttons expose distinct tooltips, toggle independently, and share undo and ordering with the menu', async () => {
  const c = createHarness()
  const { slot, container } = setupDom()
  const root = await mount(c.element, container)
  const pinGlobalA = document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-pin--global')
  const pinWorkspaceA = document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-pin--workspace')
  assert.ok(pinGlobalA && pinWorkspaceA)
  assert.equal(pinGlobalA.getAttribute('title'), '置顶到全局')
  assert.equal(pinWorkspaceA.getAttribute('title'), '置顶到工作区')
  assert.ok(pinGlobalA.querySelector('[data-icon="pin"]'))
  assert.ok(pinWorkspaceA.querySelector('[data-icon="workspace-tree"]'))

  await act(async () => { click(pinGlobalA) })
  await flush()
  assert.deepEqual(c.calls.pin, ['a'])
  assert.equal(c.stores.view.getSnapshot().pinScopes.a, 'global')
  assert.equal(c.stores.toast.getSnapshot().message, '已置顶到全局置顶区域。')
  assert.ok(c.stores.toast.getSnapshot().undo)
  const undoNotice = slot.parentElement.querySelector('[data-dsh-sc-undo-toast]')
  assert.ok(undoNotice, 'pin feedback is rendered in the enhanced portal root')
  assert.ok(undoNotice.textContent.includes('全局置顶'))
  const undoButton = undoNotice.querySelector('.dsh-sc-undo-action')
  assert.equal(undoButton.textContent, '撤销')
  await act(async () => { click(undoButton) })
  await flush()
  assert.deepEqual(c.calls.unpin, ['a'])
  assert.ok(!c.stores.view.getSnapshot().pinnedOrder.includes('a'))
  assert.equal(c.stores.toast.getSnapshot().message, '已撤销置顶。')
  await unmount(root)

  // The default-scope shortcut remains in More; explicit scope actions use the same toggle logic.
  const workspaceDefault = createHarness({ config: { pinMode: 'workspace' } })
  const dom2 = setupDom()
  const root2 = await mount(workspaceDefault.element, dom2.container)
  const pin = document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-pin--workspace')
  assert.equal(pin.getAttribute('title'), '置顶到工作区')
  const more = document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-more')
  await act(async () => { click(more) })
  const items = Array.from(document.querySelectorAll('.dsh-sc-row [data-menu-item]'))
  const ids = items.map(item => item.getAttribute('data-menu-item'))
  assert.ok(ids.includes('pin'))
  assert.ok(ids.includes('pin:global'))
  assert.ok(ids.includes('pin:workspace'))
  assert.equal(items.find(item => item.getAttribute('data-menu-item') === 'pin').textContent, '置顶会话（默认：工作区）')
  await act(async () => { click(items.find(item => item.getAttribute('data-menu-item') === 'pin:global')) })
  await flush()
  assert.deepEqual(workspaceDefault.calls.pin, ['a'])
  assert.equal(workspaceDefault.stores.view.getSnapshot().pinScopes.a, 'global')
  await unmount(root2)

  // A globally pinned row can add a workspace pin without removing the global one.
  const pinned = createHarness({
    view: {
      pinnedOrder: ['z', 'a', 'b'],
      pinScopes: { z: 'global', a: 'global', b: 'global' },
      pinnedAreaCollapsed: false,
    },
    workspaces: {
      items: [
        { workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a', 'b'] },
        { workspaceId: 'w2', title: 'Two', path: '/two', sessionIds: ['c', 'd'] },
      ],
      archivedSessionIds: [],
      pinnedSessionIds: ['b', 'a', 'z'],
    },
    list: {
      phase: 'ready',
      ids: ['z', 'a', 'b', 'c', 'd'],
      byId: {
        z: { id: 'z', displayTitle: 'Zeta', updatedAt: NOW - 10_000, running: false, blank: false, retainedBy: {} },
        a: { id: 'a', displayTitle: 'Alpha', updatedAt: NOW - 60_000, running: true, blank: false, retainedBy: {} },
        b: { id: 'b', displayTitle: 'Beta', updatedAt: NOW - 120_000, running: false, blank: false, retainedBy: {} },
        c: { id: 'c', displayTitle: 'Gamma', updatedAt: NOW - 180_000, running: false, blank: false, retainedBy: {} },
        d: { id: 'd', displayTitle: 'Delta', updatedAt: NOW - 240_000, running: false, blank: false, retainedBy: {} },
      },
      projectionsBySession: {},
    },
  })
  const dom3 = setupDom()
  const root3 = await mount(pinned.element, dom3.container)
  const pinnedRow = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="a"]')
  assert.ok(pinnedRow)
  assert.ok(pinnedRow.querySelector('.dsh-sc-row-pin--global.is-active'), 'the active global pin stays directly visible')
  assert.ok(pinnedRow.querySelector('.dsh-sc-row-pin--workspace'), 'the independent workspace pin button stays reachable')
  assert.ok(pinnedRow.querySelector('.dsh-sc-row-more'))
  await act(async () => { click(pinnedRow.querySelector('.dsh-sc-row-more')) })
  const pinnedItems = Array.from(document.querySelectorAll('.dsh-sc-pinned-section [data-menu-item]'))
  const byId = id => pinnedItems.find(item => item.getAttribute('data-menu-item') === id)
  assert.equal(byId('unpin'), undefined)
  assert.ok(byId('pin:global').textContent.includes('取消全局置顶'))
  assert.ok(byId('pin:workspace').textContent.includes('置顶到工作区'))
  assert.equal(byId('pin:up').disabled, false)
  assert.equal(byId('pin:down').disabled, false)
  await act(async () => { click(byId('pin:up')) })
  assert.deepEqual(pinned.stores.view.getSnapshot().pinnedOrder.slice(0, 3), ['a', 'z', 'b'])
  const pinnedRowAgain = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="a"]')
  await act(async () => { click(pinnedRowAgain.querySelector('.dsh-sc-row-more')) })
  const secondItems = Array.from(document.querySelectorAll('.dsh-sc-pinned-section [data-menu-item]'))
  const workspaceToggle = secondItems.find(item => item.getAttribute('data-menu-item') === 'pin:workspace')
  assert.ok(workspaceToggle)
  const pinCallsBefore = pinned.calls.pin.length
  await act(async () => { click(workspaceToggle) })
  assert.equal(pinned.stores.view.getSnapshot().pinScopes.a, 'both', 'adding workspace pin preserves global pin')
  assert.equal(pinned.calls.pin.length, pinCallsBefore, 'adding the second local scope needs no second native pin call')
  assert.equal(pinned.stores.toast.getSnapshot().message, '已置顶到工作区置顶区域。')
  assert.deepEqual(pinned.stores.toast.getSnapshot().undo, { kind: 'remove-pin-scope', sessionId: 'a', scope: 'workspace' })
  await unmount(root3)
})

test('session open, pin, overflow, and checkbox are independent keyboard and pointer targets', async () => {
  const row = {
    id: 'a', title: 'Alpha', workspaceName: 'One', updatedAt: NOW - 60_000,
    state: { primary: 'idle', running: false, childRunning: false, childIds: [], pending: undefined, unread: false, live: false, labelKey: null, tone: 'idle' },
    pinnedSession: false, folderId: null, folderName: '',
  }
  const calls = { open: [], toggle: [], pin: [] }
  const c = createHarness()
  function Harness() {
    const [selection, setSelection] = React.useState({ active: false, ids: [] })
    return React.createElement(core.SidebarNowContext.Provider, { value: NOW },
      React.createElement(core.SessionRow, {
        row, config: core.normalizeConfig({}), t, current: false, selection,
        onToggleSelect: id => { calls.toggle.push(id); setSelection(current => ({ ...current, ids: current.ids.includes(id) ? current.ids.filter(item => item !== id) : [...current.ids, id] })) },
        onOpen: id => calls.open.push(id),
        onTogglePin: (id, scope) => calls.pin.push([id, scope]),
        onArchive: noop, onMove: noop, folders: [],
        useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
        showWorkspace: true,
      }))
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => { root.render(React.createElement(Harness)) })
  const open = container.querySelector('.dsh-sc-row-open')
  const pinWorkspace = container.querySelector('.dsh-sc-row-pin--workspace')
  const pinGlobal = container.querySelector('.dsh-sc-row-pin--global')
  const more = container.querySelector('.dsh-sc-row-more')
  assert.ok(open && pinWorkspace && pinGlobal && more)
  await act(async () => { click(open) })
  assert.deepEqual(calls.open, ['a'])
  await act(async () => { keydown(open, 'Enter') })
  await act(async () => { keydown(open, ' ') })
  assert.deepEqual(calls.open, ['a', 'a', 'a'])
  assert.deepEqual(calls.pin, [])
  assert.deepEqual(calls.toggle, [])

  await act(async () => { click(pinWorkspace) })
  assert.deepEqual(calls.pin, [['a', 'workspace']])
  await act(async () => { click(pinGlobal) })
  assert.deepEqual(calls.pin, [['a', 'workspace'], ['a', 'global']])
  assert.deepEqual(calls.open, ['a', 'a', 'a'], 'pin clicks must not open the session')
  await act(async () => { keydown(pinGlobal, 'Enter') })
  await act(async () => { keydown(pinWorkspace, ' ') })
  assert.equal(calls.pin.length, 2)
  assert.deepEqual(calls.open, ['a', 'a', 'a'], 'pin keyboard events must not bubble into the parent row')

  await act(async () => { click(more) })
  const menuOpen = container.querySelector('[role="menu"]')
  assert.ok(menuOpen)
  await act(async () => { keydown(more, 'Enter') })
  assert.deepEqual(calls.open, ['a', 'a', 'a'])
  await act(async () => { click(more) })
  assert.equal(container.querySelector('[role="menu"]'), null)
  await unmount(root)
  container.remove()

  // Selection mode uses an independent checkbox.
  function SelectHarness() {
    const [selection, setSelection] = React.useState({ active: true, ids: [] })
    return React.createElement(core.SidebarNowContext.Provider, { value: NOW },
      React.createElement(core.SessionRow, {
        row, config: core.normalizeConfig({}), t, current: false, selection,
        onToggleSelect: id => { calls.toggle.push(id); setSelection(current => ({ ...current, ids: current.ids.includes(id) ? current.ids.filter(item => item !== id) : [...current.ids, id] })) },
        onOpen: id => calls.open.push(id), onPin: noop, onArchive: noop, onMove: noop,
        folders: [], useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }), showWorkspace: true,
      }))
  }
  calls.toggle.length = 0
  calls.open.length = 0
  const container2 = document.createElement('div')
  document.body.appendChild(container2)
  const root2 = createRoot(container2)
  await act(async () => { root2.render(React.createElement(SelectHarness)) })
  const selectOpen = container2.querySelector('.dsh-sc-row-open')
  const checkbox = container2.querySelector('input[type="checkbox"]')
  assert.equal(checkbox.getAttribute('aria-label'), '选择会话')
  await act(async () => { click(checkbox) })
  assert.deepEqual(calls.toggle, ['a'])
  assert.deepEqual(calls.open, [], 'checkbox click must not open the session')
  assert.equal(checkbox.checked, true)
  await act(async () => { keydown(checkbox, ' ') })
  assert.deepEqual(calls.open, [])
  await act(async () => { click(selectOpen) })
  assert.deepEqual(calls.toggle, ['a', 'a'])
  assert.deepEqual(calls.open, [])
  await unmount(root2)
  container2.remove()
})

test('native sidebar mounts untouched, enhanced mode hides it only after render, and one click switches both ways', async () => {
  const { slot, container } = setupDom()
  const c = createHarness()
  const root = await mount(c.element, container)
  try {
    assert.equal(c.stores.view.getSnapshot().sidebarMode, 'enhanced')
    assert.equal(slot.getAttribute('data-dsh-session-control-hidden'), '', 'native slot is hidden only after the enhanced tree committed')
    const portalRoot = slot.parentElement.querySelector('[data-dsh-session-control-root]')
    assert.ok(portalRoot && portalRoot.querySelector('.dsh-sc-sidebar'))
    assert.ok(slot.textContent.includes('Native browser'), 'the original workspace browser stays mounted')
    assert.ok(document.querySelector('[data-dsh-sc-dock-root] .dsh-sc-dock'))
    assert.ok(document.querySelector('[data-dsh-sc-region-header="functions"]'))
    assert.equal(document.documentElement.getAttribute('data-dsh-sc-animations'), 'on')
    assert.equal(c.stores.runtime.getSnapshot().fallbackNative, false)
    assert.equal(document.querySelector('.dsh-sc-topbar .dsh-sc-mode-btn'), null)
    assert.equal(document.querySelector('.dsh-sc-topbar button[aria-label="切换到原生侧栏"]'), null, 'the toolbar no longer hosts the native-sidebar button')

    await switchSidebarModeFromDialog()
    await flush(20)
    assert.equal(c.stores.view.getSnapshot().sidebarMode, 'native')
    assert.equal(document.querySelector('[data-modal="会话侧栏设置"]'), null, 'switching from the modal closes it')
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false)
    assert.equal(slot.parentElement.querySelector('[data-dsh-session-control-root]'), null)
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null)
    assert.equal(document.querySelector('[data-dsh-sc-dock-root]'), null)
    assert.equal(document.querySelector('[data-dsh-sc-region-header]'), null)
    assert.equal(document.querySelector('[data-dsh-sc-native-region]'), null)
    assert.equal(document.documentElement.hasAttribute('data-dsh-sc-animations'), false)
    assert.equal(c.stores.runtime.getSnapshot().fallbackNative, true)
    const entry = document.querySelector('[data-dsh-sc-native-entry="native"]')
    assert.ok(entry, 'native mode exposes a clear way back to the enhanced sidebar')
    assert.ok(entry.textContent.includes('恢复增强侧栏'))
    assert.ok(slot.offsetParent !== null || slot.isConnected, 'native browser remains in the document')

    await act(async () => { click(entry.querySelector('.dsh-sc-native-entry-action')) })
    await flush(30)
    assert.equal(c.stores.view.getSnapshot().sidebarMode, 'enhanced')
    assert.equal(slot.getAttribute('data-dsh-session-control-hidden'), '')
    assert.ok(document.querySelector('.dsh-sc-sidebar'))
    assert.equal(document.querySelector('[data-dsh-sc-native-entry]'), null)
    assert.equal(c.stores.runtime.getSnapshot().fallbackNative, false)
    assert.ok(document.querySelector('[data-dsh-sc-region-header="functions"]'))
  } finally {
    await unmount(root)
  }
  assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false, 'closing the plugin restores the native sidebar')
  assert.equal(slot.parentElement.querySelector('[data-dsh-session-control-root]'), null)
  assert.equal(document.querySelector('.dsh-sc-sidebar'), null)
})

test('narrow layout never hides native or mounts enhanced chrome and restores native pin ownership', async () => {
  const { slot, container } = setupDom()
  const c = createHarness({ wide: false })
  const root = await mount(c.element, container)
  try {
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false)
    assert.equal(slot.parentElement.querySelector('[data-dsh-session-control-root]'), null)
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null)
    assert.equal(document.querySelector('[data-dsh-sc-region-header]'), null)
    assert.equal(document.querySelector('[data-dsh-sc-dock-root]'), null)
    assert.equal(document.querySelector('[data-dsh-sc-native-entry]'), null, 'narrow/drawer native UI stays unobstructed')
    assert.equal(c.stores.runtime.getSnapshot().fallbackNative, true)
    assert.ok(slot.textContent.includes('Native browser'))
  } finally {
    await unmount(root)
  }
  assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false)
})

test('a render failure restores native UI, and retry only hides native after the enhanced tree renders again', async () => {
  const { slot, container } = setupDom()
  const c = createHarness()
  const originalError = console.error
  console.error = () => {}
  const root = await mount(c.element, container)
  try {
    assert.equal(slot.getAttribute('data-dsh-session-control-hidden'), '')
    const brokenList = {
      ...c.getList(),
      byId: { ...c.getList().byId, a: { ...c.getList().byId.a, displayTitle: { broken: true } } },
    }
    c.setList(brokenList)
    await act(async () => { c.stores.toast.set({ message: '', tone: 'info', seq: 1 }) })
    await flush(20)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false, 'hidden attribute is removed after an exception')
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null)
    assert.equal(slot.parentElement.querySelector('[data-dsh-session-control-root]'), null)
    assert.equal(c.stores.runtime.getSnapshot().fallbackNative, true)
    const fallback = document.querySelector('[data-dsh-sc-native-entry="fallback"]')
    assert.ok(fallback)
    assert.ok(fallback.textContent.includes('恢复原生侧栏') || fallback.textContent.includes('已恢复原生侧栏'))
    assert.ok(fallback.querySelector('.dsh-sc-native-entry-action').textContent.includes('重试增强侧栏'))

    c.setList({ ...brokenList, byId: { ...brokenList.byId, a: { ...brokenList.byId.a, displayTitle: 'Alpha' } } })
    await act(async () => { click(fallback.querySelector('.dsh-sc-native-entry-action')) })
    await flush(30)
    assert.equal(c.stores.view.getSnapshot().sidebarMode, 'enhanced')
    assert.equal(slot.getAttribute('data-dsh-session-control-hidden'), '')
    assert.ok(document.querySelector('.dsh-sc-sidebar'))
    assert.equal(document.querySelector('[data-dsh-sc-native-entry]'), null)
    assert.equal(c.stores.runtime.getSnapshot().fallbackNative, false)
  } finally {
    console.error = originalError
    await unmount(root)
  }
})

test('an exception on the very first enhanced render never hides the native browser', async () => {
  const { slot, container } = setupDom()
  const c = createHarness({
    list: {
      phase: 'ready', ids: ['a'],
      byId: { a: { id: 'a', displayTitle: { broken: true }, updatedAt: NOW, running: false, blank: false, retainedBy: {} } },
      projectionsBySession: {},
    },
  })
  const originalError = console.error
  console.error = () => {}
  const root = await mount(c.element, container)
  try {
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false)
    assert.ok(slot.textContent.includes('Native browser'))
    assert.ok(document.querySelector('[data-dsh-sc-native-entry="fallback"]'))
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null)
    assert.equal(c.stores.runtime.getSnapshot().fallbackNative, true)
  } finally {
    console.error = originalError
    await unmount(root)
  }
})

test('native workspace search temporarily reveals the original browser, focuses its input, and restores enhanced on close', async () => {
  const { slot, header, container } = setupDom()
  const c = createHarness()
  const root = await mount(c.element, container)
  try {
    const nativeInput = header.querySelector('input[type="text"]')
    const nativeButton = header.querySelector('button[aria-expanded]')
    assert.equal(slot.getAttribute('data-dsh-session-control-hidden'), '')
    assert.ok(document.querySelector('.dsh-sc-sidebar'))

    await act(async () => {
      nativeInput.setAttribute('tabindex', '0')
      nativeButton.setAttribute('aria-expanded', 'true')
      await new Promise(resolve => setTimeout(resolve, 120))
    })
    await flush(40)
    assert.equal(c.stores.view.getSnapshot().sidebarMode, 'enhanced', 'temporary reveal must not overwrite the saved mode')
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false)
    assert.equal(slot.parentElement.querySelector('[data-dsh-session-control-root]'), null)
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null)
    assert.equal(document.querySelector('[data-dsh-sc-native-entry]'), null, 'no restore prompt competes with the active native search')
    assert.equal(document.activeElement, nativeInput, 'focus is restored into the native search input')
    assert.equal(c.stores.runtime.getSnapshot().fallbackNative, true)

    await act(async () => {
      nativeInput.setAttribute('tabindex', '-1')
      nativeButton.setAttribute('aria-expanded', 'false')
      await new Promise(resolve => setTimeout(resolve, 40))
    })
    await flush(50)
    assert.equal(c.stores.view.getSnapshot().sidebarMode, 'enhanced')
    assert.equal(slot.getAttribute('data-dsh-session-control-hidden'), '', 'enhanced hides native again only after re-rendering')
    assert.ok(document.querySelector('.dsh-sc-sidebar'))
    assert.equal(document.querySelector('[data-dsh-sc-native-entry]'), null)
    assert.equal(c.stores.runtime.getSnapshot().fallbackNative, false)
  } finally {
    await unmount(root)
  }

})

test('local toolbar search is collapsible, combines with filters, exits on Escape, and clears empty results without persisting', async () => {
  setupDom({ header: false })
  const c = createHarness()
  const root = await mount(c.element, document.getElementById('native-parent').nextElementSibling)
  const rowIds = () => Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id'))
  try {
    assert.deepEqual(rowIds(), ['a', 'b', 'c', 'd'])
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await flush(30)
    const searchInput = document.querySelector('.dsh-sc-search-input')
    assert.ok(searchInput, 'search field opens in the toolbar region')
    assert.equal(document.activeElement, searchInput)
    assert.equal(searchInput.getAttribute('placeholder'), '搜索会话标题、工作区名或聊天内容…')

    await act(async () => { click(document.querySelector('.dsh-sc-filter-tab--pending')) })
    assert.deepEqual(rowIds(), ['c'])
    await act(async () => { input(searchInput, 'two') })
    assert.deepEqual(rowIds(), ['c'], 'workspace-name search combines with the pending status filter')
    await act(async () => { input(searchInput, 'alpha') })
    assert.deepEqual(rowIds(), [], 'title search also obeys the active status filter')
    const clearButton = document.querySelector('.dsh-sc-empty-clear')
    assert.ok(clearButton, 'empty result set offers one-click clear')
    assert.equal(clearButton.textContent, '清除筛选')
    assert.ok(document.querySelector('.dsh-sc-empty').textContent.includes('没有符合条件的会话'))
    await act(async () => { click(clearButton) })
    assert.equal(c.stores.view.getSnapshot().filter, 'all')
    assert.equal(c.stores.view.getSnapshot().workspaceId, null)
    assert.equal(document.querySelector('.dsh-sc-search-input'), null)
    assert.deepEqual(rowIds(), ['a', 'b', 'c', 'd'])

    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await flush(20)
    const reopened = document.querySelector('.dsh-sc-search-input')
    assert.ok(reopened)
    await act(async () => { input(reopened, 'beta') })
    assert.deepEqual(rowIds(), ['b'])
    await act(async () => { keydown(reopened, 'Escape') })
    assert.equal(document.querySelector('.dsh-sc-search-input'), null)
    assert.deepEqual(rowIds(), ['a', 'b', 'c', 'd'])
    assert.equal(document.activeElement, document.querySelector('.dsh-sc-search-toggle'))

    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await flush(20)
    const third = document.querySelector('.dsh-sc-search-input')
    await act(async () => { input(third, 'two') })
    assert.deepEqual(rowIds(), ['c', 'd'])
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    assert.equal(document.querySelector('.dsh-sc-search-input'), null)
    assert.deepEqual(rowIds(), ['a', 'b', 'c', 'd'], 'collapsing search clears its local query')
    assert.equal(Object.keys(c.stores.view.getSnapshot()).some(key => /search|query/i.test(key)), false)
    assert.equal(dom.window.localStorage.length, 0, 'search never writes to browser storage')
  } finally {
    await unmount(root)
  }
})

test('All workspaces keeps the global Recent view and restores the grouped workspace view', async () => {
  setupDom({ header: false })
  const c = createHarness({ workspaceId: null })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  const rowIds = () => Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id')).sort()
  try {
    assert.deepEqual(rowIds(), ['a', 'b', 'c', 'd'])
    assert.equal(c.stores.view.getSnapshot().viewMode, 'grouped')
    assert.equal(document.querySelectorAll('.dsh-sc-group-head').length, 2)
    const workspaceButton = document.querySelector('.dsh-sc-workspace-btn')
    assert.equal(workspaceButton.getAttribute('title'), '全部工作区')
    assert.equal(document.querySelector('.dsh-sc-workspace-menu .test-menu').getAttribute('data-selected-id'), 'ws:all')
    await act(async () => { click(document.querySelector('.dsh-sc-topbar-view-toggle')) })
    assert.equal(c.stores.view.getSnapshot().viewMode, 'flat')
    assert.equal(c.stores.view.getSnapshot().workspaceId, null)
    assert.deepEqual(rowIds(), ['a', 'b', 'c', 'd'], 'Recent is a global list')
    assert.equal(document.querySelectorAll('.dsh-sc-group-head').length, 0)
    assert.equal(document.querySelector('.dsh-sc-workspace-btn').getAttribute('title'), '全部工作区')
    assert.equal(document.querySelector('.dsh-sc-workspace-menu .test-menu').getAttribute('data-selected-id'), 'ws:all', 'the selected menu item matches the actual ws:all id')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--all').getAttribute('aria-label'), '全部 4')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--running').getAttribute('aria-label'), '运行中 1')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--pending').getAttribute('aria-label'), '待确认 1')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--unread').getAttribute('aria-label'), '未读 1')
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await flush(20)
    const searchInput = document.querySelector('.dsh-sc-search-input')
    await act(async () => { input(searchInput, 'no-such-session') })
    assert.deepEqual(rowIds(), [])
    await act(async () => { click(document.querySelector('.dsh-sc-empty-clear')) })
    assert.equal(c.stores.view.getSnapshot().filter, 'all')
    assert.equal(c.stores.view.getSnapshot().viewMode, 'flat')
    assert.equal(c.stores.view.getSnapshot().workspaceId, null)
    assert.equal(document.querySelector('.dsh-sc-search-input'), null)
    assert.deepEqual(rowIds(), ['a', 'b', 'c', 'd'])
    await act(async () => { click(document.querySelector('.dsh-sc-topbar-view-toggle')) })
    assert.equal(c.stores.view.getSnapshot().viewMode, 'grouped')
    assert.equal(c.stores.view.getSnapshot().workspaceId, null)
    assert.deepEqual(rowIds(), ['a', 'b', 'c', 'd'], 'Workspaces returns to the grouped all-workspaces view')
    assert.equal(document.querySelectorAll('.dsh-sc-group-head').length, 2)
    assert.equal(document.querySelector('.dsh-sc-workspace-btn').getAttribute('title'), '全部工作区')
    assert.equal(document.querySelector('.dsh-sc-workspace-menu .test-menu').getAttribute('data-selected-id'), 'ws:all')
  } finally {
    await unmount(root)
  }
})

test('single workspace layout hides duplicate chrome, scopes counts, keeps global pins, and pins workspace rows first', async () => {
  setupDom({ header: false })
  const fixture = singleWorkspaceFixture()
  const c = createHarness({
    ...fixture,
    view: {
      viewMode: 'grouped',
      workspaceId: 'w1',
      allViewMode: 'grouped',
      pinScopes: { b: 'workspace', c: 'global' },
      pinnedOrder: ['b', 'c'],
      collapsed: { 'workspace:w2': true },
    },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  const singleIds = () => Array.from(document.querySelectorAll('[data-dsh-sc-single-workspace] .dsh-sc-row[data-session-id]'))
    .map(node => node.getAttribute('data-session-id'))
  try {
    const sidebar = document.querySelector('.dsh-sc-sidebar')
    assert.ok(sidebar.classList.contains('is-single-workspace'))
    assert.equal(document.querySelector('.dsh-sc-topbar-view-toggle'), null)
    assert.equal(document.querySelector('.dsh-sc-group-head'), null, 'the repeated workspace folder header is removed')
    assert.equal(document.querySelector('.dsh-sc-workspace-collapse-toggle').getAttribute('aria-expanded'), 'true', 'single workspace keeps the top fold arrow')
    assert.equal(document.querySelector('[data-dsh-sc-single-workspace]').getAttribute('data-dsh-sc-single-workspace'), 'w1')
    assert.deepEqual(singleIds(), ['b', 'a', 'e'], 'workspace-pinned rows sit above ordinary rows')
    assert.ok(document.querySelector('[data-dsh-sc-single-workspace] .dsh-sc-pinned-item .dsh-sc-row[data-session-id="b"]'))
    assert.equal(document.querySelectorAll('[data-dsh-sc-single-workspace] .dsh-sc-row-ws').length, 0, 'single-workspace subtitles omit the repeated workspace name')
    assert.ok(document.querySelector('[data-dsh-sc-single-workspace] .dsh-sc-row[data-session-id="a"]').classList.contains('is-current'))
    const globalPin = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="c"]')
    assert.ok(globalPin, 'global pins stay above the toolbar even when a single workspace is selected')
    assert.equal(globalPin.querySelector('.dsh-sc-row-ws').textContent, 'Two')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--all').getAttribute('aria-label'), '全部 3')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--running').getAttribute('aria-label'), '运行中 1')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--pending').getAttribute('aria-label'), '待确认 0')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--unread').getAttribute('aria-label'), '未读 1')
    const create = document.querySelector('.dsh-sc-workspace-new')
    assert.ok(create)
    assert.equal(create.getAttribute('aria-label'), '在「One」新建会话')
    await act(async () => { click(create) })
    assert.deepEqual(c.calls.start, ['w1'])

    await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
    let itemIds = Array.from(document.querySelectorAll('[data-menu-item]')).map(node => node.getAttribute('data-menu-item'))
    assert.ok(!itemIds.includes('view:grouped') && !itemIds.includes('view:flat'), 'single-workspace More menu omits the Workspaces / Recent view submenu')
    assert.ok(itemIds.includes('sort:updated') && itemIds.includes('sort:created'), `missing sort in ${JSON.stringify(itemIds)}`)
    assert.ok(itemIds.includes('workspace-manage'), `missing workspace-manage in ${JSON.stringify(itemIds)}`)
    assert.equal(document.querySelector('[data-menu-item="workspace-manage"]').textContent, '管理工作区…')
    await act(async () => { click(document.querySelector('[data-menu-item="workspace-manage"]')) })
    await flush(5)
    assert.equal(c.calls.contextMenu.length, 1)
    assert.deepEqual(c.calls.contextMenu[0].target, {
      kind: 'workspace',
      value: { workspaceId: 'w1', path: '/one', displayTitle: 'One' },
    })
    assert.equal(c.calls.contextMenu[0].options.opener, 'session-control-workspace-manage')

    await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
    await act(async () => { click(document.querySelector('[data-menu-item="sort:created"]')) })
    assert.deepEqual(singleIds(), ['b', 'e', 'a'], 'workspace sort preference changes ordinary row order under the pinned row')
    assert.equal(c.stores.view.getSnapshot().sortBy, 'updated', 'changing a workspace sort does not overwrite the all-workspaces sort')
    assert.equal(c.stores.view.getSnapshot().workspaceSortBy.w1, 'created')
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="c"]'))
  } finally {
    await unmount(root)
  }
})

test('switching workspaces restores all-workspace view, collapse state, per-workspace sort, and scroll positions', async () => {
  setupDom({ header: false })
  const fixture = singleWorkspaceFixture()
  const c = createHarness({
    ...fixture,
    view: {
      viewMode: 'grouped',
      workspaceId: null,
      allViewMode: 'grouped',
      pinScopes: { b: 'workspace', c: 'global' },
      pinnedOrder: ['b', 'c'],
      collapsed: { 'workspace:w2': true },
    },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  const sidebar = () => document.querySelector('.dsh-sc-sidebar')
  const scrollTo = (value) => {
    const node = sidebar()
    node.scrollTop = value
    node.dispatchEvent(new dom.window.Event('scroll'))
  }
  const openWorkspace = async (id) => {
    await act(async () => { click(document.querySelector('.dsh-sc-workspace-btn')) })
    await act(async () => { click(document.querySelector(`[data-menu-item="${id}"]`)) })
  }
  const singleIds = () => Array.from(document.querySelectorAll('[data-dsh-sc-single-workspace] .dsh-sc-row[data-session-id]'))
    .map(node => node.getAttribute('data-session-id'))
  try {
    assert.equal(c.stores.view.getSnapshot().viewMode, 'grouped')
    assert.ok(document.querySelector('.dsh-sc-topbar-view-toggle'))
    scrollTo(120)
    await act(async () => { click(document.querySelector('.dsh-sc-topbar-view-toggle')) })
    assert.equal(c.stores.view.getSnapshot().viewMode, 'flat')
    assert.equal(c.stores.view.getSnapshot().workspaceId, null)
    assert.equal(sidebar().scrollTop, 0)
    scrollTo(45)

    await openWorkspace('ws:w1')
    assert.equal(c.stores.view.getSnapshot().viewMode, 'grouped')
    assert.equal(c.stores.view.getSnapshot().workspaceId, 'w1')
    assert.equal(c.stores.view.getSnapshot().allViewMode, 'flat', 'entering a workspace remembers the all-workspaces Recent view')
    assert.equal(document.querySelector('.dsh-sc-topbar-view-toggle'), null)
    assert.equal(sidebar().scrollTop, 0, 'a workspace uses its own scroll position')
    assert.deepEqual(singleIds(), ['b', 'a', 'e'])
    assert.ok(document.querySelector('[data-dsh-sc-single-workspace] .dsh-sc-row[data-session-id="a"]').classList.contains('is-current'))

    await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
    await act(async () => { click(document.querySelector('[data-menu-item="sort:created"]')) })
    assert.deepEqual(singleIds(), ['b', 'e', 'a'])
    scrollTo(80)
    await openWorkspace('ws:w2')
    assert.equal(c.stores.view.getSnapshot().workspaceId, 'w2')
    assert.equal(core.sortByForView(c.stores.view.getSnapshot()), 'updated', 'a new workspace starts from the global all-workspaces sort')
    assert.deepEqual(singleIds(), ['d'], 'global pin c stays in the global area and hidden from w2 ordinary rows')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--all').getAttribute('aria-label'), '全部 2')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--pending').getAttribute('aria-label'), '待确认 1')
    assert.equal(sidebar().scrollTop, 0)
    scrollTo(20)

    await openWorkspace('ws:w1')
    assert.equal(sidebar().scrollTop, 80, 'returning to w1 restores its scroll position')
    assert.deepEqual(singleIds(), ['b', 'e', 'a'], 'returning to w1 restores its sort preference')
    await openWorkspace('ws:w2')
    assert.equal(sidebar().scrollTop, 20, 'returning to w2 restores its scroll position')

    await openWorkspace('ws:all')
    assert.equal(c.stores.view.getSnapshot().workspaceId, null)
    assert.equal(c.stores.view.getSnapshot().viewMode, 'flat', 'All workspaces restores the previous Recent view choice')
    assert.equal(c.stores.view.getSnapshot().allViewMode, 'flat')
    assert.ok(document.querySelector('.dsh-sc-topbar-view-toggle'))
    assert.equal(document.querySelector('.dsh-sc-topbar-view-toggle').getAttribute('data-dsh-sc-view-toggle'), 'flat')
    assert.equal(sidebar().scrollTop, 45, 'returning to All workspaces restores its previous scroll position')
    assert.ok(document.querySelector('.dsh-sc-sidebar .dsh-sc-row[data-session-id="a"]').classList.contains('is-current'))

    await act(async () => { click(document.querySelector('.dsh-sc-topbar-view-toggle')) })
    assert.equal(c.stores.view.getSnapshot().viewMode, 'grouped')
    assert.equal(c.stores.view.getSnapshot().collapsed['workspace:w2'], true, 'mixed workspace collapse state is preserved across single-workspace visits')
    const w2Head = Array.from(document.querySelectorAll('.dsh-sc-group-head'))
      .find(node => node.textContent.includes('Two'))
    assert.ok(w2Head)
    assert.equal(w2Head.querySelector('.dsh-sc-group-toggle').getAttribute('aria-expanded'), 'false')
    assert.equal(c.stores.view.getSnapshot().sortBy, 'updated')
    assert.equal(c.stores.view.getSnapshot().workspaceSortBy.w1, 'created')

    await act(async () => { click(document.querySelector('.dsh-sc-workspace-collapse-toggle')) })
    assert.equal(c.stores.view.getSnapshot().workspacesCollapsed, true)
    await openWorkspace('ws:w1')
    assert.equal(document.querySelector('.dsh-sc-workspace-collapse-toggle').getAttribute('aria-expanded'), 'true')
    assert.deepEqual(singleIds(), ['b', 'e', 'a'], 'single-workspace rows stay visible after collapsing the all-workspaces region')
    await openWorkspace('ws:all')
    assert.equal(c.stores.view.getSnapshot().viewMode, 'grouped')
    assert.equal(document.querySelector('.dsh-sc-workspace-collapse-toggle').getAttribute('aria-expanded'), 'false', 'whole-workspace collapse state is restored when returning to All workspaces')
  } finally {
    await unmount(root)
  }
})

test('single-workspace top fold collapses only its own filters and list while keeping toolbar and global pins stable', async () => {
  setupDom({ header: false })
  const fixture = singleWorkspaceFixture()
  const c = createHarness({
    ...fixture,
    view: {
      viewMode: 'grouped',
      workspaceId: 'w1',
      allViewMode: 'grouped',
      pinScopes: { b: 'workspace', c: 'global' },
      pinnedOrder: ['b', 'c'],
      collapsed: {},
    },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  const singleIds = () => Array.from(document.querySelectorAll('[data-dsh-sc-single-workspace] .dsh-sc-row[data-session-id]'))
    .map(node => node.getAttribute('data-session-id'))
  const openWorkspace = async (id) => {
    await act(async () => { click(document.querySelector('.dsh-sc-workspace-btn')) })
    await act(async () => { click(document.querySelector(`[data-menu-item="${id}"]`)) })
  }
  try {
    const topbar = document.querySelector('.dsh-sc-topbar')
    const arrow = topbar.querySelector('.dsh-sc-workspace-collapse-toggle')
    const create = topbar.querySelector('.dsh-sc-workspace-new')
    const locate = topbar.querySelector('.dsh-sc-locate-btn')
    const search = topbar.querySelector('.dsh-sc-search-toggle')
    const more = topbar.querySelector('.dsh-sc-topbar-actions .test-menu > button')
    assert.ok(arrow)
    assert.equal(arrow.getAttribute('aria-expanded'), 'true')
    assert.ok(document.querySelector('.dsh-sc-filters'))
    assert.deepEqual(singleIds(), ['b', 'a', 'e'])

    await act(async () => { click(arrow) })
    assert.equal(c.stores.view.getSnapshot().collapsed['single-workspace:w1'], true)
    assert.equal(c.stores.view.getSnapshot().workspacesCollapsed, false, 'single-workspace collapse is independent from the all-workspaces collapse flag')
    assert.equal(document.querySelector('.dsh-sc-workspace-collapse-toggle').getAttribute('aria-expanded'), 'false')
    assert.equal(document.querySelector('.dsh-sc-filters'), null)
    assert.equal(document.querySelector('[data-dsh-sc-single-workspace]'), null)
    assert.equal(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="c"]') !== null, true, 'global pins stay visible')
    assert.ok(document.querySelector('[data-dsh-sc-region-header="functions"]'), 'native Functions region stays mounted')
    assert.ok(document.querySelector('[data-dsh-sc-region-header="plugins"]'), 'native Plugins region stays mounted')
    assert.equal(document.querySelector('.dsh-sc-workspace-btn'), topbar.querySelector('.dsh-sc-workspace-btn'))
    assert.equal(document.querySelector('.dsh-sc-workspace-collapse-toggle'), arrow)
    assert.equal(document.querySelector('.dsh-sc-workspace-new'), create)
    assert.equal(document.querySelector('.dsh-sc-locate-btn'), locate)
    assert.equal(document.querySelector('.dsh-sc-search-toggle'), search)
    assert.equal(document.querySelector('.dsh-sc-topbar-actions .test-menu > button'), more)

    await openWorkspace('ws:w2')
    assert.equal(document.querySelector('.dsh-sc-workspace-collapse-toggle').getAttribute('aria-expanded'), 'true', 'another workspace has its own expanded collapse state')
    assert.deepEqual(singleIds(), ['d'])
    await act(async () => { click(document.querySelector('.dsh-sc-workspace-collapse-toggle')) })
    assert.equal(c.stores.view.getSnapshot().collapsed['single-workspace:w2'], true)
    await openWorkspace('ws:w1')
    assert.equal(document.querySelector('.dsh-sc-workspace-collapse-toggle').getAttribute('aria-expanded'), 'false', 'the first workspace remembers its collapsed state')
    assert.equal(document.querySelector('.dsh-sc-filters'), null)
    await act(async () => { click(document.querySelector('.dsh-sc-workspace-collapse-toggle')) })
    assert.equal(document.querySelector('.dsh-sc-workspace-collapse-toggle').getAttribute('aria-expanded'), 'true')
    assert.ok(document.querySelector('.dsh-sc-filters'))
    assert.deepEqual(singleIds(), ['b', 'a', 'e'])
    await openWorkspace('ws:all')
    assert.equal(c.stores.view.getSnapshot().viewMode, 'grouped')
    assert.equal(document.querySelector('.dsh-sc-workspace-collapse-toggle').getAttribute('aria-expanded'), 'true')
    assert.ok(document.querySelector('.dsh-sc-filters'))
  } finally {
    await unmount(root)
  }
})

test('toolbar fold uses one shared leading slot and workspace folders use only open/closed folder icons', async () => {
  setupDom({ header: false })
  const c = createHarness({ view: { viewMode: 'grouped', workspaceId: null } })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mount(c.element, host)
  try {
    const topbar = document.querySelector('.dsh-sc-topbar')
    const menu = topbar.querySelector('.dsh-sc-workspace-menu')
    const collapse = menu.querySelector(':scope > .dsh-sc-workspace-collapse-toggle')
    assert.ok(collapse && collapse.classList.contains('dsh-sc-region-arrow'), 'the fold arrow is the common left-side region arrow')
    assert.equal(topbar.querySelector(':scope > .dsh-sc-workspace-collapse-toggle'), null, 'no second standalone fold button remains to the left')
    assert.ok(collapse.querySelector('.dsh-sc-chevron [data-icon="chevron-down"]'), 'the arrow is always visible with the common chevron glyph')
    const workspaceButton = menu.querySelector('.dsh-sc-workspace-btn')
    assert.ok(workspaceButton.querySelector('.dsh-sc-region-icon [data-icon="folder-open"]'), 'the region icon follows the arrow, like every other region header')
    assert.equal(workspaceButton.querySelectorAll('[data-icon="chevron-down"]').length, 1, 'the name area keeps its distinct workspace-menu chevron')
    assert.equal(topbar.querySelectorAll('[data-icon="folder-open"]').length, 1, 'the toolbar has one folder icon')
    await act(async () => { click(workspaceButton) })
    assert.ok(menu.querySelector('[role="menu"]'), 'clicking the name area still opens the workspace menu')
    await act(async () => { click(workspaceButton) })
    const groupHead = document.querySelector('.dsh-sc-group-head')
    const groupLeading = groupHead.querySelector('.dsh-sc-group-leading')
    assert.ok(groupLeading.querySelector('.dsh-sc-group-folder [data-icon="folder-open"]'), 'expanded workspace folders show the open folder glyph')
    const expandedArrow = groupLeading.querySelector('.dsh-sc-chevron')
    assert.ok(expandedArrow && expandedArrow.querySelector('[data-icon="chevron-down"]'), 'expanded workspace folders show a left-side fold arrow')
    assert.equal(expandedArrow.classList.contains('is-collapsed'), false, 'expanded folder arrow points down')
    assert.ok(groupHead.querySelector('.dsh-sc-group-toggle').classList.contains('is-expanded'))
    assert.ok(groupHead.closest('.dsh-sc-group-section').querySelector('.dsh-sc-collapse:not(.is-collapsed) .dsh-sc-workspace-group-body'), 'expanded folder exposes its collapsible body and guide line')
    assert.equal(groupHead.querySelectorAll('.dsh-sc-group-leading').length, 1, 'workspace folders have one leading slot, not separate chevron and folder slots')
    await act(async () => { click(groupHead.querySelector('.dsh-sc-group-title')) })
    assert.equal(c.stores.view.getSnapshot().collapsed['workspace:w1'], true)
    assert.ok(document.querySelector('.dsh-sc-group-leading .dsh-sc-group-folder [data-icon="folder-close"]'), 'a folded folder glyph changes to the closed folder in that slot')
    const collapsedArrow = document.querySelector('.dsh-sc-group-leading .dsh-sc-chevron')
    assert.ok(collapsedArrow && collapsedArrow.classList.contains('is-collapsed'), 'collapsed folder keeps its left arrow and rotates it to point right')
    assert.ok(document.querySelector('.dsh-sc-group-toggle.is-collapsed'))
    assert.ok(groupHead.closest('.dsh-sc-group-section').querySelector('.dsh-sc-collapse.is-collapsed .dsh-sc-workspace-group-body'), 'collapsed wrapper hides the workspace body and its guide line')
    await act(async () => { click(document.querySelector('.dsh-sc-group-leading .dsh-sc-group-folder [data-icon]')) })
    assert.notEqual(c.stores.view.getSnapshot().collapsed['workspace:w1'], true, 'clicking the folder icon itself toggles the workspace folder')
    await act(async () => { click(collapse) })
    await flush(5)
    assert.equal(c.stores.view.getSnapshot().workspacesCollapsed, true, 'clicking the overlapped icon still folds the whole workspace range')
    assert.equal(collapse.getAttribute('aria-expanded'), 'false')
    assert.ok(collapse.querySelector('.dsh-sc-chevron.is-collapsed'), 'the common arrow rotates when collapsed')
    assert.ok(workspaceButton.querySelector('.dsh-sc-region-icon [data-icon="folder-close"]'), 'the region icon swaps to the closed folder while the arrow stays')
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  const c2 = createHarness({ config: { collapseWorkspaces: false } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mount(c2.element, host)
  try {
    assert.equal(document.querySelector('.dsh-sc-workspace-collapse-toggle'), null)
    assert.ok(document.querySelector('.dsh-sc-workspace-menu > .dsh-sc-region-arrow.is-placeholder'), 'disabling region folding keeps the arrow column for alignment')
    assert.ok(document.querySelector('.dsh-sc-workspace-btn [data-icon="folder-open"]'), 'the folder icon stays next to the workspace title')
  } finally {
    await unmount(root)
  }
})

test('locate button has the required order, is disabled without a current session, and can be hidden by config', async () => {
  setupDom({ header: false })
  const fixture = withCurrentSession(singleWorkspaceFixture(), null)
  const c = createHarness({ ...fixture, workspaceId: 'w1' })
  const host = document.getElementById('native-parent').nextElementSibling
  let root = await mount(c.element, host)
  try {
    const actions = Array.from(document.querySelectorAll('.dsh-sc-topbar-actions > button, .dsh-sc-topbar-actions > .test-menu > button'))
      .map(node => node.getAttribute('aria-label'))
    const locateAt = actions.indexOf('定位当前会话')
    const searchAt = actions.indexOf('搜索会话')
    const moreAt = actions.findIndex(label => String(label).startsWith('更多操作'))
    assert.ok(locateAt >= 0 && searchAt > locateAt && moreAt > searchAt, `unexpected toolbar action order: ${JSON.stringify(actions)}`)
    const button = document.querySelector('.dsh-sc-locate-btn')
    assert.ok(button)
    assert.equal(button.getAttribute('title'), '定位当前会话')
    assert.equal(button.disabled, true)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  const disabled = createHarness({
    ...singleWorkspaceFixture(),
    workspaceId: 'w1',
    config: { locateCurrentSession: false },
  })
  const host2 = document.getElementById('native-parent').nextElementSibling
  root = await mount(disabled.element, host2)
  try {
    assert.equal(document.querySelector('.dsh-sc-locate-btn'), null)
  } finally {
    await unmount(root)
  }
})

test('locator prioritizes a global pin, expands its collapsed area, and keeps the lower workspace selection', async () => {
  setupDom({ header: false })
  const fixture = withCurrentSession(singleWorkspaceFixture(), 'c')
  const c = createHarness({
    ...fixture,
    config: { animations: false },
    view: {
      viewMode: 'grouped',
      workspaceId: 'w1',
      allViewMode: 'flat',
      filter: 'running',
      pinScopes: { b: 'workspace', c: 'global' },
      pinnedOrder: ['b', 'c'],
      pinnedAreaCollapsed: true,
      collapsed: { 'single-workspace:w1': true },
    },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.workspaceId, 'w1')
    assert.equal(view.viewMode, 'grouped')
    assert.equal(view.filter, 'running', 'the status filter is not cleared because global pins are not filter-dependent')
    assert.equal(view.pinnedAreaCollapsed, false)
    assert.equal(view.collapsed['single-workspace:w1'], true)
    assert.ok(!document.querySelector('.dsh-sc-pinned-section .dsh-sc-collapse').classList.contains('is-collapsed'))
    const target = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="c"]')
    assert.ok(target)
    assert.ok(target.classList.contains('is-current'))
    assert.ok(target.classList.contains('is-located'))
    assert.equal(document.querySelector('.dsh-sc-filters'), null, 'the lower single workspace remains collapsed')
  } finally {
    await unmount(root)
  }
})

test('locator switches workspace for an offscreen session and clears search and filter that hide it', async () => {
  setupDom({ header: false })
  const fixture = withCurrentSession(singleWorkspaceFixture(), 'd')
  const c = createHarness({
    ...fixture,
    config: { animations: false },
    view: {
      viewMode: 'grouped',
      workspaceId: 'w1',
      allViewMode: 'flat',
      pinScopes: { b: 'workspace', c: 'global' },
      pinnedOrder: ['b', 'c'],
      collapsed: { 'single-workspace:w2': true },
    },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-filter-tab--running')) })
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await flush(10)
    const search = document.querySelector('.dsh-sc-search-input')
    await act(async () => { input(search, 'no-such-match') })
    assert.equal(c.stores.view.getSnapshot().filter, 'running')
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.workspaceId, 'w2')
    assert.equal(view.viewMode, 'grouped')
    assert.equal(view.allViewMode, 'flat')
    assert.equal(view.filter, 'all')
    assert.equal(view.collapsed['single-workspace:w2'], undefined)
    const searchAfter = document.querySelector('.dsh-sc-search-input')
    assert.equal(searchAfter.value, '')
    assert.equal(document.querySelector('.dsh-sc-workspace-btn').getAttribute('title'), 'Two')
    const target = document.querySelector('[data-dsh-sc-single-workspace] .dsh-sc-row[data-session-id="d"]')
    assert.ok(target)
    assert.ok(target.classList.contains('is-current'))
    assert.ok(target.classList.contains('is-located'))
    assert.equal(document.querySelector('.dsh-sc-filter-tab--all').getAttribute('aria-label'), '全部 2')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--pending').getAttribute('aria-label'), '待确认 1')
  } finally {
    await unmount(root)
  }
})

test('locator expands a collapsed all-workspace group and clears hiding search and filter', async () => {
  setupDom({ header: false })
  const fixture = withCurrentSession(singleWorkspaceFixture(), 'd')
  const c = createHarness({
    ...fixture,
    config: { animations: false },
    view: {
      viewMode: 'grouped',
      workspaceId: null,
      allViewMode: 'grouped',
      pinScopes: { b: 'workspace', c: 'global' },
      pinnedOrder: ['b', 'c'],
      workspacesCollapsed: false,
      collapsed: { 'workspace:w2': true },
    },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-filter-tab--running')) })
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await flush(10)
    await act(async () => { input(document.querySelector('.dsh-sc-search-input'), 'no-such-match') })
    await act(async () => { click(document.querySelector('.dsh-sc-workspace-collapse-toggle')) })
    assert.equal(c.stores.view.getSnapshot().workspacesCollapsed, true, 'the whole workspace range can be folded above the filtered list')
    assert.equal(document.querySelector('.dsh-sc-search-row'), null)
    assert.equal(document.querySelector('.dsh-sc-filters'), null)
    assert.equal(document.querySelector('.dsh-sc-topbar-view-toggle'), null)
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.viewMode, 'grouped')
    assert.equal(view.workspaceId, null)
    assert.equal(view.filter, 'all')
    assert.equal(view.workspacesCollapsed, false)
    assert.equal(view.collapsed['workspace:w2'], undefined)
    assert.equal(document.querySelector('.dsh-sc-search-input').value, '')
    const target = document.querySelector('.dsh-sc-sidebar .dsh-sc-row[data-session-id="d"]')
    assert.ok(target)
    assert.ok(target.classList.contains('is-located'))
    const w2Head = Array.from(document.querySelectorAll('.dsh-sc-group-head')).find(node => node.textContent.includes('Two'))
    assert.ok(w2Head)
    assert.equal(w2Head.querySelector('.dsh-sc-group-toggle').getAttribute('aria-expanded'), 'true')
  } finally {
    await unmount(root)
  }
})

test('locator stays in Recent view and keeps a search query that still matches the target', async () => {
  setupDom({ header: false })
  const fixture = withCurrentSession(singleWorkspaceFixture(), 'd')
  const c = createHarness({
    ...fixture,
    config: { animations: false },
    view: {
      viewMode: 'flat',
      workspaceId: null,
      allViewMode: 'flat',
      filter: 'running',
      pinScopes: { b: 'workspace', c: 'global' },
      pinnedOrder: ['b', 'c'],
    },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    let view = c.stores.view.getSnapshot()
    assert.equal(view.viewMode, 'flat', 'Recent stays the current view')
    assert.equal(view.workspaceId, null)
    assert.equal(view.filter, 'all')
    let target = document.querySelector('.dsh-sc-sidebar .dsh-sc-row[data-session-id="d"]')
    assert.ok(target && target.classList.contains('is-located'))
    assert.equal(document.querySelectorAll('.dsh-sc-group-head').length, 0)

    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await flush(10)
    await act(async () => { input(document.querySelector('.dsh-sc-search-input'), 'Delta') })
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    view = c.stores.view.getSnapshot()
    assert.equal(view.viewMode, 'flat')
    assert.equal(document.querySelector('.dsh-sc-search-input').value, 'Delta')
    target = document.querySelector('.dsh-sc-sidebar .dsh-sc-row[data-session-id="d"]')
    assert.ok(target && target.classList.contains('is-located'))
  } finally {
    await unmount(root)
  }
})

test('locator scrolls only when the target row is outside the visible sidebar area', async () => {
  setupDom({ header: false })
  const fixture = withCurrentSession(singleWorkspaceFixture(), 'a')
  const c = createHarness({
    ...fixture,
    config: { animations: false },
    view: {
      viewMode: 'grouped',
      workspaceId: 'w1',
      allViewMode: 'grouped',
      pinScopes: { b: 'workspace', c: 'global' },
      pinnedOrder: ['b', 'c'],
    },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const sidebar = document.querySelector('.dsh-sc-sidebar')
    Object.defineProperty(sidebar, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ top: 0, bottom: 400, left: 0, right: 300, width: 300, height: 400 }),
    })
    const mockRowRect = (top) => Object.defineProperty(document.querySelector('.dsh-sc-row[data-session-id="a"]'), 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ top, bottom: top + 46, left: 0, right: 300, width: 300, height: 46 }),
    })
    sidebar.scrollTop = 30
    mockRowRect(100)
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    assert.equal(sidebar.scrollTop, 30, 'an already visible row is not scrolled')
    assert.ok(document.querySelector('.dsh-sc-row[data-session-id="a"]').classList.contains('is-located'))

    mockRowRect(600)
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    assert.equal(sidebar.scrollTop, 30 + (646 - 400 + 6), 'an offscreen row is brought into view with a small margin')
    assert.ok(document.querySelector('.dsh-sc-row[data-session-id="a"]').classList.contains('is-located'))
  } finally {
    await unmount(root)
  }
})

test('locator respects disabled automatic workspace switching and automatic expansion', async () => {
  setupDom({ header: false })
  const cross = withCurrentSession(singleWorkspaceFixture(), 'd')
  const noSwitch = createHarness({
    ...cross,
    config: { animations: false, locateSwitchWorkspace: false },
    view: { viewMode: 'grouped', workspaceId: 'w1', pinScopes: { b: 'workspace', c: 'global' }, pinnedOrder: ['b', 'c'] },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  let root = await mount(noSwitch.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    assert.equal(noSwitch.stores.view.getSnapshot().workspaceId, 'w1')
    assert.equal(noSwitch.stores.toast.getSnapshot().message, '当前会话在其他工作区；已关闭定位时自动切换工作区。')
    assert.equal(document.querySelector('.dsh-sc-row.is-located'), null)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  const same = withCurrentSession(singleWorkspaceFixture(), 'a')
  const noExpand = createHarness({
    ...same,
    config: { animations: false, locateExpandCollapsed: false },
    view: {
      viewMode: 'grouped',
      workspaceId: 'w1',
      pinScopes: { b: 'workspace', c: 'global' },
      pinnedOrder: ['b', 'c'],
      collapsed: { 'single-workspace:w1': true },
    },
  })
  const host2 = document.getElementById('native-parent').nextElementSibling
  root = await mount(noExpand.element, host2)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    assert.equal(noExpand.stores.view.getSnapshot().collapsed['single-workspace:w1'], true)
    assert.equal(noExpand.stores.toast.getSnapshot().message, '目标会话位于折叠区域；已关闭定位时自动展开。')
    assert.equal(document.querySelector('.dsh-sc-filters'), null)
    assert.equal(document.querySelector('.dsh-sc-row.is-located'), null)
  } finally {
    await unmount(root)
  }
})

test('dock and collapsed group hints show status names, and narrow counts keep exact tooltips', async () => {
  setupDom({ header: false })
  const c = createHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const dock = document.querySelector('.dsh-sc-dock')
    assert.ok(dock)
    const pendingChip = dock.querySelector('.dsh-sc-dock-count--pending')
    assert.ok(pendingChip)
    assert.equal(pendingChip.querySelector('.dsh-sc-dock-count-name').textContent, '待确认')
    assert.equal(pendingChip.querySelector('.dsh-sc-num-full').textContent, '1')
    const dockToggle = dock.querySelector('.dsh-sc-dock-toggle')
    assert.equal(dockToggle.getAttribute('aria-label'), '收起会话坞 · 运行中 1 · 待确认 1 · 未读 1')
    assert.equal(dockToggle.getAttribute('title'), dockToggle.getAttribute('aria-label'))
    assert.equal(pendingChip.getAttribute('title'), null, 'the toggle owns one compact tooltip instead of several long chip hints')
    assert.equal(pendingChip.getAttribute('aria-hidden'), 'true')
    assert.equal(dock.querySelector('.dsh-sc-dock-count--running .dsh-sc-dock-count-name').textContent, '运行中')
    assert.equal(dock.querySelector('.dsh-sc-dock-count--unread .dsh-sc-dock-count-name').textContent, '未读')
    await act(async () => { c.stores.dock.set({ collapsed: true }) })
    assert.equal(document.querySelector('.dsh-sc-dock-toggle').getAttribute('aria-label'), '展开会话坞 · 运行中 1 · 待确认 1 · 未读 1')
    await act(async () => { c.stores.dock.set({ collapsed: false }) })

    await act(async () => {
      c.stores.view.set({ ...c.stores.view.getSnapshot(), collapsed: { 'workspace:w2': true } })
    })
    const hints = document.querySelector('[data-dsh-sc-workspace-id="w2"] .dsh-sc-status-hints')
    assert.ok(hints)
    assert.ok(hints.textContent.includes('待确认'))
    assert.ok(hints.textContent.includes('1'))
    assert.equal(hints.getAttribute('aria-label'), '待确认 1')
  } finally {
    await unmount(root)
  }

  const bigRows = ['running', 'running', 'pending'].map((tone, index) => ({
    id: `${tone}-${index}`, title: `Row ${tone} ${index}`, workspaceName: 'One', updatedAt: NOW - index * 1000, pinnedSession: false,
    folderId: null, folderName: '',
    state: { primary: tone, running: tone === 'running', childRunning: false, childIds: [], pending: tone === 'pending' ? { kind: 'approval' } : undefined, unread: false, live: true, labelKey: tone === 'running' ? 'state.running' : 'state.approval', tone },
  }))
  const html = renderToStaticMarkup(React.createElement(core.DailySidebar, {
    config: core.normalizeConfig({}), view: { viewMode: 'flat', sortBy: 'updated', filter: 'all', workspaceId: null, collapsed: {}, pinnedWorkspaces: [], pinnedAreaCollapsed: false },
    folders: { folders: [] }, selection: { active: false, ids: [] },
    derived: { rows: bigRows, pinnedRows: [], rest: bigRows, counts: { all: 5000, running: 1234, pending: 3210, unread: 0 } },
    groups: [], currentStore: core.createCurrentSessionStore(null), t, actions: new Proxy({}, { get: () => noop }), useContextMenu: () => ({ getTriggerProps: () => ({}) }),
    now: NOW, compact: false, animations: true, workspaces: { items: [] }, globalPinnedRows: [], visibleRows: bigRows, hasAnyRows: true,
  }))
  assert.ok(html.includes('dsh-sc-filter-tab--running'))
  assert.ok(/class="[^"]*dsh-sc-filter-tab--running[^"]*is-emphasized/.test(html), 'nonzero running counts are emphasized with the success state color')
  const rendered = document.createElement('div')
  rendered.innerHTML = html
  const tab = name => rendered.querySelector(`.dsh-sc-filter-tab--${name}`)
  assert.ok(tab('all').querySelector('.dsh-sc-tab-label') && !tab('all').querySelector('.dsh-sc-filter-icon'), 'All keeps its text-only label')
  for (const [name, icon] of [['running', 'loading-outline'], ['pending', 'clock'], ['unread', 'mail-unread']]) {
    const node = tab(name)
    assert.ok(node.querySelector(`[data-icon="${icon}"]`), `${name} keeps its semantic status glyph`)
    const label = node.querySelector('.dsh-sc-tab-label')
    assert.ok(label, `${name} also carries a readable text label instead of being icon-only`)
    assert.ok(label.querySelector('.dsh-sc-tab-label-full') && label.querySelector('.dsh-sc-tab-label-short'), `${name} offers full and short labels`)
    assert.equal(label.querySelector('.dsh-sc-tab-label-short').getAttribute('aria-hidden'), 'true')
  }
  assert.equal(tab('running').querySelector('.dsh-sc-tab-label-full').textContent, '运行中')
  assert.equal(tab('running').querySelector('.dsh-sc-tab-label-short').textContent, '运行')
  assert.equal(tab('pending').querySelector('.dsh-sc-tab-label-full').textContent, '待确认')
  assert.equal(tab('pending').querySelector('.dsh-sc-tab-label-short').textContent, '确认')
  assert.equal(tab('unread').querySelector('.dsh-sc-tab-label-full').textContent, '未读')
  assert.equal(tab('all').querySelector('.dsh-sc-tab-label-full').textContent, '全部')
  assert.equal(tab('all').querySelector('.dsh-sc-tab-label-short').textContent, '全部')
  assert.ok(visualCSS.includes('@container (max-width: 340px) {\n  .dsh-sc-sidebar .dsh-sc-filter-icon { display: none; }\n}'), 'medium widths drop filter glyphs before the readable text')
  assert.ok(visualCSS.includes('  .dsh-sc-filter-tabs .dsh-sc-tab-label-full { display: none; }\n  .dsh-sc-filter-tabs .dsh-sc-tab-label-short { display: inline; }'), 'the narrowest filter bar switches to short labels, never to icon-only tabs')
  assert.ok(!/\.dsh-sc-filter-tabs \.dsh-sc-tab-label \{[^}]*display:\s*none/.test(visualCSS), 'filter text labels are never hidden wholesale')
  for (const name of ['running', 'pending', 'unread']) {
    assert.equal(tab(name).querySelector('.dsh-sc-filter-icon').getAttribute('aria-hidden'), 'true')
    assert.ok(tab(name).getAttribute('title').includes(tab(name).getAttribute('aria-label')))
  }
  assert.ok(tab('running').querySelector('.dsh-sc-tab-count').classList.contains('dsh-sc-num'), 'filter counts opt into compact number rules')
  assert.ok(tab('pending').classList.contains('is-emphasized'))
  const pendingCount = tab('pending').querySelector('.dsh-sc-tab-count')
  assert.ok(pendingCount.classList.contains('dsh-sc-num') && pendingCount.classList.contains('has-compact'))
  assert.ok(pendingCount.classList.contains('is-emphasized'))
  assert.equal(tab('running').getAttribute('aria-label'), '运行中 1234')
  assert.equal(tab('running').querySelector('.dsh-sc-num-full').textContent, '1234')
  assert.equal(tab('running').querySelector('.dsh-sc-num-compact').textContent, '1.2k')
  assert.equal(pendingCount.getAttribute('title'), '待确认 3210')
  assert.equal(pendingCount.querySelector('.dsh-sc-num-compact').textContent, '3.2k')
  assert.equal(tab('all').getAttribute('aria-label'), '全部 5000')
  assert.equal(tab('all').querySelector('.dsh-sc-num-compact').textContent, '5k')
  assert.ok(tab('unread').classList.contains('is-zero'), 'zero counts are marked for de-emphasis')
  assert.ok(tab('unread').querySelector('.dsh-sc-tab-count').classList.contains('is-zero'))
})

test('enhanced rows reuse native session and workspace context targets and startSession creates in that workspace', async () => {
  setupDom({ header: false })
  const opened = []
  const useContextMenu = () => ({
    getTriggerProps: (target, handlers = {}) => ({
      ...handlers,
      onContextMenu: (event) => {
        event?.preventDefault?.()
        opened.push(target)
      },
    }),
  })
  const c = createHarness({ useContextMenu })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const header = document.querySelector('.dsh-sc-group-head')
    assert.ok(header)
    await act(async () => {
      header.dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    })
    assert.equal(opened.length, 1)
    assert.deepEqual(opened[0], {
      kind: 'workspace',
      value: { workspaceId: 'w1', path: '/one', displayTitle: 'One' },
    }, 'workspace context menu receives only a real workspace with original cwd path')

    const newSessionButton = header.querySelector('.dsh-sc-group-new')
    assert.ok(newSessionButton)
    assert.equal(newSessionButton.getAttribute('aria-label'), '在「One」新建会话')
    await act(async () => { click(newSessionButton) })
    assert.deepEqual(c.calls.start, ['w1'])

    opened.length = 0
    const row = document.querySelector('.dsh-sc-row[data-session-id="a"]')
    assert.ok(row)
    await act(async () => {
      row.querySelector('.dsh-sc-row-open').dispatchEvent(new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    })
    assert.deepEqual(opened, [{ kind: 'session', value: { sessionId: 'a', displayTitle: 'Alpha' } }])
  } finally {
    await unmount(root)
  }
})

test('More opens the localized session sidebar settings dialog through the host Modal and same config form', async () => {
  setupDom({ header: false })
  const c = createHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const more = document.querySelector('button[aria-label^="更多操作"]')
    assert.ok(more)
    await act(async () => { click(more) })
    const settings = document.querySelector('[data-menu-item="settings"]')
    assert.ok(settings)
    assert.equal(settings.textContent, '会话侧栏设置')
    await act(async () => { click(settings) })
    assert.equal(c.stores.dialog.getSnapshot().settings, true)
    const modal = document.querySelector('[data-modal="会话侧栏设置"]')
    assert.ok(modal)
    assert.ok(modal.textContent.includes('常规与布局'))
    assert.ok(modal.textContent.includes('默认会话视图'))
    assert.ok(modal.querySelector('[data-dsh-sc-settings-modal] [role="switch"]'), 'reuses the existing settings component and form')
    const modeRow = modal.querySelector('[data-dsh-sc-sidebar-mode]')
    assert.ok(modeRow, 'the modal includes the sidebar mode control')
    assert.equal(modeRow.getAttribute('data-dsh-sc-sidebar-mode'), 'enhanced')
    assert.equal(modeRow.querySelector('button').textContent, '切换到原生侧栏')
    const categoryTabs = modal.querySelector('[data-segmented="设置分类"]')
    assert.ok(categoryTabs)
    const sessionTab = Array.from(categoryTabs.querySelectorAll('button')).find(button => button.textContent === '会话与工作区')
    assert.ok(sessionTab)
    await act(async () => { click(sessionTab) })
    assert.ok(modal.textContent.includes('时间分组'))
    assert.ok(modal.textContent.includes('相对时间'))
    const advancedTab = Array.from(categoryTabs.querySelectorAll('button')).find(button => button.textContent === '高级设置')
    assert.ok(advancedTab)
    await act(async () => { click(advancedTab) })
    assert.ok(modal.textContent.includes('恢复默认设置'))
    const close = Array.from(modal.querySelectorAll('button')).find(button => button.textContent === '关闭')
    assert.ok(close)
    await act(async () => { click(close) })
    assert.equal(c.stores.dialog.getSnapshot().settings, false)
    assert.equal(document.querySelector('[data-modal="会话侧栏设置"]'), null)
  } finally {
    await unmount(root)
  }
})

test('native settings page exposes the sidebar mode control and updates the shared view store', async () => {
  const c = createHarness()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const changes = []
  const root = createRoot(container)
  await act(async () => {
    root.render(React.createElement(core.SettingsPage, {
      form: c.form,
      locale: null,
      stores: { view: c.stores.view },
      onSidebarModeChange: mode => changes.push(mode),
    }))
  })
  try {
    let row = container.querySelector('[data-dsh-sc-sidebar-mode]')
assert.ok(row, 'settings.section renders the sidebar mode row')
assert.equal(row.getAttribute('data-dsh-sc-sidebar-mode'), 'enhanced')
assert.ok(row.getAttribute('title').includes('当前使用增强会话侧栏'))
assert.equal(row.querySelector('button').textContent, '切换到原生侧栏')
    await act(async () => { click(row.querySelector('button')) })
    assert.equal(c.stores.view.getSnapshot().sidebarMode, 'native')
    assert.deepEqual(changes, ['native'])
row = container.querySelector('[data-dsh-sc-sidebar-mode]')
assert.equal(row.getAttribute('data-dsh-sc-sidebar-mode'), 'native')
assert.ok(row.getAttribute('title').includes('当前使用 DSH 原生工作区浏览器'))
    assert.equal(row.querySelector('button').textContent, '恢复增强侧栏')
    await act(async () => { click(row.querySelector('button')) })
    assert.equal(c.stores.view.getSnapshot().sidebarMode, 'enhanced')
    assert.deepEqual(changes, ['native', 'enhanced'])
  } finally {
    await unmount(root)
    container.remove()
  }
})

test('multi-select pin reports its destination and offers a safe batch undo', async () => {
  setupDom({ header: false })
  const c = createHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
    await act(async () => { click(document.querySelector('[data-menu-item="multiselect"]')) })
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-open')) })
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="b"] .dsh-sc-row-open')) })
    const pinButton = Array.from(document.querySelectorAll('.dsh-sc-selection-actions button')).find(button => button.textContent === '置顶')
    assert.ok(pinButton)
    await act(async () => { click(pinButton) })
    await flush(20)
    assert.deepEqual(c.calls.pin.slice().sort(), ['a', 'b'])
    assert.equal(c.stores.toast.getSnapshot().message, '已将 2 个会话置顶到全局置顶区域。')
    assert.ok(c.stores.view.getSnapshot().pinnedOrder.includes('a'))
    assert.ok(c.stores.view.getSnapshot().pinnedOrder.includes('b'))
    const notice = document.querySelector('[data-dsh-sc-undo-toast]')
    assert.ok(notice)
    assert.ok(notice.textContent.includes('全局置顶区域'))
    await act(async () => { click(notice.querySelector('.dsh-sc-undo-action')) })
    await flush(20)
    assert.deepEqual(c.calls.unpin.slice().sort(), ['a', 'b'])
    assert.deepEqual(c.stores.view.getSnapshot().pinnedOrder, [])
    assert.equal(c.stores.toast.getSnapshot().message, '已撤销置顶。')
    assert.equal(document.querySelector('[data-dsh-sc-undo-toast]'), null)
  } finally {
    await unmount(root)
  }
})

test('a failed pin reports a clear failure without offering undo', async () => {
  setupDom({ header: false })
  const c = createHarness({ pinSession: async () => { throw new Error('permission denied') } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-pin--global')) })
    await flush(20)
    assert.equal(c.stores.toast.getSnapshot().message, '置顶失败，请重试。')
    assert.equal(c.stores.toast.getSnapshot().undo, undefined)
    assert.deepEqual(c.stores.view.getSnapshot().pinnedOrder, [])
    assert.equal(document.querySelector('[data-dsh-sc-undo-toast]'), null)
    assert.equal(document.querySelector('[data-toast="置顶失败，请重试。"]')?.getAttribute('data-tone'), 'info')
  } finally {
    await unmount(root)
  }
})

test('enhanced pin controls honor native pinAllowed for quick pin, more menu, and undo', async () => {
  setupDom({ header: false })
  const blocked = new Set(['b'])
  const c = createHarness({ pinAllowed: id => !blocked.has(id) })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    assert.ok(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-pin--global'))
    assert.ok(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-pin--workspace'))
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="b"] .dsh-sc-row-pin'), null, 'denied rows keep no quick pin button')
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="b"] .dsh-sc-row-more')) })
    const deniedItems = Array.from(document.querySelectorAll('.dsh-sc-row[data-session-id="b"] [data-menu-item]')).map(item => item.getAttribute('data-menu-item'))
    assert.deepEqual(deniedItems, ['openTab', 'annotations', 'archive'], 'denied row menus omit every pin, unpin, scope, and ordering action but keep open-in-tab and annotations')
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="b"] .dsh-sc-row-more')) })

    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-more')) })
    const allowedItems = Array.from(document.querySelectorAll('.dsh-sc-row[data-session-id="a"] [data-menu-item]')).map(item => item.getAttribute('data-menu-item'))
    assert.ok(allowedItems.includes('pin') && allowedItems.includes('pin:global') && allowedItems.includes('pin:workspace'))
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-more')) })

    // Permission can change after the row rendered: the action itself must
    // re-check the native source and refuse without calling the host.
    blocked.add('a')
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-pin--global')) })
    await flush(10)
    assert.deepEqual(c.calls.pin, [])
    assert.equal(c.stores.toast.getSnapshot().message, '置顶失败，请重试。')
    assert.equal(c.stores.toast.getSnapshot().undo, undefined)

    blocked.delete('a')
    await act(async () => { c.stores.view.set({ ...c.stores.view.getSnapshot() }) })
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-pin--global')) })
    await flush(10)
    assert.deepEqual(c.calls.pin, ['a'])
    assert.equal(c.stores.toast.getSnapshot().message, '已置顶到全局置顶区域。')

    blocked.add('a')
    await act(async () => { click(document.querySelector('[data-dsh-sc-undo-toast] .dsh-sc-undo-action')) })
    await flush(10)
    assert.deepEqual(c.calls.unpin, [], 'expired permissions cannot be bypassed by an older undo notice')
    assert.equal(c.stores.toast.getSnapshot().message, '撤销置顶失败，请重试。')
    assert.ok(c.stores.view.getSnapshot().pinnedOrder.includes('a'))
  } finally {
    await unmount(root)
  }
})

test('batch pin skips pinned and denied rows, protects partial success undo, and restores only new pins', async () => {
  setupDom({ header: false })
  const blocked = new Set(['c'])
  let c
  c = createHarness({
    view: { pinnedOrder: ['b'], pinScopes: { b: 'workspace' } },
    pinAllowed: id => !blocked.has(id),
    pinSession: async (id) => {
      c.calls.pin.push(id)
      if (id === 'd') throw new Error('pin denied')
      if (!c.workspaces.pinnedSessionIds.includes(id)) c.workspaces.pinnedSessionIds.unshift(id)
    },
  })
  c.workspaces.pinnedSessionIds.push('b')
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
    await act(async () => { click(document.querySelector('[data-menu-item="multiselect"]')) })
    for (const id of ['a', 'b', 'c', 'd']) {
      const open = document.querySelector(`.dsh-sc-sidebar .dsh-sc-row[data-session-id="${id}"] .dsh-sc-row-open`)
      assert.ok(open, `row ${id} is selectable`)
      await act(async () => { click(open) })
    }
    const pinButton = Array.from(document.querySelectorAll('.dsh-sc-selection-actions button')).find(button => button.textContent === '置顶')
    await act(async () => { click(pinButton) })
    await flush(20)
    assert.deepEqual(c.calls.pin, ['a', 'd'], 'already-pinned and denied rows never reach native pinSession')
    assert.equal(c.stores.toast.getSnapshot().message, '有 1 个会话置顶失败，请重试。')
    assert.deepEqual(c.stores.toast.getSnapshot().undo, { kind: 'unpin-many', sessionIds: ['a'] })
    assert.deepEqual(c.stores.view.getSnapshot().pinnedOrder, ['a', 'b'])
    assert.equal(c.stores.view.getSnapshot().pinScopes.b, 'workspace', 'the existing pin keeps its scope and order')
    const notice = document.querySelector('[data-dsh-sc-undo-toast]')
    assert.ok(notice, 'partial success still offers undo for the rows that were really added')
    await act(async () => { click(notice.querySelector('.dsh-sc-undo-action')) })
    await flush(20)
    assert.deepEqual(c.calls.unpin, ['a'])
    assert.deepEqual(c.stores.view.getSnapshot().pinnedOrder, ['b'])
    assert.equal(c.stores.view.getSnapshot().pinScopes.b, 'workspace')
    assert.deepEqual(c.workspaces.pinnedSessionIds, ['b'])
    assert.equal(c.stores.toast.getSnapshot().message, '已撤销置顶。')
  } finally {
    await unmount(root)
  }
})

test('batch pin prefers the fresh native pinned snapshot over stale local order', async () => {
  setupDom({ header: false })
  const c = createHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    // The host pinned b outside this sidebar; local order has not reconciled yet.
    c.workspaces.pinnedSessionIds.push('b')
    await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
    await act(async () => { click(document.querySelector('[data-menu-item="multiselect"]')) })
    for (const id of ['a', 'b']) {
      await act(async () => { click(document.querySelector(`.dsh-sc-row[data-session-id="${id}"] .dsh-sc-row-open`)) })
    }
    const pinButton = Array.from(document.querySelectorAll('.dsh-sc-selection-actions button')).find(button => button.textContent === '置顶')
    await act(async () => { click(pinButton) })
    await flush(20)
    assert.deepEqual(c.calls.pin, ['a'], 'native snapshot says b is already pinned even though local order is stale')
    assert.deepEqual(c.stores.toast.getSnapshot().undo, { kind: 'unpin-many', sessionIds: ['a'] })
  } finally {
    await unmount(root)
  }
})

test('pin undo expiry survives switching to native and back', async () => {
  setupDom({ header: false })
  const c = createHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const beforePin = Date.now()
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-pin--global')) })
    await flush(10)
    const notice = c.stores.toast.getSnapshot()
    assert.ok(notice.expiresAt >= beforePin + 7900 && notice.expiresAt <= Date.now() + 8100, 'the notice stores a concrete eight-second deadline')
    assert.ok(document.querySelector('[data-dsh-sc-undo-toast]'))
    // Bring the deadline close while keeping the same notice, then let it lapse
    // while the enhanced portal (and its old local timer) is unmounted.
    await act(async () => { c.stores.toast.set({ ...notice, expiresAt: Date.now() + 30 }) })
    await switchSidebarModeFromDialog()
    await flush(60)
    assert.equal(c.stores.view.getSnapshot().sidebarMode, 'native')
    assert.equal(document.querySelector('[data-dsh-sc-undo-toast]'), null)
    assert.equal(c.stores.toast.getSnapshot().message, null, 'expiry is enforced even while the enhanced view is unmounted')
    const entry = document.querySelector('[data-dsh-sc-native-entry="native"] .dsh-sc-native-entry-action')
    assert.ok(entry)
    await act(async () => { click(entry) })
    await flush(30)
    assert.equal(c.stores.view.getSnapshot().sidebarMode, 'enhanced')
    assert.equal(document.querySelector('[data-dsh-sc-undo-toast]'), null, 'returning after the deadline must not revive the old undo')
    assert.equal(c.stores.toast.getSnapshot().message, null)
    assert.ok(c.stores.view.getSnapshot().pinnedOrder.includes('a'))
    assert.deepEqual(c.calls.unpin, [])
  } finally {
    await unmount(root)
  }
})

test('native search refocuses once, ignores unrelated mutations with newer focus, and reattaches after header remount', async () => {
  const { slot, header, container } = setupDom()
  const c = createHarness()
  const root = await mount(c.element, container)
  const nativeInput = header.querySelector('input[type="text"]')
  const nativeButton = header.querySelector('button[aria-expanded]')
  let focusCount = 0
  nativeInput.addEventListener('focus', () => { focusCount++ })
  try {
    await act(async () => {
      nativeInput.setAttribute('tabindex', '0')
      nativeButton.setAttribute('aria-expanded', 'true')
    })
    await flush(80)
    assert.equal(document.activeElement, nativeInput)
    assert.equal(focusCount, 1)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false)
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null)

    const other = document.createElement('input')
    other.type = 'text'
    document.body.appendChild(other)
    other.focus()
    assert.equal(document.activeElement, other)
    const outsideNoise = document.createElement('div')
    outsideNoise.textContent = 'unrelated update'
    document.body.appendChild(outsideNoise)
    slot.parentElement.appendChild(document.createElement('div'))
    header.appendChild(document.createElement('span'))
    await flush(100)
    assert.equal(document.activeElement, other, 'a newer focus and unrelated DOM updates must never pull focus back')
    assert.equal(focusCount, 1)

    await act(async () => {
      nativeInput.setAttribute('tabindex', '-1')
      nativeButton.setAttribute('aria-expanded', 'false')
    })
    await flush(60)
    assert.equal(c.stores.runtime.getSnapshot().fallbackNative, false)
    assert.ok(document.querySelector('.dsh-sc-sidebar'))
    other.blur()
    outsideNoise.remove()

    await act(async () => {
      nativeInput.setAttribute('tabindex', '0')
      nativeButton.setAttribute('aria-expanded', 'true')
    })
    await flush(80)
    assert.equal(document.activeElement, nativeInput, 'the next closed-to-open transition refocuses once')
    assert.equal(focusCount, 2)

    const replacement = document.createElement('header')
    replacement.setAttribute('data-sidebar-workspace-header', '')
    replacement.innerHTML = '<button type="button" aria-label="Search" aria-expanded="true">search</button><input type="text" tabindex="0" aria-label="Native search">'
    const replacementInput = replacement.querySelector('input')
    let replacementFocusCount = 0
    replacementInput.addEventListener('focus', () => { replacementFocusCount++ })
    await act(async () => { header.replaceWith(replacement) })
    await flush(80)
    assert.equal(document.activeElement, replacementInput, 'a remounted header inside the slot is observed again')
    assert.equal(replacementFocusCount, 1)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false)
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null)

    const other2 = document.createElement('input')
    other2.type = 'text'
    document.body.appendChild(other2)
    other2.focus()
    replacement.appendChild(document.createElement('span'))
    replacementInput.setAttribute('tabindex', '0')
    await flush(100)
    assert.equal(document.activeElement, other2)
    assert.equal(replacementFocusCount, 1)
  } finally {
    await unmount(root)
  }
})

test('workspace new-session buttons require native session/create permission before showing and executing', async () => {
  setupDom({ header: false })
  let allowed = false
  const c = createHarness({ sessionCreateAllowed: () => allowed })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    assert.equal(document.querySelector('.dsh-sc-group-new'), null, 'denied workspaces do not show a new-session button')
    allowed = true
    await act(async () => { c.stores.view.set({ ...c.stores.view.getSnapshot(), filter: 'all' }) })
    const create = document.querySelector('.dsh-sc-group-new')
    assert.ok(create)
    await act(async () => { click(create) })
    assert.deepEqual(c.calls.start, ['w1'])
    allowed = false
    await act(async () => { click(create) })
    assert.deepEqual(c.calls.start, ['w1'], 'a stale button cannot start a session after permission is revoked')
  } finally {
    await unmount(root)
  }
})

const TIME_NOW = new Date(2026, 5, 17, 12, 0, 0).getTime()
const localTime = (month, day, hour = 12, minute = 0) => new Date(2026, month - 1, day, hour, minute, 0).getTime()

function timeGroupFixture() {
  const updatedAt = {
    wt: localTime(6, 17, 9),
    wy: localTime(6, 16, 15),
    ww: localTime(6, 15, 10),
    wm: localTime(6, 10, 12),
    we: localTime(5, 20, 12),
    wp: localTime(5, 1, 12),
    gt: localTime(6, 17, 10),
    gy: localTime(6, 16, 12),
    g2: localTime(5, 21, 12),
  }
  const visited = {
    wt: localTime(6, 10, 12),
    wy: localTime(6, 17, 9),
    ww: localTime(6, 15, 11),
    wm: localTime(5, 20, 12),
    we: localTime(6, 16, 17),
    wp: localTime(5, 1, 12),
    gt: localTime(6, 17, 10),
    gy: localTime(6, 16, 18),
    g2: localTime(6, 5, 12),
  }
  const firstSeen = {
    wt: localTime(5, 1, 12),
    wy: localTime(6, 10, 12),
    ww: localTime(6, 17, 8),
    wm: localTime(6, 16, 9),
    we: localTime(6, 15, 9),
    wp: localTime(5, 1, 12),
    gt: localTime(6, 17, 10),
    gy: localTime(6, 16, 8),
    g2: localTime(5, 10, 12),
  }
  const titles = {
    wt: 'Today task',
    wy: 'Yesterday task',
    ww: 'Week task',
    wm: 'Month task',
    we: 'Earlier task',
    wp: 'Pinned project task',
    gt: 'Global pinned task',
    gy: 'Second workspace yesterday',
    g2: 'Second workspace earlier',
  }
  const ids = ['wt', 'wy', 'ww', 'wm', 'we', 'wp', 'gt', 'gy', 'g2']
  const workspaces = {
    items: [
      { workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['wt', 'wy', 'ww', 'wm', 'we', 'wp'] },
      { workspaceId: 'w2', title: 'Two', path: '/two', sessionIds: ['gt', 'gy', 'g2'] },
    ],
    archivedSessionIds: [],
    pinnedSessionIds: ['wp', 'gt'],
  }
  const list = {
    phase: 'ready',
    ids,
    byId: Object.fromEntries(ids.map(id => [id, {
      id,
      displayTitle: titles[id],
      updatedAt: updatedAt[id],
      running: false,
      blank: false,
      retainedBy: {},
    }])),
    projectionsBySession: {},
  }
  const statuses = new Map([
    ['wt', { running: true, completionUnread: false, pendingInteraction: undefined }],
    ['wy', { running: false, completionUnread: true, pendingInteraction: undefined }],
    ['ww', { running: false, completionUnread: false, pendingInteraction: { kind: 'approval' } }],
    ['wm', { running: false, completionUnread: false, pendingInteraction: undefined }],
    ['we', { running: true, completionUnread: false, pendingInteraction: undefined }],
    ['wp', { running: false, completionUnread: false, pendingInteraction: undefined }],
    ['gt', { running: false, completionUnread: false, pendingInteraction: undefined }],
    ['gy', { running: false, completionUnread: true, pendingInteraction: undefined }],
    ['g2', { running: false, completionUnread: false, pendingInteraction: undefined }],
  ])
  return {
    workspaces,
    list,
    statuses,
    firstSeen,
    visited,
    view: {
      viewMode: 'grouped',
      workspaceId: 'w1',
      sortBy: 'updated',
      pinnedOrder: ['wp', 'gt'],
      pinScopes: { wp: 'workspace', gt: 'global' },
    },
  }
}

async function mountAtFixedNow(element, container, now = TIME_NOW) {
  const original = Date.now
  Date.now = () => now
  try {
    return await mount(element, container)
  } finally {
    Date.now = original
  }
}

function timeGroupHarness(options = {}) {
  const fixture = options.fixture || timeGroupFixture()
  const { fixture: _fixture, view, config, ...rest } = options
  return createHarness({
    ...fixture, ...rest,
    config: { timeGroupYesterday: true, timeGroupMonth: true, ...(config || {}) },
    view: { ...fixture.view, ...(view || {}) },
  })
}

function workspaceNestFixture() {
  const sessions = {
    a: ['Alpha parent task', localTime(6, 17, 10)],
    b: ['Beta parent task', localTime(6, 16, 9)],
    c: ['Child folder task', localTime(6, 16, 15)],
    d: ['Older child task', localTime(6, 10, 9)],
    e: ['Sibling prefix task', localTime(6, 16, 11)],
  }
  const ids = Object.keys(sessions)
  const workspaces = {
    items: [
      { workspaceId: 'parent', title: 'Parent', path: 'C:\\Projects\\Parent', sessionIds: ['a', 'b'] },
      { workspaceId: 'child', title: 'Child', path: 'C:\\Projects\\Parent\\Child', sessionIds: ['c', 'd'] },
      { workspaceId: 'other', title: 'Other', path: 'C:\\Projects\\Parentish', sessionIds: ['e'] },
    ],
    archivedSessionIds: [],
    pinnedSessionIds: ['a'],
  }
  const list = {
    phase: 'ready',
    ids,
    byId: Object.fromEntries(ids.map(id => [id, {
      id,
      displayTitle: sessions[id][0],
      updatedAt: sessions[id][1],
      running: false,
      blank: false,
      retainedBy: {},
    }])),
    projectionsBySession: {},
  }
  const statuses = new Map(ids.map(id => [id, { running: false, completionUnread: false, pendingInteraction: undefined }]))
  const firstSeen = Object.fromEntries(ids.map(id => [id, sessions[id][1]]))
  const visited = Object.fromEntries(ids.map(id => [id, sessions[id][1]]))
  return {
    workspaces,
    list,
    statuses,
    firstSeen,
    visited,
    view: {
      viewMode: 'grouped',
      workspaceId: null,
      sortBy: 'updated',
      pinnedOrder: ['a'],
      pinScopes: { a: 'workspace' },
    },
  }
}

function workspaceNestHarness(options = {}) {
  const fixture = options.fixture || workspaceNestFixture()
  const { fixture: _fixture, view, config, ...rest } = options
  return createHarness({
    ...fixture, ...rest,
    config: { timeGroupYesterday: true, timeGroupMonth: true, ...(config || {}) },
    view: { ...fixture.view, ...(view || {}) },
  })
}

function groupPreviewFixture() {
  const workspaces = {
    items: [
      {
        workspaceId: 'parent', title: 'Parent', path: 'C:\\Projects\\Parent',
        sessionIds: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9'],
      },
      {
        workspaceId: 'child', title: 'Child', path: 'C:\\Projects\\Parent\\Child',
        sessionIds: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'],
      },
      {
        workspaceId: 'other', title: 'Other', path: 'C:\\Projects\\Other',
        sessionIds: ['o1', 'o2', 'o3', 'o4', 'o5'],
      },
    ],
    archivedSessionIds: [],
    pinnedSessionIds: ['p1'],
  }
  const ids = workspaces.items.flatMap(workspace => workspace.sessionIds)
  const list = {
    phase: 'ready',
    ids,
    byId: Object.fromEntries(ids.map((id, index) => [id, {
      id,
      displayTitle: `${id} task`,
      updatedAt: TIME_NOW - index * 60_000,
      running: false,
      blank: false,
      retainedBy: {},
    }])),
    projectionsBySession: {},
  }
  const statuses = new Map(ids.map(id => [id, { running: false, completionUnread: false, pendingInteraction: undefined }]))
  const seen = Object.fromEntries(ids.map((id, index) => [id, TIME_NOW - (index + 1) * 60_000]))
  return {
    workspaces,
    list,
    statuses,
    firstSeen: seen,
    visited: seen,
    view: {
      viewMode: 'grouped',
      workspaceId: null,
      sortBy: 'updated',
      pinnedOrder: ['p1'],
      pinScopes: { p1: 'workspace' },
    },
  }
}

function groupPreviewHarness(options = {}) {
  const fixture = options.fixture || groupPreviewFixture()
  const { fixture: _fixture, view, config, ...rest } = options
  return createHarness({
    ...fixture, ...rest,
    config: { timeGroupYesterday: true, timeGroupMonth: true, ...(config || {}) },
    view: { ...fixture.view, ...(view || {}) },
  })
}

const timeGroupIds = () => Array.from(document.querySelectorAll('.dsh-sc-time-group')).map(group => [
  group.getAttribute('data-dsh-sc-time-group'),
  Array.from(group.querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id')),
])

test('time groups render for Recent and single workspace, hide empty buckets, and keep only global pins outside', async () => {
  setupDom({ header: false })
  let c = timeGroupHarness()
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mountAtFixedNow(c.element, host)
  try {
    assert.deepEqual(timeGroupIds(), [
      ['today', ['wt']],
      ['yesterday', ['wy']],
      ['week', ['ww']],
      ['month', ['wm']],
      ['earlier', ['we']],
    ])
    assert.deepEqual(Array.from(document.querySelectorAll('.dsh-sc-time-title')).map(node => node.textContent),
      ['今天', '昨天', '本周', '本月', '更早'])
    const pinnedRows = document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows')
    assert.ok(pinnedRows && pinnedRows.querySelectorAll('.dsh-sc-row[data-session-id]').length === 1)
    assert.ok(pinnedRows.querySelector('.dsh-sc-row[data-session-id="wp"]'), 'a workspace pin leads its own folder before any time heading')
    assert.equal(document.querySelector('[data-dsh-sc-time-pinned]'), null, 'workspace pins have no extra grouped pinned container')
    assert.equal(document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wp"]'), null)
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
    assert.equal(document.querySelector('.dsh-sc-time-group [data-session-id="gt"]'), null)
    assert.equal(document.querySelector('[data-dsh-sc-single-workspace] .dsh-sc-topbar-view-toggle'), null)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ view: { viewMode: 'flat', workspaceId: null } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.deepEqual(timeGroupIds(), [
      ['today', ['wt']],
      ['yesterday', ['wy', 'gy']],
      ['week', ['ww']],
      ['month', ['wm']],
      ['earlier', ['g2', 'we', 'wp']],
    ], 'Recent uses the global updated-time order')
    assert.equal(document.querySelector('[data-dsh-sc-time-pinned]'), null, 'Recent never creates a pinned-workspace top group')
    assert.ok(document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="earlier"] .dsh-sc-row[data-session-id="wp"]'),
      'in cross-workspace Recent a workspace pin remains an ordinary time-grouped row')
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
    assert.equal(document.querySelector('.dsh-sc-time-group [data-session-id="gt"]'), null, 'hidden global pin duplicates stay out of time groups')
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ view: { viewMode: 'grouped', workspaceId: null } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(document.querySelectorAll('.dsh-sc-group-head').length, 2)
    assert.equal(document.querySelectorAll('[data-dsh-sc-folder-time-groups]').length, 1, 'default all views group top-level folders under time headings')
    assert.equal(document.querySelectorAll('[data-dsh-sc-workspace-time-groups]').length, 0)
    assert.equal(document.querySelectorAll('.dsh-sc-section .dsh-sc-time-group').length, 0, 'sessions inside folders are not time-partitioned')
    assert.ok(document.querySelector('.dsh-sc-workspace-group-body'))
  } finally {
    await unmount(root)
  }
})

test('global pins appear only in the top pinned area across All, Recent, and single-workspace views by default', async () => {
  const rowsOf = id => Array.from(document.querySelectorAll(`.dsh-sc-sidebar .dsh-sc-row[data-session-id="${id}"]`))
  const assertCounts = (all, running, pending, unread) => {
    assert.equal(document.querySelector('.dsh-sc-filter-tab--all').getAttribute('aria-label'), `全部 ${all}`)
    assert.equal(document.querySelector('.dsh-sc-filter-tab--running').getAttribute('aria-label'), `运行中 ${running}`)
    assert.equal(document.querySelector('.dsh-sc-filter-tab--pending').getAttribute('aria-label'), `待确认 ${pending}`)
    assert.equal(document.querySelector('.dsh-sc-filter-tab--unread').getAttribute('aria-label'), `未读 ${unread}`)
  }

  setupDom({ header: false })
  let c = timeGroupHarness({ view: { viewMode: 'grouped', workspaceId: null } })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mountAtFixedNow(c.element, host)
  try {
    const titleOf = section => section.querySelector('.dsh-sc-group-head .dsh-sc-group-title').textContent
    const groupByTitle = title => Array.from(document.querySelectorAll('.dsh-sc-group-section')).find(section => titleOf(section) === title)
    const one = groupByTitle('One')
    const two = groupByTitle('Two')
    assert.equal(rowsOf('gt').length, 1, 'the global pin is rendered once in All workspaces')
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
    assert.equal(rowsOf('wp').length, 1, 'the workspace pin is rendered once in All workspaces')
    assert.ok(one.querySelector('.dsh-sc-pinned-item .dsh-sc-row[data-session-id="wp"]'))
    assert.equal(two.querySelector('[data-session-id="gt"]'), null, 'a global pin is not repeated inside its workspace group')
    assert.equal(document.querySelectorAll('.dsh-sc-time-group .dsh-sc-row[data-session-id="gt"]').length, 0)
    assert.equal(Array.from(document.querySelectorAll('.dsh-sc-time-group .dsh-sc-row[data-session-id="wp"]')).filter(row => !row.closest('.dsh-sc-pinned-item')).length, 0)
    assert.equal(one.querySelector('.dsh-sc-group-head .dsh-sc-count').textContent.trim(), '6')
    assert.equal(two.querySelector('.dsh-sc-group-head .dsh-sc-count').textContent.trim(), '2')
    assertCounts(9, 2, 1, 2)
    assert.deepEqual(c.workspaces.pinnedSessionIds, ['wp', 'gt'], 'dedup hides copies without changing actual pin membership')
    assert.deepEqual(c.stores.view.getSnapshot().pinScopes, { wp: 'workspace', gt: 'global' })
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ view: { viewMode: 'flat', workspaceId: null } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(rowsOf('gt').length, 1, 'Recent keeps the global pin only in the pinned area')
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
    assert.equal(rowsOf('wp').length, 1, 'the workspace pin appears once in Recent')
    assert.ok(document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wp"]'), 'Recent has no special workspace-pinned top group')
    assert.equal(document.querySelectorAll('.dsh-sc-time-group .dsh-sc-row[data-session-id="gy"]').length, 1)
    assert.equal(document.querySelector('[data-dsh-sc-time-pinned]'), null)
    assert.equal(document.querySelectorAll('.dsh-sc-time-group .dsh-sc-row[data-session-id="gt"]').length, 0)
    assertCounts(9, 2, 1, 2)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ view: { viewMode: 'grouped', workspaceId: 'w2' } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(rowsOf('gt').length, 1, 'single workspace keeps the global pin only in the pinned area')
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
    assert.deepEqual(
      Array.from(document.querySelectorAll('.dsh-sc-time-group')).map(group => [group.getAttribute('data-dsh-sc-time-group'), Array.from(group.querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id'))]),
      [['yesterday', ['gy']], ['earlier', ['g2']]],
    )
    assert.equal(rowsOf('gt').length, 1)
    assertCounts(3, 0, 0, 1)
  } finally {
    await unmount(root)
  }
})

test('the global-pin retention switch adds ordinary copies without double-counting unique stats', async () => {
  const rowsOf = id => Array.from(document.querySelectorAll(`.dsh-sc-sidebar .dsh-sc-row[data-session-id="${id}"]`))
  const filterLabel = key => document.querySelector(`.dsh-sc-filter-tab--${key}`).getAttribute('aria-label')
  setupDom({ header: false })
  let c = timeGroupHarness({ config: { pinKeepGlobalDuplicates: true }, view: { viewMode: 'grouped', workspaceId: 'w2' } })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(rowsOf('gt').length, 2, 'the retained global pin appears in the pinned area and its normal time bucket')
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
    assert.ok(document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="today"] .dsh-sc-row[data-session-id="gt"]'))
    assert.equal(filterLabel('all'), '全部 3', 'the same session shown in both regions counts once')
    assert.equal(filterLabel('running'), '运行中 0')
    assert.equal(filterLabel('pending'), '待确认 0')
    assert.equal(filterLabel('unread'), '未读 1', 'unread states are not doubled by the extra display copy')
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ config: { pinKeepGlobalDuplicates: true }, view: { viewMode: 'grouped', workspaceId: null } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(rowsOf('gt').length, 2)
    assert.equal(document.querySelectorAll('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]').length, 1)
    assert.equal(document.querySelectorAll('.dsh-sc-workspace-group-body .dsh-sc-row[data-session-id="gt"]').length, 1)
    assert.equal(Array.from(document.querySelectorAll('.dsh-sc-time-group .dsh-sc-row[data-session-id="wp"]')).filter(row => !row.closest('.dsh-sc-pinned-item')).length, 0, 'workspace pins still move out of ordinary buckets')
    assert.equal(filterLabel('all'), '全部 9')
    assert.equal(filterLabel('running'), '运行中 2')
    assert.equal(filterLabel('pending'), '待确认 1')
    assert.equal(filterLabel('unread'), '未读 2')
  } finally {
    await unmount(root)
  }
})

test('workspace pinning moves a session above the list, hides its empty time bucket, and unpinning restores it', async () => {
  setupDom({ header: false })
  const c = timeGroupHarness({ config: { pinMode: 'workspace' }, view: { viewMode: 'grouped', workspaceId: 'w2' } })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mountAtFixedNow(c.element, host)
  const groupIds = () => Array.from(document.querySelectorAll('.dsh-sc-time-group')).map(group => [
    group.getAttribute('data-dsh-sc-time-group'),
    Array.from(group.querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id')),
  ])
  try {
    assert.deepEqual(groupIds(), [['yesterday', ['gy']], ['earlier', ['g2']]])
    assert.equal(document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows'), null)
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="gy"] .dsh-sc-row-pin')) })
    await flush(20)
    assert.deepEqual(c.calls.pin, ['gy'])
    assert.ok(c.workspaces.pinnedSessionIds.includes('gy'))
    await unmount(root)
    setupDom({ header: false })
    host = document.getElementById('native-parent').nextElementSibling
    root = await mountAtFixedNow(c.element, host)
    assert.equal(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id="gy"]').length, 1)
    const pinnedInFolder = document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows [data-session-id="gy"]')
    assert.ok(pinnedInFolder, 'the workspace-pinned row is first inside its selected workspace, before all time headings')
    assert.equal(document.querySelector('[data-dsh-sc-time-pinned]'), null)
    assert.equal(document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="yesterday"]'), null, 'the now-empty Yesterday bucket is hidden')
    assert.deepEqual(groupIds(), [['earlier', ['g2']]])
    assert.equal(document.querySelector('.dsh-sc-filter-tab--all').getAttribute('aria-label'), '全部 3')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--unread').getAttribute('aria-label'), '未读 1')
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="gy"] .dsh-sc-row-pin')) })
    await flush(20)
    assert.deepEqual(c.calls.unpin, ['gy'])
    await unmount(root)
    setupDom({ header: false })
    host = document.getElementById('native-parent').nextElementSibling
    root = await mountAtFixedNow(c.element, host)
    assert.deepEqual(groupIds(), [['yesterday', ['gy']], ['earlier', ['g2']]], 'unpinning restores the original bucket and sorted position')
    assert.equal(document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows'), null)
    assert.equal(document.querySelector('.dsh-sc-filter-tab--all').getAttribute('aria-label'), '全部 3')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--unread').getAttribute('aria-label'), '未读 1')
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  const laterSort = timeGroupHarness({ view: { viewMode: 'grouped', workspaceId: 'w1' } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(laterSort.element, host)
  try {
    assert.ok(document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows [data-session-id="wp"]'))
    assert.equal(document.querySelectorAll('.dsh-sc-time-group .dsh-sc-row[data-session-id="wp"]').length, 0)
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="wp"] .dsh-sc-row-pin')) })
    await flush(20)
    assert.deepEqual(laterSort.calls.unpin, ['wp'])
    await unmount(root)
    setupDom({ header: false })
    host = document.getElementById('native-parent').nextElementSibling
    root = await mountAtFixedNow(laterSort.element, host)
    const earlier = document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="earlier"]')
    assert.ok(earlier)
    assert.deepEqual(
      Array.from(earlier.querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id')),
      ['we', 'wp'],
      'unpinning restores the session below the newer row in its original time bucket',
    )
    assert.equal(document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows'), null)
  } finally {
    await unmount(root)
  }
})

test('time group config disables grouping, collapsing, and repeated-time hiding independently', async () => {
  setupDom({ header: false })
  let c = timeGroupHarness({ config: { timeGroupsSingle: false } })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(document.querySelector('[data-dsh-sc-time-groups]'), null)
    assert.ok(document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows [data-session-id="wp"]'))
    assert.deepEqual(
      Array.from(document.querySelectorAll('.dsh-sc-single-workspace-rows .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id')),
      ['wt', 'wy', 'ww', 'wm', 'we'],
    )
    assert.ok(document.querySelector('.dsh-sc-row[data-session-id="wt"] .dsh-sc-row-meta').textContent.includes('3 小时前'))
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ view: { viewMode: 'flat', workspaceId: null }, config: { timeGroupsRecent: false } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(document.querySelector('[data-dsh-sc-time-groups]'), null)
    const flatWorkspacePin = document.querySelector('.dsh-sc-sidebar .dsh-sc-row[data-session-id="wp"]')
    assert.ok(flatWorkspacePin && !flatWorkspacePin.closest('.dsh-sc-pinned-section, .dsh-sc-group-section, .dsh-sc-time-group'),
      'without time groups the workspace pin is an ordinary flat Recent row')
    assert.equal(document.querySelector('[data-dsh-sc-time-pinned]'), null, 'no extra top pinned group is created in Recent')
    assert.equal(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id="wp"]').length, 1, 'the pinned row is not repeated in the flat Recent list')
    assert.equal(document.querySelectorAll('.dsh-sc-group-head').length, 0)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({
    config: { timeGroupsCollapsible: false },
    view: { collapsed: { 'time-group:today': true } },
  })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const today = document.querySelector('[data-dsh-sc-time-group="today"]')
    assert.ok(today)
    assert.equal(today.getAttribute('data-dsh-sc-time-group-collapsed'), 'false')
    assert.equal(today.querySelector('button.dsh-sc-time-head'), null)
    assert.ok(today.querySelector('.dsh-sc-time-head.is-static'))
    assert.equal(today.querySelector('.dsh-sc-collapse.is-collapsed'), null)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ config: { timeGroupsHideRowTime: false } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const row = document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]')
    assert.equal(row.hasAttribute('data-dsh-sc-time-hidden'), false)
    assert.ok(row.querySelector('.dsh-sc-row-meta').textContent.includes('3 小时前'))
    assert.equal(row.getAttribute('title'), null)
  } finally {
    await unmount(root)
  }
})

test('grouped rows hide repeated updated time while pins default to hidden time and keep it on hover', async () => {
  setupDom({ header: false })
  const c = timeGroupHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    const row = document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]')
    assert.ok(row)
    assert.equal(row.hasAttribute('data-dsh-sc-time-hidden'), true)
    assert.ok(row.classList.contains('is-compact-row'), 'smart-hidden grouped rows use compact single-line layout')
    assert.equal(row.querySelector('.dsh-sc-row-sub'), null, 'compact rows omit the second metadata line')
    const hint = '更新时间：2026-06-17 09:00:00'
    assert.equal(row.getAttribute('title'), hint)
    assert.ok(row.querySelector('.dsh-sc-row-title').getAttribute('title').includes(hint), 'hovering the title also exposes the time')
    assert.ok(row.querySelector('.dsh-sc-row-status [data-dsh-sc-status-icon="running"]'), 'semantic status icon stays on the compact row')
    assert.ok(row.querySelector('.dsh-sc-row-state'), 'status label stays visible on the compact row')
    assert.ok(row.querySelector('.dsh-sc-row-actions'), 'pin and menu actions stay outside the open control')
    const heading = row.closest('.dsh-sc-time-group').querySelector('.dsh-sc-time-head')
    assert.ok(heading.classList.contains('has-toggle'), 'time headings are collapsible by default')
    const headingChildren = Array.from(heading.children)
    assert.deepEqual(headingChildren.map(node => node.className.split(' ')[0]), ['dsh-sc-time-calendar', 'dsh-sc-time-title', 'dsh-sc-time-count', 'dsh-sc-time-rule', 'dsh-sc-chevron'], 'time heading order is calendar → title → count → rule → right-side arrow')
    assert.ok(headingChildren[1].tagName.toLowerCase() === 'span')
    assert.equal(headingChildren[2].textContent.trim(), '1')
    assert.ok(headingChildren[3].classList.contains('dsh-sc-time-rule'), 'expanded time heading has calendar, title, actual count, divider rule and arrow')
    assert.equal(heading.getAttribute('aria-expanded'), 'true')

    const topPinned = document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows .dsh-sc-row[data-session-id="wp"]')
    assert.equal(topPinned.hasAttribute('data-dsh-sc-time-hidden'), true)
    assert.ok(topPinned.getAttribute('title').includes('更新时间：2026-05-01 12:00:00'))
    const globalPin = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]')
    assert.equal(globalPin.hasAttribute('data-dsh-sc-time-hidden'), true)
    assert.ok(globalPin.querySelector('.dsh-sc-row-meta').textContent.includes('Two'))
    assert.equal(globalPin.querySelector('.dsh-sc-row-meta').textContent.includes('2 小时前'), false)
    assert.ok(globalPin.querySelector('.dsh-sc-row-pin--global.is-active'))
    assert.ok(globalPin.querySelector('.dsh-sc-row-pin--workspace'))
  } finally {
    await unmount(root)
  }
})

test('time group sort follows updated, created, and visited bases while workspace pins keep their order', async () => {
  setupDom({ header: false })
  const c = timeGroupHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
    const itemIds = Array.from(document.querySelectorAll('[data-menu-item]')).map(node => node.getAttribute('data-menu-item'))
    assert.ok(itemIds.includes('sort:visited'), 'visited sorting is offered in More')
    await act(async () => { click(document.querySelector('[data-menu-item="sort:created"]')) })
    assert.equal(c.stores.view.getSnapshot().workspaceSortBy.w1, 'created')
    assert.deepEqual(timeGroupIds(), [
      ['today', ['ww']],
      ['yesterday', ['wm']],
      ['week', ['we']],
      ['month', ['wy']],
      ['earlier', ['wt']],
    ])
    assert.ok(document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows .dsh-sc-row[data-session-id="wp"]'))
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))

    await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
    await act(async () => { click(document.querySelector('[data-menu-item="sort:visited"]')) })
    assert.equal(c.stores.view.getSnapshot().workspaceSortBy.w1, 'visited')
    assert.deepEqual(timeGroupIds(), [
      ['today', ['wy']],
      ['yesterday', ['we']],
      ['week', ['ww']],
      ['month', ['wt']],
      ['earlier', ['wm']],
    ])
    assert.ok(document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows .dsh-sc-row[data-session-id="wp"]'))
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
  } finally {
    await unmount(root)
  }
})

test('status filters and search recompute visible time groups and omit emptied buckets', async () => {
  setupDom({ header: false })
  const c = timeGroupHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-filter-tab--running')) })
    assert.equal(c.stores.view.getSnapshot().filter, 'running')
    assert.deepEqual(timeGroupIds(), [['today', ['wt']], ['earlier', ['we']]])
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'), 'global pins stay independent of status filters')
    await act(async () => { click(document.querySelector('.dsh-sc-filter-tab--all')) })
    assert.equal(timeGroupIds().length, 5)

    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await flush(20)
    await act(async () => { input(document.querySelector('.dsh-sc-search-input'), 'Week') })
    assert.deepEqual(timeGroupIds(), [['week', ['ww']]])
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    assert.equal(timeGroupIds().length, 5)
  } finally {
    await unmount(root)
  }
})

test('time groups collapse independently, persist in view state, and restore on remount', async () => {
  setupDom({ header: false })
  const c = timeGroupHarness({ config: { timeGroupsCollapsible: true } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    let today = document.querySelector('[data-dsh-sc-time-group="today"]')
    const todayButton = today.querySelector('button.dsh-sc-time-head')
    assert.ok(todayButton)
    assert.equal(todayButton.getAttribute('aria-expanded'), 'true')
    await act(async () => { click(todayButton) })
    assert.equal(c.stores.view.getSnapshot().collapsed['time-group:today'], true)
    today = document.querySelector('[data-dsh-sc-time-group="today"]')
  assert.equal(today.getAttribute('data-dsh-sc-time-group-collapsed'), 'true')
  assert.equal(today.querySelector('button.dsh-sc-time-head').getAttribute('aria-expanded'), 'false')
  assert.ok(today.querySelector('.dsh-sc-collapse').classList.contains('is-collapsed'))
  assert.equal(today.querySelector('.dsh-sc-time-count').textContent.trim(), '1', 'collapsed time groups display their session count')
  const collapsedHeading = today.querySelector('button.dsh-sc-time-head')
  assert.deepEqual(Array.from(collapsedHeading.children).map(node => node.className.split(' ')[0]),
    ['dsh-sc-time-calendar', 'dsh-sc-time-title', 'dsh-sc-time-count', 'dsh-sc-time-rule', 'dsh-sc-chevron'],
    'collapsed time heading flows calendar → title → count → hairline → right-side arrow')
  assert.equal(document.querySelector('[data-dsh-sc-time-group="yesterday"]').getAttribute('data-dsh-sc-time-group-collapsed'), 'false')
  assert.equal(document.querySelector('[data-dsh-sc-time-group="yesterday"] .dsh-sc-time-count').textContent.trim(), '1', 'expanded groups also expose their actual session count')
    assert.equal(c.stores.view.getSnapshot().collapsed['time-group:yesterday'], undefined)
    assert.equal(c.stores.view.getSnapshot().collapsed['single-workspace:w1'], undefined, 'time folding never changes workspace folding')

    await act(async () => { click(document.querySelector('[data-dsh-sc-time-group="yesterday"] button.dsh-sc-time-head')) })
    assert.equal(c.stores.view.getSnapshot().collapsed['time-group:yesterday'], true)
    await act(async () => { click(document.querySelector('[data-dsh-sc-time-group="today"] button.dsh-sc-time-head')) })
    assert.equal(c.stores.view.getSnapshot().collapsed['time-group:today'], undefined)
    assert.equal(c.stores.view.getSnapshot().collapsed['time-group:yesterday'], true)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  const restored = timeGroupHarness({ config: { timeGroupsCollapsible: true }, view: { collapsed: { 'time-group:today': true } } })
  const restoredHost = document.getElementById('native-parent').nextElementSibling
  const restoredRoot = await mountAtFixedNow(restored.element, restoredHost)
  try {
    assert.equal(document.querySelector('[data-dsh-sc-time-group="today"]').getAttribute('data-dsh-sc-time-group-collapsed'), 'true')
    assert.equal(document.querySelector('[data-dsh-sc-time-group="today"] .dsh-sc-time-head').getAttribute('aria-expanded'), 'false')
  } finally {
    await unmount(restoredRoot)
  }
})

test('Locate expands only collapsed time groups in single-workspace and Recent views', async () => {
  setupDom({ header: false })
  let fixture = withCurrentSession(timeGroupFixture(), 'wm')
  let c = timeGroupHarness({
    fixture,
    config: { animations: false, timeGroupsCollapsible: true },
    view: {
      filter: 'running',
      collapsed: { 'time-group:month': true, 'time-group:earlier': true },
    },
  })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mountAtFixedNow(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await flush(10)
    await act(async () => { input(document.querySelector('.dsh-sc-search-input'), 'no-such-match') })
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.filter, 'all')
    assert.equal(view.sortBy, 'updated')
    assert.equal(view.collapsed['time-group:month'], undefined, 'target time group expands')
    assert.equal(view.collapsed['time-group:earlier'], true, 'unrelated collapsed group stays folded')
    assert.equal(view.collapsed['single-workspace:w1'], undefined)
    const target = document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="month"] .dsh-sc-row[data-session-id="wm"]')
    assert.ok(target)
    assert.ok(target.classList.contains('is-current'))
    assert.ok(target.classList.contains('is-located'))
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  fixture = withCurrentSession(timeGroupFixture(), 'gy')
  c = timeGroupHarness({
    fixture,
    config: { animations: false, timeGroupsCollapsible: true },
    view: {
      viewMode: 'flat',
      workspaceId: null,
      allViewMode: 'flat',
      collapsed: { 'time-group:yesterday': true, 'time-group:week': true },
    },
  })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(c.stores.view.getSnapshot().collapsed['time-group:yesterday'], true)
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.viewMode, 'flat')
    assert.equal(view.workspaceId, null)
    assert.equal(view.collapsed['time-group:yesterday'], undefined)
    assert.equal(view.collapsed['time-group:week'], true)
    const target = document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="yesterday"] .dsh-sc-row[data-session-id="gy"]')
    assert.ok(target && target.classList.contains('is-located'))
  } finally {
    await unmount(root)
  }
})

test('Locate reports a blocked collapsed time group when auto-expand is disabled', async () => {
  setupDom({ header: false })
  const fixture = withCurrentSession(timeGroupFixture(), 'wm')
  const c = timeGroupHarness({
    fixture,
    config: { animations: false, locateExpandCollapsed: false, timeGroupsCollapsible: true },
    view: { collapsed: { 'time-group:month': true } },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    assert.equal(c.stores.view.getSnapshot().collapsed['time-group:month'], true)
    const target = document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="month"] .dsh-sc-row[data-session-id="wm"]')
    assert.equal(target, null, 'an initially collapsed time group does not mount its hidden rows')
    assert.equal(document.querySelector('.dsh-sc-row.is-located'), null)
    const toast = document.querySelector('[data-toast]')
    assert.ok(toast && toast.textContent.includes('目标会话位于折叠区域；已关闭定位时自动展开。'))
  } finally {
    await unmount(root)
  }
})

test('visiting a session updates sort-visited time and moves it to the matching time group', async () => {
  setupDom({ header: false })
  const fixture = timeGroupFixture()
  const c = timeGroupHarness({ fixture, view: { sortBy: 'visited' } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    assert.deepEqual(timeGroupIds(), [
      ['today', ['wy']],
      ['yesterday', ['we']],
      ['week', ['ww']],
      ['month', ['wt']],
      ['earlier', ['wm']],
    ])
    const before = c.stores.visited.getSnapshot().seen.wm
    c.setList(withCurrentSession(fixture, 'wm').list)
    const visitNow = TIME_NOW + 60_000
    const original = Date.now
    Date.now = () => visitNow
    try {
      await act(async () => { c.stores.toast.set({ message: '', tone: 'info', seq: 1 }) })
    } finally {
      Date.now = original
    }
    await flush(10)
    assert.ok(c.stores.visited.getSnapshot().seen.wm > before)
    assert.equal(c.stores.visited.getSnapshot().seen.wm, visitNow)
    assert.deepEqual(timeGroupIds(), [
      ['today', ['wm', 'wy']],
      ['yesterday', ['we']],
      ['week', ['ww']],
      ['month', ['wt']],
    ], 'the previously earlier row is regrouped as Today and empty Earlier is removed')
  } finally {
    await unmount(root)
  }
})

test('status-only background updates keep time group membership and row order stable', async () => {
  setupDom({ header: false })
  const fixture = timeGroupFixture()
  const c = timeGroupHarness({ fixture })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    const snapshot = () => ({
      groups: timeGroupIds(),
      pinned: Array.from(document.querySelectorAll('[data-dsh-sc-single-workspace] > .dsh-sc-rows .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id')),
      global: Array.from(document.querySelectorAll('.dsh-sc-pinned-section .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id')),
    })
    const before = snapshot()
    const statuses = new Map(c.getStatuses())
    statuses.set('wm', { running: true, completionUnread: false, pendingInteraction: undefined })
    statuses.set('ww', { running: false, completionUnread: true, pendingInteraction: undefined })
    c.setStatuses(statuses)
    const list = c.getList()
    c.setList({
      ...list,
      byId: Object.fromEntries(Object.entries(list.byId).map(([id, summary]) => [id, { ...summary }])),
    })
    await act(async () => { root.render(c.element) })
    await flush(10)
    assert.deepEqual(snapshot(), before, 'background status changes do not reorder rows or time buckets')
  } finally {
    await unmount(root)
  }
})

test('All-workspaces folder buckets stay single-assignment and stable across background status-only updates', async () => {
  setupDom({ header: false })
  const c = timeGroupHarness({ config: { timeGroupsMode: 'all', stableOrder: true }, view: { viewMode: 'grouped', workspaceId: null } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  const snapshot = () => ({
    buckets: Array.from(document.querySelectorAll('[data-dsh-sc-folder-time-group]')).map(section => [
      section.getAttribute('data-dsh-sc-time-group'),
      Array.from(section.querySelectorAll('.dsh-sc-group-title')).map(node => node.textContent),
    ]),
    order: Array.from(document.querySelectorAll('.dsh-sc-group-section')).map(section => section.querySelector('.dsh-sc-group-title').textContent),
  })
  try {
    const before = snapshot()
    assert.deepEqual(before.buckets, [['today', ['One']], ['yesterday', ['Two']]])
    const statuses = new Map(c.getStatuses())
    statuses.set('wm', { running: true, completionUnread: false, pendingInteraction: undefined })
    statuses.set('ww', { running: false, completionUnread: true, pendingInteraction: undefined })
    c.setStatuses(statuses)
    const list = c.getList()
    c.setList({ ...list, byId: Object.fromEntries(Object.entries(list.byId).map(([id, summary]) => [id, { ...summary }])) })
    await act(async () => { c.stores.toast.set({ message: '', tone: 'info', seq: 1 }); root.render(c.element) })
    await flush(10)
    assert.deepEqual(snapshot(), before, 'background status changes do not duplicate a workspace across buckets or cause folder jumping')
    assert.equal(document.querySelectorAll('[data-dsh-sc-folder-time-group]').length, 2)
    assert.equal(document.querySelectorAll('.dsh-sc-group-section').length, 2)
  } finally {
    await unmount(root)
  }
})

test('All workspaces separates top-level folders by time while keeping each folder session list flat and compact', async () => {
  setupDom({ header: false })
  const c = timeGroupHarness({ config: { timeGroupsMode: 'all' }, view: { viewMode: 'grouped', workspaceId: null } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    const sections = Array.from(document.querySelectorAll('.dsh-sc-section')).filter(section => section.querySelector('.dsh-sc-group-head'))
    assert.equal(sections.length, 2)
    assert.equal(document.querySelectorAll('[data-dsh-sc-workspace-time-groups]').length, 0)
    assert.equal(document.querySelectorAll('.dsh-sc-time-groups.is-nested').length, 0)
    const timeSections = Array.from(document.querySelectorAll('[data-dsh-sc-folder-time-groups] > [data-dsh-sc-folder-time-group]'))
    assert.deepEqual(timeSections.map(section => ({
      bucket: section.getAttribute('data-dsh-sc-time-group'),
      folders: Array.from(section.querySelectorAll('.dsh-sc-group-title')).map(title => title.textContent),
    })), [
      { bucket: 'today', folders: ['One'] },
      { bucket: 'yesterday', folders: ['Two'] },
    ], 'top-level folders are bucketed by their existing group time value and keep relative order inside each bucket')
    const todaySection = timeSections[0]
    const yesterdaySection = timeSections[1]
    const w1 = todaySection.querySelector('.dsh-sc-group-section')
    const w2 = yesterdaySection.querySelector('.dsh-sc-group-section')
    assert.deepEqual(Array.from(w1.querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id')), ['wp', 'wt', 'wy', 'ww', 'wm', 'we'], 'all of folder One sessions stay together without inner time separators')
    assert.deepEqual(Array.from(w2.querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id')), ['gy', 'g2'])
    assert.equal(w1.querySelectorAll('.dsh-sc-time-group').length, 0)
    assert.equal(w2.querySelectorAll('.dsh-sc-time-group').length, 0)
    const pinned = w1.querySelector('.dsh-sc-pinned-item .dsh-sc-row[data-session-id="wp"]')
    assert.ok(pinned)
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
    assert.equal(document.querySelector('.dsh-sc-folder-time-list [data-session-id="gt"]'), null)
    assert.equal(pinned.hasAttribute('data-dsh-sc-time-hidden'), true)
    assert.ok(pinned.getAttribute('title').includes('更新时间：2026-05-01 12:00:00'))
    const wt = w1.querySelector('.dsh-sc-row[data-session-id="wt"]')
    assert.equal(wt.hasAttribute('data-dsh-sc-time-hidden'), false, 'workspace-level time headings do not repeat as per-session times, so smart keeps the useful relative time on the right')
    assert.equal(wt.classList.contains('is-compact-row'), false)
    assert.equal(wt.querySelector('.dsh-sc-row-sub'), null)
    assert.equal(wt.querySelector('.dsh-sc-row-time').textContent, '3 小时前')
    assert.equal(wt.querySelector('.dsh-sc-row-time').getAttribute('title'), '更新时间：2026-06-17 09:00:00')
    assert.ok(todaySection.querySelector('.dsh-sc-time-head.has-toggle'))
    assert.ok(w1.querySelector('.dsh-sc-workspace-group-body'))
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  const recentOnly = timeGroupHarness({
    config: { timeGroupsMode: 'recent' },
    view: { viewMode: 'grouped', workspaceId: null },
  })
  const host2 = document.getElementById('native-parent').nextElementSibling
  const root2 = await mountAtFixedNow(recentOnly.element, host2)
  try {
    assert.equal(document.querySelector('[data-dsh-sc-folder-time-groups]'), null)
    assert.equal(document.querySelector('[data-dsh-sc-workspace-time-groups]'), null)
    assert.equal(document.querySelector('.dsh-sc-time-group'), null)
    const wt = document.querySelector('.dsh-sc-row[data-session-id="wt"]')
    assert.equal(wt.classList.contains('is-compact-row'), false)
    assert.ok(wt.querySelector('.dsh-sc-row-meta').textContent.includes('3 小时前'))
  } finally {
    await unmount(root2)
  }
})

test('All workspaces time headings collapse whole folder buckets and show the total session count', async () => {
  setupDom({ header: false })
  const c = timeGroupHarness({
    config: { timeGroupsMode: 'all', timeGroupsCollapsible: true },
    view: { viewMode: 'grouped', workspaceId: null },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    let today = document.querySelector('[data-dsh-sc-folder-time-group][data-dsh-sc-time-group="today"]')
    let yesterday = document.querySelector('[data-dsh-sc-folder-time-group][data-dsh-sc-time-group="yesterday"]')
    assert.ok(today && yesterday)
    assert.equal(today.querySelector('.dsh-sc-time-count').textContent.trim(), '6', 'expanded folder bucket already shows its total session count')
    await act(async () => { click(today.querySelector('button.dsh-sc-time-head')) })
    today = document.querySelector('[data-dsh-sc-folder-time-group][data-dsh-sc-time-group="today"]')
    yesterday = document.querySelector('[data-dsh-sc-folder-time-group][data-dsh-sc-time-group="yesterday"]')
    assert.equal(c.stores.view.getSnapshot().collapsed['time-group:today'], true)
    assert.equal(today.getAttribute('data-dsh-sc-time-group-collapsed'), 'true')
    assert.ok(today.querySelector('.dsh-sc-collapse').classList.contains('is-collapsed'))
    assert.equal(today.querySelector('.dsh-sc-time-count').textContent.trim(), '6', 'collapsed folder bucket counts all sessions within its folders')
    assert.equal(yesterday.getAttribute('data-dsh-sc-time-group-collapsed'), 'false')
    assert.equal(yesterday.querySelector('.dsh-sc-time-count').textContent.trim(), '2')
    await act(async () => { click(today.querySelector('button.dsh-sc-time-head')) })
    assert.equal(c.stores.view.getSnapshot().collapsed['time-group:today'], undefined)
    assert.equal(document.querySelector('[data-dsh-sc-folder-time-group][data-dsh-sc-time-group="today"] .dsh-sc-time-count').textContent.trim(), '6')
    await act(async () => {
      click(document.querySelector('[data-dsh-sc-folder-time-group][data-dsh-sc-time-group="yesterday"] button.dsh-sc-time-head'))
    })
    assert.equal(c.stores.view.getSnapshot().collapsed['time-group:yesterday'], true)
    assert.equal(document.querySelector('[data-dsh-sc-folder-time-group][data-dsh-sc-time-group="yesterday"] .dsh-sc-time-count').textContent.trim(), '2')
  } finally {
    await unmount(root)
  }
})

test('expanded workspace folders preview five ordinary sessions with a show-more button while keeping pins visible', async () => {
  setupDom({ header: false })
  const c = groupPreviewHarness({ config: { timeGroupsMode: 'all' } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    const titleOf = section => section.querySelector('.dsh-sc-group-head .dsh-sc-group-title').textContent
    const groupByTitle = title => Array.from(document.querySelectorAll('.dsh-sc-group-section')).find(section => titleOf(section) === title)
    const bodyOf = section => section.querySelector('.dsh-sc-workspace-group-body')
    const ordinaryContainer = section => {
      const body = bodyOf(section)
      return body.children[body.children.length - 1]
    }
    const ordinaryIds = section => Array.from(ordinaryContainer(section).querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id'))
    const showMore = section => ordinaryContainer(section).querySelector('[data-dsh-sc-show-more]')
    const showMoreParts = section => {
      const button = showMore(section)
      return button ? {
        label: button.querySelector('.dsh-sc-show-more-label').textContent,
        count: button.querySelector('.dsh-sc-show-more-count').textContent,
        arrow: Boolean(button.querySelector('.dsh-sc-chevron [data-icon="chevron-down"]')),
        aria: button.getAttribute('aria-label'),
      } : null
    }
    assert.equal(groupByTitle('Parent').querySelector('.dsh-sc-group-head .dsh-sc-count').textContent.trim(), '9')
    assert.equal(bodyOf(groupByTitle('Parent')).children.length, 3, 'Parent body contains pinned rows, child workspaces, then its ordinary rows')
    assert.equal(bodyOf(groupByTitle('Parent')).children[0].querySelector('.dsh-sc-row[data-session-id="p1"]') !== null, true)
    assert.deepEqual(ordinaryIds(groupByTitle('Parent')), ['p2', 'p3', 'p4', 'p5', 'p6'])
    assert.deepEqual(showMoreParts(groupByTitle('Parent')), { label: '显示更多', count: '3', arrow: true, aria: '显示更多剩余 3 个会话' }, 'pinned p1 stays visible and is not counted as hidden')
    assert.equal(ordinaryIds(groupByTitle('Child')).length, 5)
    assert.deepEqual(ordinaryIds(groupByTitle('Child')), ['c1', 'c2', 'c3', 'c4', 'c5'])
    assert.deepEqual(showMoreParts(groupByTitle('Child')), { label: '显示更多', count: '2', arrow: true, aria: '显示更多剩余 2 个会话' })
    assert.deepEqual(ordinaryIds(groupByTitle('Other')), ['o1', 'o2', 'o3', 'o4', 'o5'])
    assert.equal(showMore(groupByTitle('Other')), null, 'exactly five sessions need no show-more control')

    await act(async () => { click(showMore(groupByTitle('Parent'))) })
    assert.deepEqual(ordinaryIds(groupByTitle('Parent')), ['p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9'])
    assert.equal(showMore(groupByTitle('Parent')), null)
    assert.ok(groupByTitle('Parent').querySelector('.dsh-sc-row[data-session-id="p1"]'), 'pinned row stays visible after expansion')
    assert.deepEqual(showMoreParts(groupByTitle('Child')), { label: '显示更多', count: '2', arrow: true, aria: '显示更多剩余 2 个会话' }, 'expanding Parent does not expand nested Child preview')
    await act(async () => { click(showMore(groupByTitle('Child'))) })
    assert.deepEqual(ordinaryIds(groupByTitle('Child')), ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'])
    assert.equal(showMore(groupByTitle('Child')), null)

    await act(async () => { click(groupByTitle('Parent').querySelector('.dsh-sc-group-head .dsh-sc-group-toggle')) })
    await act(async () => { click(groupByTitle('Parent').querySelector('.dsh-sc-group-head .dsh-sc-group-toggle')) })
    assert.deepEqual(ordinaryIds(groupByTitle('Parent')), ['p2', 'p3', 'p4', 'p5', 'p6'], 'reopening a parent folder restarts its five-session preview')
    assert.deepEqual(showMoreParts(groupByTitle('Parent')), { label: '显示更多', count: '3', arrow: true, aria: '显示更多剩余 3 个会话' })
    assert.deepEqual(ordinaryIds(groupByTitle('Child')), ['c1', 'c2', 'c3', 'c4', 'c5'], 'collapsing a parent also resets its nested child previews')
    assert.deepEqual(showMoreParts(groupByTitle('Child')), { label: '显示更多', count: '2', arrow: true, aria: '显示更多剩余 2 个会话' })
    assert.ok(groupByTitle('Parent').querySelector('.dsh-sc-row[data-session-id="p1"]'))
  } finally {
    await unmount(root)
  }
})

test('nested workspace directories render beneath their parent with flat session lists and their parent time bucket', async () => {
  setupDom({ header: false })
  const c = workspaceNestHarness({ config: { timeGroupsMode: 'all' } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    const titleOf = section => section.querySelector('.dsh-sc-group-head .dsh-sc-group-title').textContent
    const groupByTitle = title => Array.from(document.querySelectorAll('.dsh-sc-group-section')).find(section => titleOf(section) === title)
    const timeBuckets = () => Array.from(document.querySelectorAll('[data-dsh-sc-folder-time-group]')).map(section => ({
      bucket: section.getAttribute('data-dsh-sc-time-group'),
      folders: Array.from(section.querySelectorAll('.dsh-sc-folder-time-list > .dsh-sc-group-section')).map(titleOf),
    }))
    assert.deepEqual(timeBuckets(), [
      { bucket: 'today', folders: ['Parent'] },
      { bucket: 'yesterday', folders: ['Other'] },
    ], 'Child is never a top-level folder: it follows Parent even though its own latest activity is yesterday')
    const parent = groupByTitle('Parent')
    const child = groupByTitle('Child')
    const other = groupByTitle('Other')
    assert.ok(parent.contains(child))
    assert.equal(other.contains(child), false)
    assert.equal(parent.closest('[data-dsh-sc-folder-time-group]').getAttribute('data-dsh-sc-time-group'), 'today')
    assert.equal(child.closest('[data-dsh-sc-folder-time-group]'), parent.closest('[data-dsh-sc-folder-time-group]'))
    assert.equal(child.getAttribute('data-dsh-sc-workspace-group'), 'child')
    assert.equal(parent.getAttribute('data-dsh-sc-workspace-group'), null)
    assert.equal(child.parentElement.getAttribute('data-dsh-sc-workspace-children'), '')
    assert.equal(parent.querySelector('.dsh-sc-group-head .dsh-sc-count').textContent.trim(), '2')
    assert.equal(child.querySelector('.dsh-sc-group-head .dsh-sc-count').textContent.trim(), '2')
    assert.equal(other.querySelector('.dsh-sc-group-head .dsh-sc-count').textContent.trim(), '1')
    const parentBody = parent.querySelector('.dsh-sc-workspace-group-body')
    assert.deepEqual(Array.from(parentBody.children).map(node => node.className), ['dsh-sc-rows', 'dsh-sc-workspace-children', 'dsh-sc-rows'], 'pinned rows lead, child workspaces come directly under the parent, then parent ordinary sessions')
    assert.deepEqual(Array.from(parentBody.children[0].querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id')), ['a'])
    assert.deepEqual(Array.from(parentBody.children[2].querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id')), ['b'])
    assert.deepEqual(Array.from(child.querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id')), ['c', 'd'])
    assert.equal(child.querySelector('.dsh-sc-time-group'), null, 'Child keeps one flat session list without inner time headings')
    const childRow = child.querySelector('.dsh-sc-row[data-session-id="c"]')
    assert.equal(childRow.classList.contains('is-compact-row'), false)
    assert.ok(childRow.querySelector('.dsh-sc-row-time'), 'folder rows keep their relative time even under the outer workspace time heading')
    assert.equal(document.querySelectorAll('.dsh-sc-time-groups.is-nested').length, 0)
  } finally {
    await unmount(root)
  }
})

test('the nestSubfolderWorkspaces switch turns workspace nesting off without changing flat ordering', async () => {
  setupDom({ header: false })
  const c = workspaceNestHarness({ config: { timeGroupsMode: 'all', nestSubfolderWorkspaces: false } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    const titleOf = section => section.querySelector('.dsh-sc-group-head .dsh-sc-group-title').textContent
    assert.equal(document.querySelector('[data-dsh-sc-workspace-children]'), null)
    assert.equal(document.querySelector('[data-dsh-sc-workspace-group="child"]'), null)
    const buckets = Array.from(document.querySelectorAll('[data-dsh-sc-folder-time-group]')).map(section => ({
      bucket: section.getAttribute('data-dsh-sc-time-group'),
      folders: Array.from(section.querySelectorAll('.dsh-sc-folder-time-list > .dsh-sc-group-section')).map(titleOf),
    }))
    assert.deepEqual(buckets, [
      { bucket: 'today', folders: ['Parent'] },
      { bucket: 'yesterday', folders: ['Child', 'Other'] },
    ], 'turning nesting off restores flat top-level groups and independent time buckets')
  } finally {
    await unmount(root)
  }
})

test('parent workspace collapse hides nested children while child collapse stays independent', async () => {
  setupDom({ header: false })
  const c = workspaceNestHarness({ config: { timeGroupsMode: 'all', collapseIndividualWorkspaces: true } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    const titleOf = section => section.querySelector('.dsh-sc-group-head .dsh-sc-group-title').textContent
    const groupByTitle = title => Array.from(document.querySelectorAll('.dsh-sc-group-section')).find(section => titleOf(section) === title)
    await act(async () => { click(groupByTitle('Child').querySelector('.dsh-sc-group-toggle')) })
    assert.equal(c.stores.view.getSnapshot().collapsed['workspace:child'], true)
    assert.ok(groupByTitle('Child').querySelector('.dsh-sc-collapse').classList.contains('is-collapsed'))
    assert.equal(groupByTitle('Parent').querySelector('.dsh-sc-collapse').classList.contains('is-collapsed'), false)
    await act(async () => { click(groupByTitle('Child').querySelector('.dsh-sc-group-toggle')) })
    await act(async () => { click(groupByTitle('Parent').querySelector('.dsh-sc-group-toggle')) })
    assert.equal(c.stores.view.getSnapshot().collapsed['workspace:parent'], true)
    assert.ok(groupByTitle('Parent').querySelector('.dsh-sc-collapse').classList.contains('is-collapsed'))
    assert.equal(groupByTitle('Child').querySelector('.dsh-sc-collapse').classList.contains('is-collapsed'), false)
    assert.equal(groupByTitle('Other').querySelector('.dsh-sc-collapse').classList.contains('is-collapsed'), false)
    assert.ok(document.querySelector('.dsh-sc-group-section.has-child-workspaces [data-dsh-sc-workspace-children] .dsh-sc-row[data-session-id="c"]'), 'nested child content stays mounted under its parent fold')
    await act(async () => { click(groupByTitle('Parent').querySelector('.dsh-sc-group-toggle')) })
    const todaySection = groupByTitle('Parent').closest('[data-dsh-sc-folder-time-group]')
    await act(async () => { click(todaySection.querySelector('.dsh-sc-time-head')) })
    assert.equal(c.stores.view.getSnapshot().collapsed['time-group:today'], true)
    assert.equal(todaySection.querySelector('.dsh-sc-time-count').textContent.trim(), '4', 'the collapsed top-level bucket counts nested child workspace sessions too')
  } finally {
    await unmount(root)
  }
})

test('a pinned nested child workspace becomes a top-priority ordinary folder while its parent keeps its other children', async () => {
  const titleOf = section => section.querySelector('.dsh-sc-group-head .dsh-sc-group-title').textContent
  const onlyToday = {
    timeGroupsMode: 'all', timeGroupToday: true, timeGroupYesterday: false,
    timeGroupWeek: false, timeGroupMonth: false, timeGroupEarlier: false,
  }
  setupDom({ header: false })
  let c = workspaceNestHarness({ config: onlyToday })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mountAtFixedNow(c.element, host)
  try {
    assert.deepEqual(Array.from(document.querySelectorAll('[data-dsh-sc-folder-time-group]')).map(section => section.getAttribute('data-dsh-sc-time-group')), ['today'])
    assert.equal(document.querySelector('.dsh-sc-group-title').textContent, 'Parent')
    assert.ok(document.querySelector('.dsh-sc-row[data-session-id="d"]'), 'all Child sessions remain visible inside the included Parent folder even when their own timestamps are older')
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="e"]'), null, 'Other latest activity is yesterday and is filtered with that folder bucket')
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = workspaceNestHarness({
    config: {
      timeGroupsMode: 'all', timeGroupToday: false, timeGroupYesterday: true,
      timeGroupWeek: false, timeGroupMonth: false, timeGroupEarlier: false,
    },
  })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const groups = Array.from(document.querySelectorAll('.dsh-sc-group-section'))
    assert.deepEqual(groups.map(titleOf), ['Other'], 'Parent is hidden with its today bucket, so its nested Child is hidden too despite Child own yesterday activity')
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="e"]') !== null, true)
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="c"]'), null)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = workspaceNestHarness({ config: { timeGroupsMode: 'all', pinWorkspaces: true }, view: { pinnedWorkspaces: ['child'] } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.deepEqual(Array.from(document.querySelectorAll('.dsh-sc-folder-time-list > .dsh-sc-group-section')).map(titleOf), ['Parent', 'Other'])
    const child = document.querySelector('.dsh-sc-group-section[data-dsh-sc-workspace-id="child"]')
    assert.ok(child, 'a pinned child workspace is promoted to the priority folder list')
    assert.equal(child.querySelector('.dsh-sc-group-title').textContent, 'Child')
    const pin = child.querySelector('.dsh-sc-group-head .dsh-sc-group-pin')
    assert.ok(pin && pin.classList.contains('is-pinned'))
    assert.equal(pin.getAttribute('aria-pressed'), 'true')
    assert.deepEqual(Array.from(child.querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id')), ['c', 'd'])
    assert.equal(document.querySelector('.dsh-sc-folder-time-list .dsh-sc-group-section[data-dsh-sc-workspace-group="child"]'), null)
    assert.equal(document.querySelectorAll('[data-dsh-sc-workspace-id="child"]').length, 1)
    assert.equal(child.closest('[data-dsh-sc-folder-time-group]'), null, 'a promoted pinned folder is not placed in a time bucket')
    assert.equal(child.closest('.dsh-sc-pinned-section'), null, 'there is no separate pinned-workspace area')
    assert.ok(child.classList.contains('dsh-sc-group-section'), 'pinned and ordinary workspaces reuse the same folder section')
  } finally {
    await unmount(root)
  }
})

test('Locate opens the top-level time bucket and every collapsed ancestor workspace for a nested child target', async () => {
  setupDom({ header: false })
  const c = workspaceNestHarness({
    fixture: withCurrentSession(workspaceNestFixture(), 'c'),
    config: { timeGroupsMode: 'all', animations: false, timeGroupsCollapsible: true },
    view: { collapsed: { 'time-group:today': true, 'workspace:parent': true, 'workspace:child': true } },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.collapsed['time-group:today'], undefined)
    assert.equal(view.collapsed['workspace:parent'], undefined)
    assert.equal(view.collapsed['workspace:child'], undefined)
    const target = document.querySelector('.dsh-sc-group-section[data-dsh-sc-workspace-group="child"] .dsh-sc-row[data-session-id="c"]')
    assert.ok(target)
    assert.ok(target.classList.contains('is-located'))
    assert.ok(target.classList.contains('is-current'))
  } finally {
    await unmount(root)
  }
})

test('Locate reports the root folder bucket as disabled for a nested child session and leaves checks untouched', async () => {
  setupDom({ header: false })
  const c = workspaceNestHarness({
    fixture: withCurrentSession(workspaceNestFixture(), 'c'),
    config: {
      animations: false, timeGroupToday: false, timeGroupYesterday: true,
      timeGroupWeek: false, timeGroupMonth: false, timeGroupEarlier: true,
    },
    view: { collapsed: { 'time-group:today': true, 'workspace:parent': true, 'workspace:child': true } },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(document.querySelector('.dsh-sc-sidebar .dsh-sc-row[data-session-id="c"]'), null)
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    const toast = document.querySelector('[data-toast]')
    assert.ok(toast && toast.textContent.includes('当前会话所在的时间维度已关闭'))
    const view = c.stores.view.getSnapshot()
    assert.equal(view.collapsed['time-group:today'], true)
    assert.equal(view.collapsed['workspace:parent'], true)
    assert.equal(view.collapsed['workspace:child'], true)
    assert.equal(document.querySelector('.dsh-sc-row.is-located'), null)
  } finally {
    await unmount(root)
  }
})

test('Pinned workspaces are ordinary folder rows ordered before time sections without a separate pinned container', async () => {
  setupDom({ header: false })
  const c = timeGroupHarness({
    config: { timeGroupsMode: 'all', timeGroupToday: true, timeGroupYesterday: false, timeGroupWeek: false, timeGroupMonth: false, timeGroupEarlier: false },
    view: { viewMode: 'grouped', workspaceId: null, pinnedWorkspaces: ['w2'] },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    const titles = Array.from(document.querySelectorAll('.dsh-sc-group-title')).map(node => node.textContent)
    assert.deepEqual(titles, ['Two', 'One'], 'pinned workspace groups lead, then enabled top-level folder buckets')
    const w2 = document.querySelector('[data-dsh-sc-workspace-id="w2"]')
    assert.ok(w2)
    assert.equal(w2.closest('.dsh-sc-pinned-section'), null, 'no workspace folder is rendered in the global session pinned area')
    assert.equal(document.querySelector('[data-dsh-sc-pinned-workspace]'), null, 'there is no extra pinned-workspace wrapper')
    assert.equal(w2.querySelector('.dsh-sc-group-pin').classList.contains('is-pinned'), true)
    assert.equal(w2.closest('[data-dsh-sc-folder-time-group]'), null, 'a pinned workspace stays outside ordinary time sections')
    assert.deepEqual(Array.from(w2.querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id')), ['gy', 'g2'], 'pinned group keeps its sessions flat regardless of disabled folder bucket')
    const w1 = Array.from(document.querySelectorAll('.dsh-sc-folder-time-list > .dsh-sc-group-section')).find(section => section.querySelector('.dsh-sc-group-title').textContent === 'One')
    assert.equal(w1.closest('[data-dsh-sc-folder-time-group]').getAttribute('data-dsh-sc-time-group'), 'today')
    assert.equal(document.querySelector('.dsh-sc-folder-time-list [data-dsh-sc-workspace-id="w2"]'), null, 'the pinned workspace is not repeated in the ordinary folder time list')
    assert.equal(w2.className, w1.className, 'pinned and ordinary folders share exactly the same section styling')
    assert.equal(w2.querySelector('.dsh-sc-group-head').className, 'dsh-sc-group-head has-pinned-workspace')
    assert.equal(w1.querySelector('.dsh-sc-group-head').className, 'dsh-sc-group-head')
    assert.equal(w2.querySelector('.dsh-sc-group-folder [data-icon]') !== null, true)
  } finally {
    await unmount(root)
  }
})

test('time-grouped rows use compact single-line layout, hide redundant context per view, and always-show restores time', async () => {
  setupDom({ header: false })
  let c = timeGroupHarness({ view: { viewMode: 'grouped', workspaceId: null } })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mountAtFixedNow(c.element, host)
  try {
    const wt = document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]')
    assert.equal(wt.classList.contains('is-compact-row'), false, 'All-workspace folder rows keep the default relative time even under the outer workspace time heading')
    assert.equal(wt.querySelector('.dsh-sc-row-sub'), null)
    assert.equal(wt.querySelector('.dsh-sc-row-ws'), null)
    assert.equal(wt.getAttribute('title'), null)
    assert.equal(wt.querySelector('.dsh-sc-row-time').textContent, '3 小时前')
    assert.equal(wt.querySelector('.dsh-sc-row-time').getAttribute('title'), '更新时间：2026-06-17 09:00:00')
    assert.ok(wt.querySelector('.dsh-sc-row-title').textContent.includes('Today task'))
    assert.ok(wt.querySelector('.dsh-sc-row-state'), 'status remains visible')
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness()
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const wt = document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]')
    assert.ok(wt.classList.contains('is-compact-row'), 'single-workspace time-group rows are compact')
    assert.equal(wt.querySelector('.dsh-sc-row-time'), null)
    assert.equal(wt.querySelector('.dsh-sc-row-ws'), null)
    assert.equal(wt.hasAttribute('data-dsh-sc-time-hidden'), true)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ view: { viewMode: 'flat', workspaceId: null } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const wt = document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]')
    assert.equal(wt.classList.contains('is-compact-row'), false, 'Recent rows keep the regular row class while time groups are active')
    assert.ok(wt.classList.contains('is-recent-row'))
    assert.equal(wt.querySelector('.dsh-sc-row-sub'), null)
    const ws = wt.querySelector('.dsh-sc-row-ws')
    assert.ok(ws && ws.textContent === 'One', 'Recent keeps owning workspace in the right-side auxiliary info')
    assert.equal(wt.querySelector('.dsh-sc-row-ws-inline'), null, 'workspace is never forced onto the title line')
    assert.equal(wt.querySelector('.dsh-sc-row-meta').textContent.includes('3 小时前'), false)
    assert.equal(wt.hasAttribute('data-dsh-sc-time-hidden'), true)
    assert.equal(wt.getAttribute('title'), '更新时间：2026-06-17 09:00:00')
    assert.ok(wt.querySelector('.dsh-sc-row-title').getAttribute('title').includes('更新时间：2026-06-17 09:00:00'))
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ config: { showWorkspaceName: false }, view: { viewMode: 'flat', workspaceId: null } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const wt = document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]')
    assert.ok(wt.querySelector('.dsh-sc-row-title').textContent.includes('Today task'))
    assert.equal(wt.querySelector('.dsh-sc-row-ws'), null)
    assert.equal(wt.querySelector('.dsh-sc-row-title').textContent.includes('One'), false)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ config: { sessionTimeDisplay: 'always' }, view: { viewMode: 'flat', workspaceId: null } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const wt = document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]')
    assert.equal(wt.classList.contains('is-compact-row'), false)
    assert.equal(wt.querySelector('.dsh-sc-row-sub'), null)
    assert.ok(wt.querySelector('.dsh-sc-row-meta').textContent.includes('One'))
    assert.equal(wt.querySelector('.dsh-sc-row-time').textContent, '3 小时前')
    assert.equal(wt.hasAttribute('data-dsh-sc-time-hidden'), false)
    assert.equal(wt.getAttribute('title'), null)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ config: { sessionTimeDisplay: 'always' }, view: { viewMode: 'grouped', workspaceId: null } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const wt = document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]')
    assert.equal(wt.classList.contains('is-compact-row'), false)
    const meta = wt.querySelector('.dsh-sc-row-meta').textContent
    assert.ok(meta.includes('3 小时前'), 'always-show still shows concrete time inside folder-grouped rows')
    assert.equal(meta.includes('One'), false, 'workspace context stays hidden in all-workspaces workspace view')
  } finally {
    await unmount(root)
  }
})

test('Locate opens the target top-level time group and collapsed folder in All views', async () => {
  setupDom({ header: false })
  const fixture = withCurrentSession(timeGroupFixture(), 'wm')
  const c = timeGroupHarness({
    fixture,
    config: { timeGroupsMode: 'all', animations: false, timeGroupsCollapsible: true },
    view: {
      viewMode: 'grouped',
      workspaceId: null,
      collapsed: { 'workspace:w1': true, 'time-group:month': true, 'time-group:week': true },
    },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.workspaceId, null)
    assert.equal(view.collapsed['workspace:w1'], undefined)
    assert.equal(view.collapsed['time-group:today'], undefined, 'the folder bucket containing the target is opened')
    assert.equal(view.collapsed['time-group:month'], true, 'stale session-bucket keys are left untouched')
    assert.equal(view.collapsed['time-group:week'], true)
    const target = document.querySelector('[data-dsh-sc-folder-time-group][data-dsh-sc-time-group="today"] .dsh-sc-group-section .dsh-sc-row[data-session-id="wm"]')
    assert.ok(target)
    assert.ok(target.classList.contains('is-located'))
    assert.ok(target.classList.contains('is-current'))
  } finally {
    await unmount(root)
  }
})

test('Session time dropdown modes control rows, pins, dock rows, and tooltips independently of grouping', async () => {
  setupDom({ header: false })
  let c = timeGroupHarness({ config: { timeGroupsMode: 'recent-single', sessionTimeDisplay: 'always' } })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mountAtFixedNow(c.element, host)
  try {
    const wt = document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]')
    assert.equal(wt.hasAttribute('data-dsh-sc-time-hidden'), false)
    assert.equal(wt.classList.contains('is-compact-row'), false, 'always-show keeps the regular row presentation with concrete time')
    assert.ok(wt.querySelector('.dsh-sc-row-meta').textContent.includes('3 小时前'))
    assert.equal(wt.getAttribute('title'), null)
    const wp = document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows .dsh-sc-row[data-session-id="wp"]')
    assert.equal(wp.hasAttribute('data-dsh-sc-time-hidden'), false)
    const gt = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]')
    assert.ok(gt.querySelector('.dsh-sc-row-meta').textContent.includes('Two'))
    assert.equal(gt.querySelector('.dsh-sc-row-time'), null, 'global pinned rows never show time even when regular rows always show it')
    assert.equal(gt.getAttribute('title'), 'Global pinned task\n所属工作区: Two')
    const dockWt = document.querySelector('.dsh-sc-dock-row[data-session-id="wt"]')
    assert.ok(dockWt)
    assert.equal(dockWt.getAttribute('data-dsh-sc-time-display'), 'show')
    assert.ok(dockWt.querySelector('.dsh-sc-dock-row-meta').textContent.includes('3 小时前'))
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ config: { timeGroupsMode: 'recent-single', sessionTimeDisplay: 'never' } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const wt = document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]')
    assert.equal(wt.hasAttribute('data-dsh-sc-time-hidden'), true)
    assert.equal(wt.getAttribute('title'), null)
    assert.ok(wt.classList.contains('is-compact-row'))
    assert.equal(wt.querySelector('.dsh-sc-row-time'), null)
    assert.equal(document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows .dsh-sc-row[data-session-id="wp"]').hasAttribute('data-dsh-sc-time-hidden'), true)
    const gt = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]')
    assert.equal(gt.hasAttribute('data-dsh-sc-time-hidden'), true)
    assert.equal(gt.getAttribute('title'), 'Global pinned task\n所属工作区: Two', 'global pin tooltip stays available with full title and workspace')
    assert.equal(gt.querySelector('.dsh-sc-row-meta').textContent.includes('2 小时前'), false)
    const dockWt = document.querySelector('.dsh-sc-dock-row[data-session-id="wt"]')
    assert.equal(dockWt.getAttribute('data-dsh-sc-time-display'), 'never')
    assert.ok(dockWt.getAttribute('title').includes('Today task') && dockWt.getAttribute('title').includes('运行中') && dockWt.getAttribute('title').includes('更新时间：2026-06-17 09:00:00'), 'dock tooltip always keeps full title, detailed state, workspace, and exact time')
    assert.equal(dockWt.querySelector('.dsh-sc-dock-row-meta').textContent.includes('3 小时前'), false)
    assert.ok(document.querySelector('.dsh-sc-time-group'), 'time groups themselves stay visible')
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ config: { timeGroupsMode: 'off', sessionTimeDisplay: 'hover' } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(document.querySelector('.dsh-sc-time-group'), null, 'hover works even with time grouping off')
    const wt = document.querySelector('.dsh-sc-row[data-session-id="wt"]')
    assert.equal(wt.hasAttribute('data-dsh-sc-time-hidden'), true)
    assert.equal(wt.getAttribute('title'), '更新时间：2026-06-17 09:00:00')
    assert.equal(wt.querySelector('.dsh-sc-row-meta').textContent.includes('3 小时前'), false)
    const wp = document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows .dsh-sc-row[data-session-id="wp"]')
    assert.equal(wp.getAttribute('title'), '更新时间：2026-05-01 12:00:00')
    const gt = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]')
    assert.ok(gt.getAttribute('title').includes('Global pinned task') && gt.getAttribute('title').includes('所属工作区: Two'))
    const dockWt = document.querySelector('.dsh-sc-dock-row[data-session-id="wt"]')
    assert.equal(dockWt.getAttribute('data-dsh-sc-time-display'), 'hover')
    assert.ok(dockWt.getAttribute('title').includes('Today task') && dockWt.getAttribute('title').includes('运行中') && dockWt.getAttribute('title').includes('更新时间：2026-06-17 09:00:00'))
    assert.equal(dockWt.querySelector('.dsh-sc-dock-row-meta').textContent.includes('3 小时前'), false)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ config: { timeGroupsMode: 'off', sessionTimeDisplay: 'smart' } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const wt = document.querySelector('.dsh-sc-row[data-session-id="wt"]')
    assert.equal(wt.hasAttribute('data-dsh-sc-time-hidden'), false)
    assert.ok(wt.querySelector('.dsh-sc-row-meta').textContent.includes('3 小时前'))
  } finally {
    await unmount(root)
  }
})

test('time grouping, right-side relative time, and branch labels are independent display dimensions', async () => {
  const branchFixture = timeGroupFixture()
  branchFixture.list = {
    ...branchFixture.list,
    byId: {
      ...branchFixture.list.byId,
      wt: { ...branchFixture.list.byId.wt, gitBranch: 'feature/sidebar' },
    },
  }
  branchFixture.workspaces = {
    ...branchFixture.workspaces,
    items: branchFixture.workspaces.items.map(workspace => workspace.workspaceId === 'w2' ? { ...workspace, branch: 'release/v2' } : workspace),
  }

  setupDom({ header: false })
  let c = timeGroupHarness({ fixture: branchFixture, config: { timeGroupsMode: 'all', sessionTimeDisplay: 'always' }, view: { viewMode: 'grouped', workspaceId: null } })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mountAtFixedNow(c.element, host)
  try {
    const wt = document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="today"] .dsh-sc-row[data-session-id="wt"]')
    assert.ok(wt, 'the session is inside the Today section that wraps its workspace folder')
    assert.equal(wt.querySelector('.dsh-sc-row-sub'), null, 'the row keeps a single title line with no repeated subtitle')
    assert.equal(wt.querySelector('.dsh-sc-row-time').textContent, '3 小时前', 'relative time appears on the right while grouping is active')
    assert.equal(wt.querySelector('.dsh-sc-row-branch-name').textContent, 'feature/sidebar')
    assert.ok(wt.querySelector('.dsh-sc-row-branch .dsh-sc-branch-icon'))
    assert.ok(wt.querySelector('.dsh-sc-row-status--running [data-dsh-sc-status-icon="running"]'), 'status uses the same compact semantic icon as the top filter')
    assert.ok(wt.querySelector('.dsh-sc-row-meta').textContent.includes('feature/sidebar'))
    const noBranch = document.querySelector('.dsh-sc-sidebar .dsh-sc-row[data-session-id="wy"]')
    assert.ok(noBranch)
    assert.equal(noBranch.querySelector('.dsh-sc-row-branch'), null, 'rows without branch metadata reserve no branch space')
    const gt = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]')
    assert.equal(gt.querySelector('.dsh-sc-row-branch'), null, 'global pinned rows omit branch and time auxiliary information')
    assert.equal(gt.querySelector('.dsh-sc-row-time'), null)
    assert.equal(gt.querySelector('.dsh-sc-row-meta').textContent.trim(), 'Two')
    assert.equal(document.querySelectorAll('.dsh-sc-time-group .dsh-sc-row[data-session-id="gt"]').length, 0, 'global pinned rows stay outside ordinary time groups')
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ fixture: branchFixture, config: { timeGroupsMode: 'all', sessionTimeDisplay: 'never' }, view: { viewMode: 'grouped', workspaceId: null } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const wt = document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="today"] .dsh-sc-row[data-session-id="wt"]')
    assert.ok(wt, 'turning relative time off does not remove time groupings')
    assert.equal(wt.querySelector('.dsh-sc-row-time'), null)
    assert.equal(wt.querySelector('.dsh-sc-row-branch-name').textContent, 'feature/sidebar', 'branch label is independent from relative time')
    assert.ok(wt.querySelector('.dsh-sc-row-status--running [data-dsh-sc-status-icon="running"]'))
    assert.equal(wt.querySelector('.dsh-sc-row-sub'), null)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ fixture: branchFixture, config: { timeGroupsMode: 'off', sessionTimeDisplay: 'always' }, view: { viewMode: 'grouped', workspaceId: 'w1' } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(document.querySelector('[data-dsh-sc-time-groups]'), null, 'grouping off leaves one flat single-workspace list')
    const wt = document.querySelector('.dsh-sc-sidebar .dsh-sc-row[data-session-id="wt"]')
    assert.equal(wt.querySelector('.dsh-sc-row-time').textContent, '3 小时前', 'relative time stays visible with grouping off')
    assert.equal(wt.querySelector('.dsh-sc-row-branch-name').textContent, 'feature/sidebar')
    assert.equal(wt.querySelector('.dsh-sc-row-sub'), null)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ fixture: branchFixture, config: { timeGroupsMode: 'all', sessionTimeDisplay: 'always', showSessionBranch: false }, view: { viewMode: 'flat', workspaceId: null } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const wt = document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="today"] .dsh-sc-row[data-session-id="wt"]')
    assert.ok(wt)
    assert.equal(wt.querySelector('.dsh-sc-row-branch'), null, 'the existing settings page can hide branch labels without affecting grouping or time')
    assert.equal(wt.querySelector('.dsh-sc-row-time').textContent, '3 小时前')
    assert.equal(wt.querySelector('.dsh-sc-row-ws').textContent, 'One', 'Recent workspace name joins the right-side auxiliary info without a subtitle')
    assert.equal(wt.querySelector('.dsh-sc-row-sub'), null)
  } finally {
    await unmount(root)
  }
})

test('whole-workspace collapse hides list chrome and shows live unique scope status in the toolbar', async () => {
  setupDom({ header: false })
  const fixture = timeGroupFixture()
  fixture.statuses.set('gt', { running: true, completionUnread: false, pendingInteraction: undefined })
  fixture.statuses.set('wp', { running: false, completionUnread: true, pendingInteraction: undefined })
  const c = timeGroupHarness({
    fixture,
    view: {
      viewMode: 'grouped',
      workspaceId: null,
      filter: 'unread',
      collapsed: { 'workspace:w2': true, 'time-group:yesterday': true },
    },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  const hintValues = () => Array.from(document.querySelectorAll('[data-dsh-sc-scope-hints] .dsh-sc-scope-hint')).map(node => ({
    tone: ['running', 'pending', 'unread'].find(tone => node.classList.contains(`dsh-sc-scope-hint--${tone}`)),
    title: node.getAttribute('title'),
    text: node.querySelector('.dsh-sc-scope-hint-count').textContent.trim(),
  }))
  try {
    assert.equal(document.querySelector('[data-dsh-sc-scope-hints]'), null)
    assert.ok(document.querySelector('.dsh-sc-topbar-view-toggle'))
    assert.ok(document.querySelector('.dsh-sc-filters'))
    assert.equal(document.querySelector('.dsh-sc-workspace-group-body'), null, 'groups inside an initially collapsed time bucket stay unmounted')
    assert.equal(document.querySelector('.dsh-sc-group-section'), null)
    assert.ok(document.querySelector('.dsh-sc-folder-time-group[data-dsh-sc-time-group="yesterday"]'))
    const arrow = document.querySelector('.dsh-sc-workspace-collapse-toggle')
    await act(async () => { click(arrow) })
    await flush(5)
    assert.equal(c.stores.view.getSnapshot().workspacesCollapsed, true)
    assert.equal(arrow.getAttribute('aria-expanded'), 'false')
    assert.equal(document.querySelector('.dsh-sc-workspace-name').textContent, '全部工作区')
    assert.equal(document.querySelector('.dsh-sc-topbar-view-toggle'), null, 'the view switch folds with the workspace list')
    assert.equal(document.querySelector('.dsh-sc-filters'), null, 'status filters fold with the workspace list')
    assert.equal(document.querySelector('.dsh-sc-search-row'), null)
    assert.equal(document.querySelector('.dsh-sc-workspace-group-body'), null)
    assert.equal(document.querySelector('.dsh-sc-folder-time-groups'), null)
    assert.equal(document.querySelector('.dsh-sc-time-group'), null)
    assert.equal(document.querySelector('.dsh-sc-sidebar .dsh-sc-row[data-session-id="wt"]'), null)
    assert.equal(document.querySelector('.dsh-sc-workspace-new'), null)
    assert.ok(document.querySelector('.dsh-sc-locate-btn'), 'the top workspace toolbar stays usable')
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'), 'global pins remain independent')
    assert.ok(document.querySelector('[data-dsh-sc-dock]'), 'the running dock remains independent')
    assert.ok(document.querySelector('[data-dsh-sc-region-header="functions"]'))
    assert.ok(document.querySelector('[data-dsh-sc-region-header="plugins"]'))
    assert.deepEqual(hintValues(), [
      { tone: 'running', title: '运行中 3', text: '3' },
      { tone: 'pending', title: '待确认 1', text: '1' },
      { tone: 'unread', title: '未读 3', text: '3' },
    ], 'the folded toolbar counts unique workspace-scope sessions, including pinned ones exactly once')
    const hintGroup = document.querySelector('[data-dsh-sc-scope-hints]')
    assert.ok(hintGroup.getAttribute('aria-label').includes('运行中 3'))
    assert.ok(hintGroup.getAttribute('aria-label').includes('待确认 1'))
    assert.ok(hintGroup.getAttribute('aria-label').includes('未读 3'))

    const statuses = new Map(c.getStatuses())
    statuses.set('wt', { running: false, completionUnread: false, pendingInteraction: undefined })
    statuses.set('ww', { running: false, completionUnread: false, pendingInteraction: undefined })
    c.setStatuses(statuses)
    const list = c.getList()
    c.setList({ ...list, byId: Object.fromEntries(Object.entries(list.byId).map(([id, summary]) => [id, { ...summary }])) })
    await act(async () => { c.stores.toast.set({ message: '', tone: 'info', seq: 1 }); root.render(c.element) })
    await flush(10)
    assert.deepEqual(hintValues(), [
      { tone: 'running', title: '运行中 2', text: '2' },
      { tone: 'unread', title: '未读 3', text: '3' },
    ], 'collapsed counts keep updating live and zero-valued states disappear')

    await act(async () => { click(arrow) })
    await flush(10)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.workspacesCollapsed, false)
    assert.equal(view.viewMode, 'grouped')
    assert.equal(view.filter, 'unread', 'the prior status filter is restored')
    assert.equal(view.collapsed['workspace:w2'], true, 'per-workspace fold state survives the whole-range fold')
    assert.equal(view.collapsed['time-group:yesterday'], true, 'top-level time-group fold state survives the whole-range fold')
    assert.equal(document.querySelector('[data-dsh-sc-scope-hints]'), null)
    assert.ok(document.querySelector('.dsh-sc-topbar-view-toggle'))
    assert.equal(document.querySelector('.dsh-sc-filter-tab--unread').getAttribute('aria-pressed'), 'true')
    const yesterday = Array.from(document.querySelectorAll('.dsh-sc-time-group')).find(node => node.getAttribute('data-dsh-sc-time-group') === 'yesterday')
    assert.ok(yesterday)
    assert.equal(yesterday.getAttribute('data-dsh-sc-time-group-collapsed'), 'true')
    assert.equal(yesterday.querySelector('.dsh-sc-group-section'), null, 'a folded time bucket does not mount its workspace folders')
    await act(async () => { click(yesterday.querySelector('.dsh-sc-time-head.has-toggle')) })
    await flush(5)
    assert.equal(yesterday.getAttribute('data-dsh-sc-time-group-collapsed'), 'false')
    const w2Head = Array.from(document.querySelectorAll('.dsh-sc-group-head')).find(node => node.textContent.includes('Two'))
    assert.ok(w2Head)
    assert.equal(w2Head.querySelector('.dsh-sc-group-toggle').getAttribute('aria-expanded'), 'false')
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
    assert.ok(document.querySelector('[data-dsh-sc-dock]'))
  } finally {
    await unmount(root)
  }
})

test('single-workspace whole collapse summarizes only that workspace and restores its view chrome', async () => {
  setupDom({ header: false })
  const fixture = timeGroupFixture()
  fixture.statuses.set('gt', { running: true, completionUnread: false, pendingInteraction: undefined })
  const c = timeGroupHarness({ fixture, view: { viewMode: 'grouped', workspaceId: 'w2', filter: 'all' } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  const hintValues = () => Array.from(document.querySelectorAll('[data-dsh-sc-scope-hints] .dsh-sc-scope-hint')).map(node => [
    ['running', 'pending', 'unread'].find(tone => node.classList.contains(`dsh-sc-scope-hint--${tone}`)),
    node.getAttribute('title'),
    node.querySelector('.dsh-sc-scope-hint-count').textContent.trim(),
  ])
  try {
    const arrow = document.querySelector('.dsh-sc-workspace-collapse-toggle')
    await act(async () => { click(arrow) })
    await flush(5)
    assert.equal(c.stores.view.getSnapshot().collapsed['single-workspace:w2'], true)
    assert.equal(c.stores.view.getSnapshot().workspacesCollapsed, false, 'single-workspace collapse remains independent from the all-workspaces fold')
    assert.equal(document.querySelector('.dsh-sc-filters'), null)
    assert.equal(document.querySelector('[data-dsh-sc-single-workspace]'), null)
    assert.equal(document.querySelector('.dsh-sc-workspace-name').textContent, 'Two')
    assert.ok(document.querySelector('.dsh-sc-topbar'))
    assert.deepEqual(hintValues(), [
      ['running', '运行中 1', '1'],
      ['unread', '未读 1', '1'],
    ], 'the collapsed title counts only workspace Two, including its global pin once, and hides zero pending')
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
    assert.ok(document.querySelector('[data-dsh-sc-dock]'))
    assert.ok(document.querySelector('[data-dsh-sc-region-header="functions"]'))
    assert.ok(document.querySelector('[data-dsh-sc-region-header="plugins"]'))

    const statuses = new Map(c.getStatuses())
    statuses.set('gy', { running: false, completionUnread: false, pendingInteraction: undefined })
    statuses.set('g2', { running: true, completionUnread: false, pendingInteraction: undefined })
    c.setStatuses(statuses)
    c.stores.unread.set({ ids: [] })
    const list = c.getList()
    c.setList({ ...list, byId: Object.fromEntries(Object.entries(list.byId).map(([id, summary]) => [id, { ...summary }])) })
    await act(async () => { c.stores.toast.set({ message: '', tone: 'info', seq: 1 }); root.render(c.element) })
    await flush(10)
    assert.deepEqual(hintValues(), [['running', '运行中 2', '2']], 'the single-workspace summary updates live as states change')

    await act(async () => { click(arrow) })
    await flush(10)
    assert.equal(c.stores.view.getSnapshot().collapsed['single-workspace:w2'], undefined)
    assert.equal(c.stores.view.getSnapshot().filter, 'all')
    assert.equal(document.querySelector('[data-dsh-sc-scope-hints]'), null)
    assert.ok(document.querySelector('.dsh-sc-filters'))
    assert.ok(document.querySelector('[data-dsh-sc-single-workspace]'))
    assert.ok(document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="yesterday"]'))
    assert.ok(document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="earlier"]'))
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
    assert.ok(document.querySelector('[data-dsh-sc-dock]'))
  } finally {
    await unmount(root)
  }
})

test('sessionSearch off hides the search toggle and clears search, while native layout stays intact', async () => {
  setupDom({ header: false })
  const c = timeGroupHarness({ config: { sessionSearch: false } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(document.querySelector('.dsh-sc-search-toggle'), null)
    assert.equal(document.querySelector('.dsh-sc-search-row'), null)
    assert.ok(document.querySelector('.dsh-sc-search-glyph') === null || !document.querySelector('.dsh-sc-topbar-actions .dsh-sc-search-glyph'))
    assert.ok(document.querySelector('.dsh-sc-sidebar'))
    assert.ok(document.querySelector('.dsh-sc-locate-btn'))
    assert.ok(document.querySelector('button[aria-label^="更多操作"]'))
    assert.equal(document.querySelector('[data-dsh-sc-settings-master]'), null)
  } finally {
    await unmount(root)
  }
})

test('rememberScroll off stops restoring per-scope positions while stableOrder controls timestamp reorder stability', async () => {
  setupDom({ header: false })
  const fixture = singleWorkspaceFixture()
  const c = createHarness({
    ...fixture,
    config: { rememberScroll: false, animations: false },
    view: { viewMode: 'grouped', workspaceId: 'w1', pinScopes: { b: 'workspace', c: 'global' }, pinnedOrder: ['b', 'c'] },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  const sidebar = () => document.querySelector('.dsh-sc-sidebar')
  const scrollTo = value => {
    sidebar().scrollTop = value
    sidebar().dispatchEvent(new dom.window.Event('scroll'))
  }
  const openWorkspace = async id => {
    await act(async () => { click(document.querySelector('.dsh-sc-workspace-btn')) })
    await act(async () => { click(document.querySelector(`[data-menu-item="${id}"]`)) })
  }
  try {
    await act(async () => { scrollTo(80) })
    await openWorkspace('ws:w2')
    assert.equal(sidebar().scrollTop, 0)
    await act(async () => { scrollTo(20) })
    await openWorkspace('ws:w1')
    assert.equal(sidebar().scrollTop, 0, 'rememberScroll off does not restore the previous w1 position')
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  const stable = createHarness({ config: { stableOrder: true, animations: false }, viewMode: 'flat', workspaceId: null })
  const host2 = document.getElementById('native-parent').nextElementSibling
  const root2 = await mountAtFixedNow(stable.element, host2)
  const ids = () => Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id'))
  try {
    assert.deepEqual(ids(), ['a', 'b', 'c', 'd'])
    const list = stable.getList()
    stable.setList({
      ...list,
      byId: {
        ...list.byId,
        d: { ...list.byId.d, updatedAt: NOW + 10_000 },
        b: { ...list.byId.b, updatedAt: NOW - 500_000 },
      },
    })
    await act(async () => { stable.stores.toast.set({ message: '', tone: 'info', seq: 1 }) })
    await flush(10)
    assert.deepEqual(ids(), ['a', 'b', 'c', 'd'], 'stable order prevents existing rows from jumping when timestamps change')
  } finally {
    await unmount(root2)
  }

  setupDom({ header: false })
  const natural = createHarness({ config: { stableOrder: false, animations: false }, viewMode: 'flat', workspaceId: null })
  const host3 = document.getElementById('native-parent').nextElementSibling
  const root3 = await mountAtFixedNow(natural.element, host3)
  try {
    const list = natural.getList()
    natural.setList({
      ...list,
      byId: {
        ...list.byId,
        d: { ...list.byId.d, updatedAt: NOW + 10_000 },
        b: { ...list.byId.b, updatedAt: NOW - 500_000 },
      },
    })
    await act(async () => { natural.stores.toast.set({ message: '', tone: 'info', seq: 1 }) })
    await flush(10)
    assert.deepEqual(
      Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id')),
      ['d', 'a', 'c', 'b'],
      'stableOrder off keeps live timestamp sorting',
    )
  } finally {
    await unmount(root3)
  }
})

test('settings tabs update grouping/time-display controls live, hide children with parents, and restore after reset', async () => {
  setupDom({ header: false })
  const form = statefulForm()
  const view = core.createStore(null, { sidebarMode: 'enhanced' })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(React.createElement(core.SettingsPage, { form, locale: null, stores: { view } }))
  })
  const changeSelect = async (key, value) => {
    const select = document.querySelector(`[data-dsh-sc-setting="${key}"] select`)
    assert.ok(select, `select for ${key}`)
    await act(async () => { selectValue(select, value); await Promise.resolve() })
    await flush(0)
  }
  const toggleSwitch = async key => {
    const row = document.querySelector(`[data-dsh-sc-setting="${key}"]`)
    assert.ok(row, `switch row for ${key}`)
    await act(async () => { click(row.querySelector('[role="switch"]')); await Promise.resolve() })
    await flush(0)
  }
  const openCategory = async label => {
    const tabs = document.querySelector('[data-segmented="设置分类"]')
    const tab = Array.from(tabs.querySelectorAll('button')).find(button => button.textContent === label)
    assert.ok(tab, `category ${label}`)
    await act(async () => { click(tab) })
    await flush(0)
  }
  try {
    assert.equal(document.querySelector('[data-dsh-sc-settings-category]').getAttribute('data-dsh-sc-settings-category'), 'general')
    assert.equal(document.querySelector('[data-dsh-sc-setting="defaultViewMode"] select').value, 'grouped')
    assert.equal(document.querySelector('[data-dsh-sc-setting="defaultFilter"] select').value, 'all')
    await changeSelect('defaultViewMode', 'flat')
    await changeSelect('defaultFilter', 'pending')
    assert.equal(form.getSnapshot().user.defaultViewMode, 'flat')
    assert.equal(form.getSnapshot().user.defaultFilter, 'pending')
    await changeSelect('defaultViewMode', 'grouped')
    await changeSelect('defaultFilter', 'all')
    assert.equal(document.querySelector('[data-dsh-sc-setting="displayDensity"] select').value, 'compact')
    await changeSelect('displayDensity', 'standard')
    assert.equal(form.getSnapshot().user.displayDensity, 'standard')
    await changeSelect('displayDensity', 'relaxed')
    assert.equal(form.getSnapshot().user.displayDensity, 'relaxed')
    await changeSelect('displayDensity', 'compact')
    assert.equal(form.getSnapshot().user.displayDensity, 'compact')
    await openCategory('会话与工作区')
    assert.equal(document.querySelector('[data-dsh-sc-setting="timeGroupsMode"] select').value, 'all')
    assert.equal(document.querySelector('[data-dsh-sc-setting="sessionTimeDisplay"] select').value, 'smart')
    assert.equal(document.querySelector('[data-dsh-sc-setting="showSessionBranch"] [role="switch"]').getAttribute('aria-checked'), 'true')
    await toggleSwitch('showSessionBranch')
    assert.equal(form.getSnapshot().user.showSessionBranch, false)
    await toggleSwitch('showSessionBranch')
    assert.equal(form.getSnapshot().user.showSessionBranch, true)
    assert.equal(document.querySelector('[data-dsh-sc-setting="timeGroupsCollapsible"] [role="switch"]').getAttribute('aria-checked'), 'true')
    assert.equal(document.querySelector('[data-dsh-sc-setting="nestSubfolderWorkspaces"] [role="switch"]').getAttribute('aria-checked'), 'true')
    await toggleSwitch('nestSubfolderWorkspaces')
    assert.equal(form.getSnapshot().user.nestSubfolderWorkspaces, false)
    assert.equal(document.querySelector('[data-dsh-sc-setting="nestSubfolderWorkspaces"] [role="switch"]').getAttribute('aria-checked'), 'false')
    await toggleSwitch('nestSubfolderWorkspaces')
    assert.equal(form.getSnapshot().user.nestSubfolderWorkspaces, true)

    await toggleSwitch('timeGroupsCollapsible')
    assert.equal(form.getSnapshot().user.timeGroupsCollapsible, false)
    await changeSelect('timeGroupsMode', 'off')
    assert.equal(form.getSnapshot().user.timeGroupsMode, 'off')
    assert.equal(document.querySelector('[data-dsh-sc-setting="timeGroupsCollapsible"]'), null)
    await changeSelect('timeGroupsMode', 'all')
    assert.equal(form.getSnapshot().user.timeGroupsMode, 'all')
    const collapsibleAgain = document.querySelector('[data-dsh-sc-setting="timeGroupsCollapsible"]')
    assert.ok(collapsibleAgain, 'child returns when grouping is re-enabled')
    assert.equal(collapsibleAgain.querySelector('[role="switch"]').getAttribute('aria-checked'), 'false', 'hidden child preference is preserved')
    await changeSelect('sessionTimeDisplay', 'hover')
    assert.equal(form.getSnapshot().user.sessionTimeDisplay, 'hover')
    assert.equal(form.getSnapshot().user.timeGroupsMode, 'all', 'time display changes independently of grouping')

    assert.equal(document.querySelector('[data-dsh-sc-settings-category]').getAttribute('data-dsh-sc-settings-category'), 'session')
    assert.equal(document.querySelector('[data-dsh-sc-setting="workspaceIcons"] [role="switch"]').getAttribute('aria-checked'), 'true')
    assert.equal(document.querySelector('[data-dsh-sc-setting="pinKeepGlobalDuplicates"] [role="switch"]').getAttribute('aria-checked'), 'true', 'hide-duplicate-pinned-objects is on by default')
    assert.equal(document.querySelector('[data-dsh-sc-setting="pinHideDuplicates"]'), null, 'only the retention-oriented switch is shown')
    await toggleSwitch('pinKeepGlobalDuplicates')
    assert.equal(form.getSnapshot().user.pinKeepGlobalDuplicates, true)
    assert.equal(document.querySelector('[data-dsh-sc-setting="pinKeepGlobalDuplicates"] [role="switch"]').getAttribute('aria-checked'), 'false')
    await toggleSwitch('pinKeepGlobalDuplicates')
    assert.equal(form.getSnapshot().user.pinKeepGlobalDuplicates, false)
    await changeSelect('pinMode', 'workspace')
    await toggleSwitch('pinSessions')
    assert.equal(document.querySelector('[data-dsh-sc-setting="pinMode"]'), null)
    assert.equal(document.querySelector('[data-dsh-sc-setting="pinDragSort"]'), null)
    await toggleSwitch('pinSessions')
    assert.equal(document.querySelector('[data-dsh-sc-setting="pinMode"] select').value, 'workspace', 'pin preference restored after parent toggle')

    await openCategory('高级设置')
    await toggleSwitch('locateCurrentSession')
    assert.equal(document.querySelector('[data-dsh-sc-setting="locateSwitchWorkspace"]'), null)
    await toggleSwitch('locateCurrentSession')
    assert.ok(document.querySelector('[data-dsh-sc-setting="locateSwitchWorkspace"]'))
    await toggleSwitch('stopSession')
    assert.equal(document.querySelector('[data-dsh-sc-setting="confirmStop"]'), null)
    assert.equal(document.querySelector('[data-dsh-sc-setting="hideUnavailableStop"]'), null)
    await toggleSwitch('stopSession')
    assert.ok(document.querySelector('[data-dsh-sc-setting="confirmStop"]'))
    assert.ok(document.querySelector('[data-dsh-sc-setting="hideUnavailableStop"]'))
    assert.ok(document.querySelector('[data-dsh-sc-setting="sessionSearch"]'))

    assert.ok(document.querySelector('[data-dsh-sc-setting="stableOrder"]'))
    assert.equal(document.querySelector('[data-dsh-sc-settings-category]').getAttribute('data-dsh-sc-settings-category'), 'advanced')
    assert.ok(document.querySelector('[data-dsh-sc-setting="stableOrder"]').closest('[data-dsh-sc-settings-fold="performance"]'))
    assert.ok(document.querySelector('[data-dsh-sc-setting="stopSession"]').closest('[data-dsh-sc-settings-fold="compatibility"]'))
    assert.equal(document.querySelector('[data-dsh-sc-settings-fold="performance"]').hasAttribute('open'), false, 'advanced performance options start folded')
    await openCategory('活动会话')
    await toggleSwitch('dockEnabled')
    assert.equal(document.querySelector('[data-dsh-sc-setting="dockCounts"]'), null)
    assert.equal(document.querySelector('[data-dsh-sc-setting="dockPersistCollapsed"]'), null)
    await toggleSwitch('dockEnabled')
    assert.ok(document.querySelector('[data-dsh-sc-setting="dockCounts"]'))
    assert.ok(document.querySelector('[data-dsh-sc-setting="dockDisplayMode"]'))
    await changeSelect('dockDisplayMode', 'hidden')
    assert.equal(form.getSnapshot().user.dockDisplayMode, 'hidden')
    await changeSelect('dockDisplayMode', 'always')
    assert.equal(form.getSnapshot().user.dockDisplayMode, 'always')
    assert.equal(document.querySelector('[data-dsh-sc-setting="dockHideWhenEmpty"]'), null, 'legacy empty-state switch is hidden')
    assert.ok(document.querySelector('[data-dsh-sc-setting="dockNarrowBadge"]'))
    await openCategory('高级设置')
    const reset = document.querySelector('[data-dsh-sc-setting="reset"] button')
    assert.ok(reset)
    await act(async () => { click(reset); await Promise.resolve() })
    await flush(0)
    assert.equal(Object.keys(form.getSnapshot().user).length, 0, 'reset clears every override including hidden legacy fields')
    assert.ok(document.querySelector('[data-dsh-sc-setting="reset"]'))
    assert.ok(document.querySelector('[role="status"]').textContent.includes('已恢复默认设置'))
    assert.equal(view.getSnapshot().sidebarMode, 'enhanced', 'reset does not switch sidebar mode')
    await openCategory('会话与工作区')
    assert.equal(document.querySelector('[data-dsh-sc-setting="timeGroupsMode"] select').value, 'all')
    assert.equal(document.querySelector('[data-dsh-sc-setting="sessionTimeDisplay"] select').value, 'smart')
    assert.equal(document.querySelector('[data-dsh-sc-setting="timeGroupsCollapsible"] [role="switch"]').getAttribute('aria-checked'), 'true')
  } finally {
    await unmount(root)
    container.remove()
  }
})

test('SessionControlRuntime applies grouping, session-time, and search changes from the shared form immediately', async () => {
  setupDom({ header: false })
  const form = statefulForm({ timeGroupsMode: 'off' })
  const c = createHarness({ ...timeGroupFixture(), form, liveConfig: true })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    await act(async () => {
      c.stores.view.set({ ...c.stores.view.getSnapshot(), viewMode: 'flat', workspaceId: null })
    })
    assert.equal(document.querySelector('.dsh-sc-time-group'), null, 'grouping off shows no time groups')
    await act(async () => { form.set('timeGroupsMode', 'all'); await Promise.resolve() })
    await flush(10)
    assert.ok(document.querySelector('[data-dsh-sc-time-groups] .dsh-sc-time-group'), 'switching to All views takes effect without remount')
    const wt = document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]')
    assert.equal(wt.hasAttribute('data-dsh-sc-time-hidden'), true, 'default smart hides repeated time inside the new groups')
    await act(async () => { form.set('sessionTimeDisplay', 'always'); await Promise.resolve() })
    await flush(10)
    assert.ok(document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"] .dsh-sc-row-meta').textContent.includes('3 小时前'))
    await act(async () => { form.set('sessionTimeDisplay', 'hover'); await Promise.resolve() })
    await flush(10)
    const hoverRow = document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]')
    assert.equal(hoverRow.hasAttribute('data-dsh-sc-time-hidden'), true)
    assert.equal(hoverRow.getAttribute('title'), '更新时间：2026-06-17 09:00:00')
    await act(async () => { form.set('sessionTimeDisplay', 'never'); await Promise.resolve() })
    await flush(10)
    assert.equal(document.querySelector('.dsh-sc-time-group .dsh-sc-row[data-session-id="wt"]').getAttribute('title'), null)
    assert.ok(document.querySelector('.dsh-sc-search-toggle'))
    await act(async () => { form.set('sessionSearch', false); await Promise.resolve() })
    await flush(10)
    assert.equal(document.querySelector('.dsh-sc-search-toggle'), null)
    assert.equal(document.querySelector('.dsh-sc-search-row'), null)
    await act(async () => { form.set('sessionSearch', true); await Promise.resolve() })
    await flush(10)
    assert.ok(document.querySelector('.dsh-sc-search-toggle'))
    assert.ok(document.querySelector('.dsh-sc-sidebar').classList.contains('dsh-sc-compact'), 'compact density is the default sidebar presentation')
    assert.ok(document.querySelector('.dsh-sc-dock').classList.contains('dsh-sc-compact'))
    await act(async () => { form.set('displayDensity', 'standard'); await Promise.resolve() })
    await flush(10)
    assert.ok(document.querySelector('.dsh-sc-sidebar').classList.contains('dsh-sc-density-standard'))
    assert.equal(document.querySelector('.dsh-sc-sidebar').classList.contains('dsh-sc-compact'), false)
    assert.ok(document.querySelector('.dsh-sc-dock').classList.contains('dsh-sc-density-standard'), 'standard density reaches both sidebar and running dock')
    assert.ok(document.querySelector('[data-dsh-sc-region-header="functions"] .dsh-sc-density-standard'), 'native region header receives the same density tokens')
    await act(async () => { form.set('displayDensity', 'relaxed'); await Promise.resolve() })
    await flush(10)
    assert.ok(document.querySelector('.dsh-sc-sidebar').classList.contains('dsh-sc-density-relaxed'))
    assert.ok(document.querySelector('.dsh-sc-dock').classList.contains('dsh-sc-density-relaxed'))
    await act(async () => { form.set('displayDensity', 'compact'); await Promise.resolve() })
    await flush(10)
    assert.ok(document.querySelector('.dsh-sc-sidebar').classList.contains('dsh-sc-density-compact'))
    assert.ok(document.querySelector('.dsh-sc-sidebar').classList.contains('dsh-sc-compact'))
    await act(async () => { form.set('timeGroupsMode', 'off'); await Promise.resolve() })
    await flush(10)
    assert.equal(document.querySelector('.dsh-sc-time-group'), null)
  } finally {
    await unmount(root)
  }
})

test('legacy stored time switches display as migrated dropdown values and can be upgraded in place', async () => {
  setupDom({ header: false })
  const form = statefulForm({
    timeGroupsRecent: false,
    timeGroupsSingle: true,
    showUpdatedAt: false,
    timeGroupsHideRowTime: true,
  })
  const view = core.createStore(null, { sidebarMode: 'enhanced' })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(React.createElement(core.SettingsPage, { form, locale: null, stores: { view }, initialCategory: 'session' }))
  })
  try {
    const modeSelect = document.querySelector('[data-dsh-sc-setting="timeGroupsMode"] select')
    assert.equal(modeSelect.value, 'single', 'old single-only setting remains effective')
    assert.ok(Array.from(modeSelect.options).some(option => option.value === 'single' && option.textContent === '仅单独工作区（旧版）'))
    assert.equal(Array.from(modeSelect.options).filter(option => option.value !== 'single').length, 4)
    assert.equal(document.querySelector('[data-dsh-sc-setting="sessionTimeDisplay"] select').value, 'never', 'old hide-time switch migrates to never')
    assert.ok(document.querySelector('[data-dsh-sc-setting="timeGroupsCollapsible"]'))
    await act(async () => { selectValue(modeSelect, 'all'); await Promise.resolve() })
    await flush(0)
    assert.equal(form.getSnapshot().user.timeGroupsMode, 'all', 'new explicit override supersedes legacy booleans')
    assert.equal(form.getSnapshot().user.timeGroupsRecent, false, 'legacy fields are not destructively rewritten')
    assert.equal(document.querySelector('[data-dsh-sc-setting="timeGroupsMode"] select').value, 'all')
    assert.equal(Array.from(document.querySelector('[data-dsh-sc-setting="timeGroupsMode"] select').options).some(option => option.value === 'single'), false)
  } finally {
    await unmount(root)
    container.remove()
  }
})

test('time-dimension chips toggle independently, keep at least one active, hide with grouping, and reset', async () => {
  setupDom({ header: false })
  const form = statefulForm()
  const view = core.createStore(null, { sidebarMode: 'enhanced' })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(React.createElement(core.SettingsPage, { form, locale: null, stores: { view }, initialCategory: 'session' }))
  })
  const chips = () => Array.from(document.querySelectorAll('[data-dsh-sc-setting="timeGroupDimensions"] .dsh-sc-dimension-chip'))
  const chip = label => chips().find(button => button.textContent === label)
  const clickChip = async label => {
    const target = chip(label)
    assert.ok(target, `chip ${label}`)
    await act(async () => { click(target); await Promise.resolve() })
    await flush(0)
  }
  const changeSelect = async (key, value) => {
    await act(async () => { selectValue(document.querySelector(`[data-dsh-sc-setting="${key}"] select`), value); await Promise.resolve() })
    await flush(0)
  }
  try {
    assert.deepEqual(chips().map(button => button.textContent), ['今天', '昨天', '本周', '本月', '更早'])
    assert.deepEqual(chips().map(button => button.getAttribute('aria-pressed')), ['true', 'false', 'true', 'false', 'true'], 'defaults to Today / This week / Earlier only')
    await clickChip('昨天')
    await clickChip('本周')
    await clickChip('本月')
    await clickChip('更早')
    assert.equal(form.getSnapshot().user.timeGroupYesterday, true)
    assert.equal(form.getSnapshot().user.timeGroupWeek, false)
    assert.equal(form.getSnapshot().user.timeGroupMonth, true)
    assert.equal(form.getSnapshot().user.timeGroupEarlier, false)
    assert.deepEqual(chips().map(button => button.getAttribute('aria-pressed')), ['true', 'true', 'false', 'true', 'false'])
    await clickChip('昨天')
    await clickChip('本月')
    assert.deepEqual(chips().map(button => button.getAttribute('aria-pressed')), ['true', 'false', 'false', 'false', 'false'])
    assert.equal(chip('今天').getAttribute('aria-disabled'), 'true')
    assert.ok(chip('今天').getAttribute('title').includes('至少保留一个'))
    await clickChip('今天')
    assert.equal(chip('今天').getAttribute('aria-pressed'), 'true', 'the last active dimension cannot be turned off')
    await clickChip('昨天')
    assert.equal(chip('昨天').getAttribute('aria-pressed'), 'true')
    assert.equal(chip('今天').getAttribute('aria-disabled'), null)

    await changeSelect('timeGroupsMode', 'off')
    assert.equal(document.querySelector('[data-dsh-sc-setting="timeGroupDimensions"]'), null)
    assert.equal(document.querySelector('[data-dsh-sc-setting="timeGroupsCollapsible"]'), null)
    await changeSelect('timeGroupsMode', 'recent')
    assert.deepEqual(chips().map(button => button.getAttribute('aria-pressed')), ['true', 'true', 'false', 'false', 'false'], 'dimension states survive hiding with the parent')
    assert.equal(document.querySelector('[data-dsh-sc-setting="timeGroupsCollapsible"] [role="switch"]').getAttribute('aria-checked'), 'true')

    const tabs = document.querySelector('[data-segmented="设置分类"]')
    const advancedTab = Array.from(tabs.querySelectorAll('button')).find(button => button.textContent === '高级设置')
    await act(async () => { click(advancedTab) })
    await flush(0)
    await act(async () => { click(document.querySelector('[data-dsh-sc-setting="reset"] button')); await Promise.resolve() })
    await flush(0)
    await act(async () => { click(Array.from(tabs.querySelectorAll('button')).find(button => button.textContent === '会话与工作区')) })
    await flush(0)
    assert.deepEqual(chips().map(button => button.getAttribute('aria-pressed')), ['true', 'false', 'true', 'false', 'true'], 'restore defaults returns to the three-bucket default')
  } finally {
    await unmount(root)
    container.remove()
  }
})

test('enabled time dimensions filter ordinary rows in each grouped view while pins stay independent', async () => {
  setupDom({ header: false })
  const onlyToday = {
    timeGroupToday: true,
    timeGroupYesterday: false,
    timeGroupWeek: false,
    timeGroupMonth: false,
    timeGroupEarlier: false,
  }
  let c = timeGroupHarness({ config: onlyToday })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mountAtFixedNow(c.element, host)
  try {
    assert.deepEqual(timeGroupIds(), [['today', ['wt']]])
    assert.ok(document.querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows .dsh-sc-row[data-session-id="wp"]'), 'workspace pin remains at the top of its selected folder')
    assert.equal(document.querySelector('.dsh-sc-time-group [data-session-id="wp"]'), null)
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'), 'global pinned area is independent')
    assert.equal(document.querySelector('.dsh-sc-time-group [data-session-id="gt"]'), null)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ config: onlyToday, view: { viewMode: 'flat', workspaceId: null } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.deepEqual(timeGroupIds(), [['today', ['wt']]])
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="wp"]'), null, 'Recent keeps no separate workspace-pin top group, so disabled time dimensions hide its ordinary row')
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ config: onlyToday, view: { viewMode: 'grouped', workspaceId: null } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    const headings = Array.from(document.querySelectorAll('.dsh-sc-group-head'))
    assert.equal(headings.length, 1, 'a top-level folder whose group time bucket is disabled is omitted')
    assert.ok(headings[0].textContent.includes('One'))
    const w1 = headings[0].closest('.dsh-sc-section')
    const topLevelTimeSections = Array.from(document.querySelectorAll('[data-dsh-sc-folder-time-group]'))
    assert.deepEqual(topLevelTimeSections.map(section => section.getAttribute('data-dsh-sc-time-group')), ['today'])
    assert.ok(topLevelTimeSections[0].contains(w1))
    assert.deepEqual(Array.from(w1.querySelectorAll('.dsh-sc-row[data-session-id]')).map(row => row.getAttribute('data-session-id')), ['wp', 'wt', 'wy', 'ww', 'wm', 'we'], 'an included folder keeps every child session together even when other buckets are disabled')
    assert.equal(w1.querySelector('.dsh-sc-time-group'), null)
    assert.ok(w1.querySelector('.dsh-sc-pinned-item .dsh-sc-row[data-session-id="wp"]'), 'workspace pin stays at the top of the included folder')
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  c = timeGroupHarness({ config: { ...onlyToday, timeGroupsMode: 'recent' } })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(document.querySelector('.dsh-sc-time-group'), null)
    assert.deepEqual(
      Array.from(document.querySelectorAll('.dsh-sc-single-workspace-rows .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id')),
      ['wt', 'wy', 'ww', 'wm', 'we'],
      'disabled dimensions only filter views where time grouping is active',
    )
  } finally {
    await unmount(root)
  }
})

test('Locate reports a disabled time dimension while global pins remain locatable', async () => {
  setupDom({ header: false })
  let fixture = withCurrentSession(timeGroupFixture(), 'ww')
  let c = timeGroupHarness({ fixture, config: { animations: false, timeGroupWeek: false } })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="ww"]'), null)
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    const toast = document.querySelector('[data-toast]')
    assert.ok(toast && toast.textContent.includes('当前会话所在的时间维度已关闭'))
    assert.equal(document.querySelector('.dsh-sc-row.is-located'), null)
    assert.equal(c.stores.view.getSnapshot().collapsed['time-group:week'], undefined)
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  fixture = withCurrentSession(timeGroupFixture(), 'gt')
  c = timeGroupHarness({
    fixture,
    config: {
      animations: false, timeGroupToday: false, timeGroupYesterday: false, timeGroupWeek: false,
      timeGroupMonth: false, timeGroupEarlier: false,
    },
  })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mountAtFixedNow(c.element, host)
  try {
    assert.ok(document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]'))
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    const target = document.querySelector('.dsh-sc-pinned-section .dsh-sc-row[data-session-id="gt"]')
    assert.ok(target.classList.contains('is-located'), 'global pins are unaffected by disabled time dimensions')
  } finally {
    await unmount(root)
  }
})

test('Locate reports a disabled time dimension when its session bucket is hidden inside All workspaces', async () => {
  setupDom({ header: false })
  const fixture = withCurrentSession(timeGroupFixture(), 'gy')
  const c = timeGroupHarness({
    fixture,
    config: {
      animations: false,
      timeGroupToday: true,
      timeGroupYesterday: false,
      timeGroupWeek: false,
      timeGroupMonth: false,
      timeGroupEarlier: false,
    },
    view: { viewMode: 'grouped', workspaceId: null },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    assert.ok(document.querySelector('.dsh-sc-group-head').textContent.includes('One'))
    assert.equal(document.querySelectorAll('.dsh-sc-group-head').length, 1)
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="gy"]'), null, 'ordinary rows in the disabled session bucket are hidden')
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(30)
    const toast = document.querySelector('[data-toast]')
    assert.ok(toast && toast.textContent.includes('当前会话所在的时间维度已关闭'))
    assert.equal(document.querySelector('.dsh-sc-row.is-located'), null)
    assert.equal(c.stores.view.getSnapshot().workspaceId, null)
  } finally {
    await unmount(root)
  }
})

test('archived visibility modes expose archived rows inline with guarded open and restore controls', async () => {
  setupDom({ header: false })
  const workspaces = {
    items: [
      { workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a', 'b'] },
      { workspaceId: 'w2', title: 'Two', path: '/two', sessionIds: ['c', 'd'] },
    ],
    archivedSessionIds: ['b'],
    pinnedSessionIds: [],
  }
  const c = createHarness({ workspaces, config: { animations: false, stableOrder: false } })
  const root = await mount(c.element, document.getElementById('native-parent').nextElementSibling)
  const ids = () => Array.from(document.querySelectorAll('.dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id'))
  try {
    assert.deepEqual(ids(), ['a', 'c', 'd'])
    await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
    assert.ok(document.querySelector('[data-menu-item="archived-filter:show"]'), 'More exposes all archived filter modes')
    await act(async () => { click(document.querySelector('[data-menu-item="archived-filter:show"]')) })
    assert.equal(c.stores.view.getSnapshot().archivedFilter, 'show')
    assert.deepEqual(ids(), ['a', 'b', 'c', 'd'])
    const archived = document.querySelector('.dsh-sc-row[data-session-id="b"]')
    assert.ok(archived.classList.contains('is-archived'))
    assert.ok(archived.querySelector('.dsh-sc-row-unarchive'))
    await act(async () => { click(archived.querySelector('.dsh-sc-row-open')) })
    await flush(2)
    assert.deepEqual(c.calls.open, [], 'archived rows do not open')
    assert.ok(document.querySelector('[data-toast]').textContent.includes('不能直接打开'))
    await act(async () => { click(archived.querySelector('.dsh-sc-row-unarchive')) })
    await flush(2)
    assert.deepEqual(c.calls.unarchive, ['b'])
    await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
    await act(async () => { click(document.querySelector('[data-menu-item="archived-filter:only"]')) })
    assert.deepEqual(ids(), ['b'])
    assert.equal(document.querySelectorAll('.dsh-sc-group-head').length, 1)
  } finally {
    await unmount(root)
  }
})

test('local search includes remote chat-content hits, snippets, pending and refine hints', async () => {
  setupDom({ header: false })
  const c = createHarness({ config: { animations: false } })
  let resolveSearch
  let observedSignal
  const queries = []
  c.services.sessions.search = (query, signal) => {
    queries.push(query)
    observedSignal = signal
    return new Promise(resolve => { resolveSearch = resolve })
  }
  const root = await mount(c.element, document.getElementById('native-parent').nextElementSibling)
  const ids = () => Array.from(document.querySelectorAll('.dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id'))
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await act(async () => { input(document.querySelector('.dsh-sc-search-input'), 'needle in conversation') })
    assert.ok(document.querySelector('.dsh-sc-search-status').textContent.includes('正在搜索会话内容'))
    await flush(220)
    assert.deepEqual(queries, ['needle in conversation'])
    assert.ok(document.querySelector('.dsh-sc-search-status').textContent.includes('正在搜索会话内容'))
    await act(async () => {
      resolveSearch({ ok: true, value: { items: [{ sessionId: 'd', snippet: '…the needle appears in chat…' }], hasMore: true } })
    })
    await flush(10)
    assert.deepEqual(ids(), ['d'], 'remote-only content match appears even without a local title hit')
    assert.ok(document.querySelector('.dsh-sc-row[data-session-id="d"] .dsh-sc-row-snippet').textContent.includes('needle appears'))
    assert.ok(document.querySelector('.dsh-sc-search-status').textContent.includes('还有更多匹配'))
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    assert.equal(observedSignal.aborted, true, 'closing search aborts the in-flight native search')
    assert.equal(document.querySelector('.dsh-sc-search-status'), null)
  } finally {
    await unmount(root)
  }
})

test('workspace switcher searches titles and paths and disambiguates duplicate titles', async () => {
  setupDom({ header: false })
  const workspaces = {
    items: [
      { workspaceId: 'w1', title: 'Repo', path: '/work/alpha/repo', sessionIds: ['a', 'b'] },
      { workspaceId: 'w2', title: 'Repo', path: '/work/beta/repo', sessionIds: ['c', 'd'] },
    ],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  }
  const c = createHarness({ workspaces, config: { animations: false } })
  const root = await mount(c.element, document.getElementById('native-parent').nextElementSibling)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-workspace-btn')) })
    assert.ok(document.querySelector('.test-menu-search'), 'multiple workspaces expose the controlled Menu search field')
    const one = document.querySelector('[data-menu-item="ws:w1"]')
    const two = document.querySelector('[data-menu-item="ws:w2"]')
    assert.ok(one.textContent.includes('Repo') && one.textContent.includes('alpha/repo'))
    assert.ok(two.textContent.includes('Repo') && two.textContent.includes('beta/repo'))
    await act(async () => { input(document.querySelector('.test-menu-search'), 'beta') })
    assert.equal(document.querySelector('[data-menu-item="ws:w1"]'), null)
    assert.ok(document.querySelector('[data-menu-item="ws:w2"]').textContent.includes('beta/repo'))
    await act(async () => { click(document.querySelector('[data-menu-item="ws:w2"]')) })
    assert.equal(c.stores.view.getSnapshot().workspaceId, 'w2')
    await act(async () => { click(document.querySelector('.dsh-sc-workspace-btn')) })
    assert.equal(document.querySelector('.test-menu-search').value, '', 'search clears after switching or closing')
  } finally {
    await unmount(root)
  }
})

test('double-clicking a session title edits inline and commits through the native session service', async () => {
  setupDom({ header: false })
  const c = createHarness({ config: { animations: false } })
  const renames = []
  c.services.sessions.using = async (id, options, operation) => {
    const result = await operation({
      binding: { session: { rename: async title => { renames.push({ id, title, source: options.source }); return { ok: true } } } },
    })
    return result ?? { ok: true }
  }
  const root = await mount(c.element, document.getElementById('native-parent').nextElementSibling)
  try {
    let title = document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-title')
    await act(async () => { title.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true, cancelable: true })) })
    await flush(2)
    let editor = document.querySelector('.dsh-sc-rename-input')
    assert.ok(editor)
    assert.equal(document.activeElement, editor)
    assert.deepEqual(c.calls.open, [], 'entering rename must not open the session')
    await act(async () => { input(editor, 'Alpha renamed') })
    await act(async () => { keydown(editor, 'Enter') })
    await flush(5)
    assert.deepEqual(renames, [{ id: 'a', title: 'Alpha renamed', source: 'workspaceOperation' }])
    assert.equal(document.querySelector('.dsh-sc-rename-input'), null)
    title = document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-title')
    await act(async () => { title.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true, cancelable: true })) })
    await flush(2)
    editor = document.querySelector('.dsh-sc-rename-input')
    await act(async () => { input(editor, 'Do not save') })
    await act(async () => { keydown(editor, 'Escape') })
    await flush(5)
    assert.equal(renames.length, 1, 'Escape cancels without calling the session service')
    assert.equal(document.querySelector('.dsh-sc-rename-input'), null)
  } finally {
    await unmount(root)
  }
})

test('manual sort enables drag-reordering for ordinary sessions and workspaces and persists the order', async () => {
  setupDom({ header: false })
  const c = createHarness({ config: { animations: false } })
  const root = await mount(c.element, document.getElementById('native-parent').nextElementSibling)
  const ids = () => Array.from(document.querySelectorAll('.dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id'))
  try {
    assert.deepEqual(ids(), ['a', 'b', 'c', 'd'])
    await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
    assert.ok(document.querySelector('[data-menu-item="sort:manual"]'))
    await act(async () => { click(document.querySelector('[data-menu-item="sort:manual"]')) })
    assert.equal(c.stores.view.getSnapshot().sortBy, 'manual')
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="d"]').getAttribute('draggable'), 'true')

    let source = document.querySelector('.dsh-sc-row[data-session-id="b"]')
    let target = document.querySelector('.dsh-sc-row[data-session-id="a"]')
    stubRect(target, 100)
    await act(async () => { dispatchDrag(source, 'dragstart') })
    assert.ok(source.classList.contains('is-manual-dragging'))
    await act(async () => { dispatchDrag(target, 'dragover', { clientY: 104 }) })
    assert.ok(target.classList.contains('is-drop-before'))
    await act(async () => { dispatchDrag(target, 'drop', { clientY: 104 }) })
    await flush(2)
    assert.deepEqual(c.stores.view.getSnapshot().manualSessionOrder, ['b', 'a', 'c', 'd'])
    assert.deepEqual(ids(), ['b', 'a', 'c', 'd'])

    source = document.querySelector('.dsh-sc-row[data-session-id="c"]')
    target = document.querySelector('.dsh-sc-row[data-session-id="d"]')
    stubRect(target, 100)
    await act(async () => { dispatchDrag(source, 'dragstart') })
    await act(async () => { dispatchDrag(target, 'dragover', { clientY: 130 }) })
    assert.ok(target.classList.contains('is-drop-after'))
    await act(async () => { dispatchDrag(target, 'drop', { clientY: 130 }) })
    await flush(2)
    assert.deepEqual(c.stores.view.getSnapshot().manualSessionOrder, ['b', 'a', 'd', 'c'])
    assert.deepEqual(ids(), ['b', 'a', 'd', 'c'])

    const group = title => Array.from(document.querySelectorAll('.dsh-sc-group-head')).find(node => node.textContent.includes(title))
    const two = group('Two')
    const one = group('One')
    assert.equal(two.getAttribute('draggable'), 'true')
    stubRect(one, 200)
    await act(async () => { dispatchDrag(two, 'dragstart') })
    await act(async () => { dispatchDrag(one, 'dragover', { clientY: 204 }) })
    assert.ok(one.classList.contains('is-drop-before'))
    await act(async () => { dispatchDrag(one, 'drop', { clientY: 204 }) })
    await flush(2)
    assert.deepEqual(c.stores.view.getSnapshot().manualWorkspaceOrder, ['w2', 'w1'])
    assert.deepEqual(Array.from(document.querySelectorAll('.dsh-sc-group-title')).map(node => node.textContent), ['Two', 'One'])
  } finally {
    await unmount(root)
  }
})

test('blank New session rows stay visible and openable without inline rename', async () => {
  setupDom({ header: false })
  const list = {
    phase: 'ready',
    ids: ['a', 'blank'],
    byId: {
      a: { id: 'a', displayTitle: 'Alpha', updatedAt: NOW - 60_000, blank: false, retainedBy: {} },
      blank: { id: 'blank', title: '', updatedAt: NOW - 30_000, blank: true, retainedBy: {} },
    },
    projectionsBySession: {},
  }
  const workspaces = {
    items: [{ workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a', 'blank'] }],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  }
  const c = createHarness({ list, workspaces, config: { animations: false } })
  const root = await mount(c.element, document.getElementById('native-parent').nextElementSibling)
  try {
    const blank = document.querySelector('.dsh-sc-row[data-session-id="blank"]')
    assert.ok(blank)
    const title = blank.querySelector('.dsh-sc-row-title')
    assert.equal(title.textContent, '新会话')
    await act(async () => { title.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true, cancelable: true })) })
    assert.equal(document.querySelector('.dsh-sc-rename-input'), null)
    await act(async () => { click(blank.querySelector('.dsh-sc-row-open')) })
    assert.deepEqual(c.calls.open, ['blank'])
  } finally {
    await unmount(root)
  }
})

test('default time grouping shows only Today / This week / Earlier and folds Yesterday and This month', async () => {
  setupDom({ header: false })
  const fixture = timeGroupFixture()
  const c = createHarness({ ...fixture, config: { animations: false } })
  const root = await mountAtFixedNow(c.element, document.getElementById('native-parent').nextElementSibling)
  try {
    assert.deepEqual(timeGroupIds(), [
      ['today', ['wt']],
      ['week', ['wy', 'ww']],
      ['earlier', ['wm', 'we']],
    ])
    assert.deepEqual(Array.from(document.querySelectorAll('.dsh-sc-time-title')).map(node => node.textContent), ['今天', '本周', '更早'])
    assert.equal(document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="yesterday"]'), null)
    assert.equal(document.querySelector('.dsh-sc-time-group[data-dsh-sc-time-group="month"]'), null)
    assert.ok(document.querySelector('.dsh-sc-row[data-session-id="wy"]'), 'Yesterday rows fold into This week instead of disappearing')
    assert.ok(document.querySelector('.dsh-sc-row[data-session-id="wm"]'), 'This month rows fold into Earlier instead of disappearing')
  } finally {
    await unmount(root)
  }
})

test('compact double-row toolbar hosts one dynamic view toggle before locate, search and more', async () => {
  setupDom({ header: false })
  const c = createHarness({ config: { animations: false } })
  const root = await mount(c.element, document.getElementById('native-parent').nextElementSibling)
  try {
    assert.equal(document.querySelector('.dsh-sc-view-switch-row'), null, 'the old full-row text switch is removed')
    const actions = document.querySelector('.dsh-sc-topbar .dsh-sc-topbar-actions')
    const children = Array.from(actions.children)
    const viewIndex = children.findIndex(node => node.classList.contains('dsh-sc-topbar-view-toggle'))
    assert.ok(viewIndex >= 0)
    assert.ok(viewIndex < children.indexOf(actions.querySelector('.dsh-sc-locate-btn')))
    assert.ok(viewIndex < children.indexOf(actions.querySelector('.dsh-sc-search-toggle')))
    assert.ok(viewIndex < children.indexOf(actions.querySelector('.test-menu')))
    assert.equal(document.querySelectorAll('.dsh-sc-topbar-view-toggle').length, 1, 'there is one merged view button, not a pair')
    let toggle = document.querySelector('.dsh-sc-topbar-view-toggle')
    const groupedHint = '当前：工作区 · 点击切换到最近会话'
    const recentHint = '当前：最近会话 · 点击切换到工作区'
    assert.equal(toggle.getAttribute('aria-label'), groupedHint)
    assert.equal(toggle.getAttribute('title'), groupedHint)
    assert.equal(toggle.getAttribute('data-dsh-sc-view-toggle'), 'grouped')
    assert.ok(toggle.querySelector('[data-icon="workspace-tree"]'))
    assert.ok(document.querySelector('.dsh-sc-filters .dsh-sc-filter-tabs'))

    await act(async () => { click(document.querySelector('.dsh-sc-filter-tab--pending')) })
    await act(async () => { click(toggle) })
    assert.equal(c.stores.view.getSnapshot().viewMode, 'flat')
    assert.equal(c.stores.view.getSnapshot().workspaceId, null)
    assert.equal(c.stores.view.getSnapshot().filter, 'all', 'Recent gets its own default filter while grouped keeps Pending')
    toggle = document.querySelector('.dsh-sc-topbar-view-toggle')
    assert.equal(toggle.getAttribute('data-dsh-sc-view-toggle'), 'flat')
    assert.equal(toggle.getAttribute('aria-label'), recentHint)
    assert.equal(toggle.getAttribute('title'), recentHint)
    assert.ok(toggle.querySelector('[data-icon="clock"]'))
    assert.equal(toggle.querySelector('[data-icon="workspace-tree"]'), null)
    await act(async () => { click(toggle) })
    assert.equal(c.stores.view.getSnapshot().viewMode, 'grouped')
    assert.equal(c.stores.view.getSnapshot().filter, 'pending')
    toggle = document.querySelector('.dsh-sc-topbar-view-toggle')
    assert.equal(toggle.getAttribute('data-dsh-sc-view-toggle'), 'grouped')
    assert.equal(toggle.getAttribute('aria-label'), groupedHint)

    await act(async () => { click(document.querySelector('button[aria-label^="更多操作"]')) })
    assert.ok(document.querySelector('[data-menu-item="locate-current"]'), 'More keeps locate reachable when the narrow toolbar hides its icon')
    assert.ok(document.querySelector('[data-menu-item="search-toggle"]'), 'More keeps search reachable when the narrow toolbar hides its icon')
    await act(async () => { click(document.querySelector('[data-menu-item="search-toggle"]')) })
    assert.ok(document.querySelector('.dsh-sc-search-row'))
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    assert.equal(document.querySelector('.dsh-sc-search-row'), null)

    await act(async () => { click(document.querySelector('.dsh-sc-workspace-btn')) })
    await act(async () => { click(document.querySelector('[data-menu-item="ws:w1"]')) })
    assert.equal(c.stores.view.getSnapshot().workspaceId, 'w1')
    assert.equal(document.querySelector('.dsh-sc-topbar-view-toggle'), null, 'single-workspace toolbar hides the redundant all-views switch')
    assert.ok(document.querySelector('.dsh-sc-topbar .dsh-sc-locate-btn'))
    assert.ok(document.querySelector('.dsh-sc-topbar .dsh-sc-search-toggle'))
  } finally {
    await unmount(root)
  }
})

test('the global pinned area contains only sessions while a pinned workspace stays an ordinary top-priority folder', async () => {
  setupDom({ header: false })
  const c = createHarness({
    config: { pinMode: 'global', pinWorkspaces: true, pinKeepGlobalDuplicates: false },
    view: {
      pinnedWorkspaces: ['w1'],
      pinnedOrder: ['c', 'b'],
      pinScopes: { c: 'global', b: 'workspace' },
      pinnedMixedOrder: ['workspace:w1', 'session:c'],
    },
  })
  c.workspaces.pinnedSessionIds = ['b', 'c']
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const section = document.querySelector('.dsh-sc-pinned-section')
    assert.ok(section, 'global session pinned area is rendered')
    const tokens = Array.from(section.querySelectorAll('.dsh-sc-global-pin-list > [data-dsh-sc-global-pin-token]'))
      .map(node => node.getAttribute('data-dsh-sc-global-pin-token'))
    assert.deepEqual(tokens, ['session:c'], 'global pins never create a workspace token or folder row')
    assert.equal(section.querySelector('[data-workspace-id]'), null)
    assert.equal(section.querySelectorAll('[data-session-id="c"]').length, 1)
    assert.ok(section.querySelector('[data-session-id="c"]').closest('[data-dsh-sc-global-pin-token="session:c"]'))
    assert.equal(document.querySelector('.dsh-sc-sidebar').querySelectorAll('[data-session-id="c"]').length, 1)
    const sections = Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-group-section[data-dsh-sc-workspace-id]'))
    assert.deepEqual(sections.map(node => node.getAttribute('data-dsh-sc-workspace-id')), ['w1', 'w2'], 'the pinned workspace is the first ordinary folder group')
    const folder = sections[0]
    assert.equal(folder.closest('.dsh-sc-folder-time-group'), null, 'the pinned folder is not repeated in a time bucket')
    assert.equal(folder.className, sections[1].className, 'pinned and ordinary folders use the same section class')
    assert.deepEqual(Array.from(folder.querySelectorAll('.dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id')), ['b', 'a'],
      'workspace-scoped pins lead ordinary sessions inside the same folder body')
    assert.equal(document.querySelectorAll('.dsh-sc-group-section [data-session-id="a"]').length, 1)

    const create = folder.querySelector('.dsh-sc-group-new')
    await act(async () => { click(create) })
    assert.deepEqual(c.calls.start, ['w1'], 'new session starts directly in the pinned workspace')

    const toggle = folder.querySelector('.dsh-sc-group-toggle')
    await act(async () => { click(toggle) })
    assert.equal(c.stores.view.getSnapshot().collapsed['workspace:w1'], true)
    await flush(280)
    assert.equal(folder.querySelector('[data-session-id="a"]'), null, 'collapsed pinned folder releases hidden rows after the fold animation')
    await act(async () => { click(toggle) })
    await flush(10)
    assert.ok(folder.querySelector('[data-session-id="a"]'))

    const unpinWorkspace = folder.querySelector('.dsh-sc-group-pin')
    await act(async () => { click(unpinWorkspace) })
    assert.deepEqual(c.stores.view.getSnapshot().pinnedWorkspaces, [])
    assert.equal(c.stores.view.getSnapshot().pinScopes.c, 'global', 'unpinning the workspace never changes session pin scope')
    assert.ok(document.querySelector('[data-dsh-sc-global-pin-token="session:c"]'))
    assert.ok(document.querySelector('.dsh-sc-folder-time-group [data-dsh-sc-workspace-id="w1"] [data-session-id="a"]'), 'the unpinned workspace returns to its time group with all rows intact')
  } finally {
    await unmount(root)
  }
})

test('a global-only pin stays out of its pinned workspace folder while ordinary siblings and single-workspace navigation stay intact', async () => {
  setupDom({ header: false })
  const c = createHarness({
    config: { pinMode: 'global', pinWorkspaces: true, pinKeepGlobalDuplicates: false },
    view: {
      pinnedWorkspaces: ['w1'],
      pinnedOrder: ['a'],
      pinScopes: { a: 'global' },
      pinnedMixedOrder: ['workspace:w1', 'session:a'],
    },
  })
  c.workspaces.pinnedSessionIds = ['a']
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const sidebar = document.querySelector('.dsh-sc-sidebar')
    assert.equal(sidebar.querySelectorAll('[data-session-id="a"]').length, 1)
    assert.ok(sidebar.querySelector('[data-session-id="a"]').closest('[data-dsh-sc-global-pin-token="session:a"]'))
    const folder = sidebar.querySelector('.dsh-sc-group-section[data-dsh-sc-workspace-id="w1"]')
    assert.ok(folder, 'the pinned workspace remains the top-priority folder in the ordinary workspace list')
    assert.equal(folder.querySelector('[data-session-id="a"]'), null, 'the global-only session is omitted from its folder by the existing dedupe setting')
    assert.ok(folder.querySelector('[data-session-id="b"]'))

    await act(async () => { click(document.querySelector('.dsh-sc-workspace-btn')) })
    await act(async () => { click(document.querySelector('[data-menu-item="ws:w2"]')) })
    assert.equal(c.stores.view.getSnapshot().workspaceId, 'w2')
    assert.equal(document.querySelector('[data-dsh-sc-workspace-id="w1"]'), null, 'single-workspace view never shows other workspace folders, pinned or not')
    assert.ok(document.querySelector('.dsh-sc-pinned-section [data-session-id="a"]'), 'the global pinned session remains available across workspace scope')
    assert.ok(document.querySelector('.dsh-sc-single-workspace-list [data-session-id="c"]'))

    await act(async () => { click(document.querySelector('.dsh-sc-workspace-btn')) })
    await act(async () => { click(document.querySelector('[data-menu-item="ws:w1"]')) })
    assert.ok(document.querySelector('.dsh-sc-pinned-section [data-session-id="a"]'))
    const selectedRows = Array.from(document.querySelectorAll('.dsh-sc-single-workspace-list .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id'))
    assert.deepEqual(selectedRows, ['b'], 'the selected workspace shows its remaining folder rows once, without a separate pinned worktree')
  } finally {
    await unmount(root)
  }
})

test('dragging pinned workspace folder rows reorders folder priority without touching global session pins', async () => {
  setupDom({ header: false })
  const c = createHarness({
    config: { pinMode: 'global', pinWorkspaces: true, pinDragSort: true },
    view: {
      pinnedWorkspaces: ['w1', 'w2'],
      pinnedOrder: ['c'],
      pinScopes: { c: 'global' },
      pinnedMixedOrder: ['workspace:w1', 'session:c', 'workspace:w2'],
    },
  })
  c.workspaces.pinnedSessionIds = ['c']
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const headOf = id => document.querySelector(`.dsh-sc-group-section[data-dsh-sc-workspace-id="${id}"] > .dsh-sc-group-head`)
    const source = headOf('w1')
    const target = headOf('w2')
    assert.equal(source.getAttribute('draggable'), 'true')
    assert.equal(target.getAttribute('draggable'), 'true')
    const before = c.stores.view.getSnapshot()
    stubRect(target, 100, 32)
    await act(async () => { dispatchDrag(source, 'dragstart') })
    await act(async () => { dispatchDrag(target, 'dragover', { clientY: 120 }) })
    await act(async () => { dispatchDrag(target, 'drop', { clientY: 120 }) })
    const view = c.stores.view.getSnapshot()
    assert.deepEqual(view.pinnedWorkspaces, ['w2', 'w1'], 'dropping in the lower half places the dragged folder after its pinned peer')
    assert.deepEqual(view.pinnedOrder, before.pinnedOrder, 'folder priority never rewrites global session order')
    assert.deepEqual(view.pinScopes, before.pinScopes, 'folder priority never changes session pin scope')
    assert.deepEqual(Array.from(document.querySelectorAll('.dsh-sc-group-section[data-dsh-sc-workspace-id]')).map(node => node.getAttribute('data-dsh-sc-workspace-id')),
      ['w2', 'w1'], 'the priority folders render in their new stable order')
    assert.deepEqual(view.pinnedMixedOrder.filter(token => token.startsWith('workspace:')).map(token => token.slice('workspace:'.length)),
      ['w2', 'w1'], 'legacy mixed tokens remain synchronized for compatibility')
  } finally {
    await unmount(root)
  }
})

test('single-workspace views show only global pinned sessions on top and keep workspace-scoped pins inside the selected folder list', async () => {
  setupDom({ header: false })
  const c = createHarness({
    config: { pinMode: 'global', pinWorkspaces: true, pinKeepGlobalDuplicates: false },
    view: {
      pinnedWorkspaces: ['w1'],
      pinnedOrder: ['c', 'b'],
      pinScopes: { c: 'global', b: 'workspace' },
      pinnedMixedOrder: ['workspace:w1', 'session:c'],
    },
  })
  c.workspaces.pinnedSessionIds = ['b', 'c']
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-workspace-btn')) })
    await act(async () => { click(document.querySelector('[data-menu-item="ws:w1"]')) })
    assert.equal(c.stores.view.getSnapshot().workspaceId, 'w1')
    const sidebar = document.querySelector('.dsh-sc-sidebar')
    const single = sidebar.querySelector('[data-dsh-sc-single-workspace="w1"]')
    assert.ok(single, 'the selected workspace keeps one ordinary internal row list')
    assert.equal(sidebar.querySelector('[data-dsh-sc-pinned-workspace]'), null)
    assert.deepEqual(Array.from(single.querySelector(':scope > .dsh-sc-rows').querySelectorAll('.dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id')), ['b'],
      'workspace-scoped pins lead the selected folder body without a subgroup heading')
    assert.ok(single.querySelector('.dsh-sc-time-group [data-session-id="a"]'), 'ordinary workspace rows stay in their own time groups inside the same folder list')
    assert.equal(sidebar.querySelectorAll('.dsh-sc-row[data-session-id="a"]').length, 1)
    assert.equal(sidebar.querySelectorAll('.dsh-sc-row[data-session-id="b"]').length, 1)
    assert.ok(sidebar.querySelector('.dsh-sc-pinned-section [data-dsh-sc-global-pin-token="session:c"]'), 'global pinned sessions from another workspace stay accessible')
    assert.ok(!sidebar.querySelector('.dsh-sc-pinned-section [data-workspace-id]'), 'the pinned workspace folder is never placed in the global area')
    await act(async () => { click(sidebar.querySelector('.dsh-sc-workspace-btn')) })
    await act(async () => { click(document.querySelector('[data-menu-item="ws:w2"]')) })
    assert.equal(document.querySelector('[data-dsh-sc-workspace-id="w1"]'), null, 'other workspace folders are not duplicated in single-workspace view')
    assert.ok(document.querySelector('.dsh-sc-pinned-section [data-dsh-sc-global-pin-token="session:c"]'))
    assert.ok(document.querySelector('.dsh-sc-single-workspace-list [data-session-id="d"]'))
    assert.equal(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id="c"]').length, 1)
  } finally {
    await unmount(root)
  }
})

test('workspace and Recent views remember filter, region folds, and scroll independently', async () => {
  setupDom({ header: false })
  const c = createHarness({ config: { timeGroupsMode: 'all', timeGroupsCollapsible: true } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    await act(async () => { click(document.querySelector('#dsh-sc-filter-pending')) })
    assert.equal(c.stores.view.getSnapshot().filter, 'pending', 'pending interactions win over running for the grouped filter')
    const groupedHead = document.querySelector('[data-dsh-sc-folder-time-group] .dsh-sc-time-head')
    assert.ok(groupedHead)
    await act(async () => { click(groupedHead) })
    const groupedView = c.stores.view.getSnapshot()
    assert.equal(groupedView.filter, 'pending')
    assert.equal(groupedView.collapsed['time-group:today'], true)
    const sidebar = document.querySelector('.dsh-sc-sidebar')
    sidebar.scrollTop = 96
    await act(async () => { sidebar.dispatchEvent(new dom.window.Event('scroll')) })

    await act(async () => { click(document.querySelector('[data-dsh-sc-view-toggle="grouped"]')) })
    let flatView = c.stores.view.getSnapshot()
    assert.equal(flatView.viewMode, 'flat')
    assert.equal(flatView.filter, 'all', 'Recent starts with its own filter instead of inheriting grouped Pending')
    assert.equal(flatView.collapsed['time-group:today'], undefined, 'Recent starts with its own time folds')
    await act(async () => { click(document.querySelector('#dsh-sc-filter-unread')) })
    const recentHead = document.querySelector('.dsh-sc-recent-time-list .dsh-sc-time-head')
    assert.ok(recentHead)
    await act(async () => { click(recentHead) })
    flatView = c.stores.view.getSnapshot()
    assert.equal(flatView.filter, 'unread')
    assert.equal(flatView.collapsed['time-group:today'], true)
    sidebar.scrollTop = 212
    await act(async () => { sidebar.dispatchEvent(new dom.window.Event('scroll')) })

    await act(async () => { click(document.querySelector('[data-dsh-sc-view-toggle="flat"]')) })
    let restored = c.stores.view.getSnapshot()
    assert.equal(restored.viewMode, 'grouped')
    assert.equal(restored.filter, 'pending')
    assert.equal(restored.collapsed['time-group:today'], true)
    assert.equal(document.querySelector('.dsh-sc-sidebar').scrollTop, 96)

    await act(async () => { click(document.querySelector('[data-dsh-sc-view-toggle="grouped"]')) })
    restored = c.stores.view.getSnapshot()
    assert.equal(restored.viewMode, 'flat')
    assert.equal(restored.filter, 'unread')
    assert.equal(document.querySelector('.dsh-sc-sidebar').scrollTop, 212)
  } finally {
    await unmount(root)
  }
})

test('activity empty state, compact counts, and narrow icon badge share the same primary-state classification', async () => {
  setupDom({ header: false })
  const idleStatuses = () => new Map(['a', 'b', 'c', 'd'].map(id => [id, { running: false, completionUnread: false, pendingInteraction: undefined }]))
  const c = createHarness({ wide: true, statuses: idleStatuses() })
  const host = document.getElementById('native-parent').nextElementSibling
  let root = await mount(c.element, host)
  try {
    const rerender = async () => act(async () => { root.render(React.createElement(c.element.type, { ...c.element.props })) })
    assert.equal(document.querySelector('[data-dsh-sc-dock]'), null, 'auto mode hides the dock while nothing is active')
    assert.equal(document.querySelector('[data-dsh-sc-dock-root]'), null, 'auto-hidden dock leaves no footer root or placeholder')
    assert.ok(!document.querySelector('[data-dsh-sc-activity-badge]'))
    await act(async () => { c.setStatuses(new Map([['a', { running: true, completionUnread: false, pendingInteraction: undefined }], ['b', { running: false, completionUnread: true, pendingInteraction: undefined }], ['c', { running: false, completionUnread: false, pendingInteraction: { kind: 'plan' } }], ['d', { running: false, completionUnread: false, pendingInteraction: { kind: 'question' } }]])) })
    await rerender()
    const dock = document.querySelector('[data-dsh-sc-dock]')
    assert.ok(!dock.hasAttribute('data-dsh-sc-dock-empty'))
    assert.ok(dock.textContent.includes('待确认') && dock.textContent.includes('未读') && dock.textContent.includes('运行中'))
    assert.ok(visualCSS.includes('.dsh-sc-dock-count--pending { color: var(--dsh-sc-warn-ink); }'))
    assert.equal(dock.querySelectorAll('.dsh-sc-dock-row').length, 4)
    await act(async () => { click(dock.querySelector('.dsh-sc-dock-toggle')) })
    assert.ok(dock.querySelector('.dsh-sc-dock-toggle').getAttribute('aria-expanded') === 'false')
    await flush(280)
    assert.equal(dock.querySelectorAll('.dsh-sc-dock-row').length, 0, 'collapsed dock rows unmount after the transition')
    await unmount(root)
    root = null

    const narrow = createHarness({ wide: false })
    const narrowHost = document.createElement('div')
    document.body.appendChild(narrowHost)
    root = await mount(narrow.element, narrowHost)
    const badge = document.querySelector('[data-dsh-sc-activity-badge]')
    assert.ok(badge, 'narrow rail keeps a compact activity badge')
    assert.equal(badge.querySelector('.dsh-sc-activity-badge-count').textContent, '3')
    assert.ok(badge.getAttribute('aria-label').includes('3'))
    assert.equal(document.getElementById('native-parent').querySelector('.dsh-sc-sidebar'), null)
  } finally {
    if (root) await unmount(root)
  }
})

test('workspace Emoji picker searches, remembers recents, uses workspace IDs, and restores the default folder icon', async () => {
  setupDom({ header: false })
  const c = createHarness()
  c.workspaces.items[1].title = c.workspaces.items[0].title
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    await act(async () => { c.stores.dialog.set({ ...c.stores.dialog.getSnapshot(), iconWorkspaceId: 'w1' }) })
    const dialog = document.querySelector('[data-dsh-sc-icon-picker="w1"]')
    assert.ok(dialog, 'the lightweight icon picker opens for the target workspace')
    const inputNode = dialog.querySelector('input[type="search"]')
    await act(async () => { input(inputNode, '测试') })
    const matches = Array.from(dialog.querySelectorAll('[data-dsh-sc-emoji]')).map(node => node.getAttribute('data-dsh-sc-emoji'))
    assert.ok(matches.includes('🧪'), 'search matches localized keywords rather than only the glyph')
    assert.ok(!matches.includes('🚀'))
    const chosen = Array.from(dialog.querySelectorAll('[data-dsh-sc-emoji]')).find(node => node.getAttribute('data-dsh-sc-emoji') === '🧪')
    assert.ok(chosen)
    await act(async () => { click(chosen) })
    assert.deepEqual(c.stores.workspaceIcons.getSnapshot().byWorkspace, { w1: '🧪' }, 'the icon is stored under the stable workspace ID')
    assert.equal(c.stores.workspaceIcons.getSnapshot().recent[0], '🧪')
    assert.equal(c.stores.dialog.getSnapshot().iconWorkspaceId, null)
    const w1Group = document.querySelector('[data-dsh-sc-workspace-id="w1"]')
    assert.ok(w1Group.querySelector('.dsh-sc-group-toggle .dsh-sc-chevron'), 'fold arrow remains a separate leading element')
    assert.equal(w1Group.querySelector('.dsh-sc-workspace-emoji').textContent, '🧪')
    const sameTitleOther = c.workspaces.items[1].workspaceId
    await act(async () => { c.stores.dialog.set({ ...c.stores.dialog.getSnapshot(), iconWorkspaceId: sameTitleOther }) })
    const otherDialog = document.querySelector(`[data-dsh-sc-icon-picker="${sameTitleOther}"]`)
    assert.equal(Array.from(otherDialog.querySelectorAll('[data-dsh-sc-emoji]')).find(node => node.getAttribute('data-dsh-sc-emoji') === '🧪').getAttribute('aria-pressed'), 'false')
    await act(async () => { click(Array.from(otherDialog.querySelectorAll('[data-dsh-sc-emoji]')).find(node => node.getAttribute('data-dsh-sc-emoji') === '🚀')) })
    assert.deepEqual(c.stores.workspaceIcons.getSnapshot().byWorkspace, { w1: '🧪', [sameTitleOther]: '🚀' }, 'same-title workspaces stay independent')
    await act(async () => { c.stores.dialog.set({ ...c.stores.dialog.getSnapshot(), iconWorkspaceId: 'w1' }) })
    const dialogNode = document.querySelector('[data-modal="工作区图标"]')
    const restoreButton = Array.from(dialogNode.querySelectorAll('button')).find(button => button.textContent.includes('恢复默认文件夹'))
    assert.ok(restoreButton)
    await act(async () => { click(restoreButton) })
    assert.equal(c.stores.workspaceIcons.getSnapshot().byWorkspace.w1, undefined)
    assert.equal(c.stores.workspaceIcons.getSnapshot().byWorkspace[sameTitleOther], '🚀')
    assert.ok(w1Group.querySelector('[data-icon="folder-open"], [data-icon="folder-close"]'))
    assert.equal(c.stores.workspaceIcons.getSnapshot().recent[0], '🚀', 'recents keep the most recently chosen glyph first')
  } catch (error) {
    throw error
  } finally {
    await unmount(root)
  }
})

test('inline and hover reply previews load on demand from existing assistant text, stay bounded, and invalidate by updatedAt', async () => {
  setupDom({ header: false })
  const previewText = { a: '第一版 **回答**，带 `code`。', b: '', c: 'Gamma answer', d: '' }
  const usingCalls = []
  const sessionUsing = (id, options, operation) => {
    usingCalls.push({ id, source: options.source })
    const entries = [
      { type: 'event', event: { type: 'assistant/message', data: { message: { role: 'assistant', content: [{ type: 'reasoning', text: '隐藏思考过程' }, { type: 'tool-call', text: 'tool secret' }, { type: 'text', text: previewText[id] }] } } } },
    ]
    return Promise.resolve(operation({ binding: { eventSource: { getSnapshot: () => ({ entries }) } } }))
  }
  const off = createHarness({ sessionUsing })
  let host = document.getElementById('native-parent').nextElementSibling
  let root = await mount(off.element, host)
  assert.equal(usingCalls.length, 0, 'the default no-preview mode never reads history')
  assert.equal(document.querySelector('[data-dsh-sc-reply-preview]'), null)
  await unmount(root)

  const form = statefulForm({ replyPreviewMode: 'inline' })
  const c = createHarness({ form, liveConfig: true, sessionUsing, viewMode: 'flat' })
  host = document.getElementById('native-parent').nextElementSibling
  root = await mount(c.element, host)
  try {
    await flush(30)
    assert.deepEqual([...new Set(usingCalls.map(call => call.id))].sort(), ['a', 'b', 'c', 'd'], 'only each visible session is requested once')
    const previewA = document.querySelector('[data-session-id="a"] [data-dsh-sc-reply-preview="inline"]')
    assert.ok(previewA)
    assert.equal(previewA.textContent, '第一版 回答，带 code。')
    assert.ok(!previewA.textContent.includes('隐藏思考过程') && !previewA.textContent.includes('tool secret'))
    assert.equal(document.querySelector('[data-session-id="b"] [data-dsh-sc-reply-preview]'), null, 'an empty assistant answer renders no placeholder')

    const before = usingCalls.length
    const list = c.getList()
    c.setList({ ...list, byId: { ...list.byId, a: { ...list.byId.a, updatedAt: list.byId.a.updatedAt + 1 } } })
    previewText.a = '第二版回答'
    await act(async () => { root.render(React.createElement(c.element.type, { ...c.element.props })) })
    await flush(30)
    assert.ok(usingCalls.length > before, 'a changed updatedAt invalidates the preview cache entry')
    const refreshed = document.querySelector('[data-session-id="a"] [data-dsh-sc-reply-preview="inline"]')
    assert.equal(refreshed.textContent, '第二版回答')

    const afterInvalidation = usingCalls.length
    await act(async () => { c.setStatuses(new Map([...c.getStatuses()].map(([id, state]) => [id, { ...state, running: !state.running }]))) })
    await act(async () => { root.render(React.createElement(c.element.type, { ...c.element.props })) })
    await flush(20)
    assert.equal(usingCalls.length, afterInvalidation, 'status-only updates reuse the bounded preview cache')
    await unmount(root)
    root = null

    await act(async () => { form.set('replyPreviewMode', 'hover') })
    root = await mount(c.element, host)
    const hoverBefore = usingCalls.length
    const rowA = document.querySelector('.dsh-sc-row[data-session-id="a"]')
    await act(async () => { rowA.dispatchEvent(new dom.window.MouseEvent('mouseover', { bubbles: true })) })
    await flush(20)
    const popover = document.querySelector('[data-session-id="a"] [data-dsh-sc-reply-preview="hover"]')
    assert.ok(popover, 'hover mode reveals a floating preview without changing row layout')
    assert.equal(popover.textContent, '第二版回答')
    assert.ok(usingCalls.length >= hoverBefore)
  } finally {
    if (root) await unmount(root)
  }
})

test('locating a session hidden behind a workspace preview expands only the needed preview and highlights it', async () => {
  setupDom({ header: false })
  const fixture = withCurrentSession(groupPreviewFixture(), 'p8')
  const c = groupPreviewHarness({ fixture, config: { previewSessionLimit: '5' } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    assert.equal(document.querySelector('[data-session-id="p8"]'), null, 'the sixth ordinary row starts behind Show more')
    assert.ok(document.querySelector('[data-dsh-sc-show-more="workspace:parent"]'))
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(40)
    const located = document.querySelector('.dsh-sc-row[data-session-id="p8"].is-located')
    assert.ok(located, 'locator reveals and highlights the target row')
    assert.ok(located.closest('[data-dsh-sc-workspace-id="parent"]'))
    assert.ok(visualCSS.includes('box-shadow: inset 0 0 0 2px var(--dsh-sc-accent);'))
    assert.ok(visualCSS.includes('@keyframes dsh-sc-locate-pulse'))
  } finally {
    await unmount(root)
  }
})

test('locating a workspace-pinned session expands its collapsed priority folder and clears a filter that hid it', async () => {
  setupDom({ header: false })
  const c = createHarness({
    config: { pinMode: 'global', pinWorkspaces: true, locateExpandCollapsed: true },
    view: {
      filter: 'pending', pinnedWorkspaces: ['w1'], pinnedOrder: ['b'], pinScopes: { b: 'workspace' },
      pinnedAreaCollapsed: true, collapsed: { 'workspace:w1': true },
    },
  })
  c.workspaces.pinnedSessionIds = ['b']
  const list = c.getList()
  c.setList({ ...list, byId: { ...list.byId, b: { ...list.byId.b, retainedBy: { mainView: 1 } } } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-locate-btn')) })
    await flush(320)
    const view = c.stores.view.getSnapshot()
    assert.equal(view.pinnedAreaCollapsed, true, 'locating a folder row does not touch the unrelated global-session fold')
    assert.equal(view.collapsed['workspace:w1'], undefined)
    assert.equal(view.filter, 'all', 'the status filter hid b even at the folder top, so locating reveals it')
    assert.ok(document.querySelector('.dsh-sc-group-section[data-dsh-sc-workspace-id="w1"] .dsh-sc-row[data-session-id="b"].is-located'))
    assert.equal(document.querySelector('[data-dsh-sc-time-pinned]'), null)
  } finally {
    await unmount(root)
  }
})

test('completion unread survives a store reload and clears only on reading, rerunning, or confirmed removal', async () => {
  setupDom({ header: false })
  dom.window.localStorage.removeItem(core.STORAGE.unread)
  const c = createHarness({ wide: true })
  c.stores.unread = core.createStore(core.STORAGE.unread, { ids: [] })
  const host = document.getElementById('native-parent').nextElementSibling
  let root = await mount(c.element, host)
  try {
    await flush(10)
    assert.ok(JSON.parse(dom.window.localStorage.getItem(core.STORAGE.unread)).ids.includes('b'))
    await unmount(root)
    const later = createHarness({
      wide: true,
      statuses: new Map(['a', 'b', 'c', 'd'].map(id => [id, { running: false, completionUnread: false, pendingInteraction: undefined }])),
    })
    later.stores.unread = core.createStore(core.STORAGE.unread, { ids: [] })
    root = await mount(later.element, host)
    await flush(10)
    assert.ok(JSON.parse(dom.window.localStorage.getItem(core.STORAGE.unread)).ids.includes('b'), 'completionUnread:false after reload does not erase the reminder')
    const row = document.querySelector('.dsh-sc-dock-row[data-session-id="b"]')
    assert.ok(row, 'the remembered completion remains visible in the activity dock')
    const list = later.getList()
    await act(async () => { later.setList({ ...list, byId: { ...list.byId, b: { ...list.byId.b, retainedBy: { mainView: 1 } } } }) })
    await act(async () => { root.render(React.createElement(later.element.type, { ...later.element.props })) })
    await flush(10)
    assert.ok(!JSON.parse(dom.window.localStorage.getItem(core.STORAGE.unread)).ids.includes('b'), 'opening the session clears its reminder')
  } finally {
    if (root) await unmount(root)
    dom.window.localStorage.removeItem(core.STORAGE.unread)
  }
})

test('inline pin buttons toggle global and workspace pins independently, keep both visible, and undo only the newly added scope', async () => {
  setupDom({ header: false })
  const c = createHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  const rowA = () => document.querySelector('.dsh-sc-sidebar .dsh-sc-row[data-session-id="a"]')
  const button = (scope, rootNode = document) => rootNode.querySelector(`[data-dsh-sc-row-pin="${scope}"]`)
  const refreshNativeWorkspaces = async () => {
    const current = c.getWorkspaces()
    c.setWorkspaces({ ...current, pinnedSessionIds: [...current.pinnedSessionIds] })
    await act(async () => { root.render(React.createElement(c.element.type, { ...c.element.props })) })
    await flush(10)
  }
  try {
    const buttons = Array.from(rowA().querySelectorAll('[data-dsh-sc-row-pin]'))
    assert.deepEqual(buttons.map(node => node.getAttribute('data-dsh-sc-row-pin')), ['workspace', 'global'])
    assert.deepEqual(buttons.map(node => node.getAttribute('title')), ['置顶到工作区', '置顶到全局'])
    assert.ok(button('workspace').querySelector('[data-icon="workspace-tree"]') && button('global').querySelector('[data-icon="pin"]'))
    assert.ok(buttons.every(node => node.getAttribute('aria-pressed') === 'false' && !node.classList.contains('is-active')))

    await act(async () => { click(button('workspace')) })
    await flush(10)
    await refreshNativeWorkspaces()
    assert.deepEqual(c.calls.pin, ['a'])
    assert.equal(c.stores.view.getSnapshot().pinScopes.a, 'workspace')
    assert.equal(c.stores.toast.getSnapshot().message, '已置顶到工作区置顶区域。')
    assert.ok(rowA().classList.contains('has-1-active-pin'))
    assert.ok(button('workspace', rowA()).classList.contains('is-active'))
    assert.equal(button('workspace', rowA()).getAttribute('title'), '取消工作区内置顶')
    assert.equal(button('global', rowA()).getAttribute('aria-pressed'), 'false')

    await act(async () => { click(button('workspace', rowA())) })
    await flush(10)
    await refreshNativeWorkspaces()
    assert.deepEqual(c.calls.unpin, ['a'])
    assert.equal(c.stores.view.getSnapshot().pinScopes.a, undefined)
    assert.equal(c.stores.toast.getSnapshot().message, '已取消工作区内置顶。')
    assert.ok(!rowA().classList.contains('has-active-pins'))

    await act(async () => { click(button('global', rowA())) })
    await flush(10)
    await refreshNativeWorkspaces()
    assert.deepEqual(c.calls.pin, ['a', 'a'])
    assert.equal(c.stores.view.getSnapshot().pinScopes.a, 'global')
    assert.equal(c.stores.toast.getSnapshot().message, '已置顶到全局置顶区域。')
    assert.ok(rowA().classList.contains('has-1-active-pin'))

    await act(async () => { click(button('workspace', rowA())) })
    await flush(10)
    assert.deepEqual(c.calls.pin, ['a', 'a'], 'adding the second pin state does not repeat the native pin call')
    assert.equal(c.stores.view.getSnapshot().pinScopes.a, 'both')
    assert.equal(c.stores.toast.getSnapshot().message, '已置顶到工作区置顶区域。')
    assert.deepEqual(c.stores.toast.getSnapshot().undo, { kind: 'remove-pin-scope', sessionId: 'a', scope: 'workspace' })

    const sidebar = document.querySelector('.dsh-sc-sidebar')
    const copies = Array.from(sidebar.querySelectorAll('.dsh-sc-row[data-session-id="a"]'))
    assert.equal(copies.length, 2, 'dual pin appears once in global pins and once at the workspace pinned position')
    assert.ok(copies.some(node => node.closest('[data-dsh-sc-global-pin-token="session:a"]')))
    const workspaceCopy = copies.find(node => !node.closest('[data-dsh-sc-global-pin-token]'))
    assert.ok(workspaceCopy && workspaceCopy.closest('[data-dsh-sc-workspace-id="w1"]'), 'the second copy lives at the owning workspace pinned position')
    for (const copy of copies) {
      assert.ok(copy.classList.contains('has-2-active-pins'))
      assert.equal(button('workspace', copy).getAttribute('aria-pressed'), 'true')
      assert.equal(button('global', copy).getAttribute('aria-pressed'), 'true')
    }

    const undo = document.querySelector('[data-dsh-sc-undo-toast] .dsh-sc-undo-action')
    await act(async () => { click(undo) })
    await flush(20)
    assert.deepEqual(c.calls.unpin, ['a'], 'undoing the second-scope addition keeps the native pin for the first scope')
    assert.equal(c.stores.view.getSnapshot().pinScopes.a, 'global')
    assert.equal(c.stores.toast.getSnapshot().message, '已撤销置顶。')
    assert.equal(sidebar.querySelectorAll('.dsh-sc-row[data-session-id="a"]').length, 1)

    // Removing the global side of a dual pin never changes the workspace pin.
    await act(async () => { click(button('workspace', rowA())) })
    await flush(10)
    assert.equal(c.stores.view.getSnapshot().pinScopes.a, 'both')
    const globalCopy = sidebar.querySelector('[data-dsh-sc-global-pin-token="session:a"]')
    assert.ok(globalCopy)
    const unpinCallsBefore = c.calls.unpin.length
    await act(async () => { click(button('global', globalCopy)) })
    await flush(10)
    assert.equal(c.stores.view.getSnapshot().pinScopes.a, 'workspace')
    assert.equal(c.calls.unpin.length, unpinCallsBefore, 'removing one scope keeps the host pin for the remaining workspace pin')
    assert.equal(c.stores.toast.getSnapshot().message, '已取消全局置顶。')
    const remaining = sidebar.querySelector('.dsh-sc-row[data-session-id="a"]')
    assert.ok(remaining && remaining.closest('[data-dsh-sc-workspace-id="w1"]'), 'the workspace pin remains at its owning workspace pinned position')
    assert.equal(sidebar.querySelector('[data-dsh-sc-global-pin-token="session:a"]'), null)
    assert.equal(sidebar.querySelectorAll('.dsh-sc-row-stop').length, 0)
  } finally {
    await unmount(root)
  }
})

test('workspace rows use a direct pin button to promote the same folder without creating a pinned workspace area', async () => {
  setupDom({ header: false })
  const c = createHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const group = document.querySelector('[data-dsh-sc-workspace-id="w2"]')
    const pin = group.querySelector('.dsh-sc-group-pin')
    assert.ok(pin && !pin.classList.contains('is-pinned'))
    assert.equal(pin.getAttribute('title'), '置顶工作区')
    await act(async () => { click(pin) })
    assert.deepEqual(c.stores.view.getSnapshot().pinnedWorkspaces, ['w2'])
    assert.equal(document.querySelector('[data-dsh-sc-pinned-workspace]'), null)
    assert.deepEqual(Array.from(document.querySelectorAll('.dsh-sc-group-section[data-dsh-sc-workspace-id]')).map(node => node.getAttribute('data-dsh-sc-workspace-id')),
      ['w2', 'w1'], 'the pinned workspace is sorted ahead of ordinary folders in the same list')
    const pinned = document.querySelector('[data-dsh-sc-workspace-id="w2"] .dsh-sc-group-pin')
    assert.ok(pinned && pinned.classList.contains('is-pinned'))
    assert.equal(pinned.getAttribute('aria-pressed'), 'true')
    assert.equal(pinned.getAttribute('title'), '取消置顶工作区')
  } finally {
    await unmount(root)
  }
})

test('always display keeps a one-line idle title and respects manual dock collapse when activity returns; hidden mode renders nothing', async () => {
  setupDom({ header: false })
  const idleStatuses = () => new Map(['a', 'b', 'c', 'd'].map(id => [id, { running: false, completionUnread: false, pendingInteraction: undefined }]))
  const activeStatuses = new Map([['a', { running: true, completionUnread: false, pendingInteraction: undefined }], ['b', { running: false, completionUnread: false, pendingInteraction: undefined }], ['c', { running: false, completionUnread: false, pendingInteraction: undefined }], ['d', { running: false, completionUnread: false, pendingInteraction: undefined }]])
  const c = createHarness({ wide: true, config: { dockDisplayMode: 'always' }, statuses: idleStatuses() })
  const host = document.getElementById('native-parent').nextElementSibling
  let root = await mount(c.element, host)
  const rerender = async () => act(async () => { root.render(React.createElement(c.element.type, { ...c.element.props })) })
  try {
    const idle = document.querySelector('[data-dsh-sc-dock-empty]')
    assert.ok(idle, 'always mode keeps the dock mounted while idle')
    assert.equal(idle.textContent.trim(), '活动会话')
    assert.ok(!idle.textContent.includes('暂无活动会话') && !idle.querySelector('.dsh-sc-dock-toggle'))
    assert.ok(document.querySelector('.dsh-sc-filter-tabs'), 'status filters remain available')
    assert.equal(document.querySelector('#dsh-sc-filter-all').getAttribute('aria-label'), '全部 4')

    c.setStatuses(activeStatuses)
    await rerender()
    let dock = document.querySelector('[data-dsh-sc-dock]')
    assert.ok(!dock.hasAttribute('data-dsh-sc-dock-empty'))
    assert.equal(dock.querySelectorAll('.dsh-sc-dock-row').length, 1)
    const toggle = dock.querySelector('.dsh-sc-dock-toggle')
    await act(async () => { click(toggle) })
    assert.equal(c.stores.dock.getSnapshot().collapsed, true)
    assert.equal(dock.querySelector('.dsh-sc-dock-toggle').getAttribute('aria-expanded'), 'false')
    assert.equal(dock.querySelector('.dsh-sc-dock-toggle .dsh-sc-region-arrow').firstElementChild.tagName.toLowerCase(), 'span')
    assert.ok(dock.querySelector('.dsh-sc-dock-toggle'))
    assert.ok(dock.querySelector('.dsh-sc-dock-counts'), 'collapsed title keeps right-side counts')
    await flush(280)
    assert.equal(dock.querySelectorAll('.dsh-sc-dock-row').length, 0)

    c.setStatuses(idleStatuses())
    await rerender()
    assert.equal(document.querySelector('[data-dsh-sc-dock]').textContent.trim(), '活动会话')
    c.setStatuses(new Map(activeStatuses))
    await rerender()
    dock = document.querySelector('[data-dsh-sc-dock]')
    assert.equal(dock.querySelector('.dsh-sc-dock-toggle').getAttribute('aria-expanded'), 'false', 'returning activity respects the user-selected collapse')
    await flush(280)
    assert.equal(dock.querySelectorAll('.dsh-sc-dock-row').length, 0)
    await unmount(root)
    root = null

    const hidden = createHarness({ wide: true, config: { dockDisplayMode: 'hidden' } })
    root = await mount(hidden.element, document.getElementById('native-parent').nextElementSibling)
    assert.equal(document.querySelector('[data-dsh-sc-dock]'), null)
    assert.equal(document.querySelector('[data-dsh-sc-dock-root]'), null)
    assert.equal(document.querySelectorAll('.dsh-sc-filter-tab').length, 4, 'hiding the dock keeps the four primary status filters')
    assert.ok(document.querySelector('.dsh-sc-advanced-filter-btn'), 'annotation, pinned, branch and archive filters stay reachable from the compact secondary menu')
    assert.equal(document.querySelector('#dsh-sc-filter-running').getAttribute('aria-label'), '运行中 1')
    assert.ok(document.querySelector('.dsh-sc-dock-root') === null)
    await unmount(root)
    root = null

    const hiddenNarrow = createHarness({ wide: false, config: { dockDisplayMode: 'hidden' } })
    const narrowHost = document.createElement('div')
    document.body.appendChild(narrowHost)
    root = await mount(hiddenNarrow.element, narrowHost)
    assert.equal(document.querySelector('[data-dsh-sc-activity-badge]'), null, 'hidden mode also suppresses the narrow rail badge')
  } finally {
    if (root) await unmount(root)
  }
})

test('region headers share arrow, icon, title, and right-aligned counts with independent title-body folding', async () => {
  setupDom()
  const c = createHarness({ config: { dockDisplayMode: 'always' } })
  c.workspaces.pinnedSessionIds = ['a']
  c.stores.view.set({ ...c.stores.view.getSnapshot(), pinnedOrder: ['a'], pinScopes: { a: 'global' } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const sidebar = document.querySelector('.dsh-sc-sidebar')
    const pinned = sidebar.querySelector('.dsh-sc-pinned-section > .dsh-sc-region-header')
    const dock = document.querySelector('.dsh-sc-dock > .dsh-sc-region-header')
    const functions = document.querySelector('[data-dsh-sc-region-header="functions"] .dsh-sc-region-header')
    const plugins = document.querySelector('[data-dsh-sc-region-header="plugins"] .dsh-sc-region-header')
    const topbar = sidebar.querySelector('.dsh-sc-topbar')
    for (const [name, node] of Object.entries({ pinned, dock, functions, plugins, topbar })) assert.ok(node, `${name} uses the common structure`)
    const directShape = node => Array.from(node.children).map(child => child.className.split(' ')[0])
    assert.deepEqual(directShape(pinned), ['dsh-sc-region-arrow', 'dsh-sc-region-icon', 'dsh-sc-region-title', 'dsh-sc-region-right'])
    assert.deepEqual(directShape(dock), ['dsh-sc-region-arrow', 'dsh-sc-region-icon', 'dsh-sc-region-title', 'dsh-sc-region-right'])
    assert.deepEqual(directShape(functions), ['dsh-sc-region-arrow', 'dsh-sc-region-icon', 'dsh-sc-region-title'])
    assert.deepEqual(directShape(plugins), ['dsh-sc-region-arrow', 'dsh-sc-region-icon', 'dsh-sc-region-title'])
    assert.equal(pinned.querySelector('.dsh-sc-region-title').textContent, '全局置顶')
    assert.equal(dock.querySelector('.dsh-sc-region-title').textContent, '活动会话')
    assert.equal(functions.querySelector('.dsh-sc-region-title').textContent, '功能')
    assert.equal(plugins.querySelector('.dsh-sc-region-title').textContent, '插件')
    assert.ok(pinned.querySelector('.dsh-sc-region-right .dsh-sc-count'), 'pinned count is right-aligned')
    assert.ok(dock.querySelector('.dsh-sc-region-right .dsh-sc-dock-counts'), 'dock counts are right-aligned')
    assert.ok(dock.querySelector('.dsh-sc-region-arrow').contains(dock.querySelector('.dsh-sc-chevron')), 'dock fold arrow is on the left')
    assert.ok(topbar.classList.contains('dsh-sc-region-header'))
    const topArrow = topbar.querySelector('.dsh-sc-workspace-menu > .dsh-sc-region-arrow')
    const topIcon = topbar.querySelector('.dsh-sc-workspace-btn > .dsh-sc-region-icon')
    assert.ok(topArrow && topIcon && topbar.querySelector('.dsh-sc-workspace-btn > .dsh-sc-region-title'))
    assert.ok(visualCSS.includes('.dsh-sc-region-header {') && visualCSS.includes('--dsh-sc-region-title-size: 12px;') && visualCSS.includes('min-height: var(--dsh-sc-region-height, 32px);') && visualCSS.includes('padding: 0 var(--dsh-sc-region-pad-x, 10px);'))

    await act(async () => { click(topbar.querySelector('.dsh-sc-search-toggle')) })
    assert.equal(c.stores.view.getSnapshot().workspacesCollapsed, false, 'an internal toolbar action never folds the workspace region')
    assert.ok(document.querySelector('.dsh-sc-search-row'))
    await act(async () => { click(topbar.querySelector('.dsh-sc-search-toggle')) })

    await act(async () => { click(pinned.querySelector('.dsh-sc-region-title')) })
    assert.equal(c.stores.view.getSnapshot().pinnedAreaCollapsed, true)
    assert.equal(c.stores.view.getSnapshot().functionsCollapsed, false)
    assert.equal(c.stores.view.getSnapshot().pluginsCollapsed, false)
    assert.equal(c.stores.dock.getSnapshot().collapsed, false)

    await act(async () => { click(dock.querySelector('.dsh-sc-region-title')) })
    assert.equal(c.stores.dock.getSnapshot().collapsed, true)
    assert.equal(c.stores.view.getSnapshot().pluginsCollapsed, false)
    assert.equal(c.stores.view.getSnapshot().workspacesCollapsed, false)

    await act(async () => { click(functions.querySelector('.dsh-sc-region-title')) })
    assert.equal(c.stores.view.getSnapshot().functionsCollapsed, true)
    assert.equal(c.stores.view.getSnapshot().pluginsCollapsed, false)
    await act(async () => { click(plugins.querySelector('.dsh-sc-region-title')) })
    assert.equal(c.stores.view.getSnapshot().pluginsCollapsed, true)
    assert.equal(c.stores.view.getSnapshot().functionsCollapsed, true)

    await act(async () => { click(topArrow) })
    assert.equal(c.stores.view.getSnapshot().workspacesCollapsed, true)
    assert.equal(c.stores.view.getSnapshot().pinnedAreaCollapsed, true)
    assert.equal(c.stores.dock.getSnapshot().collapsed, true)
  } finally {
    await unmount(root)
  }
})

test('global pinned sessions stay complete and ordered across views while pinned workspaces sort ordinary folders independently', async () => {
  setupDom({ header: false })
  const initialConfig = {
    pinMode: 'global', pinWorkspaces: true, pinKeepGlobalDuplicates: false,
    pinShowWorkspace: false, showWorkspaceName: false, timeGroupsMode: 'all',
  }
  const c = createHarness({
    config: initialConfig, form: statefulForm(initialConfig), liveConfig: true,
    workspaces: {
      items: [
        { workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a', 'b'] },
        { workspaceId: 'w2', title: 'Two', path: '/two', sessionIds: ['c', 'd'] },
      ],
      archivedSessionIds: [],
      pinnedSessionIds: ['b', 'c'],
    },
    view: {
      pinnedWorkspaces: ['w1'], pinnedOrder: ['c', 'b'],
      pinScopes: { c: 'global', b: 'both' },
      pinnedMixedOrder: ['session:c', 'workspace:w1', 'session:b'],
    },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  const sidebar = () => document.querySelector('.dsh-sc-sidebar')
  const pinnedSection = () => sidebar().querySelector('.dsh-sc-pinned-section')
  const topTokens = () => Array.from(sidebar().querySelectorAll('.dsh-sc-global-pin-list > [data-dsh-sc-global-pin-token]'))
    .map(node => node.getAttribute('data-dsh-sc-global-pin-token'))
  const pinnedFolder = () => sidebar().querySelector('.dsh-sc-group-section[data-dsh-sc-workspace-id="w1"]')
  const assertPinnedFolder = label => {
    const folder = pinnedFolder()
    assert.ok(folder, label)
    assert.equal(folder.closest('.dsh-sc-pinned-section'), null, 'the pinned folder is never in the global session pinned section')
    assert.equal(folder.closest('[data-dsh-sc-folder-time-group]'), null, 'the pinned folder is not repeated in a time bucket')
    assert.equal(folder, sidebar().querySelector('.dsh-sc-group-section'), 'the pinned folder is simply first in the ordinary folder list')
    assert.deepEqual(Array.from(folder.querySelectorAll('.dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id')),
      ['b', 'a'], 'workspace-pinned b leads its folder; ordinary a follows in the same rows body')
    assert.ok(folder.querySelector('.dsh-sc-group-pin.is-pinned'))
    assert.equal(folder.className, sidebar().querySelector('.dsh-sc-group-section[data-dsh-sc-workspace-id="w2"]').className)
  }
  const assertTop = label => {
    assert.deepEqual(topTokens(), ['session:c', 'session:b'], label)
    assert.equal(pinnedSection().querySelector('[data-workspace-id], [data-dsh-sc-pinned-workspace]'), null)
    assert.equal(pinnedSection().querySelector('[data-dsh-sc-time-group]'), null)
    const wsC = pinnedSection().querySelector('[data-dsh-sc-global-pin-token="session:c"] .dsh-sc-row-ws')
    const wsB = pinnedSection().querySelector('[data-dsh-sc-global-pin-token="session:b"] .dsh-sc-row-ws')
    assert.ok(wsC && wsC.textContent.includes('Two'), 'global session shows owning workspace even when ordinary workspace labels are disabled')
    assert.ok(wsB && wsB.textContent.includes('One'))
    assert.ok(visualCSS.includes('.dsh-sc-pinned-section .dsh-sc-row-ws { color: var(--dsh-sc-secondary); }') && visualCSS.includes('.dsh-sc-global-pin-row .dsh-sc-row-ws { display: inline-flex; flex: 0 1 auto; max-width: 100%; min-width: 0; overflow: hidden; color: var(--dsh-sc-secondary); }'), '11px workspace subtitles keep the secondary ink and full opacity for readable contrast')
  }
  try {
    assertTop('all workspaces grouped default')
    assertPinnedFolder('the pinned workspace is a priority folder in the ordinary all-workspaces list')
    assert.equal(c.stores.view.getSnapshot().pinnedAreaCollapsed, false)
    await act(async () => { await c.form.set('timeGroupsMode', 'off'); await Promise.resolve() })
    await flush(10)
    assertTop('disabling time grouping below never changes pinned entries or their order')
    assertPinnedFolder('without time grouping the pinned folder still sorts ahead of ordinary workspaces')
    await act(async () => { await c.form.set('timeGroupsMode', 'all'); await Promise.resolve() })
    await flush(10)

    await act(async () => { click(document.querySelector('#dsh-sc-filter-pending')) })
    assert.equal(c.stores.view.getSnapshot().filter, 'pending')
    assertTop('status filter does not remove pinned entries or their worktree children')

    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await act(async () => { input(document.querySelector('.dsh-sc-search-row input'), 'zzzz-no-such-session') })
    await flush(10)
    assertTop('search only filters ordinary lists, never the global pinned region')
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })

    await act(async () => { click(document.querySelector('[data-dsh-sc-view-toggle="grouped"]')) })
    assert.equal(c.stores.view.getSnapshot().viewMode, 'flat')
    assertTop('Recent view shows every global pin')
    assert.equal(sidebar().querySelector('[data-dsh-sc-workspace-id]'), null, 'Recent does not add any workspace folders')

    await act(async () => { click(sidebar().querySelector('.dsh-sc-workspace-btn')) })
    await act(async () => { click(document.querySelector('[data-menu-item="ws:w1"]')) })
    assert.equal(c.stores.view.getSnapshot().workspaceId, 'w1')
    assertTop('single workspace w1 shows its own pinned worktree plus all cross-workspace global pins')
    assert.ok(sidebar().querySelector('.dsh-sc-single-workspace-list'))
    assert.ok(sidebar().querySelector('[data-dsh-sc-single-workspace] > .dsh-sc-rows [data-session-id="b"]'), 'workspace-pinned b leads the selected folder body')
    assert.ok(sidebar().querySelector('.dsh-sc-single-workspace-list .dsh-sc-time-group [data-session-id="a"]'))
    assert.equal(sidebar().querySelector('[data-workspace-id]'), null, 'single-workspace view renders no folder header or other workspace folder')

    await act(async () => { click(sidebar().querySelector('.dsh-sc-workspace-btn')) })
    await act(async () => { click(document.querySelector('[data-menu-item="ws:w2"]')) })
    assert.equal(c.stores.view.getSnapshot().workspaceId, 'w2')
    assertTop('single workspace w2 still shows the pinned w1 worktree and both global sessions')
    assert.equal(sidebar().querySelector('[data-workspace-id]'), null)
    assert.deepEqual(Array.from(sidebar().querySelectorAll('.dsh-sc-single-workspace-list .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id')),
      ['d'], 'global-only c stays out of w2 lower list by the existing dedupe rule; ordinary d remains')

    await act(async () => { c.stores.view.set({ ...c.stores.view.getSnapshot(), sortBy: 'created', workspaceId: null, viewMode: 'grouped' }) })
    await flush(10)
    assertTop('changing ordinary sort order does not reorder global pins')
  } finally {
    await unmount(root)
  }
})

test('global session pinned expansion survives view switches while a pinned folder uses the ordinary per-view workspace fold', async () => {
  setupDom({ header: false })
  const c = createHarness({
    config: { pinMode: 'global', pinWorkspaces: true, collapsePinned: true, pinPersistCollapsed: true },
    workspaces: {
      items: [
        { workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a', 'b'] },
        { workspaceId: 'w2', title: 'Two', path: '/two', sessionIds: ['c', 'd'] },
      ],
      archivedSessionIds: [],
      pinnedSessionIds: ['c'],
    },
    view: { pinnedWorkspaces: ['w1'], pinnedOrder: ['c'], pinScopes: { c: 'global' }, pinnedMixedOrder: ['workspace:w1', 'session:c'] },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  let root = await mount(c.element, host)
  const header = () => document.querySelector('.dsh-sc-pinned-section > .dsh-sc-region-header')
  const folderToggle = () => document.querySelector('.dsh-sc-group-section[data-dsh-sc-workspace-id="w1"] .dsh-sc-group-toggle')
  try {
    assert.equal(header().getAttribute('aria-expanded'), 'true', 'global pinned area starts expanded')
    assert.equal(folderToggle().getAttribute('aria-expanded'), 'true', 'pinned workspace folder starts expanded')
    assert.ok(document.querySelector('.dsh-sc-global-pin-list [data-dsh-sc-global-pin-token="session:c"]'))

    await act(async () => { click(header().querySelector('.dsh-sc-region-title')) })
    assert.equal(c.stores.view.getSnapshot().pinnedAreaCollapsed, true)
    await act(async () => { click(document.querySelector('[data-dsh-sc-view-toggle="grouped"]')) })
    assert.equal(c.stores.view.getSnapshot().viewMode, 'flat')
    assert.equal(c.stores.view.getSnapshot().pinnedAreaCollapsed, true, 'switching to Recent keeps the area folded')
    assert.equal(header().getAttribute('aria-expanded'), 'false')
    await flush(280)
    assert.equal(document.querySelector('.dsh-sc-global-pin-list'), null, 'a folded global pinned region releases its hidden list')

    await act(async () => { click(header().querySelector('.dsh-sc-region-title')) })
    assert.equal(c.stores.view.getSnapshot().pinnedAreaCollapsed, false)
    assert.ok(document.querySelector('.dsh-sc-global-pin-list'))
    await act(async () => { click(document.querySelector('.dsh-sc-workspace-btn')) })
    await act(async () => { click(document.querySelector('[data-menu-item="ws:w1"]')) })
    assert.equal(c.stores.view.getSnapshot().workspaceId, 'w1')
    assert.equal(c.stores.view.getSnapshot().pinnedAreaCollapsed, false, 'single-workspace navigation preserves expanded pinned state')
    assert.ok(document.querySelector('[data-dsh-sc-global-pin-token="session:c"]'))
    assert.ok(document.querySelector('.dsh-sc-single-workspace-list'))

    await act(async () => { click(document.querySelector('.dsh-sc-workspace-btn')) })
    await act(async () => { click(document.querySelector('[data-menu-item="ws:all"]')) })
    assert.equal(c.stores.view.getSnapshot().workspaceId, null)
    assert.equal(c.stores.view.getSnapshot().viewMode, 'flat', 'leaving single-workspace returns to the prior all-workspaces Recent view')
    await act(async () => { click(document.querySelector('[data-dsh-sc-view-toggle="flat"]')) })
    await flush(10)
    await act(async () => { click(folderToggle()) })
    assert.equal(c.stores.view.getSnapshot().collapsed['workspace:w1'], true)
    assert.equal(c.stores.view.getSnapshot().collapsed['pinned-workspace:w1'], undefined, 'pinned folders use the ordinary workspace fold key')
    await act(async () => { click(document.querySelector('[data-dsh-sc-view-toggle="grouped"]')) })
    await flush(10)
    assert.equal(document.querySelector('[data-dsh-sc-workspace-id]'), null, 'Recent does not render pinned workspace folders')
    await act(async () => { click(document.querySelector('[data-dsh-sc-view-toggle="flat"]')) })
    await flush(10)
    assert.equal(folderToggle().getAttribute('aria-expanded'), 'false', 'ordinary workspace fold state returns with its view')
    assert.equal(c.stores.view.getSnapshot().collapsed['workspace:w1'], true)
    await act(async () => { click(folderToggle()) })
    assert.equal(folderToggle().getAttribute('aria-expanded'), 'true')
    await act(async () => { c.stores.view.set({ ...c.stores.view.getSnapshot(), viewMode: 'grouped', workspaceId: null, pinnedAreaCollapsed: true }) })
    await flush(10)
    assert.equal(header().getAttribute('aria-expanded'), 'false')
    await unmount(root)
    root = await mount(c.element, host)
    assert.equal(c.stores.view.getSnapshot().pinnedAreaCollapsed, true)
    assert.equal(header().getAttribute('aria-expanded'), 'false', 'remount keeps the user-chosen folded state')
  } finally {
    if (root) await unmount(root)
  }
})

test('multiple pinned workspaces keep their custom folder priority across sorts and live updates while sharing counts, folds, and Show more', async () => {
  setupDom({ header: false })
  const c = timeGroupHarness({
    config: { pinWorkspaces: true, pinDragSort: true, previewSessionLimit: '3', timeGroupsMode: 'all' },
    view: { viewMode: 'grouped', workspaceId: null, pinnedWorkspaces: ['w2', 'w1'] },
  })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mountAtFixedNow(c.element, host)
  const groupIds = () => Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-group-section[data-dsh-sc-workspace-id]'))
    .map(node => node.getAttribute('data-dsh-sc-workspace-id'))
  const folder = id => document.querySelector(`.dsh-sc-sidebar .dsh-sc-group-section[data-dsh-sc-workspace-id="${id}"]`)
  try {
    assert.deepEqual(groupIds(), ['w2', 'w1'])
    assert.equal(folder('w2').closest('[data-dsh-sc-folder-time-group]'), null)
    assert.equal(folder('w1').closest('[data-dsh-sc-folder-time-group]'), null)
    assert.equal(document.querySelector('.dsh-sc-pinned-section').querySelector('[data-dsh-sc-workspace-id]'), null)
    assert.equal(folder('w2').querySelector('.dsh-sc-group-pin').getAttribute('aria-pressed'), 'true')
    assert.equal(folder('w1').querySelector('.dsh-sc-group-pin').getAttribute('aria-pressed'), 'true')
    assert.equal(folder('w2').querySelector('.dsh-sc-group-head .dsh-sc-count').textContent.trim(), '2')

    const showMore = folder('w1').querySelector('[data-dsh-sc-show-more]')
    assert.ok(showMore, 'a priority folder keeps the same preview and Show more controls as any folder')
    assert.equal(showMore.querySelector('.dsh-sc-show-more-count').textContent.trim(), '2')
    assert.deepEqual(Array.from(folder('w1').querySelectorAll('.dsh-sc-workspace-group-body .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id')),
      ['wp', 'wt', 'wy', 'ww'], 'the workspace pin stays first and the preview limit applies to the remaining ordinary rows')
    await act(async () => { click(showMore) })
    assert.deepEqual(Array.from(folder('w1').querySelectorAll('.dsh-sc-workspace-group-body .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id')),
      ['wp', 'wt', 'wy', 'ww', 'wm', 'we'])

    await act(async () => { c.stores.view.set({ ...c.stores.view.getSnapshot(), sortBy: 'created' }) })
    await flush(10)
    assert.deepEqual(groupIds(), ['w2', 'w1'], 'ordinary sort mode never reorders priority folders')

    const changed = new Map(c.getStatuses())
    changed.set('g2', { running: true, completionUnread: false, pendingInteraction: undefined })
    changed.set('wt', { running: true, completionUnread: true, pendingInteraction: { kind: 'plan' } })
    c.setStatuses(changed)
    await act(async () => { root.render(React.createElement(c.element.type, { ...c.element.props })) })
    await flush(10)
    assert.deepEqual(groupIds(), ['w2', 'w1'], 'live status and recency changes never reorder priority folders')

    await act(async () => { click(folder('w2').querySelector('.dsh-sc-group-toggle')) })
    await flush(280)
    const collapsedFolder = folder('w2')
    assert.equal(collapsedFolder.querySelector('.dsh-sc-group-toggle').getAttribute('aria-expanded'), 'false')
    assert.equal(collapsedFolder.querySelector('.dsh-sc-group-head .dsh-sc-count').textContent.trim(), '2', 'folding keeps the total count')
    assert.ok(collapsedFolder.querySelector('.dsh-sc-status-hints'), 'folding keeps live status hints')
    assert.equal(collapsedFolder.querySelector('.dsh-sc-workspace-group-body .dsh-sc-row'), null)

    await act(async () => { click(folder('w2').querySelector('.dsh-sc-group-pin')) })
    assert.deepEqual(c.stores.view.getSnapshot().pinnedWorkspaces, ['w1'])
    assert.ok(folder('w2').closest('[data-dsh-sc-folder-time-group]'), 'unpinning returns the folder to its ordinary time bucket')
    assert.ok(folder('w1').closest('[data-dsh-sc-folder-time-group]') === null, 'remaining priority folders keep their custom order')
    assert.equal(document.querySelector('.dsh-sc-group-section[data-dsh-sc-workspace-id]').getAttribute('data-dsh-sc-workspace-id'), 'w1')
  } finally {
    await unmount(root)
  }
})

test('global pinned rows stay title-first without a leading pinned button, keep active unpin on the right, and retain the weak workspace label and rich hover text', async () => {
  setupDom({ header: false })
  const c = createHarness({
    view: {
      pinnedOrder: ['b', 'a', 'c'], pinScopes: { b: 'both', a: 'global', c: 'global' },
      pinnedMixedOrder: ['session:b', 'session:a', 'session:c'],
    },
  })
  c.workspaces.pinnedSessionIds = ['b', 'a', 'c']
  const list = c.getList()
  const longTitle = 'A very long globally pinned session title that should get nearly the entire row'
  c.setList({ ...list, byId: { ...list.byId, a: { ...list.byId.a, displayTitle: longTitle } } })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  const topRows = () => Array.from(document.querySelectorAll('.dsh-sc-pinned-section .dsh-sc-global-pin-row'))
  const refreshNativePins = async () => {
    const current = c.getWorkspaces()
    c.setWorkspaces({ ...current, pinnedSessionIds: [...current.pinnedSessionIds] })
    await act(async () => { root.render(React.createElement(c.element.type, { ...c.element.props })) })
    await flush(10)
  }
  try {
    const rows = topRows()
    assert.deepEqual(rows.map(row => row.getAttribute('data-session-id')), ['b', 'a', 'c'])
    for (const row of rows) {
      assert.equal(row.querySelector('.dsh-sc-row-global-pin'), null, 'the left leading pinned button is gone')
      assert.equal(row.firstElementChild.tagName.toLowerCase(), 'button')
      assert.ok(row.firstElementChild.classList.contains('dsh-sc-row-open'), 'the open/title control starts the row')
      const unpin = row.querySelector('.dsh-sc-row-actions [data-dsh-sc-row-pin="global"]')
      assert.ok(unpin && unpin.classList.contains('dsh-sc-row-action') && unpin.classList.contains('is-active'), 'unpin remains directly available in the regular right action rail')
      assert.equal(unpin.getAttribute('aria-label'), '取消全局置顶')
      assert.equal(unpin.getAttribute('aria-pressed'), 'true')
      assert.deepEqual(Array.from(row.querySelectorAll('.dsh-sc-row-actions .dsh-sc-row-action')).map(button => (
        button.classList.contains('dsh-sc-row-more') ? 'more'
          : button.classList.contains('dsh-sc-row-pin--global') ? 'global' : 'workspace'
      )), ['more', 'workspace', 'global'], 'inactive controls precede today\'s active pins so reserved right padding always ends before the visible rightmost pin')
      for (const absent of ['.dsh-sc-row-time', '.dsh-sc-row-branch', '.dsh-sc-row-snippet', '.dsh-sc-row-state', '.dsh-sc-row-status', '.dsh-sc-row-sub']) {
        assert.equal(row.querySelector(absent), null, `global pinned row stays single-line without ${absent}`)
      }
      const open = row.querySelector('.dsh-sc-row-open')
      const meta = open.lastElementChild
      assert.ok(meta.classList.contains('dsh-sc-row-meta') && meta.previousElementSibling.classList.contains('dsh-sc-row-main'),
        'workspace label is a right-side auxiliary after the flexible title')
    }
    const [dualB, longA, globalC] = rows
    assert.ok(dualB.classList.contains('has-workspace-pin'))
    assert.ok(dualB.querySelector('.dsh-sc-row-actions .dsh-sc-row-pin--workspace').classList.contains('is-active'), 'a dual pin keeps its active workspace button on the right')
    assert.ok(!longA.querySelector('.dsh-sc-row-actions .dsh-sc-row-pin--workspace').classList.contains('is-active'))
    assert.equal(longA.querySelector('.dsh-sc-row-title').textContent, longTitle)
    const longHint = `${longTitle}\n所属工作区: One`
    assert.equal(longA.getAttribute('title'), longHint)
    assert.equal(longA.querySelector('.dsh-sc-row-title').getAttribute('title'), longHint)
    assert.equal(longA.querySelector('.dsh-sc-row-ws').getAttribute('title'), longHint, 'hovering the weakened workspace text still exposes full title and workspace')
    assert.equal(longA.querySelector('.dsh-sc-row-ws').textContent, 'One')
    assert.equal(globalC.querySelector('.dsh-sc-row-ws').textContent, 'Two')
    assert.ok(visualCSS.includes('.dsh-sc-global-pin-row .dsh-sc-row-aux {') && visualCSS.includes('flex: 0 0 auto; max-width: 66px; min-width: 0; margin-left: 4px; gap: 0;') && !visualCSS.includes('.dsh-sc-row-global-pin {'), 'the pinned workspace subtitle keeps its theme styling and a readable capped width without shrinking to a residual fragment')

    await act(async () => { click(longA.querySelector('.dsh-sc-row-actions .dsh-sc-row-pin--global')) })
    await flush(10)
    await refreshNativePins()
    assert.deepEqual(c.calls.unpin, ['a'])
    assert.equal(c.stores.view.getSnapshot().pinScopes.a, undefined)
    assert.deepEqual(topRows().map(row => row.getAttribute('data-session-id')), ['b', 'c'])

    const beforeDualRemove = c.calls.unpin.length
    await act(async () => { click(topRows()[0].querySelector('.dsh-sc-row-actions .dsh-sc-row-pin--global')) })
    await flush(10)
    assert.equal(c.stores.view.getSnapshot().pinScopes.b, 'workspace')
    assert.equal(c.calls.unpin.length, beforeDualRemove, 'removing the global side of a dual pin keeps its native workspace pin')
    assert.deepEqual(topRows().map(row => row.getAttribute('data-session-id')), ['c'])
    assert.equal(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id="b"]').length, 1)
    assert.ok(document.querySelector('.dsh-sc-workspace-group-body .dsh-sc-pinned-item [data-session-id="b"]'), 'b remains at the top of its owning folder')
  } finally {
    await unmount(root)
  }
})

test('folder rows expose live semantic status summaries and keep their shared controls through pin and fold changes', async () => {
  setupDom({ header: false })
  const c = createHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  const folder = id => document.querySelector(`.dsh-sc-group-section[data-dsh-sc-workspace-id="${id}"]`)
  try {
    const w1 = folder('w1')
    const hints1 = w1.querySelector('.dsh-sc-group-head .dsh-sc-status-hints')
    assert.ok(hints1, 'expanded folders show status summaries, not only when collapsed')
    assert.equal(hints1.getAttribute('data-dsh-sc-primary'), 'running', 'running outranks unread when there is no pending item')
    assert.ok(hints1.querySelector('[data-dsh-sc-status-icon="running"]') && hints1.querySelector('[data-dsh-sc-status-icon="unread"]'))
    assert.ok(hints1.textContent.includes('运行中') && hints1.textContent.includes('未读'))
    assert.ok(hints1.getAttribute('title').includes('运行中 1') && hints1.getAttribute('title').includes('未读 1'))
    const w2 = folder('w2')
    const hints2 = w2.querySelector('.dsh-sc-status-hints')
    assert.equal(hints2.getAttribute('data-dsh-sc-primary'), 'pending', 'pending has the highest priority')
    assert.ok(hints2.querySelector('[data-dsh-sc-status-icon="pending"]'))
    assert.ok(hints2.textContent.includes('待确认'))
    assert.equal(w2.querySelector('.dsh-sc-group-head .dsh-sc-count').textContent.trim(), '2')

    await act(async () => { click(w2.querySelector('.dsh-sc-group-pin')) })
    assert.equal(folder('w2').querySelector('.dsh-sc-group-head').classList.contains('has-pinned-workspace'), true)
    assert.ok(folder('w2').querySelector('.dsh-sc-group-folder [data-icon="folder-open"]'))
    assert.equal(folder('w2').querySelector('.dsh-sc-group-pin').classList.contains('is-pinned'), true)
    assert.equal(folder('w1').querySelector('.dsh-sc-group-head').classList.contains('has-pinned-workspace'), false)
    assert.ok(folder('w1').querySelector('.dsh-sc-group-folder [data-icon="folder-open"]'))
    assert.ok(visualCSS.includes('.dsh-sc-group-head.has-pinned-workspace .dsh-sc-group-folder:not(.has-emoji) { color: var(--dsh-sc-accent); }')
      && visualCSS.includes('.dsh-sc-group-section:has(.dsh-sc-row.is-current) > .dsh-sc-group-head .dsh-sc-group-folder:not(.has-emoji) { color: var(--dsh-sc-accent); }')
      && visualCSS.includes('.dsh-sc-group-leading { position: relative; display: inline-flex; flex: none; align-items: center; justify-content: center; width: 16px; height: 20px; color: var(--dsh-sc-secondary); }')
      && !visualCSS.includes('.dsh-sc-group-toggle.is-expanded .dsh-sc-group-folder'),
    'only pinned and current-workspace folder glyphs receive the accent; other folder glyphs inherit the neutral icon slot')
    assert.ok(visualCSS.includes('.dsh-sc-group-actions { display: flex; flex: none;') && !/^\.dsh-sc-group-actions \{[^}]*position: absolute;/m.test(visualCSS),
      'folder actions take a stable flex slot so they never cover the title')

    await act(async () => { click(folder('w2').querySelector('.dsh-sc-group-toggle')) })
    await flush(280)
    assert.ok(folder('w2').querySelector('.dsh-sc-group-folder [data-icon="folder-close"]'), 'collapsed pinned folder uses the closed folder glyph')
    assert.equal(folder('w2').querySelector('.dsh-sc-group-head .dsh-sc-count').textContent.trim(), '2', 'expanded and collapsed folders display the same session total')
    assert.ok(folder('w2').querySelector('.dsh-sc-status-hints'), 'status summary survives folding')
    assert.equal(folder('w2').querySelector('.dsh-sc-collapse').classList.contains('is-collapsed'), true)

    await act(async () => { click(folder('w2').querySelector('.dsh-sc-group-pin')) })
    assert.equal(folder('w2').querySelector('.dsh-sc-group-head').classList.contains('has-pinned-workspace'), false)
    assert.ok(folder('w2').querySelector('.dsh-sc-group-head .dsh-sc-count'), 'the ordinary folder keeps its shared row after unpinning')
  } finally {
    await unmount(root)
  }
})

test('activity region uses the shared title, semantic status icons, and non-redundant subtitle with detailed state only in its tooltip', async () => {
  setupDom({ header: false })
  const c = createHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  try {
    const dock = document.querySelector('[data-dsh-sc-dock]')
    assert.equal(dock.querySelector('.dsh-sc-region-title').textContent, '活动会话')
    assert.ok(dock.querySelector('.dsh-sc-dock-head').classList.contains('dsh-sc-region-header'))
    assert.equal(dock.querySelector('.dsh-sc-region-icon [data-dsh-sc-status-icon]').getAttribute('data-dsh-sc-status-icon'), 'pending')
    const counts = dock.querySelector('.dsh-sc-dock-counts')
    assert.equal(counts.getAttribute('data-dsh-sc-primary'), 'pending')
    for (const tone of ['running', 'pending', 'unread']) {
      assert.ok(counts.querySelector(`.dsh-sc-dock-count--${tone} [data-dsh-sc-status-icon="${tone}"]`))
    }
    assert.ok(counts.querySelector('.dsh-sc-dock-count--running .dsh-sc-dock-count-name').textContent.includes('运行中'))
    const pending = dock.querySelector('.dsh-sc-dock-row[data-session-id="c"]')
    assert.ok(pending.querySelector('.dsh-sc-dock-row-status[data-dsh-sc-status-icon="pending"]'))
    const meta = pending.querySelector('.dsh-sc-dock-row-meta').textContent
    assert.ok(meta.includes('Two'), 'subtitle keeps the owning workspace')
    assert.equal(meta.includes('等待审批'), false, 'subtitle does not repeat the detailed state already conveyed by the semantic icon')
    assert.ok(meta.length > 'Two'.length, 'default subtitle still includes relative time')
    const tooltip = pending.getAttribute('title')
    assert.ok(tooltip.includes('Gamma') && tooltip.includes('等待审批') && tooltip.includes('Two') && tooltip.includes('更新时间：'), 'tooltip supplements the exact waiting state, workspace, and time')
    assert.ok(visualCSS.includes('max-height: min(28vh, 200px)') && visualCSS.includes('overflow-y: auto; scrollbar-width: thin;'), 'activity list remains internally scrollable within its bounded footer footprint')
    assert.ok(visualCSS.includes('.dsh-sc-dock-row-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; line-height: 20px; font-weight: 400; }'))
    assert.ok(visualCSS.includes('.dsh-sc-dock-row { padding-top: var(--dsh-sc-dock-row-pad-y, 4px); padding-bottom: var(--dsh-sc-dock-row-pad-y, 4px); }'))
  } finally {
    await unmount(root)
  }
})

test('right-click color entry points open one palette dialog without inline color buttons and apply theme-tinted backgrounds with clear and recent choices', async () => {
  setupDom({ header: false })
  const c = createHarness()
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  const colorButton = text => Array.from(document.querySelectorAll('button')).find(button => button.textContent.trim() === text)
  const option = (key, recent = false) => document.querySelector(
    `[data-dsh-sc-color-picker] .dsh-sc-color-grid${recent ? '.dsh-sc-color-grid--recent' : ':not(.dsh-sc-color-grid--recent)'} [data-dsh-sc-color-option="${key}"]`,
  )
  const openFromNativeMenu = async target => {
    await act(async () => {
      c.stores.dialog.set({ ...c.stores.dialog.getSnapshot(), colorTarget: target })
    })
  }
  try {
    assert.equal(document.querySelector('.dsh-sc-color-filter-btn'), null, 'no color filter control appears before any surface is colored')
    const rowA = () => document.querySelector('.dsh-sc-sidebar .dsh-sc-row[data-session-id="a"]')
    assert.equal(document.querySelector('.dsh-sc-row-color'), null, 'low-frequency session coloring is not placed in the row action rail')
    assert.equal(document.querySelector('.dsh-sc-group-color'), null, 'low-frequency folder coloring is not placed in folder actions')
    await openFromNativeMenu({ kind: 'session', id: 'a', title: 'Alpha' })
    assert.deepEqual(c.stores.dialog.getSnapshot().colorTarget, { kind: 'session', id: 'a', title: 'Alpha' })
    let picker = document.querySelector('[data-dsh-sc-color-picker="a"]')
    assert.ok(picker && picker.getAttribute('data-dsh-sc-color-kind') === 'session')
    assert.equal(picker.querySelector('.dsh-sc-color-picker-name').textContent, 'Alpha')
    assert.equal(picker.querySelector('.dsh-sc-color-picker-sub').textContent, '当前无背景颜色')
    assert.deepEqual(Array.from(picker.querySelectorAll('.dsh-sc-color-grid:not(.dsh-sc-color-grid--recent) [data-dsh-sc-color-option]')).map(node => node.getAttribute('data-dsh-sc-color-option')),
      ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'])
    await act(async () => { click(option('red')) })
    assert.equal(c.stores.colors.getSnapshot().sessions.a, 'red')
    assert.deepEqual(c.stores.colors.getSnapshot().recent, ['red'])
    assert.equal(c.stores.dialog.getSnapshot().colorTarget, null)
    assert.ok(rowA().classList.contains('dsh-sc-has-tint') && rowA().classList.contains('dsh-sc-tint-red'))
    assert.ok(document.querySelector('.dsh-sc-color-filter-btn[data-dsh-sc-color-filter="all"]'), 'the color filter becomes available once a color exists')

    await openFromNativeMenu({ kind: 'session', id: 'a', title: 'Alpha' })
    picker = document.querySelector('[data-dsh-sc-color-picker="a"]')
    assert.equal(picker.querySelector('.dsh-sc-color-picker-sub').textContent, '当前：红色')
    assert.deepEqual(Array.from(picker.querySelectorAll('.dsh-sc-color-grid--recent [data-dsh-sc-color-option]')).map(node => node.getAttribute('data-dsh-sc-color-option')), ['red'])
    await act(async () => { click(option('blue')) })
    assert.equal(c.stores.colors.getSnapshot().sessions.a, 'blue')
    assert.deepEqual(c.stores.colors.getSnapshot().recent, ['blue', 'red'])
    assert.ok(rowA().classList.contains('dsh-sc-tint-blue') && !rowA().classList.contains('dsh-sc-tint-red'))
    await openFromNativeMenu({ kind: 'session', id: 'a', title: 'Alpha' })
    await act(async () => { click(colorButton('无背景颜色')) })
    assert.equal(c.stores.colors.getSnapshot().sessions.a, undefined)
    assert.ok(!rowA().classList.contains('dsh-sc-has-tint'))
    assert.deepEqual(c.stores.colors.getSnapshot().recent, ['blue', 'red'], 'clearing one surface does not erase recent palette choices')

    const workspaceSection = () => document.querySelector('.dsh-sc-sidebar .dsh-sc-group-section[data-dsh-sc-workspace-id="w2"]')
    assert.equal(workspaceSection().querySelector('.dsh-sc-group-color'), null)
    await openFromNativeMenu({ kind: 'workspace', id: 'w2', title: 'Two' })
    picker = document.querySelector('[data-dsh-sc-color-picker="w2"]')
    assert.ok(picker && picker.getAttribute('data-dsh-sc-color-kind') === 'workspace')
    assert.equal(document.querySelector('[data-dsh-sc-color-picker="w2"] .dsh-sc-color-picker-name').textContent, 'Two')
    await act(async () => { click(option('green')) })
    assert.equal(c.stores.colors.getSnapshot().workspaces.w2, 'green')
    assert.ok(workspaceSection().classList.contains('dsh-sc-has-tint') && workspaceSection().classList.contains('dsh-sc-tint-green'))
    assert.equal(workspaceSection().querySelector('.dsh-sc-row[data-session-id="c"]').classList.contains('dsh-sc-has-tint'), false,
      'grouped descendants inherit the folder surface through the section instead of stacking a second direct row tint')

    await act(async () => { c.stores.folders.set({ folders: [{ id: 'focus', name: 'Focus', sessionIds: ['b'] }] }) })
    await flush(10)
    const folderSection = () => document.querySelector('.dsh-sc-group-section[data-dsh-sc-folder-id="focus"]')
    assert.ok(folderSection())
    assert.equal(folderSection().querySelector('.dsh-sc-group-color'), null)
    let allowed = true
    await act(async () => {
      const event = new dom.window.MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      allowed = folderSection().querySelector('.dsh-sc-group-head').dispatchEvent(event)
    })
    assert.equal(allowed, false, 'right-clicking a custom folder is handled instead of opening a browser menu')
    assert.deepEqual(c.stores.dialog.getSnapshot().colorTarget, { kind: 'folder', id: 'focus', title: 'Focus' })
    picker = document.querySelector('[data-dsh-sc-color-picker="focus"]')
    assert.ok(picker && picker.getAttribute('data-dsh-sc-color-kind') === 'folder')
    assert.equal(picker.querySelector('.dsh-sc-color-picker-name').textContent, 'Focus')
    await act(async () => { click(option('purple')) })
    assert.equal(c.stores.colors.getSnapshot().folders.focus, 'purple')
    assert.equal(c.stores.colors.getSnapshot().workspaces.w2, 'green', 'folder color is stored independently from workspace color')
    assert.ok(folderSection().classList.contains('dsh-sc-has-tint') && folderSection().classList.contains('dsh-sc-tint-purple'))
  } finally {
    await unmount(root)
  }
})

test('color filter combines with status and view state, separates grouped folders and recent rows, and clears through the empty-state action', async () => {
  setupDom({ header: false })
  const initialColors = {
    sessions: { a: 'red', c: 'red' },
    workspaces: { w2: 'green' },
    folders: { focus: 'yellow' },
    recent: ['red', 'green', 'yellow'],
  }
  const c = createHarness({ colors: initialColors })
  c.stores.folders.set({ folders: [{ id: 'focus', name: 'Focus', sessionIds: ['d'] }] })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  const rowIds = () => Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id'))
  const groupIds = () => Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-group-section[data-dsh-sc-workspace-id]')).map(node => node.getAttribute('data-dsh-sc-workspace-id'))
  const filterButton = () => document.querySelector('.dsh-sc-color-filter-btn')
  const chooseColor = async key => {
    await act(async () => { click(filterButton()) })
    await act(async () => { click(document.querySelector(`[data-menu-item="color-filter:${key}"]`)) })
    await flush(10)
  }
  try {
    assert.ok(filterButton() && filterButton().getAttribute('data-dsh-sc-color-filter') === 'all')
    await act(async () => { click(filterButton()) })
    assert.ok(document.querySelector('[data-menu-item="color-filter:red"]'))
    assert.ok(document.querySelector('[data-menu-item="color-filter:green"]'))
    assert.ok(document.querySelector('[data-menu-item="color-filter:yellow"]'))
    assert.equal(document.querySelector('[data-menu-item="color-filter:blue"]'), null, 'colors not currently assigned are omitted')
    assert.ok(document.querySelector('[data-menu-item="color-filter:red"]').textContent.includes('2'))
    await act(async () => { click(document.querySelector('[data-menu-item="color-filter:red"]')) })
    assert.equal(c.stores.view.getSnapshot().colorFilter, 'red')
    assert.deepEqual(rowIds().sort(), ['a', 'c'])
    assert.deepEqual(groupIds().sort(), ['w1', 'w2'])
    assert.equal(filterButton().getAttribute('data-dsh-sc-color-filter'), 'red')
    assert.ok(filterButton().getAttribute('aria-label').includes('红色'))

    await act(async () => { click(document.querySelector('#dsh-sc-filter-pending')) })
    assert.equal(c.stores.view.getSnapshot().filter, 'pending')
    assert.deepEqual(rowIds(), ['c'], 'color filtering combines with the existing status filter')
    await act(async () => { click(document.querySelector('#dsh-sc-filter-all')) })
    await flush(10)
    assert.deepEqual(rowIds().sort(), ['a', 'c'])

    await chooseColor('green')
    assert.equal(c.stores.view.getSnapshot().colorFilter, 'green')
    assert.deepEqual(rowIds(), [], 'a red session override does not match the green workspace beneath it')
    assert.ok(document.querySelector('.dsh-sc-empty-clear'), 'an empty color result offers the existing clear-filters action')
    assert.ok(document.querySelector('.dsh-sc-empty-text').textContent.length > 0)
    await act(async () => { click(document.querySelector('.dsh-sc-empty-clear')) })
    await flush(10)
    assert.equal(c.stores.view.getSnapshot().colorFilter, 'all')
    assert.deepEqual(rowIds().sort(), ['a', 'b', 'c', 'd'])

    await chooseColor('yellow')
    assert.deepEqual(rowIds(), ['d'], 'uncolored sessions inherit their custom folder color')
    assert.deepEqual(groupIds(), [], 'no workspace group is kept for a folder-only color match')
    assert.ok(document.querySelector('.dsh-sc-group-section[data-dsh-sc-folder-id="focus"]').classList.contains('dsh-sc-tint-yellow'))

    await act(async () => { click(document.querySelector('[data-dsh-sc-view-toggle="grouped"]')) })
    await flush(10)
    assert.equal(c.stores.view.getSnapshot().viewMode, 'flat')
    assert.equal(c.stores.view.getSnapshot().colorFilter, 'all', 'Recent starts with its own unfiltered color context')
    assert.deepEqual(rowIds().sort(), ['a', 'b', 'c', 'd'])
    const recentRow = id => document.querySelector(`.dsh-sc-sidebar .dsh-sc-row[data-session-id="${id}"]`)
    assert.ok(recentRow('a').classList.contains('dsh-sc-tint-red'))
    assert.ok(recentRow('c').classList.contains('dsh-sc-tint-red'), 'direct session color overrides inherited workspace tint in Recent')
    assert.ok(recentRow('d').classList.contains('dsh-sc-tint-yellow'), 'Recent rows carry the inherited custom-folder tint as a direct surface')
    assert.equal(recentRow('b').classList.contains('dsh-sc-has-tint'), false)

    await act(async () => { click(document.querySelector('[data-dsh-sc-view-toggle="flat"]')) })
    await flush(10)
    assert.equal(c.stores.view.getSnapshot().viewMode, 'grouped')
    assert.equal(c.stores.view.getSnapshot().colorFilter, 'yellow', 'returning to workspaces restores the grouped color filter')
    assert.deepEqual(rowIds(), ['d'])
  } finally {
    await unmount(root)
  }
})

test('color tags persist through the dedicated storage key and remain theme-aware translucent tint variables', () => {
  setupDom({ header: false })
  dom.window.localStorage.removeItem(core.STORAGE.colors)
  const first = core.createStore(core.STORAGE.colors, core.normalizeColorState())
  first.set(core.setColorRecord({}, 'session', 'persisted', 'teal'))
  const reopened = core.createStore(core.STORAGE.colors, core.normalizeColorState())
  assert.deepEqual(core.normalizeColorState(reopened.getSnapshot()).sessions, { persisted: 'teal' })
  assert.ok(core.STORAGE.colors.includes('colors'))
  for (const key of core.COLOR_KEYS) {
    assert.ok(visualCSS.includes(`.dsh-sc-tint-${key} { --dsh-sc-tint:`), `missing translucent palette token ${key}`)
  }
  assert.ok(visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row.dsh-sc-has-tint {') && visualCSS.includes('background-color: color-mix(in srgb, var(--dsh-sc-tint) 8%, transparent);'))
  assert.ok(visualCSS.includes('.dsh-sc-group-section.dsh-sc-has-tint > .dsh-sc-group-head {') && visualCSS.includes('background-color: color-mix(in srgb, var(--dsh-sc-tint) 7%, transparent);'))
  assert.ok(visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row.dsh-sc-has-tint.is-current,') && visualCSS.includes('background-color: color-mix(in srgb, var(--dsh-sc-tint) 9%, var(--dsh-sc-hover));'), 'selected tinted rows keep their tint over the neutral hover surface')
  assert.ok(visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row.dsh-sc-has-tint.is-located {') && visualCSS.includes('box-shadow: inset 0 0 0 2px var(--dsh-sc-accent);'), 'tinted located rows keep the accent highlight ring')
})

test('provider icons follow live composer selection, durable projections, and the optional setting without inventing badges or leaking observations', async () => {
  setupDom({ header: false })
  let snapshot = { current: { provider: 'opencode-go', model: 'deepseek-v4-flash' } }
  const firstListeners = new Set()
  const firstStore = {
    getSnapshot: () => snapshot,
    subscribe: listener => { firstListeners.add(listener); return () => firstListeners.delete(listener) },
  }
  let directory = { store: firstStore, load: async () => undefined }
  let resolveCalls = []
  const modelDirectories = {
    directoryFor: id => {
      resolveCalls.push(id)
      if (id === 'a') return directory
      throw new Error('no retained selector scope')
    },
  }
  const baseList = {
    phase: 'ready',
    ids: ['a', 'b', 'c', 'd'],
    byId: {
      a: { id: 'a', displayTitle: 'Alpha', updatedAt: NOW - 60_000, running: false, blank: false, retainedBy: { mainView: 1 },
        projectionValues: { modelSelection: { next: { provider: 'anthropic', model: 'claude-opus-5-durable' } } } },
      b: { id: 'b', displayTitle: 'Beta', updatedAt: NOW - 120_000, running: false, blank: false, retainedBy: {},
        projectionValues: { modelSelection: { next: { provider: 'anthropic', model: 'claude-opus-5' } } } },
      c: { id: 'c', displayTitle: 'Gamma', updatedAt: NOW - 180_000, running: false, blank: false, retainedBy: {},
        projectionValues: { provider: { provider: 'dsh-magpie-connect', model: 'opencode-go/deepseek-v4.1-flash' } } },
      d: { id: 'd', displayTitle: 'Delta', updatedAt: NOW - 240_000, running: false, blank: false, retainedBy: {} },
    },
    projectionsBySession: {},
  }
  const form = statefulForm({ providerIcons: true })
  const c = createHarness({ form, liveConfig: true, list: baseList, modelDirectories })
  const host = document.getElementById('native-parent').nextElementSibling
  const root = await mount(c.element, host)
  const row = id => document.querySelector(`.dsh-sc-sidebar .dsh-sc-row[data-session-id="${id}"]`)
  const badge = id => row(id).querySelector('.dsh-sc-provider-badge')
  try {
    assert.ok(resolveCalls.includes('a'))
    assert.equal(firstListeners.size, 1, 'only the retained open session selector is observed')
    assert.equal(badge('a').getAttribute('data-dsh-sc-provider'), 'opencode-go')
    assert.equal(badge('a').getAttribute('data-dsh-sc-model'), 'deepseek-v4-flash')
    assert.equal(badge('a').getAttribute('role'), 'img')
    assert.equal(badge('a').getAttribute('title'), 'opencode-go · deepseek-v4-flash', 'tooltip carries the exact unlocalized provider and model ids')
    assert.ok(badge('a').getAttribute('aria-label').includes('opencode-go · deepseek-v4-flash'))
    assert.ok(badge('a').querySelector('[data-sub-brand="deepseek"]'), 'OpenCode route keeps its primary mark and adds DeepSeek as the vendor corner mark')
    assert.equal(row('a').querySelector('.dsh-sc-row-title').textContent, 'Alpha', 'the badge never replaces or mutates the session title')
    assert.equal(badge('b').getAttribute('data-dsh-sc-provider'), 'anthropic')
    assert.equal(badge('b').getAttribute('title'), 'anthropic · claude-opus-5')
    assert.equal(badge('b').querySelector('[data-sub-brand]'), null, 'same-brand Claude and Anthropic stay a single logo')
    assert.equal(badge('c').getAttribute('title'), 'dsh-magpie-connect · opencode-go/deepseek-v4.1-flash')
    assert.ok(badge('c').querySelector('[data-sub-brand="deepseek"]') && badge('c').querySelector('[data-transit-brand="opencode"]'), 'a gateway can express route, transit platform, and model vendor')
    assert.equal(row('d').querySelector('.dsh-sc-provider-badge'), null, 'rows without evidence keep their original title and no blank icon slot')
    assert.equal(document.querySelectorAll('.dsh-sc-provider-badge').length, 3)
    assert.ok(document.querySelectorAll('.dsh-sc-provider-badge svg').length >= 4)

    await act(async () => { await form.set('providerIcons', false) })
    await flush(10)
    assert.equal(document.querySelectorAll('.dsh-sc-provider-badge').length, 0)
    assert.equal(firstListeners.size, 0, 'turning the optional switch off releases the selector subscription')
    assert.equal(row('a').querySelector('.dsh-sc-row-title').textContent, 'Alpha')
    assert.equal(form.getSnapshot().value.providerIcons, false)
    await act(async () => { await form.set('providerIcons', true) })
    await flush(10)
    assert.equal(document.querySelectorAll('.dsh-sc-provider-badge').length, 3)
    assert.equal(firstListeners.size, 1, 'turning it back on re-subscribes without reloading the plugin')

    await act(async () => {
      snapshot = { current: { provider: 'claude', model: 'claude-opus-5' } }
      for (const listener of [...firstListeners]) listener()
    })
    await flush(10)
    assert.equal(badge('a').getAttribute('data-dsh-sc-provider'), 'claude')
    assert.equal(badge('a').getAttribute('data-dsh-sc-model'), 'claude-opus-5')
    assert.equal(badge('a').getAttribute('title'), 'claude · claude-opus-5')
    assert.equal(badge('a').querySelector('[data-sub-brand]'), null, 'a live vendor change redraws without a stale secondary mark')
    assert.equal(badge('b').getAttribute('data-dsh-sc-provider'), 'anthropic', 'live updates only affect the observed open session')

    await act(async () => {
      snapshot = { current: null }
      for (const listener of [...firstListeners]) listener()
    })
    await flush(10)
    assert.equal(badge('a').getAttribute('data-dsh-sc-provider'), 'anthropic')
    assert.equal(badge('a').getAttribute('data-dsh-sc-model'), 'claude-opus-5-durable')
    assert.equal(badge('a').getAttribute('title'), 'anthropic · claude-opus-5-durable', 'an unverifiable or empty selector falls back to durable selection')

    const secondListeners = new Set()
    const secondStore = {
      getSnapshot: () => ({ current: { provider: 'deepseek', model: 'deepseek-v4-pro' } }),
      subscribe: listener => { secondListeners.add(listener); return () => secondListeners.delete(listener) },
    }
    directory = { store: secondStore, load: async () => undefined }
    c.setList({ ...baseList })
    await act(async () => {
      c.stores.toast.set({ message: '', tone: 'info', seq: 1 })
      root.render(c.element)
    })
    await flush(10)
    assert.equal(firstListeners.size, 0, 'the retired scope store is unsubscribed on re-resolution')
    assert.equal(secondListeners.size, 1, 'a replacement store for the same session is observed')
    assert.equal(badge('a').getAttribute('data-dsh-sc-provider'), 'deepseek')
    assert.equal(badge('a').getAttribute('title'), 'deepseek · deepseek-v4-pro')

    const movedList = {
      ...baseList,
      byId: {
        ...baseList.byId,
        a: { ...baseList.byId.a, retainedBy: {} },
        b: { ...baseList.byId.b, retainedBy: { mainView: 1 } },
      },
    }
    c.setList(movedList)
    await act(async () => {
      c.stores.toast.set({ message: '', tone: 'info', seq: 2 })
      root.render(c.element)
    })
    await flush(10)
    assert.equal(secondListeners.size, 0, 'leaving the observed session releases its subscription')
    assert.equal(badge('a').getAttribute('data-dsh-sc-provider'), 'anthropic', 'the previous session drops its unverifiable live value and uses its own durable projection')
    assert.equal(badge('b').getAttribute('data-dsh-sc-provider'), 'anthropic')
    assert.equal(badge('b').getAttribute('data-dsh-sc-model'), 'claude-opus-5')
    assert.equal(document.querySelectorAll('.dsh-sc-provider-badge').length, 3)
  } finally {
    await unmount(root)
  }
})

test('local search ignores IME-composing Escape and clear returns focus for immediate typing', async () => {
  setupDom({ header: false })
  const c = createHarness({ config: { animations: false } })
  const root = await mount(c.element, document.getElementById('native-parent').nextElementSibling)
  const rowIds = () => Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]'))
    .map(node => node.getAttribute('data-session-id'))
  const composingKey = (element, key, init) => {
    const event = new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
    element.dispatchEvent(event)
    return event
  }
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await flush(30)
    const field = document.querySelector('.dsh-sc-search-input')
    assert.equal(document.activeElement, field)
    await act(async () => { input(field, 'Beta') })
    assert.deepEqual(rowIds(), ['b'])

    let bubbled = 0
    const watch = () => { bubbled += 1 }
    document.addEventListener('keydown', watch)
    try {
      for (const [name, init] of [['composition flag', { isComposing: true }], ['legacy 229', { keyCode: 229, which: 229 }]]) {
        let event
        await act(async () => { event = composingKey(field, 'Escape', init) })
        await flush(0)
        assert.equal(event.defaultPrevented, false, name + ': composing Escape must not be intercepted')
        assert.equal(document.querySelector('.dsh-sc-search-input'), field, name + ': search stays open')
        assert.equal(field.value, 'Beta', name + ': the IME query is not cleared')
        assert.deepEqual(rowIds(), ['b'], name + ': the filtered list is unchanged')
        assert.equal(document.activeElement, field, name + ': the IME keeps input focus')
      }
      assert.equal(bubbled, 2, 'composing Escape reaches the browser instead of being swallowed')
    } finally {
      document.removeEventListener('keydown', watch)
    }

    let plain
    await act(async () => { plain = composingKey(field, 'Escape', {}) })
    await flush(10)
    assert.equal(plain.defaultPrevented, true, 'ordinary Escape still closes search')
    assert.equal(document.querySelector('.dsh-sc-search-input'), null)
    assert.deepEqual(rowIds(), ['a', 'b', 'c', 'd'])
    assert.equal(document.activeElement, document.querySelector('.dsh-sc-search-toggle'))

    await act(async () => { click(document.querySelector('.dsh-sc-search-toggle')) })
    await flush(20)
    const second = document.querySelector('.dsh-sc-search-input')
    const originalFocus = second.focus.bind(second)
    const focusCalls = []
    second.focus = options => { focusCalls.push(options); originalFocus(options) }
    await act(async () => { input(second, 'Beta') })
    assert.deepEqual(rowIds(), ['b'])
    const clear = document.querySelector('.dsh-sc-search-clear')
    assert.ok(clear)
    assert.equal(clear.getAttribute('aria-label'), '清除搜索内容')
    await act(async () => { clear.focus() })
    assert.equal(document.activeElement, clear)
    // Native Enter/Space activation on a button dispatches a detail-0 click.
    await act(async () => { clear.click() })
    assert.equal(document.querySelector('.dsh-sc-search-input'), second, 'clear keeps the field mounted')
    assert.equal(second.value, '')
    assert.deepEqual(rowIds(), ['a', 'b', 'c', 'd'], 'clearing restores the full list')
    assert.equal(document.querySelector('.dsh-sc-search-clear'), null)
    assert.equal(document.activeElement, second, 'keyboard clear hands focus back to the field')
    assert.deepEqual(focusCalls, [{ preventScroll: true }], 'focus returns without scrolling the list')
    await act(async () => { input(second, 'Gamma') })
    assert.equal(second.value, 'Gamma', 'the same field accepts the next query immediately')
    assert.deepEqual(rowIds(), ['c'])
    assert.equal(document.activeElement, second)

    await act(async () => { click(document.querySelector('.dsh-sc-search-clear')) })
    assert.equal(second.value, '')
    assert.deepEqual(rowIds(), ['a', 'b', 'c', 'd'])
    assert.equal(document.activeElement, second, 'pointer clear also hands focus back to the field')
    assert.equal(focusCalls.length, 2)
    assert.deepEqual(focusCalls[1], { preventScroll: true })
    await act(async () => { input(second, 'Delta') })
    assert.deepEqual(rowIds(), ['d'], 'typing continues to filter after both clear paths')
  } finally {
    await unmount(root)
  }
})

test('inline rename ignores IME-composing keys until composition ends', async () => {
  setupDom({ header: false })
  const c = createHarness({ config: { animations: false } })
  const renames = []
  c.services.sessions.using = async (id, _options, operation) => {
    const result = await operation({
      binding: { session: { rename: async title => { renames.push({ id, title }); return { ok: true } } } },
    })
    return result ?? { ok: true }
  }
  const root = await mount(c.element, document.getElementById('native-parent').nextElementSibling)
  try {
    const title = document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-title')
    await act(async () => { title.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true, cancelable: true })) })
    await flush(2)
    const editor = document.querySelector('.dsh-sc-rename-input')
    assert.ok(editor)
    assert.equal(document.activeElement, editor)
    await act(async () => { input(editor, 'Alpha 拼音候选') })

    let bubbled = 0
    const watch = () => { bubbled += 1 }
    document.addEventListener('keydown', watch)
    try {
      for (const init of [{ isComposing: true }, { keyCode: 229, which: 229 }]) {
        let event
        await act(async () => {
          event = new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init })
          editor.dispatchEvent(event)
        })
        await flush(0)
        assert.equal(event.defaultPrevented, false, 'composing Escape is not prevented')
        assert.equal(document.querySelector('.dsh-sc-rename-input'), editor, 'composing Escape does not cancel rename')
        assert.equal(editor.value, 'Alpha 拼音候选')
        assert.equal(document.activeElement, editor)
        assert.deepEqual(renames, [])
      }
      assert.equal(bubbled, 2, 'the input method key bubbles out instead of being swallowed')
      const composingEnter = new dom.window.KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
      await act(async () => { editor.dispatchEvent(composingEnter) })
      await flush(5)
      assert.equal(composingEnter.defaultPrevented, false)
      assert.equal(document.querySelector('.dsh-sc-rename-input'), editor, 'Enter during composition does not save the rename')
      assert.deepEqual(renames, [])
    } finally {
      document.removeEventListener('keydown', watch)
    }

    await act(async () => { keydown(editor, 'Escape') })
    await flush(5)
    assert.equal(document.querySelector('.dsh-sc-rename-input'), null, 'ordinary Escape still cancels rename')
    assert.deepEqual(renames, [])
  } finally {
    await unmount(root)
  }
})

test('English filter tabs use real short labels with a wider breakpoint while keeping full accessible names', async () => {
  const english = { subscribe: () => () => {}, bind: () => key => core.DICTS.en[key] ?? key }
  setupDom({ header: false })
  const c = createHarness({ locale: english, config: { animations: false } })
  const root = await mount(c.element, document.getElementById('native-parent').nextElementSibling)
  try {
    const tabs = document.querySelector('.dsh-sc-filter-tabs')
    assert.ok(tabs.classList.contains('is-en'), 'the English dictionary opts into the wider narrow-layout rules')
    const tab = name => document.querySelector('.dsh-sc-filter-tab--' + name)
    for (const [name, full, short, title] of [
      ['all', 'All', 'All', 'All 4'],
      ['running', 'Running', 'Run', 'Running 1'],
      ['pending', 'Pending', 'Wait', 'Pending 1'],
      ['unread', 'Unread', 'New', 'Unread 1'],
    ]) {
      const button = tab(name)
      assert.equal(button.querySelector('.dsh-sc-tab-label-full').textContent, full)
      assert.equal(button.querySelector('.dsh-sc-tab-label-short').textContent, short)
      assert.equal(button.querySelector('.dsh-sc-tab-label-short').getAttribute('aria-hidden'), 'true')
      assert.equal(button.getAttribute('aria-label'), title, 'the full word and count stay in the accessible name')
      assert.equal(button.getAttribute('title'), title, 'the full word and count stay in the title')
    }
    assert.ok(visualCSS.includes('@container (max-width: 300px) {\n  .dsh-sc-filter-tabs.is-en .dsh-sc-tab { gap: 2px; padding-inline: 1px; }\n}'), 'English buys space from gaps before shortening')
    assert.ok(visualCSS.includes('@container (max-width: 281px) {\n  .dsh-sc-filter-tabs.is-en .dsh-sc-tab-label-full { display: none; }\n  .dsh-sc-filter-tabs.is-en .dsh-sc-tab-label-short { display: inline; }\n}'), 'English switches to real short words only when full words no longer fit')
    await act(async () => { click(tab('running')) })
    assert.equal(c.stores.view.getSnapshot().filter, 'running')
    assert.equal(tab('running').getAttribute('aria-pressed'), 'true')
  } finally {
    await unmount(root)
  }

  setupDom({ header: false })
  const chinese = createHarness({ config: { animations: false } })
  const zhRoot = await mount(chinese.element, document.getElementById('native-parent').nextElementSibling)
  try {
    assert.equal(document.querySelector('.dsh-sc-filter-tabs').classList.contains('is-en'), false, 'Chinese keeps its original breakpoints')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--running .dsh-sc-tab-label-full').textContent, '运行中')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--running .dsh-sc-tab-label-short').textContent, '运行')
    assert.equal(document.querySelector('.dsh-sc-filter-tab--running').getAttribute('title'), '运行中 1')
  } finally {
    await unmount(zhRoot)
  }
})

test('workspace trigger slots can shrink and coarse-pointer rows keep 28px targets with pins reachable from More', async () => {
  assert.ok(visualCSS.includes('.dsh-sc-workspace-menu > :has(.dsh-sc-workspace-btn) { flex: 0 1 auto; min-width: 0; max-width: 100%; }'), 'the Menu wrapper around the workspace trigger shrinks with the row')
  assert.ok(visualCSS.includes('.dsh-sc-workspace-btn > :not(.dsh-sc-workspace-name) { flex: none; }'), 'the workspace glyph and chevron never compress')
  assert.ok(visualCSS.includes('@media (hover: none), (pointer: coarse) {'), 'coarse-pointer rules cover hover-none and coarse primary pointers')
  assert.ok(visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row .dsh-sc-row-open { align-self: stretch; min-height: var(--dsh-sc-row-height, 32px); }'), 'the real open target fills the visual row height')
  assert.ok(visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row .dsh-sc-row-action { width: 28px; height: 28px; opacity: 1; pointer-events: auto; }'), 'coarse-pointer row actions use 28px hit targets')
  assert.ok(visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row:not(:has(.dsh-sc-row-action[data-dsh-sc-row-pin]:focus-visible)) .dsh-sc-row-action[data-dsh-sc-row-pin]:not(.is-active) {\n    width: 0; opacity: 0; pointer-events: none;\n  }'), 'inactive pins fold into More unless they own keyboard focus')
  assert.equal(visualCSS.includes('.dsh-sc-sidebar .dsh-sc-row-action[data-dsh-sc-row-pin]:not(.is-active) { display: inline-flex; }'), false, 'the old always-visible coarse pin rail is gone')

  setupDom({ header: false })
  const c = createHarness({ config: { animations: false } })
  const root = await mount(c.element, document.getElementById('native-parent').nextElementSibling)
  try {
    const row = document.querySelector('.dsh-sc-row[data-session-id="a"]')
    await act(async () => { click(row.querySelector('.dsh-sc-row-more')) })
    const items = Array.from(row.querySelectorAll('[data-menu-item]'))
    const item = id => items.find(node => node.getAttribute('data-menu-item') === id)
    assert.ok(item('pin:global') && item('pin:workspace'), 'inactive quick pins stay reachable from the row More menu')
    await act(async () => { click(item('pin:workspace')) })
    await flush(5)
    assert.deepEqual(c.calls.pin, ['a'])
    assert.equal(c.stores.view.getSnapshot().pinScopes.a, 'workspace')
  } finally {
    await unmount(root)
  }
})
