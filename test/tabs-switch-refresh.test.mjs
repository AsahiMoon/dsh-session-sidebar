import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'

// Only exercise the public runtime and existing __test instrumentation. No
// source instrumentation, wall-clock thresholds or private hook replacement.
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

const icon = name => function Icon() { return React.createElement('span', { 'data-icon': name }) }
const primitivesBase = {
  Button: ({ children, ...props }) => React.createElement('button', { type: 'button', ...props }, children),
  Menu: ({ open, anchor, items, onSelect }) => React.createElement('div', { className: 'test-menu' },
    anchor,
    open ? React.createElement('div', { role: 'menu' }, items.map(item => item.type === 'separator' ? null
      : React.createElement('button', { key: item.id, type: 'button', 'data-menu-item': item.id, onClick: () => onSelect?.(item.id) }, item.label))) : null,
  ),
  Modal: ({ open, title, children, footer }) => open ? React.createElement('div', { 'data-modal': title }, children, footer) : null,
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
const NOW = Date.now()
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

function resetGroupDiagnostics() {
  for (const key of Object.keys(core.GROUP_DIAGNOSTICS)) core.GROUP_DIAGNOSTICS[key] = 0
}

function makeHarness({ total = 160, workspaceCount = 8, preview = 5, tabs = 0, deferHost = false, sortBy = 'updated', tabsLayout = 'top' } = {}) {
  const ids = Array.from({ length: total }, (_, index) => `s${pad(index, 5)}`)
  const workspaceIds = Array.from({ length: workspaceCount }, (_, index) => `w${pad(index, 3)}`)
  let byId = {}
  const statuses = new Map()
  const items = workspaceIds.map((workspaceId, workspaceIndex) => ({ workspaceId, title: `Workspace ${workspaceIndex}`, path: `C:/work/${workspaceId}`, sessionIds: [] }))
  let currentId = ids[0]
  for (const [index, id] of ids.entries()) {
    byId[id] = {
      id, displayTitle: `Session ${index}`, updatedAt: NOW - (index + 1) * 60_000,
      gitBranch: `feature/topic-${index % 7}`, blank: false,
      retainedBy: id === currentId ? { mainView: 1 } : {}, running: false,
    }
    statuses.set(id, { running: false, completionUnread: false })
    items[index % workspaceCount].sessionIds.push(id)
  }
  const listStore = externalStore({ phase: 'ready', ids, byId, projectionsBySession: {} })
  const statusStore = externalStore(statuses)
  const workspaceStore = externalStore({
    items, archivedSessionIds: [], pinnedSessionIds: [],
  })
  const overrides = {
    animations: false, previewSessionLimit: String(preview), timeGroupsMode: 'off',
    stableOrder: true, replyPreviewMode: 'none', pinSessions: false,
    tabsLayout, sessionTabs: tabs > 0, tabsMaxVisible: '20',
  }
  const configValue = core.normalizeConfig(overrides)
  const formSnapshot = { status: 'ready', value: configValue, writable: true, revision: 1, base: {}, user: overrides }
  const form = { getSnapshot: () => formSnapshot, subscribe: () => noop, set: async () => true, unset: async () => true }
  const publish = () => listStore.set({ ...listStore.getSnapshot(), byId })
  const hostNavigate = id => {
    if (!byId[id]) return false
    if (id === currentId) return true
    // Mutate only the two summaries involved in sync retain/release. Keep all
    // other summary objects identical, as a narrow host publication would.
    byId = {
      ...byId,
      [currentId]: { ...byId[currentId], retainedBy: {} },
      [id]: { ...byId[id], retainedBy: { mainView: 1 } },
    }
    currentId = id
    publish()
    return true
  }
  const calls = { open: [] }
  const services = {
    locale: { register: () => noop, bind: () => key => core.DICTS.zh[key] ?? key, subscribe: () => noop, getSnapshot: () => ({}) },
    contextMenus: { register: () => noop, open: noop },
    sessions: { list: { getSnapshot: () => listStore.getSnapshot(), subscribe: listStore.subscribe }, subagentAddress: () => undefined },
    uiSession: { sessionStatus: { getSnapshot: () => statusStore.getSnapshot(), subscribe: statusStore.subscribe } },
    workspaces: { list: { getSnapshot: () => workspaceStore.getSnapshot(), subscribe: workspaceStore.subscribe } },
    uiWorkspace: {
      openSession: id => { calls.open.push(id); return deferHost || hostNavigate(id) },
      pinSession: noop, unpinSession: noop, archiveSession: async () => {}, unarchiveSession: async () => {},
      cancelSession: noop, stopSession: noop, pickDirectory: async () => null, openWorkspace: async () => {}, startSession: noop,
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
  document.body.innerHTML = ''
  dom.window.localStorage.clear()
  dom.window.localStorage.setItem(core.STORAGE.view, JSON.stringify({
    viewMode: 'grouped', workspaceId: null, sortBy, filter: 'all', collapsed: {},
  }))
  const native = document.createElement('div')
  const slot = document.createElement('div')
  slot.setAttribute('data-slot', 'sidebar.workspaces')
  slot.innerHTML = '<div class="native-workspace-browser">Native browser</div>'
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
  const container = document.createElement('div')
  document.body.appendChild(conversationRoot)
  document.body.appendChild(overlay)
  document.body.appendChild(container)
  plugin.apply(ctx)
  const footer = registrations.find(entry => entry.options.name === 'sidebar.footer.action')
  assert.ok(footer, 'production apply registers the footer runtime')
  const injected = footer.options.inject()
  const { stores } = injected
  if (tabs > 0) stores.tabs.set({ ids: ids.slice(0, tabs) })
  stores.tabsUi.set({ collapsed: false, closed: [] })
  const useSessions = selector => selector(React.useSyncExternalStore(listStore.subscribe, listStore.getSnapshot))
  const useSessionStatus = selector => selector(React.useSyncExternalStore(statusStore.subscribe, statusStore.getSnapshot))
  const useWorkspaces = selector => selector(React.useSyncExternalStore(workspaceStore.subscribe, workspaceStore.getSnapshot))
  const props = {
    ...injected, wide: true, useSessions, useSessionStatus, useWorkspaces,
    useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
  }
  const root = createRoot(container)
  const harness = {
    stores, calls, byId: () => byId, listStore, container,
    async mount() {
      await act(async () => { root.render(React.createElement(core.SessionControlRuntime, props)) })
      await flush(0)
      await flush(0)
    },
    async dispose() {
      await act(async () => { root.unmount() })
    },
    async click(element) {
      assert.ok(element, 'expected clickable element')
      await act(async () => { element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })) })
      await flush(0)
    },
    rowButton(id) {
      return document.querySelector(`.dsh-sc-row[data-session-id="${id}"] .dsh-sc-row-open`)
    },
    isCurrent(id) {
      return document.querySelector(`.dsh-sc-row[data-session-id="${id}"]`)?.classList.contains('is-current') === true
    },
    rowIds() {
      return Array.from(document.querySelectorAll('.dsh-sc-sidebar .dsh-sc-row[data-session-id]')).map(node => node.getAttribute('data-session-id'))
    },
    async publishCurrent(id) {
      assert.ok(byId[id], 'known session')
      await act(async () => { hostNavigate(id) })
      await flush(0)
    },
    async retitle(id, title) {
      assert.ok(byId[id], 'known session')
      byId = { ...byId, [id]: { ...byId[id], displayTitle: title } }
      await act(async () => { publish() })
      await flush(0)
    },
    async updateSummary(id, patch) {
      assert.ok(byId[id], 'known session')
      byId = { ...byId, [id]: { ...byId[id], ...patch } }
      await act(async () => { publish() })
      await flush(0)
    },
    header, scroller, conversation,
  }
  return harness
}

