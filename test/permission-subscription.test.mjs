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

// The sidebar refreshes its clock through one 60s interval. Capture only that
// interval so tests can fire deterministic ticks without waiting or mocking
// real timers; every other timer keeps working for the React harness.
const realSetInterval = globalThis.setInterval
const realClearInterval = globalThis.clearInterval
const clockIntervals = new Map()
let nextClockInterval = 1
function captureInterval(callback, ms) {
  if (ms === 60_000) {
    const id = nextClockInterval++
    clockIntervals.set(id, callback)
    return id
  }
  return realSetInterval(callback, ms)
}
function releaseInterval(id) {
  if (clockIntervals.delete(id)) return
  realClearInterval(id)
}

// client.js runs in a VM sharing this Date object, so overriding Date.now also
// drives its clock ticks and its initial useState(() => Date.now()) snapshot.
let clockNow = Date.now()
Date.now = () => clockNow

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
  console, Date, setInterval: captureInterval, clearInterval: releaseInterval, setTimeout, clearTimeout,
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

function makeHarness(def = {}) {
  const now = clockNow
  const workspaceCount = def.workspaces || 1
  const total = def.total || workspaceCount * (def.perWorkspace || 5)
  const perWorkspace = Math.ceil(total / workspaceCount)
  const ws = []
  const ids = []
  const byId = {}
  const statuses = new Map()
  let seq = 0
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
        running: false,
      }
      statuses.set(id, { running: false, completionUnread: false, pendingInteraction: undefined })
      seq++
    }
    ws.push({
      workspaceId,
      title: `Workspace ${w}`,
      path: `C:/work/${workspaceId}`,
      sessionIds,
    })
  }
  const workspaces = { items: ws, archivedSessionIds: [], pinnedSessionIds: [] }
  const list = { phase: 'ready', ids, byId, projectionsBySession: {} }
  const collapsed = def.collapsed !== undefined ? def.collapsed : Object.fromEntries(ws.map(item => [`workspace:${item.workspaceId}`, true]))
  const preview = def.preview ?? 5
  const overrides = {
    previewSessionLimit: String(preview),
    animations: false,
    timeGroupsMode: def.timeGroupsMode || 'all',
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
  const { container, slot } = setupDom()
  const listStore = externalStore(list)
  const statusStore = externalStore(statuses)
  const workspaceStore = externalStore(workspaces)
  const blockedPin = new Set(def.blockedPin || [])
  const blockedCreate = new Set(def.blockedCreate || [])
  // Identity-stable observable permission sources, like remoteAccess in the
  // installed host: reading the same kind/id/action returns the same object,
  // subscribe registers a listener and the returned function releases it.
  const permissionStats = { subscribes: 0, unsubscribes: 0, active: 0 }
  const permissionStores = new Map()
  const permissionKey = (kind, id, action) => `${kind}\u0000${id}\u0000${action}`
  const makePermissionStore = (kind, id, action, value) => {
    let state = value
    const listeners = new Set()
    const source = { getSnapshot: () => state }
    if (def.sourceSubscribe !== false) {
      source.subscribe = listener => {
        permissionStats.subscribes += 1
        permissionStats.active += 1
        listeners.add(listener)
        return () => {
          if (!listeners.delete(listener)) return
          permissionStats.unsubscribes += 1
          permissionStats.active -= 1
        }
      }
    }
    return {
      source,
      getSnapshot: () => state,
      set(next) {
        state = next
        for (const listener of [...listeners]) listener()
      },
      setSilent(next) { state = next },
      listenerCount: () => listeners.size,
    }
  }
  const permissionStoreFor = (kind, id, action) => {
    const key = permissionKey(kind, id, action)
    let store = permissionStores.get(key)
    if (!store) {
      const allowed = kind === 'session' ? !blockedPin.has(id) : !blockedCreate.has(id)
      store = makePermissionStore(kind, id, action, allowed)
      permissionStores.set(key, store)
    }
    return store
  }
  const remoteAccess = def.noRemoteAccess ? undefined : {
    source(kind, id, action) {
      if (kind === 'session' && (action === 'workspace/pinSession' || action === 'workspace/unpinSession')) {
        return permissionStoreFor(kind, id, action).source
      }
      if (kind === 'workspace' && action === 'session/create') {
        return permissionStoreFor(kind, id, action).source
      }
      return null
    },
  }
  let localeState = { language: 'zh' }
  const localeListeners = new Set()
  const locale = {
    register: () => noop,
    bind: () => key => core.DICTS[localeState.language === 'en' ? 'en' : 'zh'][key] ?? key,
    subscribe: listener => { localeListeners.add(listener); return () => { localeListeners.delete(listener) } },
    getSnapshot: () => localeState,
  }
  const services = {
    locale,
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
  const renderRoot = (wide = props.wide) => React.createElement(core.SessionControlRuntime, { ...props, wide })
  const api = {
    def, ws, ids, byId, config: configValue, services, stores, props, container, slot,
    blockedPin, blockedCreate, permissionStats, permissionStores, permissionStoreFor,
    async mount() {
      await act(async () => { root.render(renderRoot()) })
      await flush(0)
      await flush(0)
    },
    async setWide(value) {
      props.wide = value
      await act(async () => { root.render(renderRoot(value)) })
      await flush(0)
    },
    // Advance the fake wall clock and fire the sidebar's own 60s interval, just
    // like a real timer tick would after the same elapsed time.
    async tick(ms = 60_000) {
      clockNow += ms
      await act(async () => {
        for (const callback of [...clockIntervals.values()]) callback()
      })
      await flush(0)
    },
    async setLocale(language) {
      localeState = { language }
      await act(async () => { for (const listener of [...localeListeners]) listener() })
      await flush(0)
    },
    async setList(next) {
      await act(async () => { listStore.set(next) })
      await flush(0)
    },
    // Permission-only publication: no list, status, workspace or view store is
    // touched. The host observable notifies its subscribers directly.
    async setPermission(kind, id, action, allowed) {
      if (kind === 'session') {
        if (allowed) blockedPin.delete(id)
        else blockedPin.add(id)
      } else if (allowed) {
        blockedCreate.delete(id)
      } else {
        blockedCreate.add(id)
      }
      const store = permissionStoreFor(kind, id, action)
      await act(async () => { store.set(allowed) })
      await flush(0)
    },
    async setPinAllowed(id, allowed, pinned = false) {
      await api.setPermission('session', id, pinned ? 'workspace/unpinSession' : 'workspace/pinSession', allowed)
    },
    async setCreateAllowed(workspaceId, allowed) {
      await api.setPermission('workspace', workspaceId, 'session/create', allowed)
    },
    setSilentPermission(kind, id, action, allowed) {
      if (kind === 'session') {
        if (allowed) blockedPin.delete(id)
        else blockedPin.add(id)
      } else if (allowed) {
        blockedCreate.delete(id)
      } else {
        blockedCreate.add(id)
      }
      permissionStoreFor(kind, id, action).setSilent(allowed)
    },
    replacePermission(kind, id, action) {
      const key = permissionKey(kind, id, action)
      const previous = permissionStoreFor(kind, id, action)
      const next = makePermissionStore(kind, id, action, previous.getSnapshot())
      permissionStores.set(key, next)
      return { previous, next }
    },
    activePermissionSources() {
      return [...permissionStores.values()].filter(store => store.listenerCount() > 0).length
    },
    async touchView(extra = {}) {
      await act(async () => { stores.view.set({ ...stores.view.getSnapshot(), ...extra }) })
      await flush(0)
    },
    row(id) {
      return document.querySelector(`.dsh-sc-row[data-session-id="${id}"]`)
    },
    time(id) {
      return api.row(id)?.querySelector('.dsh-sc-row-time')
    },
    group(id) {
      return document.querySelector(`.dsh-sc-group-section[data-dsh-sc-workspace-id="${id}"]`)
    },
    sidebar() {
      return document.querySelector('.dsh-sc-sidebar')
    },
    portalRoot() {
      return document.querySelector('[data-dsh-session-control-root]')
    },
    rowIds() {
      return Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]'),
        node => node.getAttribute('data-session-id'))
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

const CONFIG = { dockDisplayMode: 'hidden', timeGroupsMode: 'all' }

test('visible permission publications update only the affected pin and create controls and then settle', async () => {
  clockNow = new Date(2030, 2, 31, 12, 0, 0).getTime()
  const fx = makeHarness({ total: 16, workspaces: 2, preview: 5, collapsed: {}, config: CONFIG })
  const pinButtons = id => fx.row(id)?.querySelectorAll('[data-dsh-sc-row-pin]').length || 0
  const group = id => fx.group(id)
  try {
    await fx.mount()
    assert.equal(pinButtons('s00000'), 2)
    assert.equal(pinButtons('s00001'), 2)
    assert.ok(group('w000').querySelector('.dsh-sc-group-new'), 'session creation starts permitted')
    assert.ok(group('w001').querySelector('.dsh-sc-group-new'))
    assert.equal(fx.row('s00007'), undefined, 'preview keeps hidden rows unrendered')
    assert.ok(fx.activePermissionSources() >= 2, 'the runtime subscribes to the permissions it renders')

    resetGroupDiagnostics()
    await fx.setPinAllowed('s00000', false)
    let d = core.GROUP_DIAGNOSTICS
    assert.equal(pinButtons('s00000'), 0, 'a denied pin source hides the pin control immediately')
    assert.equal(pinButtons('s00001'), 2, 'unrelated rows keep their pin controls')
    assert.equal(d.enabledRuntimeRenders, 1, 'one permission publication renders the runtime once')
    assert.equal(d.sidebarRenders, 1)
    assert.equal(d.groupCacheMisses, 1, 'only the affected group signature changes')
    assert.equal(d.groupCacheHits, 1, 'the unaffected group keeps its cached element')
    assert.equal(d.groupMetaBuilds, 0, 'permission changes rebuild no group metadata')
    assert.equal(d.pinPermissionChecks, 10, 'two open groups re-check their five preview rows')
    assert.equal(d.sessionCreatePermissionChecks, 2)
    assert.equal(d.sessionRowRenders, 1, 'only the row whose pin permission changed re-renders')

    resetGroupDiagnostics()
    await fx.setCreateAllowed('w000', false)
    d = core.GROUP_DIAGNOSTICS
    assert.equal(group('w000').querySelector('.dsh-sc-group-new'), null, 'a denied create source removes the workspace action')
    assert.ok(group('w001').querySelector('.dsh-sc-group-new'), 'other workspaces keep their create action')
    assert.equal(d.enabledRuntimeRenders, 1)
    assert.equal(d.groupCacheMisses, 1)
    assert.equal(d.groupCacheHits, 1)
    assert.equal(d.groupMetaBuilds, 0)
    assert.equal(d.pinPermissionChecks, 10)
    assert.equal(d.sessionCreatePermissionChecks, 2)

    resetGroupDiagnostics()
    await fx.setPinAllowed('s00000', true)
    d = core.GROUP_DIAGNOSTICS
    assert.equal(pinButtons('s00000'), 2, 'a restored pin source brings the pin control back')
    assert.equal(d.groupCacheMisses, 1)
    assert.equal(d.groupCacheHits, 1)
    assert.equal(d.groupMetaBuilds, 0)

    resetGroupDiagnostics()
    await fx.setCreateAllowed('w000', true)
    d = core.GROUP_DIAGNOSTICS
    assert.ok(group('w000').querySelector('.dsh-sc-group-new'), 'a restored create source brings the workspace action back')
    assert.equal(d.groupCacheMisses, 1)
    assert.equal(d.groupCacheHits, 1)
    assert.equal(d.groupMetaBuilds, 0)

    const settledRenders = d.enabledRuntimeRenders
    const settledSubscribes = fx.permissionStats.subscribes
    await flush(0)
    await flush(0)
    assert.equal(core.GROUP_DIAGNOSTICS.enabledRuntimeRenders, settledRenders, 'permission updates do not loop')
    assert.equal(fx.permissionStats.subscribes, settledSubscribes, 'notifications reuse the existing subscriptions')

    // Reading a permission is always live: an unrelated render must render the
    // host's current snapshot, not a value cached from an earlier publication.
    resetGroupDiagnostics()
    fx.setSilentPermission('session', 's00001', 'workspace/pinSession', false)
    await fx.touchView()
    d = core.GROUP_DIAGNOSTICS
    assert.equal(pinButtons('s00001'), 0, 'the render reads the current host permission')
    assert.equal(d.enabledRuntimeRenders, 1)
    assert.equal(d.groupCacheMisses, 1)
    assert.equal(d.groupCacheHits, 1)
    assert.equal(d.groupMetaBuilds, 0)
  } finally {
    await fx.dispose()
  }
})

test('suspended permission publications stay frozen and resume with the latest controls', async () => {
  clockNow = new Date(2030, 2, 31, 12, 0, 0).getTime()
  const fx = makeHarness({ total: 8, workspaces: 2, preview: 5, collapsed: {}, config: CONFIG })
  const pinButtons = id => fx.row(id)?.querySelectorAll('[data-dsh-sc-row-pin]').length || 0
  const group = id => fx.group(id)
  try {
    await fx.mount()
    assert.equal(pinButtons('s00000'), 2)
    assert.ok(group('w000').querySelector('.dsh-sc-group-new'))
    const subscriptions = fx.activePermissionSources()
    assert.ok(subscriptions >= 2)

    await fx.setWide(false)
    resetGroupDiagnostics()
    await fx.setPinAllowed('s00000', false)
    await fx.setCreateAllowed('w000', false)
    let d = core.GROUP_DIAGNOSTICS
    assert.ok(d.enabledRuntimeRenders >= 2, 'the runtime records each revision while hidden')
    assert.equal(d.sidebarRenders, 0, 'the suspended sidebar subtree stays frozen')
    assert.equal(d.signatureCalls, 0)
    assert.equal(d.pinPermissionChecks, 0)
    assert.equal(d.sessionCreatePermissionChecks, 0)
    assert.equal(d.groupCacheMisses, 0)
    assert.equal(fx.activePermissionSources(), subscriptions, 'hidden publications keep the existing subscriptions')

    resetGroupDiagnostics()
    await fx.setWide(true)
    d = core.GROUP_DIAGNOSTICS
    assert.equal(pinButtons('s00000'), 0, 'the resumed row shows the denied pin permission')
    assert.equal(pinButtons('s00001'), 2)
    assert.equal(group('w000').querySelector('.dsh-sc-group-new'), null, 'the resumed group shows the denied create permission')
    assert.ok(group('w001').querySelector('.dsh-sc-group-new'))
    assert.ok(d.enabledRuntimeRenders >= 1, 'the resumed runtime renders')
    assert.equal(d.sidebarRenders, 1)
    assert.equal(d.groupCacheMisses, 1, 'only the group whose permissions changed rebuilds on resume')
    assert.equal(d.groupCacheHits, 1)
    assert.equal(d.groupMetaBuilds, 0)
    assert.equal(d.pinPermissionChecks, 8)
    assert.equal(d.sessionCreatePermissionChecks, 2)
    assert.equal(d.sessionRowRenders, 1)

    await fx.setWide(false)
    resetGroupDiagnostics()
    await fx.setPinAllowed('s00000', true)
    await fx.setCreateAllowed('w000', true)
    d = core.GROUP_DIAGNOSTICS
    assert.equal(d.sidebarRenders, 0, 'restoring permissions while hidden is also frozen')
    assert.equal(d.pinPermissionChecks, 0)
    assert.equal(d.sessionCreatePermissionChecks, 0)

    resetGroupDiagnostics()
    await fx.setWide(true)
    d = core.GROUP_DIAGNOSTICS
    assert.equal(pinButtons('s00000'), 2, 'resume restores the pin control')
    assert.ok(group('w000').querySelector('.dsh-sc-group-new'), 'resume restores the create action')
    assert.equal(d.groupCacheMisses, 1)
    assert.equal(d.groupCacheHits, 1)
    assert.equal(d.groupMetaBuilds, 0)
  } finally {
    await fx.dispose()
  }
})

test('permission subscriptions are deduplicated, follow source identity changes, and release on unmount', async () => {
  clockNow = new Date(2030, 2, 31, 12, 0, 0).getTime()
  const fx = makeHarness({ total: 4, workspaces: 1, preview: 5, collapsed: {}, config: CONFIG })
  const pinButtons = id => fx.row(id)?.querySelectorAll('[data-dsh-sc-row-pin]').length || 0
  try {
    await fx.mount()
    assert.equal(pinButtons('s00000'), 2)
    assert.ok(fx.group('w000').querySelector('.dsh-sc-group-new'))
    const stats = fx.permissionStats
    assert.equal(stats.subscribes, 5, 'four visible row pin sources plus one workspace create source')
    assert.equal(stats.active, 5, 'each consulted source is subscribed exactly once')
    assert.equal(stats.unsubscribes, 0)

    await fx.touchView()
    assert.equal(stats.subscribes, 5, 'an unrelated render does not resubscribe the same sources')
    assert.equal(stats.unsubscribes, 0)
    assert.equal(stats.active, 5)

    const { previous, next } = fx.replacePermission('session', 's00000', 'workspace/pinSession')
    assert.equal(previous.listenerCount(), 1)
    await fx.touchView()
    assert.equal(previous.listenerCount(), 0, 'the superseded source identity is released')
    assert.equal(next.listenerCount(), 1, 'the replacement source identity is subscribed')
    assert.equal(stats.subscribes, 6)
    assert.equal(stats.unsubscribes, 1)
    assert.equal(stats.active, 5)

    resetGroupDiagnostics()
    await act(async () => { previous.set(false) })
    await flush(0)
    assert.equal(core.GROUP_DIAGNOSTICS.enabledRuntimeRenders, 0, 'released sources cannot wake the runtime')
    assert.equal(pinButtons('s00000'), 2, 'a stale source does not change the rendered permission')

    resetGroupDiagnostics()
    await fx.setPinAllowed('s00000', false)
    assert.equal(pinButtons('s00000'), 0, 'the replacement source publishes normally')
    assert.equal(core.GROUP_DIAGNOSTICS.enabledRuntimeRenders, 1)

    await fx.dispose()
    assert.equal(stats.active, 0, 'unmount releases every permission subscription')
    assert.equal(stats.subscribes, stats.unsubscribes)
    assert.equal(fx.activePermissionSources(), 0)

    // A fresh runtime after plugin teardown (the HMR path) must start clean
    // and must never revive subscriptions from the disposed runtime.
    const again = makeHarness({ total: 4, workspaces: 1, preview: 5, collapsed: {}, config: CONFIG })
    try {
      await again.mount()
      assert.equal(again.permissionStats.subscribes, 5)
      assert.equal(again.permissionStats.active, 5)
      assert.equal(stats.active, 0, 'a remounted runtime leaves the old subscriptions untouched')
      await again.touchView()
      assert.equal(again.permissionStats.subscribes, 5, 'the remounted runtime subscribes only once per source')
    } finally {
      await again.dispose()
    }
    assert.equal(again.permissionStats.active, 0)
  } finally {
    await fx.dispose()
  }
})

test('missing remoteAccess and non-subscribable permission sources fail open without leaking subscriptions', async () => {
  clockNow = new Date(2030, 2, 31, 12, 0, 0).getTime()
  const noAccess = makeHarness({ total: 4, workspaces: 1, preview: 5, collapsed: {}, config: CONFIG, noRemoteAccess: true })
  const pinButtons = (fx, id) => fx.row(id)?.querySelectorAll('[data-dsh-sc-row-pin]').length || 0
  try {
    await noAccess.mount()
    assert.equal(pinButtons(noAccess, 's00000'), 2)
    assert.ok(noAccess.group('w000').querySelector('.dsh-sc-group-new'))
    assert.equal(noAccess.permissionStats.subscribes, 0)
    noAccess.setSilentPermission('session', 's00000', 'workspace/pinSession', false)
    await noAccess.touchView()
    assert.equal(pinButtons(noAccess, 's00000'), 2, 'without remoteAccess pin permission fails open')
  } finally {
    await noAccess.dispose()
  }

  const staticSource = makeHarness({ total: 4, workspaces: 1, preview: 5, collapsed: {}, config: CONFIG, sourceSubscribe: false })
  try {
    await staticSource.mount()
    assert.equal(pinButtons(staticSource, 's00000'), 2)
    assert.ok(staticSource.group('w000').querySelector('.dsh-sc-group-new'))
    assert.equal(staticSource.permissionStats.subscribes, 0)
    assert.equal(staticSource.permissionStats.active, 0)
    staticSource.setSilentPermission('session', 's00000', 'workspace/pinSession', false)
    await staticSource.touchView()
    assert.equal(pinButtons(staticSource, 's00000'), 0, 'a later render still reads the current source snapshot')
    assert.equal(staticSource.permissionStats.subscribes, 0, 'sources without subscribe are never subscribed')
    assert.equal(staticSource.permissionStats.active, 0)
  } finally {
    await staticSource.dispose()
  }
})
