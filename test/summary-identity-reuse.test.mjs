import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { performance } from 'node:perf_hooks'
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
const t = (key, vars) => core.translate(key, vars)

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

function resetDiagnostics() {
  for (const key of Object.keys(core.GROUP_DIAGNOSTICS)) core.GROUP_DIAGNOSTICS[key] = 0
}

function makeFixture(def = {}) {
  const now = Date.now()
  const ws = []
  const ids = []
  const byId = {}
  const statuses = new Map()
  let seq = 0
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
      title: `Workspace ${w}`,
      path: `C:/work/${workspaceId}`,
      sessionIds,
    })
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
  const overrides = {
    previewSessionLimit: String(def.preview ?? 5),
    animations: false,
    timeGroupsMode: 'all',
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
    viewMode: 'grouped', workspaceId: null, sortBy: 'updated', filter: 'all', collapsed,
  }))
  const { container, slot } = setupDom()
  const listStore = externalStore(list)
  const statusStore = externalStore(statuses)
  const workspaceStore = externalStore(workspaces)
  const remoteAccess = { source: () => null }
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
    ids, byId, list, config: configValue, stores, props, container,
    async mount() {
      await act(async () => { root.render(React.createElement(core.SessionControlRuntime, props)) })
      await flush(0)
      await flush(0)
    },
    setList(next) { listStore.set(next) },
    rowIds() {
      return Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]'))
        .map(node => node.getAttribute('data-session-id'))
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

function pureFixture(count) {
  const now = 1_700_000_000_000
  const ids = []
  const byId = {}
  const statuses = new Map()
  const items = []
  const perWorkspace = 20
  for (let w = 0; w * perWorkspace < count; w++) {
    const sessionIds = []
    for (let j = 0; j < perWorkspace; j++) {
      const index = w * perWorkspace + j
      if (index >= count) break
      const id = `s${String(index).padStart(5, '0')}`
      ids.push(id)
      sessionIds.push(id)
      byId[id] = {
        id,
        displayTitle: `Session ${index}`,
        title: `raw-${index}`,
        updatedAt: now - index * 60_000,
        gitBranch: `feature/topic-${w % 7}`,
        blank: false,
        running: index % 37 === 0,
        cwd: `C:/work/w${w}`,
        retainedBy: { mainView: index === 0 ? 1 : 0 },
        modelSelection: { next: { provider: 'deepseek', model: `model-${index % 3}` } },
        projectionValues: {
          modelSelection: { next: { provider: 'deepseek', model: `model-${index % 3}` } },
          provider: { provider: 'deepseek', model: `model-${index % 3}` },
        },
      }
      statuses.set(id, {
        running: index % 37 === 0,
        completionUnread: index % 23 === 0,
        pendingInteraction: index % 53 === 0 ? { kind: 'approval' } : undefined,
      })
    }
    items.push({ workspaceId: `w${w}`, title: `Workspace ${w}`, path: `C:/work/w${w}`, sessionIds })
  }
  const workspaces = { items, archivedSessionIds: [], pinnedSessionIds: [] }
  const list = { phase: 'ready', ids, byId, projectionsBySession: {} }
  const config = core.normalizeConfig({ sessionTimeDisplay: 'always', timeGroupsMode: 'all' })
  return { workspaces, list, statuses, config, firstSeen: { seen: {} }, visited: { seen: {} } }
}

// A host publication keeps the same ids but replaces every summary object,
// including nested retention and provider/model projection records.
function cloneSummaries(list, mutate) {
  const byId = {}
  for (const id of list.ids) {
    const summary = list.byId[id]
    const copy = {
      ...summary,
      retainedBy: { ...(summary.retainedBy || {}) },
      modelSelection: summary.modelSelection
        ? { ...summary.modelSelection, next: summary.modelSelection.next ? { ...summary.modelSelection.next } : undefined }
        : summary.modelSelection,
      projectionValues: summary.projectionValues
        ? {
          ...summary.projectionValues,
          modelSelection: summary.projectionValues.modelSelection
            ? {
              ...summary.projectionValues.modelSelection,
              next: summary.projectionValues.modelSelection.next ? { ...summary.projectionValues.modelSelection.next } : undefined,
            }
            : summary.projectionValues.modelSelection,
          provider: summary.projectionValues.provider ? { ...summary.projectionValues.provider } : summary.projectionValues.provider,
        }
        : summary.projectionValues,
    }
    byId[id] = mutate ? (mutate(copy, id) || copy) : copy
  }
  return { ...list, byId }
}