test('updated and created sorts record a visit without rebuilding workspace group metadata', async () => {
  for (const sortBy of ['updated', 'created']) {
    const fx = makeHarness({ deferHost: true, sortBy })
    try {
      await fx.mount()
      assert.equal(fx.rowIds().length, 40, `${sortBy}: eight expanded workspaces show five preview rows each`)
      assert.equal(fx.isCurrent('s00000'), true)
      resetGroupDiagnostics()
      await fx.click(fx.rowButton('s00022'))
      assert.equal(fx.calls.open.at(-1), 's00022')
      assert.equal(fx.isCurrent('s00000'), true, `${sortBy}: the deferred host still shows the old current session`)
      assert.equal(typeof fx.stores.visited.getSnapshot().seen.s00022, 'number', `${sortBy}: the click already persisted the visit`)
      const observed = { builds: core.GROUP_DIAGNOSTICS.groupMetaBuilds, rowVisits: core.GROUP_DIAGNOSTICS.groupMetaRowVisits }
      assert.deepEqual(observed, { builds: 0, rowVisits: 0 },
        `${sortBy}: visit-only row change rebuilt ${observed.builds} group metadata records and rescanned ${observed.rowVisits} member rows`)
    } finally {
      await fx.dispose()
    }
  }
})

test('mainView-only host publication after a click neither rebuilds group metadata nor loses the highlight', async () => {
  // The click pre-records the visit, but the host takes ownership of opening
  // asynchronously. Only the later retain/release publication is measured.
  const fx = makeHarness({ deferHost: true })
  try {
    await fx.mount()
    await fx.click(fx.rowButton('s00022'))
    assert.equal(fx.calls.open.at(-1), 's00022')
    assert.equal(fx.isCurrent('s00000'), true, 'host has not published the switch yet')
    resetGroupDiagnostics()
    await fx.publishCurrent('s00022')
    assert.equal(fx.isCurrent('s00022'), true)
    assert.equal(fx.isCurrent('s00000'), false)
    const observed = { builds: core.GROUP_DIAGNOSTICS.groupMetaBuilds, rowVisits: core.GROUP_DIAGNOSTICS.groupMetaRowVisits }
    assert.deepEqual(observed, { builds: 0, rowVisits: 0 },
      `retention-only publication rebuilt ${observed.builds} group metadata records and rescanned ${observed.rowVisits} member rows`)
  } finally {
    await fx.dispose()
  }
})

