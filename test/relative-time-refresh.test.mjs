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
    blockedPin, blockedCreate,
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

const BIG = {
  total: 5000,
  workspaces: 100,
  preview: 5,
  collapsed: {},
  config: { dockDisplayMode: 'hidden', timeGroupsMode: 'all' },
}

test('a visible minute tick refreshes only relative-time leaves across 100 opened groups', async () => {
  clockNow = new Date(2030, 2, 31, 12, 0, 0).getTime()
  const fx = makeHarness(BIG)
  try {
    await fx.mount()
    assert.equal(fx.rowIds().length, 500, 'all 100 groups are open with five preview rows each')
    const stamp = 's00000'
    const rowBefore = fx.row(stamp)
    const timeBefore = fx.time(stamp)
    const groupBefore = fx.group('w000')
    const sidebarBefore = fx.sidebar()
    assert.equal(timeBefore.textContent, '1 分钟前')
    const exactTitle = timeBefore.getAttribute('title')
    assert.ok(exactTitle.includes(core.formatExactTime(fx.byId[stamp].updatedAt)))

    resetGroupDiagnostics()
    await fx.tick(60_000)
    let d = core.GROUP_DIAGNOSTICS
    assert.equal(d.enabledRuntimeRenders, 0, 'the minute tick does not re-render EnabledRuntime')
    assert.equal(d.sidebarRenders, 0, 'the minute tick does not re-render DailySidebar')
    assert.equal(d.groupCacheMisses, 0, 'the clock tick must not invalidate cached group elements')
    assert.equal(d.groupCacheHits, 0, 'the clock tick does not revisit cached group elements')
    assert.equal(d.groupMetaBuilds, 0, 'no group metadata is rebuilt for a clock-only change')
    assert.equal(d.folderTimeGroupBuilds, 0, 'same-day bounds keep the folder-time projection')
    assert.equal(d.buildTimeGroupBuilds, 0, 'same-day bounds keep the flat-time projection')
    assert.equal(d.sessionRowRenders, 0, 'no SessionRow re-renders for a clock-only change')
    assert.equal(d.relativeTimeRenders, 500, 'only the visible 500 time leaves re-render')
    assert.equal(d.signatureCalls, 0, 'group signatures are not recomputed on the tick')
    assert.equal(d.sessionCreatePermissionChecks, 0, 'dynamic create permissions are not re-read on the tick')
    assert.equal(d.pinPermissionChecks, 0, 'visible row pin permissions are not re-read on the tick')

    assert.equal(fx.time(stamp).textContent, '2 分钟前')
    assert.equal(fx.time(stamp).getAttribute('title'), exactTitle, 'the exact-time tooltip stays intact')
    assert.equal(fx.sidebar(), sidebarBefore, 'the sidebar DOM survives the tick')
    assert.equal(fx.group('w000'), groupBefore, 'the group DOM survives the tick')
    assert.equal(fx.row(stamp), rowBefore, 'the row DOM survives the tick')
    assert.equal(fx.time(stamp), timeBefore, 'the time span DOM node itself is reused')

    // A sub-minute clock callback changes neither the minute snapshot nor a label.
    resetGroupDiagnostics()
    await fx.tick(15_000)
    d = core.GROUP_DIAGNOSTICS
    assert.equal(d.enabledRuntimeRenders, 0)
    assert.equal(d.sidebarRenders, 0)
    assert.equal(d.groupCacheMisses, 0)
    assert.equal(d.groupCacheHits, 0)
    assert.equal(d.groupMetaBuilds, 0)
    assert.equal(d.sessionRowRenders, 0)
    assert.equal(d.relativeTimeRenders, 0, 'sub-minute clock callbacks repaint no time leaves')
    assert.equal(d.signatureCalls, 0)
    assert.equal(d.pinPermissionChecks, 0)
    assert.equal(d.sessionCreatePermissionChecks, 0)
    assert.equal(fx.time(stamp).textContent, '2 分钟前', 'a sub-minute tick does not change the minute label')

    // A full two-minute span advances the visible leaves on both minute
    // publications, while each publication still leaves the parent untouched.
    resetGroupDiagnostics()
    await fx.tick(60_000)
    await fx.tick(60_000)
    d = core.GROUP_DIAGNOSTICS
    assert.equal(d.enabledRuntimeRenders, 0)
    assert.equal(d.sidebarRenders, 0)
    assert.equal(d.relativeTimeRenders, 1000, 'two minute publications repaint only the 500 leaves each time')
    assert.equal(d.sessionRowRenders, 0)
    assert.equal(d.signatureCalls, 0)
    assert.equal(d.pinPermissionChecks, 0)
    assert.equal(d.sessionCreatePermissionChecks, 0)
    assert.equal(fx.time(stamp).textContent, '4 分钟前')
    assert.equal(fx.time(stamp).getAttribute('title'), exactTitle)
  } finally {
    await fx.dispose()
  }
})

