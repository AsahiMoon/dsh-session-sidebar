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
vm.runInNewContext(fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8'), {
  window: clientWindow,
  console, Date, setInterval, clearInterval, setTimeout, clearTimeout,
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
        type: 'text', className: 'test-menu-search', value: search.value || '', placeholder: search.label || '',
        onChange: event => search.onChange?.(event.target.value),
      }) : null,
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

function setupDom() {
  document.body.innerHTML = ''
  document.head.innerHTML = ''
  const native = document.createElement('div')
  native.id = 'native-parent'
  const slot = document.createElement('div')
  slot.setAttribute('data-slot', 'sidebar.workspaces')
  slot.innerHTML = '<div class="native-workspace-browser">Native browser</div>'
  const header = document.createElement('header')
  header.setAttribute('data-sidebar-workspace-header', '')
  header.innerHTML = '<button type="button" aria-label="Search" aria-expanded="false">search</button><input type="text" tabindex="-1" aria-label="Native search">'
  slot.appendChild(header)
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
  const conversationHeader = document.createElement('header')
  conversationHeader.setAttribute('data-window-drag', '')
  conversationHeader.innerHTML = '<div data-conversation-header-leading=""></div>'
  const conversation = document.createElement('div')
  conversation.setAttribute('data-conversation-content', '')
  const scroller = document.createElement('div')
  scroller.setAttribute('data-conversation-scroll', '')
  conversation.appendChild(scroller)
  conversationRoot.appendChild(conversationHeader)
  conversationRoot.appendChild(conversation)
  const overlay = document.createElement('div')
  overlay.setAttribute('data-shell-overlay', '')
  document.body.appendChild(conversationRoot)
  document.body.appendChild(overlay)
  const container = document.createElement('div')
  document.body.appendChild(container)
  return { container, slot }
}

function externalStore(initial) {
  let state = initial
  const listeners = new Set()
  return {
    getSnapshot: () => state,
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
    set: next => {
      state = next
      for (const listener of [...listeners]) listener()
    },
  }
}

async function flush(ms = 0) {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })
}

function resetGroupDiagnostics() {
  for (const key of Object.keys(core.GROUP_DIAGNOSTICS)) core.GROUP_DIAGNOSTICS[key] = 0
}

function input(element, value) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set
  setter.call(element, value)
  element.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  element.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
}

