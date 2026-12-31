import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(?:([A-Za-z]:))/, '$1'))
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
  observe() {}
  unobserve() {}
  disconnect() {}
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
const primitives = new Proxy({
  Button: ({ children, ...props }) => React.createElement('button', { type: 'button', ...props }, children),
  Switch: ({ checked, label, onChange, disabled }) => React.createElement('button', {
    type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label, disabled,
    onClick: () => onChange(!checked),
  }),
  SegmentedControl: ({ options, value, onChange, label }) => React.createElement('div', { 'data-segmented': label },
    options.map(option => React.createElement('button', {
      key: option.value, type: 'button', onClick: () => onChange(option.value), 'data-active': option.value === value,
    }, option.label))),
  Menu: ({ open, anchor, items, onSelect }) => React.createElement('div', null,
    anchor,
    open ? React.createElement('div', { role: 'menu' }, items.map(item => item.type === 'separator' ? null
      : React.createElement('button', { key: item.id, type: 'button', disabled: Boolean(item.disabled), onClick: () => onSelect?.(item.id) }, item.label))) : null),
  Modal: ({ open, title, description, children, footer }) => open
    ? React.createElement('div', { 'data-modal': title }, React.createElement('h2', null, title), description, children, footer) : null,
  Toast: ({ text }) => React.createElement('div', { 'data-toast': text }, text),
}, {
  get(target, prop) {
    if (prop in target) return target[prop]
    if (typeof prop === 'string' && prop.startsWith('Icon')) return icon(prop)
    return undefined
  },
})
const plugin = definition.factory(id => id === 'react' ? React : id === 'react-dom' ? { createPortal } : primitives)
const core = plugin.__test
const noop = () => {}

// The public cache additions belong to the preview-refresh implementation.
// Fall back to peek only so the old tree fails on behavior, not a typo.
const read = (cache, id, stamp) => typeof cache.read === 'function' ? cache.read(id, stamp) : cache.peek(id, stamp)
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
const PREVIEW_DIAGNOSTICS = ['enabledRuntimeRenders', 'sidebarRenders', 'groupCacheHits', 'groupCacheMisses']
function requireDiagnostics() {
  for (const name of PREVIEW_DIAGNOSTICS) {
    assert.equal(typeof core.GROUP_DIAGNOSTICS[name], 'number',
      `GROUP_DIAGNOSTICS.${name} must count production renders/cache use in the preview-refresh implementation`)
  }
}

function messageEntries(text) {
  if (!text) return []
  return [{ type: 'event', event: { type: 'assistant/message', data: { message: {
    role: 'assistant', content: [{ type: 'reasoning', text: 'private thought' }, { type: 'text', text }],
  } } } }]
}

test('reply preview cache: read is pure and an old stamp cannot delete or overwrite the newer answer', async () => {
  const calls = []
  const cache = core.createReplyPreviewCache({
    loader: async (id, stamp) => { calls.push(`${id}:${stamp}`); return `answer ${stamp}` },
  })
  try {
    await cache.request('a', 2)
    const newer = read(cache, 'a', 2)
    assert.equal(newer?.text, 'answer 2')
    assert.equal(read(cache, 'a', 1), null)
    assert.strictEqual(read(cache, 'a', 2), newer, 'a mismatched read must not delete the newer entry or return a fresh object')
    cache.prune(new Map([['a', 2]]))
    const before = calls.length
    const stale = cache.request('a', 1)
    assert.equal(read(cache, 'a', 2)?.text, 'answer 2', 'an invalid old stamp must not evict the valid newer result')
    assert.equal(calls.length, before, 'an invalid stamp must not start another history load')
    assert.equal(await stale, null)
    assert.equal(read(cache, 'a', 2)?.text, 'answer 2')
  } finally {
    cache.clear()
  }
})