test('retention-only publication reuses row metadata and does not rebuild an unchanged stable order', async () => {
  const fx = makeHarness({ deferHost: true, sortBy: 'updated' })
  try {
    await fx.mount()
    await fx.click(fx.rowButton('s00022'))
    resetGroupDiagnostics()
    await fx.publishCurrent('s00022')
    assert.equal(fx.isCurrent('s00022'), true)
    assert.equal(core.GROUP_DIAGNOSTICS.buildAllRowsRuns, 1, 'the host publication reruns the allRows memo')
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFullRows, 0, 'equal-content retain/release summaries never take the full row path')
    assert.equal(core.GROUP_DIAGNOSTICS.rowCacheFastPaths, 160, 'every row reuses its structural metadata through the field-level fast path')
    assert.equal(core.GROUP_DIAGNOSTICS.stableOrderRebuilds, 0, 'updated sorting stays stable without rebuilding ranks on navigation')
  } finally {
    await fx.dispose()
  }
})

test('stable order holds background timestamp churn but adopts the new natural order when current switches', async () => {
  const fx = makeHarness()
  const w0Order = () => Array.from(document.querySelectorAll('[data-dsh-sc-workspace-id="w000"] .dsh-sc-row[data-session-id]'),
    node => node.getAttribute('data-session-id'))
  try {
    await fx.mount()
    const before = ['s00000', 's00008', 's00016', 's00024', 's00032']
    assert.deepEqual(w0Order(), before)
    await fx.updateSummary('s00032', { updatedAt: NOW + 60_000 })
    assert.deepEqual(w0Order(), before, 'background timestamp updates must not jump the stable order')
    await fx.publishCurrent('s00008')
    assert.equal(fx.isCurrent('s00008'), true)
    assert.deepEqual(w0Order(), ['s00032', 's00000', 's00008', 's00016', 's00024'],
      'switching the current session must immediately establish the new natural order')
  } finally {
    await fx.dispose()
  }
})