function makeFixture(def = {}) {
  const now = Date.now()
  const ws = []
  const ids = []
  const byId = {}
  const statuses = new Map()
  let seq = 0
  if (Array.isArray(def.items)) {
    for (const [index, item] of def.items.entries()) {
      const sessionIds = []
      for (const id of item.sessionIds || []) {
        ids.push(id)
        sessionIds.push(id)
        byId[id] = {
          id,
          displayTitle: item.titles?.[id] || `Session ${id}`,
          updatedAt: now - (++seq) * 60_000,
          gitBranch: 'feature/expansion-test',
          blank: false,
          retainedBy: id === (def.currentId || ids[0]) ? { mainView: 1 } : {},
          running: Boolean(def.runningIds?.includes(id)),
        }
        statuses.set(id, {
          running: Boolean(def.runningIds?.includes(id)),
          completionUnread: Boolean(def.unreadIds?.includes(id)),
          pendingInteraction: def.pendingIds?.includes(id) ? { kind: 'approval' } : undefined,
        })
      }
      ws.push({
        workspaceId: item.workspaceId,
        title: item.title || item.workspaceId,
        path: item.path || `C:/work/${item.workspaceId}`,
        sessionIds,
      })
    }
  }
  else {
    const workspaceCount = def.workspaces || 1
    const total = def.total || workspaceCount * (def.perWorkspace || 5)
    const perWorkspace = Math.ceil(total / workspaceCount)
    for (let w = 0; w < workspaceCount; w++) {
      const workspaceId = `w${String(w).padStart(3, '0')}`
      const sessionIds = []
      for (let j = 0; j < perWorkspace && seq < total; j++) {
        const id = `s${String(seq).padStart(5, '0')}`
        ids.push(id)
        sessionIds.push(id)
        byId[id] = {
          id,
          displayTitle: `Session ${seq} workspace ${w}`,
          updatedAt: now - (seq + 1) * 60_000,
          gitBranch: `feature/topic-${w % 7}`,
          blank: false,
          retainedBy: id === (def.currentId || ids[0]) ? { mainView: 1 } : {},
          running: Boolean(def.runningIds?.includes(id)),
        }
        statuses.set(id, {
          running: Boolean(def.runningIds?.includes(id)),
          completionUnread: Boolean(def.unreadIds?.includes(id)),
          pendingInteraction: def.pendingIds?.includes(id) ? { kind: 'approval' } : undefined,
        })
        seq++
      }
      ws.push({
        workspaceId,
        title: def.titleFor ? def.titleFor(w) : `Workspace ${w}`,
        path: def.pathFor ? def.pathFor(w) : `C:/work/${workspaceId}`,
        sessionIds,
      })
    }
  }
  const workspaces = {
    items: ws,
    archivedSessionIds: [],
    pinnedSessionIds: Array.isArray(def.pinnedSessionIds) ? [...def.pinnedSessionIds] : [],
  }
  const list = { phase: 'ready', ids, byId, projectionsBySession: {} }
  const collapsed = def.collapsed !== undefined
    ? def.collapsed
    : Object.fromEntries(ws.map(item => [`workspace:${item.workspaceId}`, true]))
  const preview = def.preview ?? 5
  const timeGroupsMode = def.timeGroupsMode || 'all'
  const overrides = {
    previewSessionLimit: String(preview),
    animations: false,
    timeGroupsMode,
    pinSessions: true,
    ...(def.config || {}),
  }
  const configValue = core.normalizeConfig(overrides)
  const formSnapshot = { status: 'ready', value: configValue, writable: true, revision: 1, base: {}, user: overrides }
  const form = {
    getSnapshot: () => formSnapshot,
    subscribe: () => () => {},
    set: async () => true,
    unset: async () => true,
    mutate: async () => true,
  }
  dom.window.localStorage.clear()
  dom.window.localStorage.setItem(core.STORAGE.view, JSON.stringify({
    viewMode: 'grouped',
    workspaceId: null,
    sortBy: 'updated',
    filter: 'all',
    collapsed,
    ...(def.view || {}),
  }))
  if (def.tabs) dom.window.localStorage.setItem(core.STORAGE.tabs, JSON.stringify(def.tabs))
  const { container, slot } = setupDom()
  const listStore = externalStore(list)
  const statusStore = externalStore(statuses)
  const workspaceStore = externalStore(workspaces)
  const blockedPin = new Set(def.blockedPin || [])
  const blockedCreate = new Set(def.blockedCreate || [])
  const remoteAccess = {
    source(kind, id, action) {
      if (kind === 'session' && (action === 'workspace/pinSession' || action === 'workspace/unpinSession')) {
        return { getSnapshot: () => !blockedPin.has(id), subscribe: () => () => {} }
      }
      if (kind === 'workspace' && action === 'session/create') {
        return { getSnapshot: () => !blockedCreate.has(id), subscribe: () => () => {} }
      }
      return null
    },
  }
  const services = {
    locale: {
      register: () => noop,
      bind: () => key => core.DICTS.zh[key] ?? key,
      subscribe: () => noop,
      getSnapshot: () => ({}),
    },
    contextMenus: { register: () => noop, open: noop },
    sessions: {
      list: { getSnapshot: () => listStore.getSnapshot(), subscribe: listStore.subscribe },
      subagentAddress: () => undefined,
    },
    uiSession: { sessionStatus: { getSnapshot: () => statusStore.getSnapshot(), subscribe: statusStore.subscribe } },
    workspaces: { list: { getSnapshot: () => workspaceStore.getSnapshot(), subscribe: workspaceStore.subscribe } },
    uiWorkspace: {
      openSession: noop, pinSession: noop, unpinSession: noop,
      archiveSession: async () => {}, unarchiveSession: async () => {},
      cancelSession: noop, stopSession: noop, pickDirectory: async () => null,
      openWorkspace: async () => {}, startSession: noop,
    },
    remote: { session: {}, subagents: {} },
    remoteAccess,
  }
  const registrations = []
  const disposers = []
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
    effect: callback => {
      const dispose = callback()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    get: name => services[name],
  }
  plugin.apply(ctx)
  const footer = registrations.find(entry => entry.options.name === 'sidebar.footer.action')
  assert.ok(footer, 'footer registration is present')
  const injected = footer.options.inject()
  const stores = injected.stores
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
  const root = createRoot(container)
  const api = {
    def, ws, ids, byId, config: configValue, services, stores, props, container, slot,
    blockedPin, blockedCreate,
    async mount() {
      await act(async () => { root.render(React.createElement(core.SessionControlRuntime, props)) })
      await flush(0)
      await flush(0)
    },
    async setStatuses(next) { await act(async () => { statusStore.set(next) }) },
    setList(next) { listStore.set(next) },
    async setCurrent(id) {
      await act(async () => {
        const current = listStore.getSnapshot()
        const nextById = { ...current.byId }
        for (const [sessionId, summary] of Object.entries(nextById)) {
          const retainedBy = { ...(summary.retainedBy || {}) }
          if (sessionId === id) retainedBy.mainView = 1
          else delete retainedBy.mainView
          nextById[sessionId] = { ...summary, retainedBy }
        }
        listStore.set({ ...current, byId: nextById })
      })
    },
    async touchView(extra = {}) { await act(async () => { stores.view.set({ ...stores.view.getSnapshot(), ...extra }) }) },
    async click(element) {
      assert.ok(element, 'expected clickable element')
      await act(async () => {
        element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
      })
    },
    rowIds() {
      return Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]'))
        .map(node => node.getAttribute('data-session-id'))
    },
    group(id) {
      return document.querySelector(`.dsh-sc-group-section[data-dsh-sc-workspace-id="${id}"]`)
    },
    groupToggle(id) {
      return api.group(id)?.querySelector(':scope > .dsh-sc-group-head .dsh-sc-group-toggle')
    },
    async dispose() {
      await act(async () => { root.unmount() })
      for (const dispose of disposers.reverse()) {
        try { dispose?.() } catch {}
      }
    },
  }
  return api
}