test('hidden ticks stay frozen and resume after two minutes with fresh times and zero group misses', async () => {
  clockNow = new Date(2030, 2, 31, 12, 0, 0).getTime()
  const fx = makeHarness(BIG)
  try {
    await fx.mount()
    const stamp = 's00000'
    const rootBefore = fx.portalRoot()
    const sidebarBefore = fx.sidebar()
    const rowBefore = fx.row(stamp)
    const timeBefore = fx.time(stamp)
    const groupBefore = fx.group('w000')
    assert.equal(timeBefore.textContent, '1 分钟前')
    assert.equal(clockIntervals.size, 1, 'all visible clock consumers share one timer')

    await fx.setWide(false)
    assert.equal(fx.sidebar(), null, 'the collapsed sidebar is detached')
    assert.equal(fx.portalRoot(), null)
    assert.equal(clockIntervals.size, 0, 'hiding the last visible clock consumer stops the timer')
    resetGroupDiagnostics()
    await fx.tick(60_000)
    await fx.tick(60_000)
    let d = core.GROUP_DIAGNOSTICS
    assert.equal(d.enabledRuntimeRenders, 0, 'hidden clock ticks do not render EnabledRuntime')
    assert.equal(d.sidebarRenders, 0, 'hidden clock ticks do not render the suspended sidebar')
    assert.equal(d.sessionRowRenders, 0)
    assert.equal(d.relativeTimeRenders, 0, 'no time leaf renders while hidden')
    assert.equal(d.groupCacheHits + d.groupCacheMisses, 0)
    assert.equal(d.groupMetaBuilds, 0)
    assert.equal(d.pinPermissionChecks, 0, 'hidden ticks do not consult dynamic permissions')
    assert.equal(d.sessionCreatePermissionChecks, 0)
    assert.equal(timeBefore.textContent, '1 分钟前', 'the frozen DOM keeps its old label while hidden')

    resetGroupDiagnostics()
    await fx.setWide(true)
    d = core.GROUP_DIAGNOSTICS
    assert.ok(d.enabledRuntimeRenders >= 1, 'resume re-renders EnabledRuntime with the latest clock')
    assert.equal(d.sidebarRenders, 1, 'resume renders the sidebar once with the latest clock')
    assert.equal(d.groupCacheHits, 100, 'every group still comes from the render cache')
    assert.equal(d.groupCacheMisses, 0, 'the resumed clock does not clear any group')
    assert.equal(d.groupMetaBuilds, 0)
    assert.equal(d.sessionRowRenders, 0, 'resume refreshes only time leaves, not rows')
    assert.equal(d.relativeTimeRenders, 500, 'every visible time leaf refreshes on resume')

    assert.equal(fx.portalRoot(), rootBefore, 'the same portal root resumes')
    assert.equal(fx.sidebar(), sidebarBefore)
    assert.equal(fx.group('w000'), groupBefore)
    assert.equal(fx.row(stamp), rowBefore)
    assert.equal(fx.time(stamp), timeBefore)
    assert.equal(timeBefore.textContent, '3 分钟前', 'the first paint after resume shows the latest relative time')
    assert.equal(clockIntervals.size, 1, 'resuming restores the single shared timer')
  } finally {
    await fx.dispose()
  }
})