test('5000 replaced summaries with identical content reuse every row and the allRows snapshot', () => {
  const f = pureFixture(5000)
  const files = { folders: { folders: [] }, rememberedUnread: new Set(), t }
  const cache = { rows: new Map(), meta: null, result: null }
  const first = core.buildAllRows({ ...f, ...files, cache })
  assert.equal(first.length, 5000)
  const freshList = cloneSummaries(f.list)
  resetDiagnostics()
  const started = performance.now()
  const next = core.buildAllRows({ ...f, ...files, list: freshList, cache })
  const elapsed = performance.now() - started
  assert.equal(next, first, 'equal-content summaries keep the published allRows array instance')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 0, 'no row rebuilds for equal-content summaries')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 5000)
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheStateRebuilds, 0)
  for (const id of f.list.ids.slice(0, 64)) {
    const entry = cache.rows.get(id)
    assert.equal(entry.summary, freshList.byId[id], 'the cache adopts the new summary reference')
    assert.notEqual(entry.summary, f.list.byId[id], 'the old summary object is released')
  }
  const reference = core.buildAllRows({ ...f, ...files, list: freshList, cache: null })
  assert.deepEqual(next, reference, 'reused rows equal a fresh uncached derivation field by field')
  assert.ok(elapsed < 500, `5000 fresh but equal summaries should stay fast; took ${elapsed.toFixed(1)}ms`)

  // The refreshed cache must still notice a later real change on the new object.
  const changedList = cloneSummaries(freshList, (summary, id) => {
    if (id === 's00003') summary.displayTitle = 'Renamed after identity reuse'
  })
  resetDiagnostics()
  const changed = core.buildAllRows({ ...f, ...files, list: changedList, cache })
  assert.equal(changed.find(row => row.id === 's00003').title, 'Renamed after identity reuse')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1, 'only the changed summary takes the full row path')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 4999)
  assert.notEqual(changed.find(row => row.id === 's00003'), first.find(row => row.id === 's00003'))
  for (const id of ['s00000', 's00001', 's00002', 's00004']) {
    assert.equal(changed.find(row => row.id === id), first.find(row => row.id === id))
  }
})