test('workspace expansion starts unmounted, animates an already-visible fold, and top-level reopen does not mount folded groups', async () => {
  const fx = makeFixture({ total: 100, workspaces: 10, preview: 5 })
  try {
    await fx.mount()
    assert.equal(document.querySelectorAll('.dsh-sc-group-section').length, 10)
    assert.equal(fx.rowIds().length, 0, 'initially folded workspace groups do not mount rows')
    assert.equal(document.querySelector('.dsh-sc-workspace-group-body'), null)

    const arrow = document.querySelector('.dsh-sc-workspace-collapse-toggle')
    await fx.click(arrow)
    await flush(0)
    assert.equal(fx.stores.view.getSnapshot().workspacesCollapsed, true)
    assert.equal(document.querySelector('.dsh-sc-folder-time-groups'), null, 'the top-level fold unmounts the workspace body')
    await fx.click(arrow)
    await flush(0)
    assert.equal(fx.stores.view.getSnapshot().workspacesCollapsed, false)
    assert.equal(document.querySelectorAll('.dsh-sc-group-section').length, 10)
    assert.equal(fx.rowIds().length, 0, 'reopening the top region does not mount still-folded workspace children')
    assert.equal(document.querySelector('.dsh-sc-workspace-group-body'), null)

    await fx.click(fx.groupToggle('w000'))
    const previewRows = () => fx.group('w000').querySelectorAll('.dsh-sc-row[data-session-id]')
    assert.equal(previewRows().length, 5)
    assert.equal(fx.groupToggle('w000').getAttribute('aria-expanded'), 'true')
    assert.ok(fx.group('w000').querySelector('.dsh-sc-workspace-group-body'))

    await fx.click(fx.groupToggle('w000'))
    const collapsing = fx.group('w000').querySelector('.dsh-sc-collapse.is-collapsed')
    assert.ok(collapsing)
    assert.equal(collapsing.getAttribute('aria-hidden'), 'true')
    assert.equal(collapsing.hasAttribute('inert'), true)
    assert.equal(collapsing.querySelectorAll('.dsh-sc-row[data-session-id]').length, 5, 'the already-visible fold keeps its rows for the close animation')
    await flush(280)
    assert.equal(fx.group('w000').querySelectorAll('.dsh-sc-collapse.is-collapsed .dsh-sc-row[data-session-id]').length, 0, 'rows leave after the fold animation')
    assert.equal(fx.group('w000').querySelector('.dsh-sc-workspace-group-body'), null)

    await fx.click(fx.groupToggle('w000'))
    assert.equal(previewRows().length, 5, 'reopening remounts the visible preview rows')
    await fx.click(arrow)
    await flush(0)
    await fx.click(arrow)
    await flush(0)
    assert.equal(previewRows().length, 5, 'top-level reopen remounts expanded groups that still have their open fold state')
  } finally {
    await fx.dispose()
  }
})

