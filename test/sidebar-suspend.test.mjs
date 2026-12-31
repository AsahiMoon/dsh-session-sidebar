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
if (!globalThis.CSS) globalThis.CSS = { escape: value => String(value).replace(/[^a-zA-Z0-9_-]/g, char => `\\${char}`) }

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
class FakeResizeObserver {
  constructor(callback) { this.callback = callback; this.targets = new Set() }
  observe(target) { this.targets.add(target) }
  unobserve(target) { this.targets.delete(target) }
  disconnect() { this.targets.clear() }
}
vm.runInNewContext(source, {
  window: clientWindow,
  console, Date, setInterval, clearInterval, setTimeout, clearTimeout,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
  MutationObserver: dom.window.MutationObserver,
  ResizeObserver: FakeResizeObserver,
  document: globalThis.document,
  localStorage: dom.window.localStorage,
}, { filename: 'client.js' })

const icon = name => function Icon({ size } = {}) {
  return React.createElement('span', { 'data-icon': name, 'data-size': size })
}
const primitivesBase = {
  Button: ({ children, ...props }) => React.createElement('button', { type: 'button', ...props }, children),
  Switch: ({ checked, label, onChange }) => React.createElement('button', {
    type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label, onClick: () => onChange(!checked),
  }),
  SegmentedControl: ({ options, value, label }) => React.createElement('div', { 'data-segmented': label },
    options.map(option => React.createElement('button', { key: option.value, type: 'button', 'data-active': option.value === value }, option.label))),
  Menu: ({ open, anchor, items, onSelect, portal = false }) => {
    const menu = React.createElement('div', { role: 'menu', 'data-test-menu': '', 'data-portal': portal ? 'true' : undefined },
      items.filter(item => item.type !== 'separator').map(item => React.createElement('button', {
        key: item.id, type: 'button', role: 'menuitem', 'data-menu-item': item.id, disabled: item.disabled === true,
        onClick: () => onSelect?.(item.id),
      }, item.label)))
    return React.createElement(React.Fragment, null,
      anchor,
      open ? (portal ? createPortal(menu, document.body) : menu) : null)
  },
  Modal: ({ open, title, children, footer }) => open
    ? React.createElement('div', { 'data-modal': title }, children, footer) : null,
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

function resetDiagnostics() {
  for (const key of Object.keys(core.GROUP_DIAGNOSTICS)) core.GROUP_DIAGNOSTICS[key] = 0
}

function setupDom({ nativeSearch = false } = {}) {
  document.body.innerHTML = ''
  document.head.innerHTML = ''
  Object.defineProperty(document.documentElement, 'clientWidth', { value: 1200, configurable: true })
  const native = document.createElement('div')
  native.id = 'native-parent'
  const slot = document.createElement('div')
  slot.setAttribute('data-slot', 'sidebar.workspaces')
  slot.innerHTML = '<div class="native-workspace-browser">Native browser</div>'
  const header = document.createElement('div')
  header.setAttribute('data-sidebar-workspace-header', '')
  const button = document.createElement('button')
  button.type = 'button'
  button.setAttribute('aria-expanded', 'false')
  button.textContent = 'Native search'
  const input = document.createElement('input')
  input.type = 'text'
  input.setAttribute('tabindex', '-1')
  input.setAttribute('aria-label', 'Native search input')
  header.append(button, input)
  if (nativeSearch) slot.appendChild(header)
  native.appendChild(slot)
  const nav = document.createElement('nav')
  nav.className = 'dsh-panelList'
  nav.innerHTML = '<div class="native-function">Native functions</div>'
  native.appendChild(nav)
  const footerActions = document.createElement('div')
  footerActions.className = 'dsh-footerActions'
  footerActions.innerHTML = '<button type="button">Native plugin action</button>'
  native.appendChild(footerActions)
  document.body.appendChild(native)

  const conversationRoot = document.createElement('div')
  const conversationHeader = document.createElement('header')
  conversationHeader.setAttribute('data-window-drag', '')
  conversationHeader.innerHTML = '<div data-conversation-header-leading=""></div>'
  conversationHeader.getBoundingClientRect = () => ({ x: 240, y: 40, left: 240, top: 40, right: 900, bottom: 76, width: 660, height: 36 })
  const conversation = document.createElement('div')
  conversation.setAttribute('data-conversation-content', '')
  const scroller = document.createElement('div')
  scroller.setAttribute('data-conversation-scroll', '')
  scroller.getBoundingClientRect = () => ({ x: 240, y: 76, left: 240, top: 76, right: 900, bottom: 800, width: 660, height: 724 })
  conversation.appendChild(scroller)
  conversationRoot.append(conversationHeader, conversation)
  const overlay = document.createElement('div')
  overlay.setAttribute('data-shell-overlay', '')
  overlay.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 900, bottom: 800, width: 900, height: 800 })
  const container = document.createElement('div')
  document.body.append(conversationRoot, overlay, container)
  return { container, native, slot, header, button, input, conversationHeader, scroller, overlay }
}