test('field-level comparison catches title, time, branch, blank, running, state, annotation, pin, folder and archive changes', () => {
  const f = pureFixture(20)
  const target = 's00002'
  const files = { folders: { folders: [] }, rememberedUnread: new Set(), t }
  const runCase = (mutate, options = {}) => {
    const cache = { rows: new Map(), meta: null, result: null }
    const first = core.buildAllRows({ ...f, ...files, cache })
    const list = cloneSummaries(f.list, (summary, id) => (id === target ? mutate(summary) : undefined))
    resetDiagnostics()
    const next = core.buildAllRows({ ...f, ...files, ...options, list, cache })
    return { first, next, list, cache }
  }

  {
    const { first, next } = runCase(summary => { summary.displayTitle = 'Renamed row' })
    assert.equal(next.find(row => row.id === target).title, 'Renamed row')
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1)
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 19)
    assert.notEqual(next.find(row => row.id === target), first.find(row => row.id === target))
  }
  {
    const { next } = runCase(summary => { summary.updatedAt += 123_456 })
    assert.equal(next.find(row => row.id === target).updatedAt, f.list.byId[target].updatedAt + 123_456)
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1)
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 19)
  }
  {
    const { next } = runCase(summary => { summary.gitBranch = 'feature/changed' })
    assert.equal(next.find(row => row.id === target).branch, 'feature/changed')
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1)
  }
  {
    const { first, next } = runCase(summary => { summary.blank = true })
    const row = next.find(item => item.id === target)
    assert.equal(row.blank, true)
    assert.equal(row.title, t('session.new'))
    assert.notEqual(row, first.find(item => item.id === target))
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1)
  }
  {
    // No status entry: sessionState falls back to summary.running.
    const statuses = new Map(f.statuses)
    statuses.delete(target)
    const cache = { rows: new Map(), meta: null, result: null }
    const first = core.buildAllRows({ ...f, ...files, statuses, cache })
    assert.equal(first.find(row => row.id === target).state.primary, 'idle')
    const list = cloneSummaries(f.list, (summary, id) => {
      if (id === target) summary.running = true
    })
    resetDiagnostics()
    const next = core.buildAllRows({ ...f, ...files, statuses, list, cache })
    assert.equal(next.find(row => row.id === target).state.primary, 'running')
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1, 'a summary running change takes the full state path')
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 19)
  }
  {
    // A status publication together with fresh summaries still recomputes only that row's state.
    const cache = { rows: new Map(), meta: null, result: null }
    const first = core.buildAllRows({ ...f, ...files, cache })
    const list = cloneSummaries(f.list)
    const statuses = new Map(f.statuses)
    statuses.set(target, { running: false, completionUnread: false, pendingInteraction: { kind: 'plan' } })
    resetDiagnostics()
    const next = core.buildAllRows({ ...f, ...files, statuses, list, cache })
    assert.equal(next.find(row => row.id === target).state.primary, 'pending')
    assert.equal(next.find(row => row.id === target).state.labelKey, 'state.plan')
    assert.notEqual(next.find(row => row.id === target), first.find(row => row.id === target))
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheStateRebuilds, 1)
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 0)
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 20)
  }
  {
    const cache = { rows: new Map(), meta: null, result: null }
    core.buildAllRows({ ...f, ...files, cache })
    const annotations = { items: { [target]: { tags: ['urgent'], note: 'review', favorite: true, todo: true } } }
    const list = cloneSummaries(f.list)
    resetDiagnostics()
    const next = core.buildAllRows({ ...f, ...files, list, annotations, cache })
    const row = next.find(item => item.id === target)
    assert.equal(row.favorite, true)
    assert.equal(row.todo, true)
    assert.deepEqual(row.tags, ['urgent'])
    assert.equal(row.note, 'review')
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 0, 'a new annotation snapshot uses the full comparison path')
  }
  {
    const cache = { rows: new Map(), meta: null, result: null }
    core.buildAllRows({ ...f, ...files, cache })
    const workspaces = {
      ...f.workspaces,
      pinnedSessionIds: [target],
      archivedSessionIds: ['s00004'],
    }
    const list = cloneSummaries(f.list)
    resetDiagnostics()
    const next = core.buildAllRows({ ...f, ...files, workspaces, list, cache, includeArchived: true })
    const pinned = next.find(row => row.id === target)
    assert.equal(pinned.pinnedSession, true)
    assert.equal(pinned.pinRank, 0)
    assert.equal(next.find(row => row.id === 's00004').archived, true)
    const folders = { folders: [{ id: 'folder-1', name: 'Folder One', sessionIds: [target] }] }
    resetDiagnostics()
    const foldered = core.buildAllRows({ ...f, ...files, workspaces, folders, list, cache, includeArchived: true })
    assert.equal(foldered.find(row => row.id === target).folderId, 'folder-1')
    assert.equal(foldered.find(row => row.id === target).folderName, 'Folder One')
  }
})