test('reply preview cache: cancellation settles, same-key retry resists a late old answer, and concurrency stays bounded', async () => {
  const loads = []
  const cache = core.createReplyPreviewCache({
    maxConcurrent: 1,
    loader: (id, stamp) => new Promise((resolve, reject) => loads.push({ id, stamp, resolve, reject })),
  })
  try {
    const abandoned = cache.request('a', 1)
    await tick()
    assert.equal(loads.length, 1)
    cache.prune(new Map())
    assert.equal(await abandoned, null)
    cache.prune(new Map([['a', 1]]))
    const retry = cache.request('a', 1)
    assert.equal(cache.request('a', 1), retry, 'the retried stamp must still deduplicate')
    await tick()
    assert.equal(loads.length, 2)
    const queued = cache.request('b', 1)
    await tick()
    assert.equal(loads.length, 2, 'the second session waits behind the retry')

    loads[0].resolve('stale answer')
    await tick()
    assert.equal(read(cache, 'a', 1), null, 'a cancelled loader must not publish its result')
    assert.equal(cache.stats().active, 1, 'the late old loader must not free the retry concurrency slot')
    assert.equal(loads.length, 2, 'the queued session must not start while the retry is still active')
    assert.equal(cache.request('a', 1), retry, 'late work must not remove the retry request mapping')

    loads[1].resolve('fresh answer')
    assert.equal((await retry).text, 'fresh answer')
    await tick()
    assert.equal(loads.length, 3, 'the next queued request starts only after the retry completes')
    assert.equal(loads[2].id, 'b')
    loads[2].resolve('second answer')
    assert.equal((await queued).text, 'second answer')
  } finally {
    cache.clear()
  }
})

test('reply preview cache: per-id notifications, in-flight dedupe, async failures, empty answers, eviction and invalidation', async () => {
  const loads = []
  const cache = core.createReplyPreviewCache({
    maxConcurrent: 2,
    loader: (id, stamp) => new Promise((resolve, reject) => loads.push({ id, stamp, resolve, reject })),
  })
  assert.equal(typeof cache.subscribe, 'function', 'the cache needs per-session subscriptions')
  const events = { a1: [], a2: [], b: [], c: [] }
  const offs = []
  try {
    offs.push(cache.subscribe('a', () => events.a1.push(read(cache, 'a', 10)?.status ?? null)))
    offs.push(cache.subscribe('a', () => events.a2.push(read(cache, 'a', 10)?.status ?? null)))
    offs.push(cache.subscribe('b', () => events.b.push(read(cache, 'b', 10)?.status ?? null)))
    offs.push(cache.subscribe('c', () => events.c.push(read(cache, 'c', 10)?.status ?? null)))

    const a = cache.request('a', 10)
    assert.equal(cache.request('a', 10), a, 'copies sharing id and stamp share one in-flight promise')
    await tick()
    assert.deepEqual(loads.map(load => load.id), ['a'])
    loads[0].resolve('**shared answer**')
    const ready = await a
    await tick()
    assert.equal(ready.text, 'shared answer')
    assert.deepEqual(events.a1, ['ready'])
    assert.deepEqual(events.a2, ['ready'])
    assert.deepEqual(events.b, [])
    assert.ok(read(cache, 'a', 10) === read(cache, 'a', 10), 'snapshots stay referentially stable')
    assert.equal((await cache.request('a', 10)).text, 'shared answer')
    assert.equal(loads.length, 1, 'a completed hit does not reload')

    const b = cache.request('b', 10)
    await tick()
    loads[1].reject(new Error('history unavailable'))
    const failed = await b
    await tick()
    assert.deepEqual({ status: failed.status, text: failed.text }, { status: 'error', text: '' })
    assert.deepEqual(events.b, ['error'], 'the failed id notifies its subscribers after the rejection')
    assert.deepEqual(events.a1, ['ready'], 'another id failure does not notify a')
    assert.equal((await cache.request('b', 10)).status, 'error')
    assert.equal(loads.filter(load => load.id === 'b').length, 1, 'async failures stay cached for the same stamp')

    const c = cache.request('c', 10)
    await tick()
    loads[2].resolve('')
    assert.deepEqual({ status: (await c).status, text: read(cache, 'c', 10).text }, { status: 'ready', text: '' })
    await tick()
    assert.deepEqual(events.c, ['ready'])
    await cache.request('c', 10)
    assert.equal(loads.filter(load => load.id === 'c').length, 1, 'an empty answer is cached too')

    const beforeEviction = [...events.a1]
    const limited = core.createReplyPreviewCache({ maxEntries: 2, loader: async id => `answer ${id}` })
    let evicted = 0
    let invalidated = 0
    let cleared = 0
    try {
      limited.subscribe('x', () => { evicted++ })
      limited.subscribe('y', () => { invalidated++ })
      await limited.request('x', 1)
      await limited.request('y', 1)
      const xReads = evicted
      await limited.request('z', 1)
      assert.equal(read(limited, 'x', 1), null)
      assert.equal(limited.size, 2)
      assert.equal(evicted, xReads + 1, 'evicting a cached session notifies its subscribers')
      const yReads = invalidated
      limited.invalidate('y', 1)
      assert.equal(read(limited, 'y', 1), null)
      assert.equal(invalidated, yReads + 1, 'explicit invalidation notifies its subscribers')
      limited.subscribe('z', () => { cleared++ })
      limited.clear()
      assert.equal(cleared, 1, 'clear notifies still-mounted subscribers')
      assert.equal(limited.size, 0)
    } finally {
      limited.clear()
    }
    assert.deepEqual(events.a1, beforeEviction, 'unrelated cache eviction does not touch a')
  } finally {
    for (const off of offs) off()
    cache.clear()
  }
})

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
  conversation.appendChild(document.createElement('div')).setAttribute('data-conversation-scroll', '')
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
    set: next => { state = next; for (const listener of [...listeners]) listener() },
  }
}