test('steady workspace folds reuse row metadata and only inspect preview rows for dynamic state', async () => {
  const fx = makeFixture({ total: 400, workspaces: 20, preview: 5 })
  try {
    await fx.mount()
    for (let i = 0; i < 2; i++) {
      await fx.click(fx.groupToggle('w000'))
      await flush(280)
    }
    assert.equal(fx.rowIds().length, 0)

    resetGroupDiagnostics()
    await fx.click(fx.groupToggle('w000'))
    let d = core.GROUP_DIAGNOSTICS
    assert.equal(fx.rowIds().length, 5)
    assert.equal(d.groupMetaRowVisits, 0, 'steady expansion does not rebuild per-group row metadata')
    assert.equal(d.folderTimeGroupRowVisits, 0, 'steady expansion does not re-collect folder-time bucket counts')
    assert.equal(d.buildTimeGroupRowVisits, 0, 'grouped-all never builds the unused flat time projection')
    assert.equal(d.signatureRowVisits, 5, 'dynamic signature state visits only the visible preview rows')
    assert.equal(d.pinPermissionChecks, 5, 'signature and rendered rows share one per-row permission lookup per render')
    assert.ok(d.signatureCalls <= 20, 'signature checks stay proportional to group count, not session count')

    resetGroupDiagnostics()
    await fx.click(fx.groupToggle('w000'))
    d = core.GROUP_DIAGNOSTICS
    assert.equal(d.groupMetaRowVisits, 0)
    assert.equal(d.folderTimeGroupRowVisits, 0)
    assert.equal(d.buildTimeGroupRowVisits, 0)
    assert.equal(d.signatureRowVisits, 0, 'a hidden group does not scan its rows for signature state')
    assert.equal(fx.group('w000').querySelectorAll('.dsh-sc-collapse.is-collapsed .dsh-sc-row[data-session-id]').length, 5)
    await flush(280)
    assert.equal(fx.rowIds().length, 0)
  } finally {
    await fx.dispose()
  }
})

test('single-workspace time groups reuse bucket rows across time-fold toggles', async () => {
  const fx = makeFixture({
    total: 120, workspaces: 1, preview: 5, timeGroupsMode: 'single',
    view: { workspaceId: 'w000' },
  })
  try {
    await fx.mount()
    assert.ok(fx.rowIds().length > 0, 'single-workspace rows are visible')
    resetGroupDiagnostics()
    const firstHead = () => document.querySelector('.dsh-sc-time-group .dsh-sc-time-head.has-toggle')
    const head = firstHead()
    assert.ok(head)
    await fx.click(head)
    let d = core.GROUP_DIAGNOSTICS
    assert.equal(d.buildTimeGroupBuilds, 0, 'folding a time bucket does not rebuild time groups')
    assert.equal(d.buildTimeGroupRowVisits, 0)
    await flush(280)
    await fx.click(firstHead())
    d = core.GROUP_DIAGNOSTICS
    assert.equal(d.buildTimeGroupBuilds, 0, 'reopening a time bucket reuses its cached groups')
    assert.equal(d.buildTimeGroupRowVisits, 0)
    assert.ok(fx.rowIds().length > 0)
  } finally {
    await fx.dispose()
  }
})