test('model, provider and projection values are compared structurally before row reuse', () => {
  const f = pureFixture(6)
  const target = 's00002'
  const files = { folders: { folders: [] }, rememberedUnread: new Set(), t }

  // Same-value nested provider/model objects still take the fast path.
  {
    const cache = { rows: new Map(), meta: null, result: null }
    const first = core.buildAllRows({ ...f, ...files, cache })
    const list = cloneSummaries(f.list)
    assert.notEqual(list.byId[target].modelSelection, f.list.byId[target].modelSelection)
    assert.notEqual(list.byId[target].projectionValues.modelSelection.next, f.list.byId[target].projectionValues.modelSelection.next)
    resetDiagnostics()
    const next = core.buildAllRows({ ...f, ...files, list, cache })
    assert.equal(next, first)
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 0)
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 6)
  }
  // modelSelection.next change is detected conservatively and the provider cache sees it.
  {
    const cache = { rows: new Map(), meta: null, result: null }
    const first = core.buildAllRows({ ...f, ...files, cache })
    const providerCache = core.createProviderSelectionsCache()
    const before = core.providerSelectionsForListCached(f.list, null, true, providerCache)
    assert.equal(before.get(target).model, 'model-2')
    const list = cloneSummaries(f.list, (summary, id) => {
      if (id === target) {
        summary.modelSelection.next.model = 'model-changed'
        summary.projectionValues.modelSelection.next.model = 'model-changed'
      }
    })
    resetDiagnostics()
    const next = core.buildAllRows({ ...f, ...files, list, cache })
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1, 'a model change falls back to the full row path')
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 5)
    assert.equal(cache.rows.get(target).summary, list.byId[target])
    const after = core.providerSelectionsForListCached(list, null, true, providerCache)
    assert.equal(after.get(target).model, 'model-changed')
    assert.equal(after.get(target).provider, 'deepseek')
    assert.deepEqual(next, first, 'the model-only change leaves row presentation values intact')
  }
  // projectionValues.provider change is detected.
  {
    const cache = { rows: new Map(), meta: null, result: null }
    core.buildAllRows({ ...f, ...files, cache })
    const list = cloneSummaries(f.list, (summary, id) => {
      if (id === target) summary.projectionValues.provider.provider = 'other-provider'
    })
    resetDiagnostics()
    core.buildAllRows({ ...f, ...files, list, cache })
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1, 'a provider projection change falls back to the full row path')
    assert.equal(cache.rows.get(target).summary, list.byId[target])
  }
  // projectionValues null -> {} is a real input change, never treated as equal.
  {
    const baseList = cloneSummaries(f.list, (summary, id) => {
      if (id === target) summary.projectionValues = null
    })
    const cache = { rows: new Map(), meta: null, result: null }
    const first = core.buildAllRows({ ...f, ...files, list: baseList, cache })
    const list = cloneSummaries(baseList, (summary, id) => {
      if (id === target) summary.projectionValues = {}
    })
    resetDiagnostics()
    const next = core.buildAllRows({ ...f, ...files, list, cache })
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1, 'null -> {} projectionValues takes the full path')
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 5)
    assert.equal(cache.rows.get(target).summary, list.byId[target])
    assert.deepEqual(next, first)
  }
  // A changed nested selection in only some of many fresh summaries is caught.
  {
    const big = pureFixture(200)
    const cache = { rows: new Map(), meta: null, result: null }
    core.buildAllRows({ ...big, ...files, cache })
    const list = cloneSummaries(big.list, (summary, id) => {
      if (id === 's00003' || id === 's00107') summary.projectionValues.modelSelection.next.provider = 'replacement'
    })
    resetDiagnostics()
    core.buildAllRows({ ...big, ...files, list, cache })
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 2)
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 198)
    assert.equal(cache.rows.get('s00003').summary, list.byId.s00003)
    assert.equal(cache.rows.get('s00107').summary, list.byId.s00107)
  }
})