function makeHarness({
  total = 160, workspaceCount = 8, tabs = 0, layout = 'top', wide = true,
  preview = 5, sortBy = 'updated', config: overrides = {}, initialView = {},
  previewConfig = 'none', dockDisplayMode = 'hidden', pinnedIds = [], nativeSearch = false,
} = {}) {
  dom.window.localStorage.clear()
  resetDiagnostics()
  const domParts = setupDom({ nativeSearch })
  const ids = Array.from({ length: total }, (_, index) => `s${pad(index, 5)}`)
  const workspaceIds = Array.from({ length: workspaceCount }, (_, index) => `w${pad(index, 3)}`)
  let currentId = ids[0]
  let byId = {}
  const statuses = new Map()
  const items = workspaceIds.map((workspaceId, index) => ({
    workspaceId, title: `Workspace ${index}`, path: `C:/work/${workspaceId}`, sessionIds: [],
  }))
  for (const [index, id] of ids.entries()) {
    byId[id] = {
      id, displayTitle: `Session ${index}`, updatedAt: NOW - (index + 1) * 60_000,
      gitBranch: `feature/topic-${index % 7}`, blank: false,
      retainedBy: id === currentId ? { mainView: 1 } : {}, running: false,
    }
    statuses.set(id, { running: false, completionUnread: false })
    if (workspaceCount > 0) items[index % workspaceCount].sessionIds.push(id)
  }
  const listStore = externalStore({ phase: 'ready', ids, byId, projectionsBySession: {} })
  const statusStore = externalStore(statuses)
  const workspaceStore = externalStore({ items, archivedSessionIds: [], pinnedSessionIds: [...pinnedIds] })
  const configOverrides = {
    animations: false, previewSessionLimit: String(preview), timeGroupsMode: 'off',
    stableOrder: true, replyPreviewMode: previewConfig, pinSessions: false,
    tabsLayout: layout, sessionTabs: tabs > 0, tabsMaxVisible: '20', dockDisplayMode,
    ...overrides,
  }
  const initialConfig = core.normalizeConfig(configOverrides)
  const formStore = externalStore({
    status: 'ready', value: initialConfig, writable: true, revision: 1, base: {}, user: configOverrides,
  })
  const form = {
    getSnapshot: formStore.getSnapshot,
    subscribe: formStore.subscribe,
    set: async (key, value) => {
      const snapshot = formStore.getSnapshot()
      formStore.set({
        ...snapshot, revision: snapshot.revision + 1,
        value: { ...snapshot.value, [key]: value },
        user: { ...snapshot.user, [key]: value },
      })
      return true
    },
    unset: async key => {
      const snapshot = formStore.getSnapshot()
      const user = { ...snapshot.user }
      delete user[key]
      formStore.set({
        ...snapshot, revision: snapshot.revision + 1,
        value: { ...snapshot.value, [key]: core.DEFAULTS[key] }, user,
      })
      return true
    },
  }
  const localeStore = externalStore({ language: 'zh' })
  const calls = { open: [], start: [], archive: [], pin: [], unpin: [], rename: [], preview: [] }
  const services = {
    locale: {
      register: () => noop,
      bind: () => key => core.DICTS[localeStore.getSnapshot().language]?.[key] ?? key,
      subscribe: localeStore.subscribe,
      getSnapshot: localeStore.getSnapshot,
    },
    contextMenus: { register: () => noop, open: noop },
    sessions: {
      list: { getSnapshot: listStore.getSnapshot, subscribe: listStore.subscribe },
      subagentAddress: () => undefined,
      using: (id, options, operation) => {
        calls.preview.push(id)
        const entries = [{
          type: 'event',
          event: {
            type: 'assistant/message',
            data: { message: { role: 'assistant', content: [{ type: 'text', text: `Latest answer for ${id}` }] } },
          },
        }]
        return Promise.resolve(operation({
          binding: {
            eventSource: { getSnapshot: () => ({ entries }) },
            session: {
              rename: async title => {
                calls.rename.push([id, title])
                return { ok: true }
              },
            },
          },
        }))
      },
    },
    uiSession: { sessionStatus: { getSnapshot: statusStore.getSnapshot, subscribe: statusStore.subscribe } },
    workspaces: { list: { getSnapshot: workspaceStore.getSnapshot, subscribe: workspaceStore.subscribe } },
    uiWorkspace: {
      openSession: id => { calls.open.push(id); return hostNavigate(id) },
      pinSession: id => { calls.pin.push(id) }, unpinSession: id => { calls.unpin.push(id) },
      renameSession: async (id, title) => { calls.rename.push([id, title]) },
      archiveSession: async id => { calls.archive.push(id) }, unarchiveSession: async () => {},
      cancelSession: noop, stopSession: noop, pickDirectory: async () => null,
      openWorkspace: async () => {}, startSession: id => { calls.start.push(id) },
    },
    remote: { session: {}, subagents: {} },
  }
  const registrations = []
  const ctx = {
    configForms: { get: () => form },
    slots: {
      inject: (_name, callback) => callback(),
      register: (options, component) => {
        const registration = { options, component }
        registrations.push(registration)
        return () => { const index = registrations.indexOf(registration); if (index >= 0) registrations.splice(index, 1) }
      },
    },
    contextMenus: services.contextMenus,
    effect: callback => callback(),
    get: name => services[name],
  }
  dom.window.localStorage.setItem(core.STORAGE.view, JSON.stringify({
    viewMode: 'grouped', workspaceId: null, sortBy, filter: 'all', collapsed: {},
    ...initialView,
  }))
  plugin.apply(ctx)
  const footer = registrations.find(entry => entry.options.name === 'sidebar.footer.action')
  assert.ok(footer, 'the production footer runtime is registered')
  const injected = footer.options.inject()
  const { stores } = injected
  if (tabs > 0) stores.tabs.set({ ids: ids.slice(0, tabs) })
  stores.tabsUi.set({ collapsed: false, closed: [] })
  stores.view.set({ ...stores.view.getSnapshot(), ...initialView })
  const useSessions = selector => selector(React.useSyncExternalStore(listStore.subscribe, listStore.getSnapshot))
  const useSessionStatus = selector => selector(React.useSyncExternalStore(statusStore.subscribe, statusStore.getSnapshot))
  const useWorkspaces = selector => selector(React.useSyncExternalStore(workspaceStore.subscribe, workspaceStore.getSnapshot))
  const props = {
    ...injected, config: initialConfig, form, wide, useSessions, useSessionStatus, useWorkspaces,
    useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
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
  const publish = () => listStore.set({ ...listStore.getSnapshot(), byId })
  const root = createRoot(domParts.container)
  const renderElement = (nextWide = props.wide) => React.createElement(core.SessionControlRuntime, { ...props, wide: nextWide })
  const harness = {
    ...domParts, form, formStore, localeStore, listStore, statusStore, workspaceStore,
    stores, calls, props, container: domParts.container, root, ids, workspaceIds,
    byId: () => byId, currentId: () => currentId,
    async mount() {
      await act(async () => { root.render(renderElement()) })
      await flush(0)
      await flush(0)
    },
    async render(next = {}) {
      Object.assign(props, next)
      await act(async () => { root.render(renderElement()) })
      await flush(0)
    },
    async setWide(value) {
      props.wide = value
      await act(async () => { root.render(renderElement()) })
      await flush(0)
    },
    async dispose() {
      await act(async () => { root.unmount() })
    },
    async click(element) {
      assert.ok(element, 'expected a clickable element')
      await act(async () => { element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })) })
      await flush(0)
    },
    async publishCurrent(id) {
      assert.ok(byId[id], 'known session')
      await act(async () => { hostNavigate(id) })
      await flush(0)
    },
    async publishList(patch) {
      byId = { ...byId, ...patch }
      await act(async () => { publish() })
      await flush(0)
    },
    sidebar() { return document.querySelector('.dsh-sc-sidebar') },
    portalRoot() { return document.querySelector('[data-dsh-session-control-root]') },
    row(id) { return document.querySelector(`.dsh-sc-sidebar .dsh-sc-row[data-session-id="${id}"]`) },
    rowIds() { return Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]'), node => node.getAttribute('data-session-id')) },
    tabs() { return Array.from(document.querySelectorAll('[data-dsh-sc-tab]'), node => node.getAttribute('data-dsh-sc-tab')) },
  }
  return harness
}

test('benchmark: same fixture reopen after collapse keeps the mounted DOM and avoids rebuild work', async () => {
  const fx = makeHarness({ total: 160, workspaceCount: 8, tabs: 16, layout: 'top' })
  try {
    await fx.mount()
    const sidebarBefore = fx.sidebar()
    const rootBefore = fx.portalRoot()
    const rowBefore = fx.row('s00000')
    const nodeCountBefore = document.querySelectorAll('*').length
    assert.ok(sidebarBefore && rootBefore && rowBefore)

    // Warm up one collapse/open cycle so the timing measures steady-state reuse.
    await fx.setWide(false)
    await fx.setWide(true)
    const sidebarWarm = fx.sidebar()

    resetDiagnostics()
    const timings = { close: [], open: [] }
    let reusedSidebar = 0
    let reusedRoot = 0
    let reusedRow = 0
    for (let index = 0; index < 5; index += 1) {
      let start = performance.now()
      await fx.setWide(false)
      timings.close.push(performance.now() - start)
      assert.equal(fx.sidebar(), null, 'the portal is detached from the document while collapsed')
      assert.equal(fx.portalRoot(), null, 'the hidden portal root is detached from the host')
      start = performance.now()
      await fx.setWide(true)
      timings.open.push(performance.now() - start)
      if (fx.sidebar() === sidebarBefore) reusedSidebar += 1
      if (fx.portalRoot() === rootBefore) reusedRoot += 1
      if (fx.row('s00000') === rowBefore) reusedRow += 1
    }
    const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
    console.log(JSON.stringify({
      fixture: 'jsdom, 160 sessions, 8 workspaces, 16 top tabs',
      nodeCountBefore,
      nodeCountAfter: document.querySelectorAll('*').length,
      medianCloseMs: Number(median(timings.close).toFixed(3)),
      medianOpenMs: Number(median(timings.open).toFixed(3)),
      diagnostics: {
        sidebarRenders: core.GROUP_DIAGNOSTICS.sidebarRenders,
        groupMetaBuilds: core.GROUP_DIAGNOSTICS.groupMetaBuilds,
        sidebarMounts: core.GROUP_DIAGNOSTICS.sidebarMounts,
        sidebarSuspends: core.GROUP_DIAGNOSTICS.sidebarSuspends,
        sidebarResumes: core.GROUP_DIAGNOSTICS.sidebarResumes,
        sessionRowRenders: core.GROUP_DIAGNOSTICS.sessionRowRenders,
      },
      reused: { sidebar: reusedSidebar, root: reusedRoot, row: reusedRow, cycles: 5 },
    }))
    assert.equal(sidebarWarm, sidebarBefore, 'warming up already reuses the same sidebar DOM')
    assert.equal(reusedSidebar, 5, 'reopen restores the exact same sidebar element on every cycle')
    assert.equal(reusedRoot, 5, 'reopen restores the exact same portal root on every cycle')
    assert.equal(reusedRow, 5, 'row DOM is reused across every cycle')
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarMounts, 0, 'steady-state cycles create no new sidebar portal mounts')
    assert.equal(core.GROUP_DIAGNOSTICS.groupMetaBuilds, 0, 'steady-state cycles rebuild no group metadata')
    assert.equal(core.GROUP_DIAGNOSTICS.sessionRowRenders, 0, 'steady-state cycles render no session rows')
    assert.ok(core.GROUP_DIAGNOSTICS.sidebarRenders <= 10, 'each cycle renders the sidebar at most once per suspension transition')
  } finally {
    await fx.dispose()
  }
})