test('navigation still updates the highlight, visited-time ranking and real title changes', async () => {
  const fx = makeHarness()
  try {
    await fx.mount()
    await fx.click(fx.rowButton('s00022'))
    assert.equal(fx.isCurrent('s00022'), true)
    await fx.publishCurrent('s00024')
    assert.equal(fx.isCurrent('s00024'), true)
    await act(async () => {
      fx.stores.view.set({ ...fx.stores.view.getSnapshot(), viewMode: 'flat', sortBy: 'visited' })
    })
    await flush(0)
    const order = fx.rowIds()
    assert.ok(order.indexOf('s00022') >= 0 && order.indexOf('s00000') >= 0, 'both visited sessions remain visible')
    assert.ok(order.indexOf('s00022') < order.indexOf('s00000'),
      'the clicked session outranks the mount-time visit under visited sorting')
    assert.equal(fx.isCurrent('s00024'), true, 'sort/view changes keep the current highlight')
    await fx.retitle('s00022', 'Renamed while visible')
    const title = document.querySelector('.dsh-sc-row[data-session-id="s00022"] .dsh-sc-row-title')
    assert.equal(title?.textContent, 'Renamed while visible', 'a real summary content update is not hidden by reuse')
    await fx.updateSummary('s00022', { gitBranch: 'feature/changed-with-same-title' })
    const branch = document.querySelector('.dsh-sc-row[data-session-id="s00022"] .dsh-sc-row-branch-name')
    assert.equal(branch?.textContent, 'feature/changed-with-same-title',
      'a non-title summary field still invalidates the row when the title is identical')
  } finally {
    await fx.dispose()
  }
})

test('a left-layout tab switch rerenders only the old and new vertical tab items', async () => {
  const fx = makeHarness({ total: 160, tabs: 100, tabsLayout: 'left' })
  try {
    await fx.mount()
    assert.equal(document.querySelectorAll('.dsh-sc-vtab').length, 100)
    assert.equal(document.querySelector('.dsh-sc-vtab.is-active')?.getAttribute('data-dsh-sc-vtab'), 's00000')
    core.GROUP_DIAGNOSTICS.verticalTabItemRenders = 0
    await fx.click(document.querySelector('[data-dsh-sc-vtab-open="s00022"]'))
    assert.equal(fx.isCurrent('s00022'), true)
    assert.equal(document.querySelector('.dsh-sc-vtab.is-active')?.getAttribute('data-dsh-sc-vtab'), 's00022')
    assert.equal(document.querySelector('[data-dsh-sc-vtab="s00000"]').classList.contains('is-active'), false)
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabItemRenders, 2,
      `a normal switch rendered ${core.GROUP_DIAGNOSTICS.verticalTabItemRenders} vertical tab items instead of only the two active-state changes`)
    core.GROUP_DIAGNOSTICS.verticalTabItemRenders = 0
    await fx.updateSummary('s00033', { displayTitle: 'Updated distant tab' })
    assert.equal(document.querySelector('[data-dsh-sc-vtab="s00033"] .dsh-sc-vtab-title')?.textContent, 'Updated distant tab')
    assert.equal(core.GROUP_DIAGNOSTICS.verticalTabItemRenders, 1,
      `one title update rendered ${core.GROUP_DIAGNOSTICS.verticalTabItemRenders} vertical tab items instead of only the changed tab`)
  } finally {
    await fx.dispose()
  }
})