test('crossing midnight, week and month boundaries still moves folder-time buckets', async () => {
  // Sunday 2030-03-31 23:59:30 local; one minute later is Monday April 1st.
  clockNow = new Date(2030, 2, 31, 23, 59, 30).getTime()
  const fx = makeHarness({
    total: 12, workspaces: 3, preview: 5, collapsed: {},
    config: { dockDisplayMode: 'hidden', timeGroupsMode: 'all', timeGroupYesterday: true, timeGroupMonth: true },
  })
  try {
    await fx.mount()
    const bucketOf = id => fx.group(id).closest('[data-dsh-sc-folder-time-group]').getAttribute('data-dsh-sc-time-group')
    assert.equal(bucketOf('w000'), 'today')
    assert.equal(bucketOf('w001'), 'today')
    assert.equal(bucketOf('w002'), 'today')
    const boundsBefore = core.localTimeGroupBounds(clockNow)
    const earlierMonth = new Date(2030, 2, 15, 12, 0, 0).getTime()
    assert.equal(core.timeGroupForTimestamp(earlierMonth, clockNow, boundsBefore), 'month')
    const groupCountBefore = document.querySelectorAll('.dsh-sc-group-section').length

    resetGroupDiagnostics()
    await fx.tick(60_000)
    const d = core.GROUP_DIAGNOSTICS
    assert.equal(d.enabledRuntimeRenders, 1, 'the local-day boundary wakes EnabledRuntime once')
    assert.equal(d.sidebarRenders, 1, 'only the local-day boundary re-renders the heavy sidebar')
    assert.equal(d.folderTimeGroupBuilds, 1, 'the new day bounds rebuild the folder-time buckets once')
    assert.equal(d.buildTimeGroupBuilds, 0, 'folder-time grouping does not rebuild the flat projection')
    assert.equal(bucketOf('w000'), 'yesterday')
    assert.equal(bucketOf('w001'), 'yesterday')
    assert.equal(bucketOf('w002'), 'yesterday')
    assert.equal(document.querySelector('[data-dsh-sc-folder-time-group][data-dsh-sc-time-group="today"]'), null,
      'the old empty bucket is gone')
    assert.equal(document.querySelectorAll('.dsh-sc-group-section').length, groupCountBefore)
    const yesterday = document.querySelector('[data-dsh-sc-folder-time-group][data-dsh-sc-time-group="yesterday"]')
    assert.equal(yesterday.querySelector('.dsh-sc-time-count .dsh-sc-num-full').textContent.trim(), '12',
      'the moved bucket keeps every unique session')
    assert.equal(fx.time('s00000').textContent, '2 分钟前', 'relative times also advance across midnight')
    assert.equal(d.groupCacheMisses, 0, 'moving buckets reuses the cached group elements')
    assert.equal(d.groupCacheHits, 3)

    const boundsAfter = core.localTimeGroupBounds(clockNow)
    assert.notEqual(boundsAfter.week, boundsBefore.week, 'the week boundary was crossed')
    assert.notEqual(boundsAfter.month, boundsBefore.month, 'the month boundary was crossed')
    assert.equal(core.timeGroupForTimestamp(earlierMonth, clockNow, boundsAfter), 'earlier',
      'now still drives the week/month buckets')
    assert.equal(core.effectiveTimeGroupForTimestamp(earlierMonth, clockNow, boundsAfter, { timeGroupYesterday: false, timeGroupMonth: true }), 'earlier')
  } finally {
    await fx.dispose()
  }
})