test('workspace switcher data is built only while open and reused across search and unrelated folds', async () => {
  const fx = makeFixture({
    total: 60, workspaces: 12, preview: 5,
    titleFor: w => `Shared title ${w % 3}`,
    pathFor: w => `C:/work/${['alpha', 'beta', 'gamma'][w % 3]}/${w}/repo`,
  })
  try {
    await fx.mount()
    resetGroupDiagnostics()
    assert.equal(core.GROUP_DIAGNOSTICS.workspaceMenuBuilds, 0)
    assert.equal(core.GROUP_DIAGNOSTICS.pathSuffixBuilds, 0)
    const button = document.querySelector('.dsh-sc-workspace-btn')
    await fx.click(button)
    assert.equal(core.GROUP_DIAGNOSTICS.workspaceMenuBuilds, 1)
    assert.equal(core.GROUP_DIAGNOSTICS.workspaceMenuRows, 12)
    assert.equal(core.GROUP_DIAGNOSTICS.pathSuffixBuilds, 1)
    assert.equal(document.querySelectorAll('[data-menu-item^="ws:w"]').length, 12)
    const search = document.querySelector('.test-menu-search')
    assert.ok(search)
    await act(async () => { input(search, 'beta') })
    assert.equal(core.GROUP_DIAGNOSTICS.workspaceMenuBuilds, 1, 'typing in the open menu does not rebuild menu rows')
    assert.equal(core.GROUP_DIAGNOSTICS.pathSuffixBuilds, 1, 'typing in the open menu does not recompute suffixes')
    assert.equal(document.querySelectorAll('[data-menu-item^="ws:w"]').length, 4)
    await fx.click(button)
    await fx.click(fx.groupToggle('w000'))
    assert.equal(core.GROUP_DIAGNOSTICS.workspaceMenuBuilds, 1)
    assert.equal(core.GROUP_DIAGNOSTICS.pathSuffixBuilds, 1)
    await fx.click(button)
    assert.equal(core.GROUP_DIAGNOSTICS.workspaceMenuBuilds, 1, 'reopening an unchanged menu reuses its cached rows and suffixes')
    assert.equal(core.GROUP_DIAGNOSTICS.pathSuffixBuilds, 1)
    assert.equal(document.querySelector('.test-menu-search').value, '')
    assert.equal(document.querySelectorAll('[data-menu-item^="ws:w"]').length, 12)
  } finally {
    await fx.dispose()
  }
})