function statefulForm(overrides) {
  let snapshot = {
    status: 'ready', value: { ...core.DEFAULTS, ...overrides }, writable: true,
    revision: 1, base: {}, user: { ...overrides },
  }
  const listeners = new Set()
  const emit = () => { for (const listener of [...listeners]) listener() }
  return {
    getSnapshot: () => snapshot,
    subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener) },
    async set(field, value) {
      snapshot = { ...snapshot, value: { ...snapshot.value, [field]: value }, user: { ...snapshot.user, [field]: value }, revision: snapshot.revision + 1 }
      emit()
      return true
    },
    async unset() { return true },
    async mutate() { return true },
  }
}

async function flush(ms = 0) {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })
}

function createSessionData({ count, grouped, pinnedIds }) {
  const now = 1_900_000_000_000
  const ids = Array.from({ length: count }, (_, index) => `s${index}`)
  const byId = {}
  for (const [index, id] of ids.entries()) {
    byId[id] = {
      id, displayTitle: `Session ${index}`, updatedAt: now - index * 60_000, blank: false,
      retainedBy: index === 0 ? { mainView: 1 } : {}, running: false, gitBranch: 'main',
    }
  }
  const list = { phase: 'ready', ids, byId, projectionsBySession: {} }
  const statuses = new Map(ids.map(id => [id, { running: false, completionUnread: false }]))
  const items = []
  const sizes = grouped ? [Math.floor(count / 3), Math.floor(count / 3), count - 2 * Math.floor(count / 3)] : [count]
  let cursor = 0
  for (const [index, size] of sizes.entries()) {
    items.push({ workspaceId: `w${index}`, title: `Workspace ${index}`, path: `C:/work/w${index}`, sessionIds: ids.slice(cursor, cursor + size) })
    cursor += size
  }
  const workspaces = { items, archivedSessionIds: [], pinnedSessionIds: [...pinnedIds] }
  return { ids, byId, list, statuses, workspaces }
}