test('flat time buckets move on local day, week, and month rollovers with one grouped-row rebuild', async () => {
  const flat = {
    total: 12, workspaces: 3, preview: 5, collapsed: {},
    view: { viewMode: 'flat', workspaceId: null },
    config: {
      dockDisplayMode: 'hidden', timeGroupsMode: 'all', timeGroupYesterday: true, timeGroupMonth: true,
      sessionTimeDisplay: 'always',
    },
  }
  const buckets = () => Object.fromEntries(
    Array.from(document.querySelectorAll('.dsh-sc-time-group')).map(group => [
      group.getAttribute('data-dsh-sc-time-group'),
      Array.from(group.querySelectorAll('.dsh-sc-row[data-session-id]'), row => row.getAttribute('data-session-id')),
    ]),
  )

  // Sunday 2030-03-24 23:59:30 -> Monday 2030-03-25 00:00:30.
  // The week rolls to Mar 25 while the month stays March.
  clockNow = new Date(2030, 2, 24, 23, 59, 30).getTime()
  let fx = makeHarness(flat)
  try {
    fx.byId.s00000.updatedAt = new Date(2030, 2, 24, 23, 58, 30).getTime()
    fx.byId.s00001.updatedAt = new Date(2030, 2, 20, 12, 0, 0).getTime()
    fx.byId.s00002.updatedAt = new Date(2030, 2, 10, 12, 0, 0).getTime()
    for (const id of fx.ids.slice(3)) fx.byId[id].updatedAt = new Date(2030, 1, 20, 12, 0, 0).getTime()
    await fx.mount()
    assert.deepEqual(buckets(), {
      today: ['s00000'],
      week: ['s00001'],
      month: ['s00002'],
      earlier: fx.ids.slice(3),
    })

    resetGroupDiagnostics()
    await fx.tick(60_000)
    const d = core.GROUP_DIAGNOSTICS
    assert.equal(d.enabledRuntimeRenders, 1, 'only the local-day boundary renders the runtime')
    assert.equal(d.sidebarRenders, 1, 'only the local-day boundary renders the sidebar')
    assert.equal(d.buildTimeGroupBuilds, 1, 'the flat time projection rebuilds once at rollover')
    assert.equal(d.folderTimeGroupBuilds, 0)
    assert.equal(d.relativeTimeRenders, 12, 'all visible flat time leaves refresh at the boundary')
    assert.deepEqual(buckets(), {
      yesterday: ['s00000'],
      month: ['s00001', 's00002'],
      earlier: fx.ids.slice(3),
    }, 'day, week, and month settings still classify every row after the rollover')
    assert.equal(fx.time('s00000').textContent, '2 分钟前')
  } finally {
    await fx.dispose()
  }

  // Sunday 2030-03-31 23:59:30 -> Monday 2030-04-01 00:00:30.
  // Both the week and month roll to April 1, so prior-week/month rows become earlier.
  clockNow = new Date(2030, 2, 31, 23, 59, 30).getTime()
  fx = makeHarness(flat)
  try {
    fx.byId.s00000.updatedAt = new Date(2030, 2, 31, 12, 0, 0).getTime()
    fx.byId.s00001.updatedAt = new Date(2030, 2, 26, 12, 0, 0).getTime()
    fx.byId.s00002.updatedAt = new Date(2030, 2, 10, 12, 0, 0).getTime()
    for (const id of fx.ids.slice(3)) fx.byId[id].updatedAt = new Date(2030, 1, 20, 12, 0, 0).getTime()
    await fx.mount()
    assert.deepEqual(buckets(), {
      today: ['s00000'],
      week: ['s00001'],
      month: ['s00002'],
      earlier: fx.ids.slice(3),
    })

    resetGroupDiagnostics()
    await fx.tick(60_000)
    const d = core.GROUP_DIAGNOSTICS
    assert.equal(d.enabledRuntimeRenders, 1)
    assert.equal(d.sidebarRenders, 1)
    assert.equal(d.buildTimeGroupBuilds, 1)
    assert.equal(d.folderTimeGroupBuilds, 0)
    assert.deepEqual(buckets(), {
      yesterday: ['s00000'],
      earlier: ['s00001', 's00002', ...fx.ids.slice(3)],
    }, 'week and month rollovers move rows out of both old buckets')
  } finally {
    await fx.dispose()
  }
})