test('workspace folds do not rebuild unchanged vertical tabs or the active dock', async () => {
  const fx = makeFixture({
    total: 16, workspaces: 2, preview: 5, runningIds: ['s00001'],
    config: { tabsLayout: 'left', sessionTabs: true, dockDisplayMode: 'always' },
    tabs: { ids: ['s00000', 's00001', 's00002'] },
  })
  try {
    await fx.mount()
    assert.ok(document.querySelector('.dsh-sc-vtabs'), 'the vertical tab strip is enabled')
    assert.ok(document.querySelector('.dsh-sc-dock'), 'the dock is enabled')
    assert.equal(document.querySelectorAll('.dsh-sc-vtab[data-dsh-sc-vtab]').length, 3)
    assert.equal(document.querySelectorAll('.dsh-sc-dock-row').length, 1)
    resetGroupDiagnostics()

    await fx.click(fx.groupToggle('w000'))
    assert.equal(fx.rowIds().length, 5)
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 0, 'folding a workspace does not rerender the memoized tab strip')
    assert.equal(core.GROUP_DIAGNOSTICS.dockRenders, 0, 'folding a workspace does not rerender the memoized dock')
    await fx.click(fx.groupToggle('w000'))
    await flush(280)
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabsRenders, 0)
    assert.equal(core.GROUP_DIAGNOSTICS.dockRenders, 0)

    await fx.click(document.querySelector('.dsh-sc-dock-toggle'))
    assert.equal(fx.stores.dock.getSnapshot().collapsed, true)
    assert.ok(core.GROUP_DIAGNOSTICS.dockRenders >= 1, 'the dock still rerenders for its own fold state')
    const dockRenders = core.GROUP_DIAGNOSTICS.dockRenders
    await fx.click(document.querySelector('.dsh-sc-vtabs-toggle'))
    assert.ok(core.GROUP_DIAGNOSTICS.verticalTabsRenders >= 1, 'the tab strip still rerenders for its own fold state')
    assert.ok(document.querySelector('.dsh-sc-vtabs').classList.contains('is-collapsed'))
    assert.equal(core.GROUP_DIAGNOSTICS.dockRenders, dockRenders, 'an unrelated tab fold leaves the dock untouched')
  } finally {
    await fx.dispose()
  }
})

test('dynamic pin/create permissions, state summaries, current row, and Show more invalidate only what rendered', async () => {
  const fx = makeFixture({ total: 16, workspaces: 2, preview: 5 })
  const blockedPin = fx.blockedPin
  const blockedCreate = fx.blockedCreate
  try {
    await fx.mount()
    await fx.click(fx.groupToggle('w000'))
    const group = () => fx.group('w000')
    const row = id => group().querySelector(`.dsh-sc-row[data-session-id="${id}"]`)
    const pinButtons = id => row(id)?.querySelectorAll('[data-dsh-sc-row-pin]').length || 0
    assert.equal(group().querySelectorAll('.dsh-sc-row[data-session-id]').length, 5)
    assert.equal(pinButtons('s00000'), 2)
    assert.ok(group().querySelector('.dsh-sc-group-new'), 'session creation starts permitted')

    blockedPin.add('s00000')
    blockedPin.add('s00007')
    resetGroupDiagnostics()
    await fx.touchView()
    await flush(0)
    let d = core.GROUP_DIAGNOSTICS
    assert.equal(pinButtons('s00000'), 0, 'a dynamic pin denial updates the visible row')
    assert.equal(pinButtons('s00001'), 2, 'unrelated rows keep their pin controls')
    assert.equal(d.pinPermissionChecks, 5, 'only the five rendered preview rows consult the dynamic pin source')
    assert.equal(d.groupMetaRowVisits, 0)

    blockedCreate.add('w000')
    resetGroupDiagnostics()
    await fx.touchView()
    await flush(0)
    assert.equal(group().querySelector('.dsh-sc-group-new'), null, 'a dynamic create denial removes the workspace action')
    assert.equal(core.GROUP_DIAGNOSTICS.sessionCreatePermissionChecks, 2, 'the two workspace groups share one per-render permission cache')
    blockedCreate.delete('w000')
    await fx.click(group().querySelector('.dsh-sc-show-more'))
    assert.equal(group().querySelectorAll('.dsh-sc-row[data-session-id]').length, 8)
    assert.equal(group().querySelector('.dsh-sc-show-more'), null)
    assert.equal(pinButtons('s00005'), 2)
    assert.equal(pinButtons('s00007'), 0, 'a hidden row permission is checked when Show more makes it visible')

    blockedPin.delete('s00000')
    blockedPin.delete('s00007')
    resetGroupDiagnostics()
    await fx.touchView()
    await flush(0)
    assert.equal(pinButtons('s00000'), 2)
    assert.equal(pinButtons('s00007'), 2)
    assert.equal(core.GROUP_DIAGNOSTICS.pinPermissionChecks, 8, 'an expanded preview shares permission checks across all eight rows')

    await fx.setCurrent('s00003')
    await flush(0)
    assert.ok(document.querySelector('.dsh-sc-row[data-session-id="s00003"].is-current'))
    assert.equal(document.querySelector('.dsh-sc-row[data-session-id="s00000"].is-current'), null, 'current-row change invalidates the cached group content')

    const nextStatuses = new Map()
    for (const id of fx.ids) nextStatuses.set(id, { running: id === 's00002', completionUnread: false, pendingInteraction: undefined })
    await fx.setStatuses(nextStatuses)
    await flush(0)
    const header = group().querySelector(':scope > .dsh-sc-group-head')
    assert.ok(header.querySelector('.dsh-sc-status-hints'), 'status summaries refresh from cached group metadata')
    assert.ok(header.textContent.includes('运行中'))

    await fx.click(fx.groupToggle('w000'))
    await flush(280)
    assert.equal(fx.rowIds().length, 0)
    await fx.click(fx.groupToggle('w000'))
    assert.equal(group().querySelectorAll('.dsh-sc-row[data-session-id]').length, 5, 'folding an expanded preview resets it to the preview limit')
    assert.equal(pinButtons('s00000'), 2)
  } finally {
    await fx.dispose()
  }
})