function dragEvent(type, extra = {}) {
  const event = new dom.window.Event(type, { bubbles: true, cancelable: true })
  Object.defineProperties(event, {
    dataTransfer: {
      value: { effectAllowed: '', dropEffect: '', setData() {}, getData() { return '' } },
    },
    clientX: { value: extra.clientX ?? 0 },
    clientY: { value: extra.clientY ?? 0 },
    button: { value: 0 },
  })
  return event
}

async function dispatchWindowKey(key, options = {}) {
  let event
  await act(async () => {
    event = new dom.window.KeyboardEvent('keydown', {
      key, bubbles: true, cancelable: true, ...options,
    })
    clientWindow.listeners.get('keydown')?.forEach(listener => listener(event))
  })
  await flush(0)
  return event
}

async function typeInto(element, value) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set
    setter.call(element, value)
    element.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    element.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  })
  await flush(0)
}

async function pressKey(element, key) {
  let event
  await act(async () => {
    event = new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    element.dispatchEvent(event)
  })
  await flush(0)
  return event
}

test('collapse suspends in place: same DOM survives hidden data/locale/config updates and no focus is stolen on resume', async () => {
  const fx = makeHarness({ total: 24, workspaceCount: 3, tabs: 6, layout: 'top' })
  try {
    await fx.mount()
    const root = fx.portalRoot()
    const sidebar = fx.sidebar()
    const row = fx.row('s00001')
    const slot = document.querySelector('[data-slot="sidebar.workspaces"]')
    assert.ok(root && sidebar && row && slot)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(root.hasAttribute('hidden'), false)
    assert.equal(root.hasAttribute('inert'), false)

    const focused = row.querySelector('.dsh-sc-row-open')
    focused.focus()
    assert.equal(document.activeElement, focused)
    const beforeTitle = row.querySelector('.dsh-sc-row-title').textContent
    resetDiagnostics()
    await fx.setWide(false)
    const rendersAtSuspend = core.GROUP_DIAGNOSTICS.sidebarRenders
    const rowRendersAtSuspend = core.GROUP_DIAGNOSTICS.sessionRowRenders
    assert.ok(rendersAtSuspend <= 1, 'collapse renders the sidebar at most once for the suspended prop')
    assert.equal(rowRendersAtSuspend, 0, 'collapse without transient row UI renders no row')
    assert.equal(fx.sidebar(), null, 'the detached portal is no longer queryable in the document')
    assert.equal(fx.portalRoot(), null)
    assert.equal(root.isConnected, false)
    assert.equal(root.parentElement, null)
    assert.equal(root.hasAttribute('hidden'), true)
    assert.equal(root.hasAttribute('inert'), true)
    assert.equal(root.getAttribute('aria-hidden'), 'true')
    assert.equal(root.contains(row), true, 'the suspended tree keeps its row nodes inside the detached root')
    assert.equal(row.querySelector('.dsh-sc-row-title').textContent, beforeTitle)
    assert.equal(document.activeElement, document.body, 'focus inside the sidebar is released before detach')
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false, 'the host slot is visible while suspended')
    assert.equal(fx.stores.runtime.getSnapshot().fallbackNative, true)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarSuspends, 1)

    const shortcut = await dispatchWindowKey('Tab', { ctrlKey: true, code: 'Tab' })
    assert.equal(shortcut.defaultPrevented, true, 'global shortcut layer remains active while collapsed')
    assert.ok(document.querySelector('[data-dsh-sc-switcher]'), 'the quick switcher HUD is still hosted outside the sidebar')
    await dispatchWindowKey('Escape')
    assert.equal(document.querySelector('[data-dsh-sc-switcher]'), null)

    // Hidden data, locale and config publications must update runtime state
    // without rendering the frozen sidebar subtree.
    await fx.publishList({
      s00001: { ...fx.byId().s00001, displayTitle: 'Updated while hidden', gitBranch: 'feature/hidden' },
    })
    await act(async () => { fx.localeStore.set({ language: 'en' }) })
    await act(async () => { await fx.form.set('displayDensity', 'standard') })
    assert.equal(root.querySelector('.dsh-sc-row[data-session-id="s00001"] .dsh-sc-row-title').textContent, beforeTitle)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarRenders, rendersAtSuspend, 'hidden updates do not wake the sidebar')
    assert.equal(core.GROUP_DIAGNOSTICS.sessionRowRenders, rowRendersAtSuspend)

    // The independent top strip stays interactive and performs the global
    // navigation + MRU/visited write while the sidebar is frozen.
    const tab = document.querySelector('[data-dsh-sc-tab-open="s00003"]')
    assert.ok(tab, 'top tabs remain rendered while collapsed')
    await fx.click(tab)
    assert.equal(fx.currentId(), 's00003')
    assert.equal(fx.stores.mru.getSnapshot().buckets.default.order[0], 's00003', 'hidden navigation still records MRU')
    assert.equal(typeof fx.stores.visited.getSnapshot().seen.s00003, 'number')
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarRenders, rendersAtSuspend)
    assert.equal(core.GROUP_DIAGNOSTICS.sessionRowRenders, rowRendersAtSuspend + 2,
      'the host-derived current channel updates only the old/new hidden row leaves; the sidebar stays suspended')
    assert.equal(root.querySelector('.dsh-sc-row[data-session-id="s00003"]').classList.contains('is-current'), true,
      'the hidden rows already hold the final host current before resume')
    assert.equal(core.GROUP_DIAGNOSTICS.groupMetaBuilds, 0, 'frozen hidden updates build no group metadata')

    await fx.setWide(true)
    assert.equal(fx.portalRoot(), root)
    assert.equal(fx.sidebar(), sidebar)
    assert.equal(fx.row('s00001'), row)
    assert.equal(root.isConnected, true)
    assert.equal(root.hasAttribute('hidden'), false)
    assert.equal(root.hasAttribute('inert'), false)
    assert.equal(root.hasAttribute('aria-hidden'), false)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), true, 'native slot hides again on resume')
    assert.equal(root.querySelector('.dsh-sc-row[data-session-id="s00001"] .dsh-sc-row-title').textContent, 'Updated while hidden')
    assert.equal(root.querySelector('.dsh-sc-row[data-session-id="s00001"] .dsh-sc-row-branch-name').textContent, 'feature/hidden')
    assert.equal(sidebar.classList.contains('dsh-sc-density-standard'), true, 'hidden config updates are applied on resume')
    assert.equal(document.querySelector('.dsh-sc-search-toggle').getAttribute('aria-label'), core.DICTS.en['search.open'])
    assert.equal(root.querySelector('.dsh-sc-row[data-session-id="s00003"]').classList.contains('is-current'), true)
    assert.equal(root.querySelector('.dsh-sc-row[data-session-id="s00003"] .dsh-sc-row-open').getAttribute('aria-current'), 'true')
    assert.equal(root.querySelector('.dsh-sc-row[data-session-id="s00000"] .dsh-sc-row-open').getAttribute('aria-current'), null)
    assert.equal(fx.stores.runtime.getSnapshot().fallbackNative, false)
    assert.equal(document.activeElement, document.body, 'resume does not move focus into the sidebar')
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarMounts, 0, 'the collapse/resume cycle creates no new portal mount')
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarResumes, 1)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarRenders, rendersAtSuspend + 1, 'resume catches up with one render')
  } finally {
    await fx.dispose()
  }
})

