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
  console,
  Date,
  setInterval,
  clearInterval,
  setTimeout,
  clearTimeout,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
  MutationObserver: dom.window.MutationObserver,
  ResizeObserver: FakeResizeObserver,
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
const NOW = 1_800_000_000_000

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
  document.body.appendChild(conversationRoot)
  document.body.appendChild(overlay)
  const container = document.createElement('div')
  document.body.appendChild(container)
  return container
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

test('MRU readers normalize current buckets, legacy shapes, unknown windows, and unsafe keys', () => {
  assert.deepEqual(core.sanitizeMruState({ buckets: {} }), { buckets: {} })
  assert.deepEqual(core.mruBucket({ buckets: {} }), [])

  const current = { buckets: { default: { order: [' a ', 'b', 'a', 42, '', null] } } }
  assert.deepEqual(core.sanitizeMruState(current), { buckets: { default: { order: ['a', 'b'] } } })
  assert.deepEqual(core.mruBucket(current), ['a', 'b'], 'the cleaned bucket order is returned, not undefined')

  assert.deepEqual(core.sanitizeMruState({ order: ['b', ' a ', 'b'] }), { buckets: { default: { order: ['b', 'a'] } } })
  assert.deepEqual(core.mruBucket({ order: ['b', 'a'] }), ['b', 'a'], 'legacy {order} records still read')
  assert.deepEqual(core.sanitizeMruState(['b', ' a ', 'b']), { buckets: { default: { order: ['b', 'a'] } } })
  assert.deepEqual(core.mruBucket(['b', 'a']), ['b', 'a'], 'legacy raw arrays still read')

  const multi = { buckets: { default: { order: ['a'] }, window2: { order: ['b', 'c'] } } }
  assert.deepEqual(core.mruBucket(multi, 'window2'), ['b', 'c'])
  assert.deepEqual(core.mruBucket(multi, '  window2  '), ['b', 'c'], 'window keys share the same trimming rule')
  assert.deepEqual(core.mruBucket(multi, 'missing'), [])
  assert.deepEqual(core.mruBucket({ order: ['a'] }, 'window2'), [], 'legacy records only belong to the default window')
  assert.deepEqual(core.mruBucket(multi, '__proto__'), [], 'inherited Object.prototype keys are not buckets')

  for (const bad of [null, undefined, 'junk', 42, true, { buckets: [] }, { buckets: 'junk' }, { order: 'junk' }]) {
    assert.deepEqual(core.sanitizeMruState(bad), { buckets: {} })
    assert.deepEqual(core.mruBucket(bad), [])
  }
})

test('recordMruVisit prepends visits, dedupes, preserves other buckets, and caps the order', () => {
  assert.deepEqual(core.recordMruVisit({ buckets: {} }, ' a '), { buckets: { default: { order: ['a'] } } })
  assert.deepEqual(core.recordMruVisit({ buckets: {} }, '   '), { buckets: {} }, 'invalid ids are ignored')

  const initial = { buckets: { default: { order: ['a'] } } }
  const added = core.recordMruVisit(initial, 'b')
  assert.deepEqual(added, { buckets: { default: { order: ['b', 'a'] } } })
  assert.deepEqual(initial, { buckets: { default: { order: ['a'] } } }, 'the input state is never mutated')

  assert.deepEqual(core.recordMruVisit({ buckets: { default: { order: ['b', 'a'] } } }, 'a'), {
    buckets: { default: { order: ['a', 'b'] } },
  }, 'revisiting moves an existing entry to the front exactly once')
  assert.deepEqual(core.recordMruVisit({ buckets: { default: { order: ['b', 'a'] } } }, 'b'), {
    buckets: { default: { order: ['b', 'a'] } },
  }, 'revisiting the first entry does not duplicate it')

  assert.deepEqual(core.recordMruVisit({ order: ['a'] }, 'b'), { buckets: { default: { order: ['b', 'a'] } } })
  assert.deepEqual(core.recordMruVisit(['a'], 'b'), { buckets: { default: { order: ['b', 'a'] } } })

  const multi = { buckets: { default: { order: ['a'] }, window2: { order: ['x', 'y'] } } }
  assert.deepEqual(core.recordMruVisit(multi, 'z', 'window2'), {
    buckets: { default: { order: ['a'] }, window2: { order: ['z', 'x', 'y'] } },
  })
  assert.deepEqual(core.recordMruVisit(multi, 'z', 'window3'), {
    buckets: { default: { order: ['a'] }, window2: { order: ['x', 'y'] }, window3: { order: ['z'] } },
  })

  const full = Array.from({ length: core.TAB_MRU_LIMIT }, (_, index) => `s${index}`)
  const capped = core.recordMruVisit({ buckets: { default: { order: full } } }, 'new')
  assert.deepEqual(capped, { buckets: { default: { order: ['new', ...full.slice(0, core.TAB_MRU_LIMIT - 1)] } } })
  assert.equal(capped.buckets.default.order.length, core.TAB_MRU_LIMIT)
})