test('top tabs ignore streaming text and unrelated DOM churn instead of rereading layout geometry', async () => {
  const fx = makeHarness({ tabs: 3 })
  const originalRect = dom.window.Element.prototype.getBoundingClientRect
  const probes = []
  dom.window.Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
    probes.push(this)
    return originalRect.call(this)
  }
  try {
    await fx.mount()
    assert.ok(document.querySelector('[data-dsh-sc-tabs]'), 'top tab strip is mounted')
    await flush(20)
    const unrelated = document.createElement('p')
    document.body.appendChild(unrelated)
    await flush(10)
    probes.length = 0
    for (let index = 0; index < 8; index++) {
      if (index % 2 === 0) unrelated.textContent = `unrelated ${index}`
      else fx.scroller.textContent = `streamed assistant answer ${index}`
      await flush(10)
    }
    assert.equal(probes.length, 0,
      `8 unrelated/transcript text updates triggered ${probes.length} getBoundingClientRect probes (${[...new Set(probes.map(el => el.tagName + (el.hasAttribute('data-conversation-scroll') ? '[data-conversation-scroll]' : '')))].join(', ')})`)
  } finally {
    dom.window.Element.prototype.getBoundingClientRect = originalRect
    await fx.dispose()
  }
})

test('stable-order cache stays bounded when new keys take the empty-previous fast path', () => {
  const cache = new Map()
  for (let index = 0; index < 40; index++) {
    assert.equal(cache.get(`key:${index}`), undefined, 'each key below is first seen through the fast path')
    core.rememberStableOrder(cache, `key:${index}`, [`row-${index}`])
    assert.ok(cache.size <= 32, `cache grew to ${cache.size} after inserting key ${index}`)
  }
  assert.equal(cache.size, 32)
  assert.equal(cache.has('key:7'), false, 'the oldest first-seen keys are evicted')
  assert.equal(cache.has('key:8'), true)
  assert.equal(cache.has('key:39'), true)
  assert.deepEqual(cache.get('key:39'), ['row-39'], 'the stable order payload is preserved')
  // Updating the current oldest key refreshes its recency and still keeps the
  // cache bounded, so a busy stable-order key cannot grow or evict itself.
  core.rememberStableOrder(cache, 'key:8', ['row-8-refreshed'])
  assert.equal(cache.size, 32)
  assert.deepEqual(cache.get('key:8'), ['row-8-refreshed'])
  core.rememberStableOrder(cache, 'key:40', ['row-40'])
  assert.equal(cache.size, 32)
  assert.equal(cache.has('key:8'), true, 'a refreshed key survives later insertions')
  assert.equal(cache.has('key:9'), false, 'the next-oldest key is evicted instead')
})