test('current changed while suspended resumes the final row/highlight and scrolls the final active tab once', async () => {
  const originalScroll = dom.window.Element.prototype.scrollIntoView
  const scrolls = []
  dom.window.Element.prototype.scrollIntoView = function scrollIntoView(options) {
    scrolls.push({
      id: this.getAttribute('data-vtab-id'),
      active: this.classList.contains('is-active'),
      options,
    })
  }
  const fx = makeHarness({ total: 12, workspaceCount: 2, tabs: 6, layout: 'left' })
  try {
    await fx.mount()
    const oldRow = fx.row('s00000')
    const oldTab = document.querySelector('[data-dsh-sc-vtab="s00000"]')
    assert.ok(oldRow.classList.contains('is-current'))
    assert.equal(oldTab.classList.contains('is-active'), true)
    assert.equal(oldTab.querySelector('[data-dsh-sc-vtab-open="s00000"]').getAttribute('aria-current'), 'true')
    scrolls.length = 0

    await fx.setWide(false)
    await fx.publishCurrent('s00003')
    assert.equal(fx.currentId(), 's00003')
    assert.equal(scrolls.length, 0, 'hidden current changes do not scroll')

    await fx.setWide(true)
    const newRow = fx.row('s00003')
    const newTab = document.querySelector('[data-dsh-sc-vtab="s00003"]')
    assert.ok(newRow.classList.contains('is-current'))
    assert.equal(newRow.querySelector('.dsh-sc-row-open').getAttribute('aria-current'), 'true')
    assert.equal(oldRow.classList.contains('is-current'), false)
    assert.equal(oldRow.querySelector('.dsh-sc-row-open').getAttribute('aria-current'), null)
    assert.equal(newTab.classList.contains('is-active'), true)
    assert.equal(newTab.querySelector('[data-dsh-sc-vtab-open="s00003"]').getAttribute('aria-current'), 'true')
    assert.equal(oldTab.classList.contains('is-active'), false)
    assert.equal(oldTab.querySelector('[data-dsh-sc-vtab-open="s00000"]').getAttribute('aria-current'), null)
    assert.deepEqual(scrolls, [{ id: 's00003', active: true, options: { block: 'nearest' } }],
      'resume scrolls only the final active tab, never the stale pre-suspend tab')

    scrolls.length = 0
    await fx.publishCurrent('s00004')
    assert.deepEqual(scrolls, [{ id: 's00004', active: true, options: { block: 'nearest' } }],
      'a normal post-resume current switch still scrolls its new active tab once')
  } finally {
    dom.window.Element.prototype.scrollIntoView = originalScroll
    await fx.dispose()
  }
})

test('slot replacement, ancestor rebuild and a transiently missing slot reattach the same root and DOM', async () => {
  const fx = makeHarness({ total: 8, workspaceCount: 2 })
  try {
    await fx.mount()
    const root = fx.portalRoot()
    const sidebar = fx.sidebar()
    const row = fx.row('s00000')
    const native = document.getElementById('native-parent')
    const oldSlot = native.querySelector('[data-slot="sidebar.workspaces"]')
    assert.equal(oldSlot.hasAttribute('data-dsh-session-control-hidden'), true)

    // Replace only the slot inside the same host parent.
    const replacement = oldSlot.cloneNode(true)
    const direct = await act(async () => {
      oldSlot.replaceWith(replacement)
      await new Promise(resolve => setTimeout(resolve, 12))
      return { root: fx.portalRoot(), sidebar: fx.sidebar() }
    })
    assert.equal(direct.root, root, 'same portal root after slot replacement')
    assert.equal(direct.sidebar, sidebar, 'same sidebar DOM after slot replacement')
    assert.equal(fx.row('s00000'), row)
    assert.equal(root.parentElement, native)
    assert.equal(replacement.hasAttribute('data-dsh-session-control-hidden'), true, 'new visible slot is hidden')
    assert.equal(oldSlot.hasAttribute('data-dsh-session-control-hidden'), false, 'old hidden marker is cleared')
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarMounts, 1)

    // Rebuild the whole ancestor host. The old root is disconnected with it.
    const rebuilt = document.createElement('div')
    rebuilt.id = 'rebuilt-native'
    const rebuiltSlot = document.createElement('div')
    rebuiltSlot.setAttribute('data-slot', 'sidebar.workspaces')
    rebuiltSlot.innerHTML = '<div class="native-workspace-browser">Rebuilt native browser</div>'
    rebuilt.appendChild(rebuiltSlot)
    await act(async () => {
      native.replaceWith(rebuilt)
      await new Promise(resolve => setTimeout(resolve, 12))
    })
    assert.equal(root.isConnected, true, 'same root is reattached after its ancestor host is rebuilt')
    assert.equal(root.parentElement, rebuilt)
    assert.equal(fx.portalRoot(), root)
    assert.equal(fx.sidebar(), sidebar)
    assert.equal(fx.row('s00000'), row)
    assert.equal(rebuiltSlot.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(replacement.hasAttribute('data-dsh-session-control-hidden'), false, 'disconnected old slot is also restored')
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarMounts, 1)

    // Remove the slot entirely: detach the same root and publish attached=false.
    await act(async () => {
      rebuiltSlot.remove()
      await new Promise(resolve => setTimeout(resolve, 12))
    })
    assert.equal(root.isConnected, false)
    assert.equal(root.parentElement, null)
    assert.equal(root.hasAttribute('hidden'), true)
    assert.equal(root.hasAttribute('inert'), true)
    assert.equal(root.getAttribute('aria-hidden'), 'true')
    assert.equal(fx.portalRoot(), null)
    assert.equal(fx.sidebar(), null)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarMounts, 1)

    // Inserting a new slot is discovered even though no old slot exists.
    const recoveredSlot = document.createElement('div')
    recoveredSlot.setAttribute('data-slot', 'sidebar.workspaces')
    recoveredSlot.innerHTML = '<div class="native-workspace-browser">Recovered native browser</div>'
    await act(async () => {
      rebuilt.appendChild(recoveredSlot)
      await new Promise(resolve => setTimeout(resolve, 12))
    })
    assert.equal(root.isConnected, true)
    assert.equal(root.parentElement, rebuilt)
    assert.equal(fx.portalRoot(), root)
    assert.equal(fx.sidebar(), sidebar)
    assert.equal(fx.row('s00000'), row)
    assert.equal(root.hasAttribute('hidden'), false)
    assert.equal(root.hasAttribute('inert'), false)
    assert.equal(root.hasAttribute('aria-hidden'), false)
    assert.equal(recoveredSlot.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarMounts, 1)
  } finally {
    await fx.dispose()
  }
})