test('the MRU store deserializes legacy storage and persists subsequent visits', () => {
  dom.window.localStorage.clear()
  dom.window.localStorage.setItem(core.STORAGE.mru, JSON.stringify({ order: ['legacy', 'legacy', ' s1 '] }))
  const store = core.createStore(core.STORAGE.mru, { buckets: {} }, { deserialize: core.sanitizeMruState })
  assert.deepEqual(store.getSnapshot(), { buckets: { default: { order: ['legacy', 's1'] } } })
  store.set(previous => core.recordMruVisit(previous, 'new'))
  assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(core.STORAGE.mru)), {
    buckets: { default: { order: ['new', 'legacy', 's1'] } },
  })
  const reloaded = core.createStore(core.STORAGE.mru, { buckets: {} }, { deserialize: core.sanitizeMruState })
  assert.deepEqual(reloaded.getSnapshot(), store.getSnapshot())
})

test('rows carry no MRU rank; visited sorting uses timestamps while MRU only orders tabs', () => {
  const now = 1_800_000_000_000
  const list = {
    phase: 'ready',
    ids: ['a', 'b'],
    byId: {
      a: { id: 'a', displayTitle: 'Alpha', updatedAt: now - 5_000, running: false, blank: false },
      b: { id: 'b', displayTitle: 'Beta', updatedAt: now - 6_000, running: false, blank: false },
    },
    projectionsBySession: {},
  }
  const workspaces = {
    items: [{ workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a', 'b'] }],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  }
  const config = core.normalizeConfig({})
  const args = {
    list,
    statuses: new Map(),
    workspaces,
    rememberedUnread: new Set(),
    config,
    folders: { folders: [] },
    firstSeen: { seen: {} },
    visited: { seen: { a: now - 1_000, b: now - 2_000 } },
    t: (key, vars) => core.translate(key, vars),
  }
  const rows = core.buildAllRows({ ...args, mruOrder: ['a'] })
  const alpha = rows.find(row => row.id === 'a')
  const beta = rows.find(row => row.id === 'b')
  assert.equal('mruRank' in alpha, false, 'MRU order is not copied into row objects')
  assert.equal('mruRank' in beta, false)
  assert.equal(alpha.visitedAt, now - 1_000)
  assert.equal(beta.visitedAt, now - 2_000)
  assert.equal(core.rowSortTime(alpha, 'visited'), now - 1_000, 'visited sorting uses the real visit timestamp')
  assert.equal(core.rowSortTime(beta, 'visited'), now - 2_000)
  assert.deepEqual(core.sortRows(rows, 'visited', config).map(row => row.id), ['a', 'b'])
  const groups = core.buildTimeGroups(rows, 'visited', now, config)
  assert.deepEqual(groups.map(group => [group.bucket, group.rows.map(row => row.id)]), [['today', ['a', 'b']]])

  const cache = { rows: new Map(), meta: null, result: null }
  const first = core.buildAllRows({ ...args, mruOrder: ['a'], cache })
  const second = core.buildAllRows({ ...args, mruOrder: ['b'], cache })
  assert.equal(second, first, 'a changing MRU order never invalidates the row cache')
  assert.deepEqual(core.sortTabIds(['a', 'b', 'c'], 'mru', null, ['c', 'b']), ['c', 'b', 'a'],
    'MRU order still drives MRU-sorted tabs')
})

test('recordSessionVisit writes visited and MRU once for one access and skips no-op retries', () => {
  const visited = core.createStore(null, { seen: {} })
  const mru = core.createStore(null, { buckets: {} }, { deserialize: core.sanitizeMruState })
  let visitedWrites = 0
  let mruWrites = 0
  visited.subscribe(() => { visitedWrites++ })
  mru.subscribe(() => { mruWrites++ })
  const stores = { visited, mru }
  assert.deepEqual(core.recordSessionVisit(stores, 'a', { visitedAt: 100 }), { visited: true, mru: true })
  assert.deepEqual(visited.getSnapshot(), { seen: { a: 100 } })
  assert.deepEqual(mru.getSnapshot(), { buckets: { default: { order: ['a'] } } })
  assert.deepEqual(core.recordSessionVisit(stores, 'a', { visitedAt: 100 }), { visited: false, mru: false },
    'the same access retried is a no-op')
  assert.equal(visitedWrites, 1)
  assert.equal(mruWrites, 1)
  assert.deepEqual(core.recordSessionVisit(stores, 'b', { visitedAt: 200 }), { visited: true, mru: true })
  assert.deepEqual(mru.getSnapshot().buckets.default.order, ['b', 'a'])
  assert.deepEqual(core.recordSessionVisit(stores, 'b', { visitedAt: 300, mru: false }), { visited: true, mru: false },
    'a timestamp refresh can skip MRU without reordering it')
  assert.deepEqual(mru.getSnapshot().buckets.default.order, ['b', 'a'])
  assert.equal(visited.getSnapshot().seen.b, 300)
  assert.deepEqual(core.recordSessionVisit(stores, '', { visitedAt: 400 }), { visited: false, mru: false })
  assert.deepEqual(core.recordSessionVisit({}, 'a', { visitedAt: 500 }), { visited: false, mru: false })
})

function listForCurrent(id, byId) {
  const next = {}
  for (const [key, summary] of Object.entries(byId)) {
    next[key] = { ...summary, retainedBy: key === id ? { mainView: 1 } : {} }
  }
  return { phase: 'ready', ids: Object.keys(next), byId: next, projectionsBySession: {} }
}

function createProductionHarness(options = {}) {
  if (options.clearStorage !== false) dom.window.localStorage.clear()
  const configValue = core.normalizeConfig(options.config || {})
  const formSnapshot = { status: 'ready', value: configValue, writable: true, revision: 1, base: {}, user: {} }
  const formListeners = new Set()
  const form = {
    getSnapshot: () => formSnapshot,
    subscribe: (listener) => {
      formListeners.add(listener)
      return () => { formListeners.delete(listener) }
    },
    set: async () => true,
    unset: async () => true,
  }
  const baseById = {
    s1: { id: 's1', displayTitle: 'Alpha', updatedAt: NOW - 10_000, running: false, blank: false },
    s2: { id: 's2', displayTitle: 'Beta', updatedAt: NOW - 20_000, running: false, blank: false },
  }
  let sessionList = listForCurrent('s1', baseById)
  const statuses = new Map()
  const workspaces = {
    items: [{ workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['s1', 's2'] }],
    archivedSessionIds: [],
    pinnedSessionIds: [],
  }
  const calls = { open: [], archive: [], cancel: [] }
  const registrations = []
  const contributions = []
  const locale = {
    register: () => () => {},
    bind: () => key => core.DICTS.zh[key] ?? key,
    subscribe: () => () => {},
    getSnapshot: () => ({}),
  }
  const contextMenus = {
    register: (contribution) => {
      contributions.push(contribution)
      return () => {
        const index = contributions.indexOf(contribution)
        if (index >= 0) contributions.splice(index, 1)
      }
    },
  }
  const services = {
    locale,
    contextMenus,
    sessions: { list: { getSnapshot: () => sessionList, subscribe: () => () => {} } },
    uiSession: { sessionStatus: { getSnapshot: () => statuses, subscribe: () => () => {} } },
    workspaces: { list: { getSnapshot: () => workspaces, subscribe: () => () => {} } },
    uiWorkspace: {
      openSession: id => calls.open.push(id),
      pinSession: noop,
      unpinSession: noop,
      archiveSession: async () => { calls.archive.push('archive') },
      unarchiveSession: async () => {},
      cancelSession: () => { calls.cancel.push('cancel') },
      stopSession: () => { calls.cancel.push('stop') },
      pickDirectory: async () => null,
      openWorkspace: async () => {},
      startSession: noop,
    },
    remote: { session: {}, subagents: {} },
  }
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
    contextMenus,
    effect: (callback) => callback(),
    get: name => services[name],
  }
  plugin.apply(ctx)
  const footer = registrations.find(entry => entry.options.name === 'sidebar.footer.action')
  assert.ok(footer, 'production apply registers the sidebar footer runtime')
  const injected = footer.options.inject()
  assert.ok(injected.stores.mru, 'production stores include the MRU bucket store')
  const renderProps = (currentId) => {
    sessionList = listForCurrent(currentId, baseById)
    const list = sessionList
    return {
      ...injected,
      wide: true,
      useSessions: selector => selector(list),
      useSessionStatus: selector => selector(statuses),
      useWorkspaces: selector => selector(workspaces),
      useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
    }
  }
  return { injected, stores: injected.stores, baseById, renderProps, calls }
}

test('production apply stores mounted through SessionControlRuntime record real session visits without crashing', async () => {
  const harness = createProductionHarness()
  const { stores } = harness
  assert.deepEqual(stores.mru.getSnapshot(), { buckets: {} })
  const root = await mount(React.createElement(core.SessionControlRuntime, harness.renderProps('s1')), setupDom())
  try {
    assert.ok(document.querySelector('.dsh-sc-sidebar'), 'the enhanced sidebar is mounted')
    assert.equal(stores.runtime.getSnapshot().fallbackNative, false, 'the real runtime did not fall back to native')
    assert.deepEqual(stores.mru.getSnapshot(), { buckets: { default: { order: ['s1'] } } })
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(core.STORAGE.mru)), {
      buckets: { default: { order: ['s1'] } },
    }, 'the first current session is persisted')

    await act(async () => { root.render(React.createElement(core.SessionControlRuntime, harness.renderProps('s2'))) })
    await flush(10)
    assert.deepEqual(stores.mru.getSnapshot(), { buckets: { default: { order: ['s2', 's1'] } } })
    assert.ok(document.querySelector('.dsh-sc-sidebar'))

    await act(async () => { root.render(React.createElement(core.SessionControlRuntime, harness.renderProps('s2'))) })
    await flush(10)
    assert.deepEqual(stores.mru.getSnapshot(), { buckets: { default: { order: ['s2', 's1'] } } }, 'rerendering the same current session does not grow or reorder MRU')

    await act(async () => { root.render(React.createElement(core.SessionControlRuntime, harness.renderProps('s1'))) })
    await flush(10)
    assert.deepEqual(stores.mru.getSnapshot(), { buckets: { default: { order: ['s1', 's2'] } } })
    assert.equal(stores.runtime.getSnapshot().fallbackNative, false)
  } finally {
    await unmount(root)
  }
})