test('hidden rollover resumes with migrated buckets and fresh times on the first painted render', async () => {
  // Sunday 2030-03-31 23:59:30 local; hidden time crosses both week/month into April.
  clockNow = new Date(2030, 2, 31, 23, 59, 30).getTime()
  const fx = makeHarness({
    total: 12, workspaces: 3, preview: 5, collapsed: {},
    config: { dockDisplayMode: 'hidden', timeGroupsMode: 'all', timeGroupYesterday: true, timeGroupMonth: true },
  })
  const bucketOf = id => fx.group(id)?.closest('[data-dsh-sc-folder-time-group]')?.getAttribute('data-dsh-sc-time-group')
  try {
    await fx.mount()
    assert.equal(bucketOf('w000'), 'today')
    const timeBefore = fx.time('s00000')
    assert.equal(timeBefore.textContent, '1 分钟前')

    await fx.setWide(false)
    assert.equal(clockIntervals.size, 0)
    resetGroupDiagnostics()
    await fx.tick(60_000)
    await fx.tick(120_000)
    let d = core.GROUP_DIAGNOSTICS
    assert.equal(d.enabledRuntimeRenders, 0, 'no hidden tick wakes the runtime')
    assert.equal(d.sidebarRenders, 0)
    assert.equal(d.relativeTimeRenders, 0)
    assert.equal(d.folderTimeGroupBuilds, 0)
    assert.equal(timeBefore.textContent, '1 分钟前', 'hidden DOM stays frozen')

    resetGroupDiagnostics()
    await fx.setWide(true)
    d = core.GROUP_DIAGNOSTICS
    assert.equal(d.sidebarRenders, 1, 'the first resumed paint is already grouped by the new day')
    assert.equal(d.folderTimeGroupBuilds, 1, 'the resumed render builds the rolled-over folder buckets once')
    assert.equal(d.buildTimeGroupBuilds, 0)
    assert.equal(d.groupCacheMisses, 0)
    assert.equal(d.groupCacheHits, 3)
    assert.equal(d.relativeTimeRenders, 12, 'resume refreshes each visible time leaf once')
    for (const workspace of ['w000', 'w001', 'w002']) {
      assert.equal(bucketOf(workspace), 'yesterday', `${workspace} moves to yesterday without hidden ticks`)
    }
    assert.equal(document.querySelector('[data-dsh-sc-folder-time-group][data-dsh-sc-time-group="today"]'), null)
    assert.equal(fx.time('s00000').textContent, '4 分钟前', 'resume reads the current wall clock')
    assert.equal(clockIntervals.size, 1, 'resume restarts one shared timer')
  } finally {
    await fx.dispose()
  }
})

test('dynamic pin/create denials applied while hidden rebuild only their target group on resume', async () => {
  clockNow = new Date(2030, 2, 31, 12, 0, 0).getTime()
  const fx = makeHarness(BIG)
  const pinButtons = id => fx.row(id)?.querySelectorAll('[data-dsh-sc-row-pin]').length || 0
  try {
    await fx.mount()
    assert.equal(pinButtons('s00000'), 2)
    assert.ok(fx.group('w000').querySelector('.dsh-sc-group-new'), 'session creation starts permitted')

    await fx.setWide(false)
    fx.blockedPin.add('s00000')
    fx.blockedCreate.add('w000')
    resetGroupDiagnostics()
    await fx.tick(60_000)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarRenders, 0, 'hidden permission changes do not render the sidebar')
    assert.equal(core.GROUP_DIAGNOSTICS.pinPermissionChecks, 0)
    assert.equal(core.GROUP_DIAGNOSTICS.sessionCreatePermissionChecks, 0)

    resetGroupDiagnostics()
    await fx.setWide(true)
    let d = core.GROUP_DIAGNOSTICS
    assert.equal(d.groupCacheMisses, 1, 'only the group whose dynamic permission changed rebuilds')
    assert.equal(d.groupCacheHits, 99, 'the other 99 groups keep their cached elements')
    assert.equal(d.groupMetaBuilds, 0, 'permission changes rebuild no group metadata')
    assert.equal(d.pinPermissionChecks, 500, 'visible pin permissions are evaluated again on resume')
    assert.equal(d.sessionCreatePermissionChecks, 100, 'workspace create permissions are evaluated again on resume')
    assert.equal(pinButtons('s00000'), 0, 'the denied pin action is removed from the visible row')
    assert.equal(pinButtons('s00001'), 2, 'unrelated rows keep their pin controls')
    assert.equal(fx.group('w000').querySelector('.dsh-sc-group-new'), null, 'the denied create action is removed')
    assert.ok(fx.group('w001').querySelector('.dsh-sc-group-new'), 'other workspaces keep their create action')
    assert.equal(d.sessionRowRenders, 1, 'only the row whose pin permission changed re-renders')

    await fx.setWide(false)
    fx.blockedPin.delete('s00000')
    fx.blockedCreate.delete('w000')
    resetGroupDiagnostics()
    await fx.tick(60_000)
    assert.equal(core.GROUP_DIAGNOSTICS.pinPermissionChecks, 0)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarRenders, 0)
    resetGroupDiagnostics()
    await fx.setWide(true)
    d = core.GROUP_DIAGNOSTICS
    assert.equal(d.groupCacheMisses, 1, 'restoring the permission rebuilds only that group again')
    assert.equal(d.groupCacheHits, 99)
    assert.equal(d.groupMetaBuilds, 0)
    assert.equal(pinButtons('s00000'), 2, 'the restored pin action comes back')
    assert.ok(fx.group('w000').querySelector('.dsh-sc-group-new'), 'the restored create action comes back')
  } finally {
    await fx.dispose()
  }
})