test('left fallback, top strip and disabled tabs each keep exactly one entry without duplicating the sidebar', async () => {
  const left = makeHarness({ total: 6, workspaceCount: 2, tabs: 2, layout: 'left' })
  try {
    await left.mount()
    const root = left.portalRoot()
    const sidebar = left.sidebar()
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 0, 'left layout has no top strip while the sidebar is visible')
    await left.setWide(false)
    assert.equal(left.sidebar(), null)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1, 'collapsed left layout exposes exactly one top fallback strip')
    assert.equal(document.querySelectorAll('[data-slot="sidebar.workspaces"]').length, 1)
    await left.setWide(true)
    assert.equal(left.sidebar(), sidebar)
    assert.equal(left.portalRoot(), root)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 0, 'the temporary top strip is removed on sidebar resume')

    const slot = document.querySelector('[data-slot="sidebar.workspaces"]')
    await act(async () => {
      slot.remove()
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    assert.equal(left.sidebar(), null, 'missing mount detaches the portal')
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1, 'missing mount activates the left fallback once')
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs]').length, 1)
    const replacement = document.createElement('div')
    replacement.setAttribute('data-slot', 'sidebar.workspaces')
    await act(async () => {
      document.getElementById('native-parent').appendChild(replacement)
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    assert.equal(left.sidebar(), sidebar)
    assert.equal(left.portalRoot(), root)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 0, 'resumed mount removes the fallback without duplicate entry')
  } finally {
    await left.dispose()
  }

  const top = makeHarness({ total: 6, workspaceCount: 2, tabs: 2, layout: 'top' })
  try {
    await top.mount()
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs]').length, 1)
    await top.setWide(false)
    assert.equal(top.sidebar(), null)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1, 'top layout keeps one independent strip while collapsed')
    await top.setWide(true)
    assert.equal(top.sidebar()?.isConnected, true)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 1)
  } finally {
    await top.dispose()
  }

  const off = makeHarness({ total: 6, workspaceCount: 2, tabs: 2, layout: 'top', config: { sessionTabs: false, tabsLayout: 'off' } })
  try {
    await off.mount()
    await off.setWide(false)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 0)
    await off.setWide(true)
    assert.equal(document.querySelectorAll('[data-dsh-sc-tabs-layer]').length, 0)
  } finally {
    await off.dispose()
  }
})

test('suspension closes row, top and tab menus, rename, drag/drop and hover previews without residual portals or requests', async () => {
  const ids = Array.from({ length: 10 }, (_, index) => `s${pad(index, 5)}`)
  const fx = makeHarness({
    total: 10, workspaceCount: 2, tabs: 3, layout: 'left', previewConfig: 'hover',
    sortBy: 'manual', pinnedIds: ['s00000'],
    config: { pinSessions: true, tabsPresentation: 'separate' },
    initialView: {
      sortBy: 'manual', manualSessionOrder: ids.slice(),
      pinnedOrder: ['s00000'], pinScopes: { s00000: 'global' },
    },
  })
  try {
    await fx.mount()
    const root = fx.portalRoot()
    const sidebar = fx.sidebar()
    assert.ok(root && sidebar)

    // Row menu + workspace menu + more menu + tab context menu.
    await fx.click(fx.row('s00001').querySelector('.dsh-sc-row-more'))
    await fx.click(document.querySelector('.dsh-sc-workspace-btn'))
    const moreButton = Array.from(document.querySelectorAll('.dsh-sc-topbar-actions button'))
      .find(button => button.getAttribute('aria-haspopup') === 'menu')
    assert.ok(moreButton)
    await fx.click(moreButton)
    assert.ok(document.querySelectorAll('[data-test-menu]').length >= 3, 'host menus are open in their body portals')
    const tab = document.querySelector('[data-dsh-sc-vtab="s00001"]')
    await act(async () => {
      tab.dispatchEvent(new dom.window.MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: 60, clientY: 80,
      }))
    })
    await flush(0)
    assert.ok(document.querySelector('[data-dsh-sc-tab-menu]'), 'vertical TabMenu portal is open')

    // Vertical tab drag and DailySidebar pinned/manual row drag states.
    const tabDrag = document.querySelector('[data-dsh-sc-vtab="s00002"]')
    await act(async () => { tabDrag.dispatchEvent(dragEvent('dragstart')) })
    await flush(0)
    assert.ok(document.querySelector('.dsh-sc-vtab.is-dragging'))
    const pinnedRow = root.querySelector('.dsh-sc-row[data-session-id="s00000"]')
    assert.ok(pinnedRow, 'global pinned row is rendered in its independent pinned area')
    const pinnedWrapper = pinnedRow.parentElement
    await act(async () => { pinnedWrapper.dispatchEvent(dragEvent('dragstart')) })
    await flush(0)
    assert.ok(root.querySelector('.dsh-sc-pinned-item.is-dragging'))
    const manualRow = root.querySelector('.dsh-sc-row[data-session-id="s00001"]')
    await act(async () => { manualRow.dispatchEvent(dragEvent('dragstart')) })
    await flush(0)
    assert.ok(root.querySelector('.dsh-sc-row.is-manual-dragging'))

    // Hover preview, then an in-progress rename on another row.
    const previewRow = root.querySelector('.dsh-sc-row[data-session-id="s00002"]')
    await act(async () => {
      previewRow.dispatchEvent(new dom.window.MouseEvent('mouseover', { bubbles: true }))
      await new Promise(resolve => setTimeout(resolve, 10))
    })
    await flush(0)
    assert.ok(root.querySelector('[data-dsh-sc-reply-preview="hover"]'))
    assert.ok(fx.calls.preview.includes('s00002'))
    const renameTitle = root.querySelector('.dsh-sc-row[data-session-id="s00003"] .dsh-sc-row-title')
    const renameRow = root.querySelector('.dsh-sc-row[data-session-id="s00003"]')
    await act(async () => {
      renameTitle.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true, cancelable: true }))
    })
    await flush(0)
    const renameInput = root.querySelector('.dsh-sc-rename-input')
    assert.ok(renameInput)
    renameInput.focus()
    const renameValue = renameInput.value
    const previewCallsBeforeSuspend = fx.calls.preview.length

    await fx.setWide(false)
    assert.equal(fx.sidebar(), null)
    assert.equal(document.querySelectorAll('[data-test-menu]').length, 0, 'host row/workspace/more menus close on suspend')
    assert.equal(document.querySelector('[data-dsh-sc-tab-menu]'), null, 'TabMenu body portal is removed on suspend')
    assert.equal(root.querySelector('.dsh-sc-rename-input'), null, 'rename editor is removed without committing')
    assert.equal(root.querySelector('[data-dsh-sc-reply-preview]'), null, 'hover preview is removed on suspend')
    assert.equal(root.querySelector('.is-dragging, .is-manual-dragging, .is-drop-before, .is-drop-after, .is-drop-target'), null)
    assert.equal(root.querySelector('.dsh-sc-pin-dropzone'), null)
    assert.deepEqual(fx.calls.rename, [], 'blur from detach never commits the cancelled rename')
    assert.ok(fx.byId().s00003, 'row still exists')
    assert.equal(fx.byId().s00003.displayTitle, 'Session 3', 'title was not renamed during suspension')

    // Hidden updates must not wake preview subscriptions or reload anything.
    await fx.publishList({
      s00002: { ...fx.byId().s00002, displayTitle: 'Preview row while hidden', updatedAt: NOW + 60_000 },
      s00003: { ...fx.byId().s00003, displayTitle: 'Renamed while hidden' },
    })
    await flush(10)
    assert.equal(fx.calls.preview.length, previewCallsBeforeSuspend, 'no preview request runs while suspended')
    assert.equal(root.querySelector('.dsh-sc-row[data-session-id="s00003"] .dsh-sc-row-title').textContent, 'Session 3')

    await fx.setWide(true)
    assert.equal(fx.sidebar(), sidebar)
    assert.equal(fx.portalRoot(), root)
    assert.equal(document.querySelectorAll('[data-test-menu]').length, 0)
    assert.equal(document.querySelector('[data-dsh-sc-tab-menu]'), null)
    assert.equal(root.querySelector('.dsh-sc-rename-input'), null)
    assert.equal(root.querySelector('[data-dsh-sc-reply-preview]'), null, 'hover preview does not reappear after resume')
    assert.equal(root.querySelector('.dsh-sc-row[data-session-id="s00003"]'), renameRow, 'the row DOM node is reused after cancelling rename')
    assert.equal(root.querySelector('.dsh-sc-row[data-session-id="s00003"] .dsh-sc-row-title').textContent, 'Renamed while hidden')
    assert.equal(fx.calls.preview.length, previewCallsBeforeSuspend, 'resume itself does not open the closed hover preview')
    assert.equal(renameValue, 'Session 3')

    // Interactive controls are live again after resume.
    const previewRowAfter = root.querySelector('.dsh-sc-row[data-session-id="s00002"]')
    await act(async () => {
      previewRowAfter.dispatchEvent(new dom.window.MouseEvent('mouseover', { bubbles: true }))
      await new Promise(resolve => setTimeout(resolve, 10))
    })
    await flush(0)
    assert.ok(fx.calls.preview.length > previewCallsBeforeSuspend, 'hover preview requests work again after resume')
    assert.ok(root.querySelector('[data-dsh-sc-reply-preview="hover"]'))
    await fx.click(root.querySelector('.dsh-sc-row[data-session-id="s00001"] .dsh-sc-row-more'))
    assert.ok(document.querySelector('[data-test-menu]'), 'row menu opens again after resume')
    await fx.click(root.querySelector('.dsh-sc-row[data-session-id="s00001"] .dsh-sc-row-more'))
    assert.equal(document.querySelectorAll('[data-test-menu]').length, 0)
  } finally {
    await fx.dispose()
  }
})