test('malformed persisted MRU state never prevents the production runtime from mounting', async () => {
  const malformed = [
    'not json',
    JSON.stringify(null),
    JSON.stringify([]),
    JSON.stringify('junk'),
    JSON.stringify({ buckets: [] }),
    JSON.stringify({ buckets: { default: { order: 'junk' } } }),
    JSON.stringify({ buckets: { default: null, window2: [] } }),
    JSON.stringify({ order: ['  ', 5, null, 'legacy', 'legacy'] }),
    JSON.stringify([' ', 'legacy', 'legacy']),
    '{"buckets":{"__proto__":{"order":["evil"]},"default":{"order":["ok"]}}}',
  ]
  for (const raw of malformed) {
    dom.window.localStorage.clear()
    dom.window.localStorage.setItem(core.STORAGE.mru, raw)
    const harness = createProductionHarness({ clearStorage: false })
    const root = await mount(React.createElement(core.SessionControlRuntime, harness.renderProps('s1')), setupDom())
    try {
      assert.ok(document.querySelector('.dsh-sc-sidebar'), `the enhanced sidebar survives MRU storage: ${raw}`)
      assert.equal(harness.stores.runtime.getSnapshot().fallbackNative, false, `no native fallback for MRU storage: ${raw}`)
      const order = harness.stores.mru.getSnapshot().buckets.default.order
      assert.equal(order[0], 's1', `the current session is still recorded: ${raw}`)
      assert.equal(new Set(order).size, order.length, `the recorded order stays deduped: ${raw}`)
    } finally {
      await unmount(root)
    }
  }
})