test('non-empty subagent catalogs stay on the conservative full path and track child running state', () => {
  const f = pureFixture(4)
  const parent = f.list.ids[1]
  const childId = 'child-1'
  const files = { folders: { folders: [] }, rememberedUnread: new Set(), t }
  const statuses = new Map(f.statuses)
  statuses.set(childId, { running: false, completionUnread: false, pendingInteraction: undefined })
  const projectionsBySession = { [parent]: { values: { subagentCatalog: [{ id: childId }] } } }
  const list = { ...f.list, projectionsBySession }
  const cache = { rows: new Map(), meta: null, result: null }
  const first = core.buildAllRows({ ...f, ...files, list, statuses, cache })
  assert.equal(first.find(row => row.id === parent).state.childRunning, false)

  const freshList = cloneSummaries(list)
  resetDiagnostics()
  const same = core.buildAllRows({ ...f, ...files, list: freshList, statuses, cache })
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1, 'the catalog parent keeps recomputing child state')
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 3)
  assert.deepEqual(same, first, 'a fresh summary with the same catalog still yields identical rows')
  assert.equal(cache.rows.get(parent).summary, freshList.byId[parent])

  const nextProjections = { [parent]: { values: { subagentCatalog: [{ sessionId: childId, label: 'new child' }] } } }
  const nextStatuses = new Map(statuses)
  nextStatuses.set(childId, { running: true, completionUnread: false, pendingInteraction: undefined })
  resetDiagnostics()
  const childRunning = core.buildAllRows({
    ...f, ...files, list: { ...cloneSummaries(f.list), projectionsBySession: nextProjections }, statuses: nextStatuses, cache,
  })
  const parentRow = childRunning.find(row => row.id === parent)
  assert.equal(parentRow.state.childRunning, true)
  assert.equal(parentRow.state.primary, 'running')
  assert.deepEqual(parentRow.state.childIds, [childId])
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1)
  assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 3)
})

test('mounted sidebar reuses rows and skips group rebuilding when every summary object is replaced', async () => {
  const fx = makeFixture({
    total: 5000, workspaces: 100, preview: 5, collapsed: {},
    config: { dockDisplayMode: 'hidden', timeGroupsMode: 'all' },
  })
  try {
    await fx.mount()
    assert.equal(fx.rowIds().length, 500)
    const beforeNodes = Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]'))
    const beforeIds = fx.rowIds()
    const freshById = {}
    for (const id of fx.ids) {
      const summary = fx.byId[id]
      freshById[id] = { ...summary, retainedBy: { ...(summary.retainedBy || {}) } }
    }
    resetDiagnostics()
    await act(async () => {
      fx.setList({ phase: 'ready', ids: fx.ids, byId: freshById, projectionsBySession: {} })
    })
    await flush(0)
    const d = core.GROUP_DIAGNOSTICS
    assert.equal(d.buildAllRowsRuns, 1, 'a host publication reruns the allRows memo, then field-level reuse keeps every row stable')
    assert.equal(d.rowCacheFullRows, 0, 'equal-content replacement summaries never take the full row path')
    assert.equal(d.rowCacheFastPaths, 5000, 'every row compares equal content and reuses its cached presentation')
    assert.equal(d.rowCacheStateRebuilds, 0)
    assert.equal(d.stableOrderRebuilds, 0, 'the unchanged allRows snapshot keeps the stable order memo')
    assert.equal(d.groupMetaBuilds, 0, 'downstream group metadata is not rebuilt')
    assert.equal(d.groupMetaRowVisits, 0)
    assert.deepEqual(fx.rowIds(), beforeIds)
    const afterNodes = Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]'))
    assert.equal(afterNodes.length, beforeNodes.length)
    for (let index = 0; index < beforeNodes.length; index++) {
      assert.equal(afterNodes[index], beforeNodes[index], 'mounted row nodes keep their identity')
    }

    // A real title change in the next publication still reaches the DOM.
    const renamedById = { ...freshById, s00001: { ...freshById.s00001, displayTitle: 'Renamed after fresh summaries' } }
    resetDiagnostics()
    await act(async () => {
      fx.setList({ phase: 'ready', ids: fx.ids, byId: renamedById, projectionsBySession: {} })
    })
    await flush(0)
    assert.equal(core.GROUP_DIAGNOSTICS.buildAllRowsRuns, 1, 'a real title change is the first actual row derivation since the refresh')
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 1)
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 4999)
    const renamed = document.querySelector('.dsh-sc-row[data-session-id="s00001"]')
    assert.ok(renamed?.textContent.includes('Renamed after fresh summaries'), 'the renamed title is rendered')
  } finally {
    await fx.dispose()
  }
})