test('inline reply previews stop requesting while suspended and catch up once on resume', async () => {
  const fx = makeHarness({
    total: 3, workspaceCount: 1, previewConfig: 'inline', initialView: { viewMode: 'flat' },
  })
  try {
    await fx.mount()
    await flush(10)
    const row = fx.row('s00000')
    assert.ok(row.querySelector('[data-dsh-sc-reply-preview="inline"]'))
    const initialCalls = fx.calls.preview.length
    assert.ok(initialCalls >= 1)

    await fx.setWide(false)
    await fx.publishList({
      s00000: { ...fx.byId().s00000, updatedAt: NOW + 120_000, displayTitle: 'Inline title while hidden' },
    })
    await flush(20)
    assert.equal(fx.calls.preview.length, initialCalls, 'hidden inline previews neither request nor resubscribe')

    await fx.setWide(true)
    await flush(20)
    assert.equal(fx.row('s00000'), row, 'row DOM is still reused')
    assert.equal(fx.calls.preview.length, initialCalls + 1, 'resume re-enables exactly the changed inline preview')
    assert.equal(row.querySelector('.dsh-sc-row-title').textContent, 'Inline title while hidden')
    assert.equal(row.querySelector('[data-dsh-sc-reply-preview="inline"]')?.textContent, 'Latest answer for s00000')
  } finally {
    await fx.dispose()
  }
})

test('scroll position is captured before detach and restored across attach epochs and hidden scope changes', async () => {
  const fx = makeHarness({ total: 40, workspaceCount: 4 })
  try {
    await fx.mount()
    const root = fx.portalRoot()
    const sidebar = fx.sidebar()
    sidebar.scrollTop = 180
    assert.equal(sidebar.scrollTop, 180)

    await fx.setWide(false)
    assert.equal(root.isConnected, false)
    sidebar.scrollTop = 0 // simulate a detached scroller losing layout
    await fx.setWide(true)
    await flush(0)
    assert.equal(fx.sidebar(), sidebar)
    assert.equal(sidebar.scrollTop, 180, 'saved scrollTop is restored after reattach')

    // Slot replacement increments the attach epoch without changing
    // sidebarRendered.
    sidebar.scrollTop = 120
    await act(async () => {
      sidebar.dispatchEvent(new dom.window.Event('scroll', { bubbles: true }))
      const slot = document.querySelector('[data-slot="sidebar.workspaces"]')
      const replacement = slot.cloneNode(true)
      slot.replaceWith(replacement)
      sidebar.scrollTop = 0
      await new Promise(resolve => setTimeout(resolve, 15))
    })
    assert.equal(fx.portalRoot(), root)
    assert.equal(fx.sidebar(), sidebar)
    assert.equal(sidebar.scrollTop, 120, 'a slot/epoch change restores the current scroll after reattach')

    // Old scope keeps 180; new scope has its own saved position (initially 0).
    await fx.setWide(false)
    await act(async () => {
      fx.stores.view.set({ ...fx.stores.view.getSnapshot(), viewMode: 'flat' })
    })
    await fx.setWide(true)
    await flush(0)
    assert.equal(sidebar.scrollTop, 0, 'a new workspace scope uses its own saved scroll rather than the old scope')
    sidebar.scrollTop = 60
    await act(async () => {
      sidebar.dispatchEvent(new dom.window.Event('scroll', { bubbles: true }))
    })
    await fx.setWide(false)
    await act(async () => {
      fx.stores.view.set({ ...fx.stores.view.getSnapshot(), viewMode: 'grouped' })
    })
    await fx.setWide(true)
    await flush(0)
    assert.equal(sidebar.scrollTop, 120, 'returning to the earlier scope restores its latest saved position')
  } finally {
    await fx.dispose()
  }
})

test('native mode clears and later recreates the portal root, and disabling restores native ownership', async () => {
  const fx = makeHarness({ total: 8, workspaceCount: 2 })
  try {
    await fx.mount()
    const root = fx.portalRoot()
    const sidebar = fx.sidebar()
    const slot = document.querySelector('[data-slot="sidebar.workspaces"]')
    assert.ok(root && sidebar)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), true)
    const title = fx.byId().s00000.displayTitle

    await fx.publishList({ s00000: { ...fx.byId().s00000, displayTitle: 'Updated while native' } })
    await act(async () => {
      fx.stores.view.set({ ...fx.stores.view.getSnapshot(), sidebarMode: 'native' })
    })
    await flush(10)
    assert.equal(root.isConnected, false, 'native mode releases the portal root')
    assert.equal(root.parentElement, null)
    assert.equal(fx.portalRoot(), null)
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false, 'native slot is visible in native mode')
    assert.ok(document.querySelector('[data-dsh-sc-native-entry="native"]'))
    assert.equal(fx.stores.runtime.getSnapshot().fallbackNative, true)

    resetDiagnostics()
    await fx.click(document.querySelector('[data-dsh-sc-native-entry="native"] .dsh-sc-native-entry-action'))
    await flush(20)
    const restoredRoot = fx.portalRoot()
    assert.ok(restoredRoot && restoredRoot !== root, 'returning from native mode creates a fresh portal root')
    assert.ok(fx.sidebar() && fx.sidebar() !== sidebar)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(fx.row('s00000').querySelector('.dsh-sc-row-title').textContent, 'Updated while native')
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarMounts, 1)
    assert.equal(fx.stores.runtime.getSnapshot().fallbackNative, false)
    assert.notEqual(restoredRoot, root)
    assert.notEqual(title, fx.byId().s00000.displayTitle)

    await act(async () => { await fx.form.set('enabled', false) })
    await flush(10)
    assert.equal(restoredRoot.isConnected, false, 'disabling the plugin removes the root and React subtree')
    assert.equal(fx.portalRoot(), null)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false)
    await act(async () => { await fx.form.set('enabled', true) })
    await flush(20)
    const reenabledRoot = fx.portalRoot()
    assert.ok(reenabledRoot && reenabledRoot !== restoredRoot)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.ok(fx.sidebar())
  } finally {
    await fx.dispose()
  }
})