function createHarness({ count = 6, grouped = false, overrides = {}, pinnedIds = [], pinScopes = {} } = {}) {
  dom.window.localStorage.clear()
  dom.window.localStorage.setItem(core.STORAGE.view, JSON.stringify({
    viewMode: grouped ? 'grouped' : 'flat', workspaceId: null, sortBy: 'updated', filter: 'all',
    pinnedWorkspaces: [], pinnedOrder: [...pinnedIds], pinScopes, collapsed: {},
  }))
  const { container, slot } = setupDom()
  const data = createSessionData({ count, grouped, pinnedIds })
  const listStore = externalStore(data.list)
  const statusStore = externalStore(data.statuses)
  const workspaceStore = externalStore(data.workspaces)
  const history = []
  const usingCalls = []
  const form = statefulForm({
    animations: false, timeGroupsMode: 'off', sessionTabs: false, dockDisplayMode: 'hidden',
    stableOrder: false, sessionTimeDisplay: 'never', previewSessionLimit: '10', ...overrides,
  })
  const services = {
    locale: {
      register: () => noop, bind: () => key => core.DICTS.zh[key] ?? key,
      subscribe: () => noop, getSnapshot: () => ({}),
    },
    contextMenus: { register: () => noop, open: noop },
    sessions: {
      list: { getSnapshot: () => listStore.getSnapshot(), subscribe: listStore.subscribe },
      subagentAddress: () => undefined,
      using: (id, options, operation) => {
        usingCalls.push({ id, source: options?.source })
        return new Promise((resolve, reject) => {
          history.push({
            id, done: false,
            settle(text) {
              const entries = messageEntries(text)
              Promise.resolve().then(() => operation({
                binding: { eventSource: { getSnapshot: () => ({ entries }) } },
              })).then(resolve, reject)
            },
            fail(error) { reject(error) },
          })
        })
      },
    },
    uiSession: { sessionStatus: { getSnapshot: () => statusStore.getSnapshot(), subscribe: statusStore.subscribe } },
    workspaces: { list: { getSnapshot: () => workspaceStore.getSnapshot(), subscribe: workspaceStore.subscribe } },
    uiWorkspace: {
      openSession: noop, pinSession: noop, unpinSession: noop, archiveSession: async () => {},
      unarchiveSession: async () => {}, cancelSession: noop, stopSession: noop, pickDirectory: async () => null,
      openWorkspace: async () => {}, startSession: noop,
    },
    remote: { session: {}, subagents: {} },
  }
  const registrations = []
  const disposers = []
  const ctx = {
    configForms: { get: () => form },
    slots: {
      inject: (_name, callback) => callback(),
      register: (options, component) => {
        const registration = { options, component }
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
  assert.ok(footer, 'the real footer runtime must register')
  const injected = footer.options.inject()
  const { stores } = injected
  const useSessions = selector => selector(React.useSyncExternalStore(listStore.subscribe, listStore.getSnapshot))
  const useSessionStatus = selector => selector(React.useSyncExternalStore(statusStore.subscribe, statusStore.getSnapshot))
  const useWorkspaces = selector => selector(React.useSyncExternalStore(workspaceStore.subscribe, workspaceStore.getSnapshot))
  const props = {
    ...injected, form, wide: true, useSessions, useSessionStatus, useWorkspaces,
    useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
  }
  let root = null
  const api = {
    container, data, form, stores, listStore, usingCalls, history,
    rows(id) {
      return [...document.querySelectorAll(`.dsh-sc-row[data-session-id="${id}"]`)]
    },
    previews(mode) {
      return [...document.querySelectorAll(`[data-dsh-sc-reply-preview${mode ? `="${mode}"` : ''}]`)]
    },
    rowTexts() {
      return Object.fromEntries(data.ids.map(id => {
        const row = document.querySelector(`.dsh-sc-row[data-session-id="${id}"]`)
        const preview = row?.querySelector('[data-dsh-sc-reply-preview]')
        return [id, preview?.textContent ?? null]
      }))
    },
    async mount() {
      assert.equal(root, null)
      root = createRoot(container)
      await act(async () => { root.render(React.createElement(core.SessionControlRuntime, props)) })
      await flush()
    },
    async unmount() {
      if (!root) return
      const previous = root
      root = null
      await act(async () => { previous.unmount() })
    },
    async dispose() {
      await api.unmount()
      for (const dispose of disposers.reverse()) {
        try { dispose?.() } catch {}
      }
    },
    async setConfig(field, value) {
      await act(async () => { await form.set(field, value) })
      await flush()
    },
    async hover(row) {
      await act(async () => { row.dispatchEvent(new dom.window.MouseEvent('mouseover', { bubbles: true })) })
      await flush()
    },
    async settle(entry, text) {
      assert.equal(entry.done, false)
      entry.done = true
      await act(async () => { entry.settle(text); await tick() })
    },
  }
  return api
}

test('inline: sixty asynchronous preview results update their own rows without rerendering the runtime or sidebar', async () => {
  const h = createHarness({ count: 60, overrides: { replyPreviewMode: 'inline' } })
  try {
    await h.mount()
    await flush(10)
    requireDiagnostics()
    const d = core.GROUP_DIAGNOSTICS
    d.enabledRuntimeRenders = 0
    d.sidebarRenders = 0
    const settled = new Set()
    for (let step = 0; step < 60; step++) {
      const entry = h.history.find(item => !item.done)
      assert.ok(entry, `expected another pending preview after ${step} completions`)
      const before = h.rowTexts()
      const answer = `answer ${entry.id}`
      await h.settle(entry, `**${answer}**`)
      const after = h.rowTexts()
      const changed = Object.keys(after).filter(id => after[id] !== before[id])
      assert.deepEqual(changed, [entry.id], 'one completion must change only its own row preview')
      assert.equal(after[entry.id], answer)
      for (const id of Object.keys(after)) {
        if (id !== entry.id) assert.equal(after[id], before[id], `unrelated row ${id} must stay unchanged`)
      }
      settled.add(entry.id)
      assert.equal(h.usingCalls.length, Math.min(60, step + 4), 'three concurrent loaders plus the next one from the queue')
    }
    assert.equal(settled.size, 60)
    assert.deepEqual([...settled].sort(), [...h.data.ids].sort())
    assert.equal(h.usingCalls.length, 60)
    assert.equal(h.previews('inline').length, 60)
    assert.equal(d.enabledRuntimeRenders, 0, 'preview completion must not rerender EnabledRuntime')
    assert.equal(d.sidebarRenders, 0, 'preview completion must not rerender the whole sidebar')
    assert.equal(h.history.filter(item => !item.done).length, 0)
  } finally {
    await h.dispose()
  }
})

test('hover, inline and none: on-demand loading, same-id duplicates, mode switches, cached reuse and unmount isolation', async () => {
  const h = createHarness({
    count: 5, overrides: { replyPreviewMode: 'none', pinKeepGlobalDuplicates: true },
    pinnedIds: ['s0'], pinScopes: { s0: 'global' },
  })
  try {
    await h.mount()
    assert.equal(h.rows('s0').length, 2, 'the fixture shows a global-pin row and its ordinary duplicate')
    assert.equal(h.usingCalls.length, 0, 'none must never read history')
    assert.equal(h.previews().length, 0)

    await h.setConfig('replyPreviewMode', 'hover')
    assert.equal(h.usingCalls.length, 0, 'hover is lazy until a row is actually hovered')
    const hoverCopies = h.rows('s0')
    assert.equal(hoverCopies.length, 2)
    await act(async () => {
      for (const row of hoverCopies) row.dispatchEvent(new dom.window.MouseEvent('mouseover', { bubbles: true }))
    })
    await flush()
    assert.deepEqual(h.usingCalls.map(call => call.id), ['s0'], 'two hovered copies of one session share one load')
    assert.equal(h.history.filter(item => item.id === 's0' && !item.done).length, 1)
    await h.settle(h.history[0], 'Shared hover answer')
    assert.deepEqual(h.previews('hover').map(node => node.textContent), ['Shared hover answer', 'Shared hover answer'])
    assert.equal(h.usingCalls.filter(call => call.id === 's0').length, 1)
    await h.hover(h.rows('s1')[0])
    assert.equal(h.usingCalls.length, 2)
    await h.settle(h.history.find(item => item.id === 's1'), 'Cached s1 hover')
    assert.equal(h.rows('s1')[0].querySelector('[data-dsh-sc-reply-preview="hover"]')?.textContent, 'Cached s1 hover')

    await h.setConfig('replyPreviewMode', 'inline')
    assert.equal(h.previews('hover').length, 0, 'switching to inline removes hover popovers immediately')
    assert.equal(h.usingCalls.filter(call => call.id === 's1').length, 1, 'the cached hover result is reused inline')
    assert.ok(h.rows('s0').length === 2 && h.rows('s0').every(row => row.querySelector('[data-dsh-sc-reply-preview="inline"]') === null),
      'pinned rows, including their ordinary copies, never become two-line inline rows')
    assert.equal(h.rows('s1')[0].querySelector('[data-dsh-sc-reply-preview="inline"]')?.textContent, 'Cached s1 hover')
    assert.equal(h.usingCalls.filter(call => call.id === 's1').length, 1)

    for (const id of ['s2', 's3']) {
      const entry = h.history.find(item => item.id === id && !item.done)
      assert.ok(entry, `inline should request visible ordinary row ${id}`)
      await h.settle(entry, `Answer ${id}`)
    }
    const pendingS4 = h.history.find(item => item.id === 's4' && !item.done)
    assert.ok(pendingS4, 'the fourth ordinary request starts after earlier loads complete')
    assert.equal(h.rows('s1')[0].querySelector('[data-dsh-sc-reply-preview="inline"]')?.textContent, 'Cached s1 hover')
    assert.equal(h.rows('s4').length, 1)
    assert.equal(h.rows('s4')[0].querySelector('[data-dsh-sc-reply-preview]'), null, 'pending previews reserve no placeholder')
    assert.equal(h.previews('inline').length, 3)
    const callsWithPending = h.usingCalls.length
    assert.equal(callsWithPending, 5)
    assert.deepEqual(h.usingCalls.map(call => call.id).sort(), ['s0', 's1', 's2', 's3', 's4'])

    await h.setConfig('replyPreviewMode', 'none')
    assert.equal(h.previews().length, 0, 'turning previews off clears every shown preview without clearing valid cache')
    assert.equal(h.usingCalls.length, callsWithPending, 'turning previews off starts no work')
    await h.setConfig('replyPreviewMode', 'inline')
    assert.equal(h.previews('inline').length, 3, 'valid ready entries return immediately when inline is re-enabled')
    assert.equal(h.usingCalls.length, callsWithPending, 'switching modes must not duplicate the in-flight s4 load or reload cached rows')

    await h.unmount()
    await h.mount()
    assert.equal(h.usingCalls.length, callsWithPending + 3, 'a remounted runtime creates a fresh cache and queues only three new loads')
    assert.equal(h.previews().length, 0)
    await h.settle(pendingS4, 'LEAKED OLD RUNTIME ANSWER')
    assert.equal(h.previews().length, 0, 'a late loader from the disposed cache must not populate the remounted runtime')
    assert.equal(document.body.textContent.includes('LEAKED OLD RUNTIME ANSWER'), false)
    assert.equal(h.usingCalls.filter(call => call.id === 's4').length, 1, 'the disposed loader cannot satisfy the new cache')
    const freshEntry = h.history.find(item => !item.done)
    assert.ok(freshEntry, 'the remounted runtime has independent requests')
    await h.settle(freshEntry, 'Fresh runtime answer')
    await flush()
    assert.equal(h.rows('s1')[0].querySelector('[data-dsh-sc-reply-preview="inline"]')?.textContent, 'Fresh runtime answer')
    assert.equal(h.usingCalls.filter(call => call.id === 's4').length, 2, 'the remount eventually requests s4 for its own cache')
  } finally {
    await h.dispose()
  }
})

test('hover keeps group elements cached across an unrelated parent render', async () => {
  const h = createHarness({
    count: 6, grouped: true, overrides: { replyPreviewMode: 'hover', previewSessionLimit: '10' },
  })
  try {
    await h.mount()
    await flush(10)
    requireDiagnostics()
    const d = core.GROUP_DIAGNOSTICS
    const groups = document.querySelectorAll('.dsh-sc-group-section').length
    assert.ok(groups >= 2)
    d.enabledRuntimeRenders = 0
    d.sidebarRenders = 0
    const row = h.rows('s0')[0]
    await h.hover(row)
    assert.equal(h.usingCalls.length, 1)
    await h.settle(h.history[0], 'Hover answer')
    assert.equal(h.rows('s0')[0].querySelector('[data-dsh-sc-reply-preview="hover"]')?.textContent, 'Hover answer')
    assert.equal(d.enabledRuntimeRenders, 0, 'hovering and its result are row-local, not a parent state update')
    assert.equal(d.sidebarRenders, 0, 'a hover result must not rerender the whole sidebar')

    d.enabledRuntimeRenders = 0
    d.sidebarRenders = 0
    d.groupCacheHits = 0
    d.groupCacheMisses = 0
    const dock = h.stores.dock.getSnapshot()
    await act(async () => { h.stores.dock.set({ ...dock, collapsed: !dock.collapsed }); await tick() })
    assert.ok(d.enabledRuntimeRenders >= 1, 'the unrelated dock store change must exercise a real EnabledRuntime render')
    assert.equal(d.sidebarRenders, 0, 'an unrelated dock-only change now leaves the memoized sidebar untouched')

    d.enabledRuntimeRenders = 0
    d.sidebarRenders = 0
    d.groupCacheHits = 0
    d.groupCacheMisses = 0
    const previousView = h.stores.view.getSnapshot()
    await act(async () => {
      h.stores.view.set({ ...previousView, functionsCollapsed: !previousView.functionsCollapsed })
      await tick()
    })
    assert.ok(d.enabledRuntimeRenders >= 1, 'an actual view prop change exercises a real EnabledRuntime render')
    assert.ok(d.sidebarRenders >= 1, 'an actual view prop change exercises a real sidebar render')
    assert.equal(d.groupCacheMisses, 0, 'hover mode must not clear groupRenderCache entries on an unchanged parent render')
    assert.ok(d.groupCacheHits >= groups, 'unchanged workspace groups are reused from groupRenderCache')
    assert.equal(h.rows('s0')[0].querySelector('[data-dsh-sc-reply-preview="hover"]')?.textContent, 'Hover answer')
    assert.equal(h.usingCalls.length, 1, 'an unrelated parent render reuses the valid hover result')
    assert.equal(h.previews('hover').length, 1)
  } finally {
    await h.dispose()
  }
})

test('inline: removing a session with only a pending preview cancels its late answer before the same stamp is re-added', async () => {
  const h = createHarness({ count: 1, overrides: { replyPreviewMode: 'inline' } })
  try {
    await h.mount()
    await flush(10)
    assert.equal(h.usingCalls.length, 1, 'the visible row starts one preview load')
    assert.equal(h.previews('inline').length, 0)
    const originalList = h.listStore.getSnapshot()
    const staleLoad = h.history[0]
    assert.equal(staleLoad.done, false)
    await act(async () => { h.listStore.set({ ...originalList, ids: [], byId: {} }); await tick() })
    await flush()
    assert.equal(h.rows('s0').length, 0)
    await h.settle(staleLoad, 'STALE removed-session answer')
    await act(async () => { h.listStore.set(originalList); await tick() })
    await flush(10)
    assert.equal(h.usingCalls.length, 2, 're-adding the same id and stamp must start a fresh preview load')
    assert.equal(h.rowTexts().s0 ?? null, null, 'the cancelled previous load must not publish its late answer')
    const freshLoad = h.history[1]
    assert.ok(freshLoad && !freshLoad.done, 'the re-added row must have a fresh pending load')
    await h.settle(freshLoad, 'Fresh answer after removal')
    assert.equal(h.rowTexts().s0, 'Fresh answer after removal')
    assert.equal(h.usingCalls.length, 2)
  } finally {
    await h.dispose()
  }
})

test('more than cache capacity mounted inline rows do not enter a reload loop when old entries are evicted', async () => {
  const total = 132
  const h = createHarness({ count: total, overrides: { replyPreviewMode: 'inline' } })
  try {
    await h.mount()
    let completed = 0
    while (completed < total) {
      const entry = h.history.find(item => !item.done)
      assert.ok(entry, `expected a pending request after ${completed} answers`)
      await h.settle(entry, `Trend answer ${entry.id}`)
      completed += 1
    }
    await flush(20)
    assert.equal(h.usingCalls.length, total, 'each visible session loads once even after older entries leave the bounded cache')
    assert.equal(new Set(h.usingCalls.map(call => call.id)).size, total)
    assert.equal(h.history.length, total)
    assert.ok(h.previews('inline').length <= 120, 'the preview cache remains bounded to its 120-entry default')
    assert.ok(h.previews('inline').length > 0)
    await flush(20)
    assert.equal(h.usingCalls.length, total, 'evicted rows must not retry on every snapshot update')
    assert.equal(h.history.length, total)
  } finally {
    await h.dispose()
  }
})