test('top tabs probe after ordinary siblings move the header or conversation path but not for neutral DOM churn', async () => {
  const fx = makeHarness({ tabs: 3 })
  const originalRect = dom.window.Element.prototype.getBoundingClientRect
  const probes = []
  dom.window.Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
    probes.push(this)
    return originalRect.call(this)
  }
  try {
    await fx.mount()
    await flush(20)
    assert.ok(document.querySelector('[data-dsh-sc-tabs]'), 'top tab strip is mounted')
    const conversationRoot = fx.header.parentElement
    assert.equal(conversationRoot.parentElement, document.body)
    const waitForProbe = async element => {
      const deadline = Date.now() + 800
      while (!probes.includes(element) && Date.now() < deadline) await flush(10)
      return probes.includes(element)
    }

    // Neutral churn: an element after the conversation column, an element
    // appended inside the transcript, and an element in an unrelated subtree
    // must not schedule layout scans.
    probes.length = 0
    const trailing = document.createElement('div')
    trailing.textContent = 'after conversation column'
    document.body.appendChild(trailing)
    const message = document.createElement('div')
    message.textContent = 'streamed assistant element'
    fx.scroller.appendChild(message)
    const unrelatedHost = document.createElement('section')
    const unrelatedBanner = document.createElement('div')
    unrelatedHost.appendChild(unrelatedBanner)
    document.body.appendChild(unrelatedHost)
    await flush(50)
    assert.equal(probes.length, 0,
      `neutral DOM mutations triggered ${probes.length} getBoundingClientRect probes (${[...new Set(probes.map(el => el.tagName))].join(', ')})`)
    trailing.remove()
    message.remove()
    unrelatedHost.remove()
    await flush(50)
    assert.equal(probes.length, 0, 'removing neutral DOM churn also needs no geometry probe')

    // An ordinary sibling after the tracked conversation content is neutral.
    const footer = document.createElement('div')
    probes.length = 0
    conversationRoot.appendChild(footer)
    await flush(50)
    assert.equal(probes.length, 0, 'a sibling after the conversation content does not move the tracked header or scroller')
    footer.remove()
    await flush(50)
    assert.equal(probes.length, 0, 'removing a below-content sibling is equally neutral')

    // A plain banner inserted/removed directly above the header (inside the
    // shared conversation root) shifts the header without resizing it.
    const banner = document.createElement('div')
    banner.className = 'plain-top-banner'
    banner.textContent = 'Maintenance notice'
    probes.length = 0
    conversationRoot.insertBefore(banner, fx.header)
    assert.ok(await waitForProbe(fx.header),
      `inserting an ordinary sibling above the header must measure it (saw ${probes.map(el => el.tagName).join(', ') || 'no probes'})`)
    probes.length = 0
    banner.remove()
    assert.ok(await waitForProbe(fx.header),
      `removing an ordinary sibling above the header must measure it (saw ${probes.map(el => el.tagName).join(', ') || 'no probes'})`)

    // A plain spacer between the header and conversation root moves the
    // tracked conversation content/scroller and must be noticed too.
    const spacer = document.createElement('div')
    probes.length = 0
    conversationRoot.insertBefore(spacer, fx.conversation)
    assert.ok(await waitForProbe(fx.scroller),
      `inserting an ordinary sibling above the conversation content must measure the scroller (saw ${probes.map(el => el.tagName).join(', ') || 'no probes'})`)
    probes.length = 0
    spacer.remove()
    assert.ok(await waitForProbe(fx.scroller),
      `removing an ordinary sibling above the conversation content must measure the scroller (saw ${probes.map(el => el.tagName).join(', ') || 'no probes'})`)

    // The same banner above a structural ancestor of the conversation root
    // (here the document body) shifts the whole tracked path.
    const ancestorBanner = document.createElement('div')
    ancestorBanner.textContent = 'Global notice above the conversation column'
    probes.length = 0
    document.body.insertBefore(ancestorBanner, conversationRoot)
    assert.ok(await waitForProbe(fx.header),
      `inserting an ordinary sibling above the structural ancestor path must measure the header (saw ${probes.map(el => el.tagName).join(', ') || 'no probes'})`)
    probes.length = 0
    ancestorBanner.remove()
    assert.ok(await waitForProbe(fx.header),
      `removing an ordinary sibling above the structural ancestor path must measure the header (saw ${probes.map(el => el.tagName).join(', ') || 'no probes'})`)
  } finally {
    dom.window.Element.prototype.getBoundingClientRect = originalRect
    await fx.dispose()
  }
})

test('top tabs still probe after their conversation header and scroller are replaced', async () => {
  const fx = makeHarness({ tabs: 3 })
  const originalRect = dom.window.Element.prototype.getBoundingClientRect
  const probes = []
  dom.window.Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
    probes.push(this)
    return originalRect.call(this)
  }
  try {
    await fx.mount()
    await flush(20)
    probes.length = 0
    const nextHeader = document.createElement('header')
    nextHeader.setAttribute('data-window-drag', '')
    nextHeader.innerHTML = '<div data-conversation-header-leading=""></div>'
    fx.header.replaceWith(nextHeader)
    const nextScroller = document.createElement('div')
    nextScroller.setAttribute('data-conversation-scroll', '')
    fx.scroller.replaceWith(nextScroller)
    await flush(25)
    assert.ok(probes.includes(nextHeader),
      `replacement header must be measured (saw ${probes.length} probes on ${[...new Set(probes)].map(el => el.tagName).join(', ') || 'none'})`)
    assert.ok(probes.includes(nextScroller),
      `replacement scroller must be measured (saw ${probes.length} probes on ${[...new Set(probes)].map(el => el.tagName).join(', ') || 'none'})`)
  } finally {
    dom.window.Element.prototype.getBoundingClientRect = originalRect
    await fx.dispose()
  }
})