test('native search temporarily releases the root and closing it recreates enhanced state cleanly', async () => {
  const fx = makeHarness({ total: 8, workspaceCount: 2, nativeSearch: true })
  try {
    await fx.mount()
    const root = fx.portalRoot()
    const sidebar = fx.sidebar()
    const slot = document.querySelector('[data-slot="sidebar.workspaces"]')
    const input = slot.querySelector('input[type="text"]')
    const button = slot.querySelector('button[aria-expanded]')
    assert.ok(root && sidebar && input && button)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), true)

    await act(async () => {
      input.setAttribute('tabindex', '0')
      button.setAttribute('aria-expanded', 'true')
      await new Promise(resolve => setTimeout(resolve, 120))
    })
    await flush(40)
    assert.equal(fx.stores.runtime.getSnapshot().fallbackNative, true)
    assert.equal(root.isConnected, false, 'native search releases the enhanced portal root')
    assert.equal(fx.portalRoot(), null)
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false)
    assert.equal(document.activeElement, input, 'native search keeps focus in its own field')

    await act(async () => {
      input.setAttribute('tabindex', '-1')
      button.setAttribute('aria-expanded', 'false')
      await new Promise(resolve => setTimeout(resolve, 60))
    })
    await flush(50)
    const nextRoot = fx.portalRoot()
    assert.ok(nextRoot && nextRoot !== root, 'closing native search mounts a fresh enhanced root')
    assert.ok(fx.sidebar() && fx.sidebar() !== sidebar)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(fx.stores.runtime.getSnapshot().fallbackNative, false)
  } finally {
    await fx.dispose()
  }
})

test('a render error that first appears while suspended clears the kept root on resume and retry builds a fresh one', async () => {
  const fx = makeHarness({ total: 8, workspaceCount: 2 })
  const originalError = console.error
  console.error = () => {}
  try {
    await fx.mount()
    const root = fx.portalRoot()
    const sidebar = fx.sidebar()
    const slot = document.querySelector('[data-slot="sidebar.workspaces"]')
    await fx.setWide(false)
    const hiddenRoot = root
    await fx.publishList({
      s00000: { ...fx.byId().s00000, displayTitle: { broken: true } },
    })
    await flush(10)
    assert.equal(hiddenRoot.isConnected, false)
    assert.equal(fx.portalRoot(), null, 'the frozen hidden subtree does not render the broken title yet')

    await fx.setWide(true)
    await flush(20)
    assert.equal(fx.stores.runtime.getSnapshot().fallbackNative, true)
    assert.equal(fx.portalRoot(), null)
    assert.equal(hiddenRoot.isConnected, false)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false, 'crash restores native sidebar')
    assert.equal(document.querySelector('.dsh-sc-sidebar'), null)
    assert.ok(document.querySelector('[data-dsh-sc-native-entry="fallback"]'))

    await fx.publishList({ s00000: { ...fx.byId().s00000, displayTitle: 'Recovered title' } })
    await fx.click(document.querySelector('[data-dsh-sc-native-entry="fallback"] .dsh-sc-native-entry-action'))
    await flush(20)
    const recoveredRoot = fx.portalRoot()
    assert.ok(recoveredRoot && recoveredRoot !== hiddenRoot)
    assert.ok(fx.sidebar() && fx.sidebar() !== sidebar)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(fx.row('s00000').querySelector('.dsh-sc-row-title').textContent, 'Recovered title')
    assert.equal(fx.stores.runtime.getSnapshot().fallbackNative, false)
    assert.equal(document.querySelector('[data-dsh-sc-native-entry]'), null)
  } finally {
    console.error = originalError
    await fx.dispose()
  }
})