test('nested workspace folds keep parent and child signatures independent', async () => {
  const fx = makeFixture({
    items: [
      { workspaceId: 'parent', title: 'Parent', path: 'C:/work/parent', sessionIds: ['p0', 'p1', 'p2', 'p3', 'p4'] },
      { workspaceId: 'child', title: 'Child', path: 'C:/work/parent/child', sessionIds: ['c0', 'c1', 'c2', 'c3', 'c4'] },
      { workspaceId: 'other', title: 'Other', path: 'C:/work/other', sessionIds: ['o0'] },
    ],
    preview: 3,
    timeGroupsMode: 'off',
    collapsed: { 'workspace:parent': true, 'workspace:child': true, 'workspace:other': true },
  })
  try {
    await fx.mount()
    assert.equal(fx.rowIds().length, 0)
    assert.equal(document.querySelectorAll('.dsh-sc-group-section').length, 2, 'the nested child is not a top-level row before its parent opens')
    for (let i = 0; i < 2; i++) {
      await fx.click(fx.groupToggle('parent'))
      await flush(280)
    }
    resetGroupDiagnostics()
    await fx.click(fx.groupToggle('parent'))
    let d = core.GROUP_DIAGNOSTICS
    assert.equal(fx.rowIds().length, 3, 'opening the parent mounts only its own preview rows, not the folded child rows')
    assert.equal(fx.group('child').querySelectorAll('.dsh-sc-row[data-session-id]').length, 0)
    assert.equal(fx.groupToggle('child').getAttribute('aria-expanded'), 'false')
    assert.equal(d.groupMetaRowVisits, 0)
    assert.equal(d.folderTimeGroupRowVisits, 0)
    assert.equal(d.signatureRowVisits, 3, 'only the visible parent preview rows are checked dynamically')

    resetGroupDiagnostics()
    await fx.click(fx.groupToggle('child'))
    d = core.GROUP_DIAGNOSTICS
    assert.equal(fx.group('child').querySelectorAll('.dsh-sc-row[data-session-id]').length, 3, 'the child renders its own preview once opened')
    assert.equal(fx.rowIds().length, 6)
    assert.ok(d.signatureRowVisits <= 6, 'parent and child each account for their visible preview rows only')
    assert.equal(d.groupMetaRowVisits, 0)

    await fx.click(fx.groupToggle('parent'))
    assert.equal(fx.group('parent').querySelectorAll('.dsh-sc-row[data-session-id]').length, 6, 'all visible rows stay mounted through the close animation')
    await flush(280)
    assert.equal(fx.rowIds().length, 0)
    await fx.click(fx.groupToggle('parent'))
    assert.equal(fx.group('child').querySelectorAll('.dsh-sc-row[data-session-id]').length, 3, 'the child keeps its independent open fold state')
    assert.equal(fx.rowIds().length, 6)
  } finally {
    await fx.dispose()
  }
})