test('locale switches translate relative and exact times and later ticks stay leaf-only', async () => {
  clockNow = new Date(2030, 2, 31, 12, 0, 0).getTime()
  const fx = makeHarness({ total: 8, workspaces: 2, preview: 5, collapsed: {}, config: { dockDisplayMode: 'hidden', timeGroupsMode: 'all' } })
  try {
    await fx.mount()
    assert.equal(fx.time('s00000').textContent, '1 分钟前')
    const exact = core.formatExactTime(fx.byId.s00000.updatedAt)

    resetGroupDiagnostics()
    await fx.setLocale('en')
    let d = core.GROUP_DIAGNOSTICS
    assert.equal(d.sidebarRenders, 1)
    assert.equal(d.groupCacheMisses, 2, 'a locale/t change still invalidates both groups')
    assert.equal(fx.time('s00000').textContent, '1m ago')
    assert.equal(fx.time('s00000').getAttribute('title'), `Updated: ${exact}`)
    const rendersAfterLocale = d.relativeTimeRenders

    resetGroupDiagnostics()
    await fx.tick(60_000)
    d = core.GROUP_DIAGNOSTICS
    assert.equal(d.enabledRuntimeRenders, 0)
    assert.equal(d.sidebarRenders, 0)
    assert.equal(d.groupCacheMisses, 0, 'after the locale change a clock tick clears no group')
    assert.equal(d.groupCacheHits, 0, 'after the locale change a clock tick revisits no group')
    assert.equal(d.sessionRowRenders, 0)
    assert.equal(d.signatureCalls, 0)
    assert.equal(d.pinPermissionChecks, 0)
    assert.equal(d.sessionCreatePermissionChecks, 0)
    assert.equal(d.relativeTimeRenders, fx.rowIds().length)
    assert.ok(rendersAfterLocale >= fx.rowIds().length)
    assert.equal(fx.time('s00000').textContent, '2m ago')
    assert.equal(fx.time('s00000').getAttribute('title'), `Updated: ${exact}`)
  } finally {
    await fx.dispose()
  }
})

test('a real title and updatedAt publication still rebuilds only its group with fresh times', async () => {
  clockNow = new Date(2030, 2, 31, 12, 0, 0).getTime()
  const fx = makeHarness({ total: 8, workspaces: 2, preview: 5, collapsed: {}, config: { dockDisplayMode: 'hidden', timeGroupsMode: 'all' } })
  try {
    await fx.mount()
    const updatedAt = clockNow - 2 * 3_600_000
    resetGroupDiagnostics()
    await fx.setList({
      phase: 'ready', ids: fx.ids, projectionsBySession: {},
      byId: { ...fx.byId, s00000: { ...fx.byId.s00000, displayTitle: 'Fresh title', updatedAt } },
    })
    const d = core.GROUP_DIAGNOSTICS
    assert.equal(d.groupCacheMisses, 1, 'only the group with the changed summary rebuilds')
    assert.equal(d.groupCacheHits, 1)
    assert.equal(d.groupMetaBuilds, 1, 'only the affected group metadata is rebuilt')
    const row = fx.row('s00000')
    assert.equal(row.querySelector('.dsh-sc-row-title').textContent, 'Fresh title')
    assert.equal(fx.time('s00000').textContent, '2 小时前')
    assert.ok(fx.time('s00000').getAttribute('title').includes(core.formatExactTime(updatedAt)))
    assert.ok(!row.getAttribute('title')?.includes(core.formatExactTime(fx.byId.s00000.updatedAt)))
    assert.equal(fx.time('s00001').textContent, '2 分钟前', 'unrelated rows keep their relative time')
  } finally {
    await fx.dispose()
  }
})