test('losing the host slot while wide suspends the kept sidebar, clears portals and rename, and reattaches live controls on the same root', async () => {
  const fx = makeHarness({
    total: 10, workspaceCount: 2, tabs: 3, layout: 'left', previewConfig: 'hover',
  })
  try {
    await fx.mount()
    const root = fx.portalRoot()
    const sidebar = fx.sidebar()
    const native = document.getElementById('native-parent')
    const slot = native.querySelector('[data-slot="sidebar.workspaces"]')
    const renameRow = fx.row('s00003')
    assert.ok(root && sidebar && slot && renameRow)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), true)

    // Open host/body-portal menus, a custom tab portal, hover preview and an
    // in-progress rename while the wide sidebar is attached.
    await fx.click(fx.row('s00001').querySelector('.dsh-sc-row-more'))
    await fx.click(document.querySelector('.dsh-sc-workspace-btn'))
    const moreButton = Array.from(document.querySelectorAll('.dsh-sc-topbar-actions button'))
      .find(button => button.getAttribute('aria-haspopup') === 'menu')
    assert.ok(moreButton)
    await fx.click(moreButton)
    assert.ok(document.querySelectorAll('[data-test-menu]').length >= 3, 'body-portal menus are open before slot loss')
    const verticalTab = document.querySelector('[data-dsh-sc-vtab="s00002"]')
    assert.ok(verticalTab)
    await act(async () => {
      verticalTab.dispatchEvent(new dom.window.MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: 60, clientY: 80,
      }))
    })
    await flush(0)
    assert.ok(document.querySelector('[data-dsh-sc-tab-menu]'), 'custom tab menu portal is open before slot loss')
    const previewRow = root.querySelector('.dsh-sc-row[data-session-id="s00002"]')
    await act(async () => {
      previewRow.dispatchEvent(new dom.window.MouseEvent('mouseover', { bubbles: true }))
      await new Promise(resolve => setTimeout(resolve, 10))
    })
    await flush(0)
    assert.ok(root.querySelector('[data-dsh-sc-reply-preview="hover"]'))
    await act(async () => {
      renameRow.querySelector('.dsh-sc-row-title').dispatchEvent(new dom.window.MouseEvent('dblclick', {
        bubbles: true, cancelable: true,
      }))
    })
    await flush(0)
    const renameInput = root.querySelector('.dsh-sc-rename-input')
    assert.ok(renameInput)
    await typeInto(renameInput, 'Unsaved during slot loss')

    resetDiagnostics()
    await act(async () => {
      slot.remove()
      await new Promise(resolve => setTimeout(resolve, 30))
    })
    await flush(0)

    assert.equal(root.isConnected, false, 'the kept root is detached when its host slot disappears')
    assert.equal(root.parentElement, null)
    assert.equal(fx.portalRoot(), null)
    assert.equal(fx.sidebar(), null)
    assert.equal(root.hasAttribute('hidden'), true)
    assert.equal(root.hasAttribute('inert'), true)
    assert.equal(root.getAttribute('aria-hidden'), 'true')
    assert.equal(root.contains(sidebar), true, 'the same sidebar DOM stays inside the detached root')
    assert.equal(sidebar.isConnected, false)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false)
    assert.equal(document.querySelectorAll('[data-test-menu]').length, 0, 'host menus and their body portals close')
    assert.equal(document.querySelector('[data-dsh-sc-tab-menu]'), null, 'the custom tab portal closes')
    assert.equal(root.querySelector('.dsh-sc-rename-input'), null, 'the cancelled rename editor is removed')
    assert.equal(root.querySelector('[data-dsh-sc-reply-preview]'), null, 'hover preview closes while suspended')
    assert.deepEqual(fx.calls.rename, [], 'slot loss never commits the rename')
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarSuspends, 1, 'slot loss publishes suspended=true to the kept sidebar')
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarResumes, 0)
    assert.ok(core.GROUP_DIAGNOSTICS.sidebarRenders >= 1, 'the suspended prop is rendered instead of being skipped')

    // Returning the same slot reattaches the same root and, critically, the
    // suspended prop must transition true -> false so the signal resets.
    await act(async () => {
      native.appendChild(slot)
      await new Promise(resolve => setTimeout(resolve, 30))
    })
    await flush(0)
    assert.equal(root.isConnected, true)
    assert.equal(root.parentElement, native)
    assert.equal(fx.portalRoot(), root, 'the same root is reattached')
    assert.equal(fx.sidebar(), sidebar, 'the same sidebar DOM is reattached')
    assert.equal(root.hasAttribute('hidden'), false)
    assert.equal(root.hasAttribute('inert'), false)
    assert.equal(root.hasAttribute('aria-hidden'), false)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarSuspends, 1)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarResumes, 1, 'reattach publishes resumed to the kept sidebar')

    // The row menu can open and close again after resume.
    await fx.click(fx.row('s00001').querySelector('.dsh-sc-row-more'))
    assert.equal(document.querySelectorAll('[data-test-menu]').length, 1, 'a row menu opens after reattach')
    await fx.click(fx.row('s00001').querySelector('.dsh-sc-row-more'))
    assert.equal(document.querySelectorAll('[data-test-menu]').length, 0, 'the reopened row menu closes again')

    // finishRename must no longer abort on a stale suspended signal.
    const titleAfter = root.querySelector('.dsh-sc-row[data-session-id="s00003"] .dsh-sc-row-title')
    await act(async () => {
      titleAfter.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true, cancelable: true }))
    })
    await flush(0)
    const editorAfter = root.querySelector('.dsh-sc-rename-input')
    assert.ok(editorAfter, 'double-click rename opens again after reattach')
    await typeInto(editorAfter, 'Saved after reattach')
    const enter = await pressKey(editorAfter, 'Enter')
    assert.equal(enter.defaultPrevented, true)
    await flush(10)
    assert.deepEqual(fx.calls.rename, [['s00003', 'Saved after reattach']], 'Enter commits the rename with a reset signal')
    assert.equal(root.querySelector('.dsh-sc-rename-input'), null)

    // A real wide fold still suspends and clears menus, then restores them live.
    await fx.click(fx.row('s00001').querySelector('.dsh-sc-row-more'))
    await fx.click(document.querySelector('.dsh-sc-workspace-btn'))
    assert.ok(document.querySelectorAll('[data-test-menu]').length >= 2)
    resetDiagnostics()
    await fx.setWide(false)
    assert.equal(fx.sidebar(), null)
    assert.equal(fx.portalRoot(), null)
    assert.equal(root.isConnected, false)
    assert.equal(document.querySelectorAll('[data-test-menu]').length, 0, 'wide fold clears open menus')
    assert.equal(root.querySelector('.dsh-sc-rename-input'), null)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), false)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarSuspends, 1)

    await fx.setWide(true)
    assert.equal(fx.portalRoot(), root)
    assert.equal(fx.sidebar(), sidebar)
    assert.equal(root.isConnected, true)
    assert.equal(slot.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(document.querySelectorAll('[data-test-menu]').length, 0, 'resume does not restore closed menus')
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarResumes, 1)
    assert.equal(fx.calls.rename.length, 1)
  } finally {
    await fx.dispose()
  }
})

test('multiple host slots never reselect a connected slot already hidden by this plugin', async () => {
  const fx = makeHarness({ total: 8, workspaceCount: 2 })
  const rect = () => [{
    x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 600, width: 200, height: 600, toJSON() {},
  }]
  const makeSlot = (label) => {
    const slot = document.createElement('div')
    slot.setAttribute('data-slot', 'sidebar.workspaces')
    slot.innerHTML = `<div class="native-workspace-browser">${label}</div>`
    slot.getClientRects = rect
    return slot
  }
  const waitForAttach = ms => new Promise(resolve => setTimeout(resolve, ms))
  try {
    await fx.mount()
    const root = fx.portalRoot()
    const sidebar = fx.sidebar()
    const native = document.getElementById('native-parent')
    const first = native.querySelector('[data-slot="sidebar.workspaces"]')
    assert.ok(root && sidebar && first)
    assert.equal(first.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarMounts, 1)

    // Simulate the old, already-hidden slot still reporting layout boxes. It
    // must still lose to a fresh active slot rather than being reselected.
    first.getClientRects = rect
    const secondParent = document.createElement('div')
    secondParent.id = 'second-native-parent'
    const second = makeSlot('Second native browser')
    await act(async () => {
      document.body.appendChild(secondParent)
      secondParent.appendChild(second)
      await waitForAttach(40)
    })
    await flush(0)
    assert.equal(fx.portalRoot(), root, 'the same portal root moves to the new active host')
    assert.equal(fx.sidebar(), sidebar)
    assert.equal(root.parentElement, secondParent)
    assert.equal(second.hasAttribute('data-dsh-session-control-hidden'), true, 'the active replacement is hidden')
    assert.equal(first.hasAttribute('data-dsh-session-control-hidden'), true, 'the old hidden slot stays excluded')
    assert.equal(document.querySelectorAll('[data-dsh-session-control-root]').length, 1)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarMounts, 1, 'moving mounts no second root')

    // A later attach pass triggered by slot content must not ping-pong back to
    // the still-connected old slot that this plugin previously hid.
    await act(async () => {
      second.appendChild(document.createElement('span'))
      await waitForAttach(30)
    })
    await flush(0)
    assert.equal(root.parentElement, secondParent, 'repeated attach keeps the fresh slot')
    assert.equal(first.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(second.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarMounts, 1)

    // A third fresh slot replaces the second: both older connected slots are
    // marked hidden and the current root moves again without rebuilding.
    const thirdParent = document.createElement('div')
    thirdParent.id = 'third-native-parent'
    const third = makeSlot('Third native browser')
    await act(async () => {
      document.body.appendChild(thirdParent)
      thirdParent.appendChild(third)
      await waitForAttach(40)
    })
    await flush(0)
    assert.equal(fx.portalRoot(), root)
    assert.equal(root.parentElement, thirdParent)
    assert.equal(third.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(second.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(first.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarMounts, 1)

    // Replacing the current slot with a fresh unmarked one in the same parent
    // clears only the disconnected old slot's marker.
    const fourth = makeSlot('Fourth native browser')
    await act(async () => {
      third.replaceWith(fourth)
      await waitForAttach(40)
    })
    await flush(0)
    assert.equal(fx.portalRoot(), root)
    assert.equal(fx.sidebar(), sidebar)
    assert.equal(root.parentElement, thirdParent)
    assert.equal(fourth.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(third.hasAttribute('data-dsh-session-control-hidden'), false, 'disconnected replaced slot is restored')
    assert.equal(first.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(second.hasAttribute('data-dsh-session-control-hidden'), true)
    assert.equal(core.GROUP_DIAGNOSTICS.sidebarMounts, 1)
  } finally {
    await fx.dispose()
  }
})
