import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React from 'react'

const here = path.dirname(fileURLToPath(import.meta.url))
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
const document = dom.window.document
let visibility = 'visible'
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
Object.defineProperty(document, 'hidden', { configurable: true, get: () => visibility === 'hidden' })
function setVisibility(value) { visibility = value }

function createClock() {
  let now = 0
  let nextId = 1
  const timers = new Map()
  return {
    setTimeout(fn, delay = 0) {
      const id = nextId++
      timers.set(id, { fn, due: now + Math.max(0, Number(delay) || 0) })
      return id
    },
    clearTimeout(id) { timers.delete(id) },
    advance(ms) {
      const target = now + ms
      while (true) {
        let chosenId = null
        let chosen = null
        for (const [id, timer] of timers) {
          if (timer.due > target) continue
          if (!chosen || timer.due < chosen.due || (timer.due === chosen.due && id < chosenId)) {
            chosenId = id
            chosen = timer
          }
        }
        if (!chosen) break
        timers.delete(chosenId)
        now = chosen.due
        chosen.fn()
      }
      now = target
    },
    pending() { return timers.size },
    reset() { timers.clear(); now = 0; nextId = 1 },
  }
}

const clock = createClock()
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
  dispatch(type) {
    for (const fn of [...(this.listeners.get(type) || [])]) fn({ type, target: this })
  },
  listenerCount(type) { return this.listeners.get(type)?.size || 0 },
}
const noop = () => {}

vm.runInNewContext(source, {
  window: clientWindow,
  console,
  Date,
  setInterval,
  clearInterval,
  setTimeout: (fn, delay) => clock.setTimeout(fn, delay),
  clearTimeout: id => clock.clearTimeout(id),
  requestAnimationFrame: callback => setTimeout(() => callback(Date.now()), 0),
  cancelAnimationFrame: id => clearTimeout(id),
  MutationObserver: dom.window.MutationObserver,
  document,
  localStorage: dom.window.localStorage,
}, { filename: 'client.js' })

const ReactDOM = await import('react-dom')
function EmptyPrimitive() { return null }
const primitives = new Proxy({}, { get: () => EmptyPrimitive })
function instantiatePlugin(moduleDefinition) {
  return moduleDefinition.factory(id => {
    if (id === 'react') return React
    if (id === 'react-dom') return { createPortal: ReactDOM.createPortal }
    return primitives
  })
}
function loadAdditionalClientModule() {
  let loaded
  const originalLoad = clientWindow.__ModuleLoader__.load
  clientWindow.__ModuleLoader__.load = value => { loaded = value }
  try {
    vm.runInNewContext(source, {
      window: clientWindow,
      console,
      Date,
      setInterval,
      clearInterval,
      setTimeout: (fn, delay) => clock.setTimeout(fn, delay),
      clearTimeout: id => clock.clearTimeout(id),
      requestAnimationFrame: callback => setTimeout(() => callback(Date.now()), 0),
      cancelAnimationFrame: id => clearTimeout(id),
      MutationObserver: dom.window.MutationObserver,
      document,
      localStorage: dom.window.localStorage,
    }, { filename: 'client.js (HMR)' })
  } finally {
    clientWindow.__ModuleLoader__.load = originalLoad
  }
  assert.ok(loaded, 'the reloaded client module registers a definition')
  return loaded
}
const plugin = instantiatePlugin(definition)
const core = plugin.__test
const visitedKey = core.STORAGE.visited

function readVisited() {
  const raw = dom.window.localStorage.getItem(visitedKey)
  return raw === null ? null : JSON.parse(raw)
}

function resetDiagnostics() {
  core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites = 0
  core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistScheduled = 0
  core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistFlushes = 0
}

function createProductionHarness({ clearStorage = true, pluginOverride = plugin, coreOverride = core } = {}) {
  if (clearStorage) dom.window.localStorage.clear()
  const configValue = coreOverride.normalizeConfig({})
  const formSnapshot = { status: 'ready', value: configValue, writable: true, revision: 1, base: {}, user: {} }
  const form = {
    getSnapshot: () => formSnapshot,
    subscribe: () => () => {},
    set: async () => true,
    unset: async () => true,
  }
  const registrations = []
  const effects = []
  const locale = {
    register: () => () => {},
    bind: () => key => core.DICTS.zh[key] ?? key,
    subscribe: () => () => {},
    getSnapshot: () => ({}),
  }
  const contextMenus = { register: () => () => {}, open: noop }
  const services = {
    locale,
    contextMenus,
    sessions: {
      list: {
        getSnapshot: () => ({ phase: 'ready', ids: [], byId: {}, projectionsBySession: {} }),
        subscribe: () => () => {},
      },
    },
    uiSession: { sessionStatus: { getSnapshot: () => new Map(), subscribe: () => () => {} } },
    workspaces: {
      list: {
        getSnapshot: () => ({ items: [], archivedSessionIds: [], pinnedSessionIds: [] }),
        subscribe: () => () => {},
      },
    },
    uiWorkspace: {
      openSession: noop,
      pinSession: noop,
      unpinSession: noop,
      archiveSession: async () => {},
      unarchiveSession: async () => {},
      cancelSession: noop,
      stopSession: noop,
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
    effect: (callback) => {
      const dispose = callback()
      if (typeof dispose === 'function') effects.push(dispose)
      return dispose
    },
    get: name => services[name],
  }
  pluginOverride.apply(ctx)
  const footer = registrations.find(entry => entry.options.name === 'sidebar.footer.action')
  assert.ok(footer, 'production apply registers the sidebar footer runtime')
  const injected = footer.options.inject()
  return {
    stores: injected.stores,
    dispose() {
      for (const dispose of effects.splice(0).reverse()) {
        if (typeof dispose === 'function') dispose()
      }
    },
  }
}

test('visited memory updates on click while a burst of visits coalesces into one latest complete write', () => {
  dom.window.localStorage.clear()
  clock.reset()
  resetDiagnostics()
  dom.window.localStorage.setItem(visitedKey, JSON.stringify({ seen: { legacy: 10 } }))
  const harness = createProductionHarness({ clearStorage: false })
  try {
    const { stores } = harness
    assert.deepEqual(stores.visited.getSnapshot(), { seen: { legacy: 10 } })
    const rawBefore = dom.window.localStorage.getItem(visitedKey)

    assert.deepEqual(core.recordSessionVisit(stores, 's1', { visitedAt: 100 }), { visited: true, mru: true })
    assert.deepEqual(stores.visited.getSnapshot(), { seen: { legacy: 10, s1: 100 } })
    assert.equal(dom.window.localStorage.getItem(visitedKey), rawBefore,
      'the click updates memory without synchronously rewriting the full history')
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistScheduled, 1)
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 0)
    assert.equal(clock.pending(), 1, 'one coalescing timer is scheduled')

    const firstSnapshot = stores.visited.getSnapshot()
    assert.deepEqual(core.recordSessionVisit(stores, 's1', { visitedAt: 100 }), { visited: false, mru: false },
      'a double click with the same timestamp is a no-op')
    assert.equal(stores.visited.getSnapshot(), firstSnapshot, 'duplicate access keeps the same snapshot object')
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistScheduled, 1)
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 0)

    for (let index = 2; index <= 20; index++) {
      assert.equal(core.recordSessionVisit(stores, `s${index}`, { visitedAt: 100 + index }).visited, true)
    }
    assert.equal(stores.visited.getSnapshot().seen.s20, 120)
    assert.equal(dom.window.localStorage.getItem(visitedKey), rawBefore)
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistScheduled, 1, 'the whole burst shares one timer')
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 0)
    assert.equal(clock.pending(), 1)

    clock.advance(core.VISITED_PERSIST_DELAY_MS - 1)
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 0)
    clock.advance(1)
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 1)
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistFlushes, 1)
    assert.equal(clock.pending(), 0)
    assert.deepEqual(readVisited(), stores.visited.getSnapshot(),
      'the single write contains the latest complete snapshot')
    assert.equal(readVisited().seen.s1, 100)
    assert.equal(readVisited().seen.s20, 120)
    assert.equal(readVisited().seen.legacy, 10)

    assert.equal(core.recordSessionVisit(stores, 's20', { visitedAt: 120 }).visited, false,
      'an identical timestamp after the flush is still a no-op')
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 1)
    assert.equal(clock.pending(), 0)

    const beforeInvalid = stores.visited.getSnapshot()
    assert.deepEqual(core.recordSessionVisit(stores, '', { visitedAt: 999 }), { visited: false, mru: false })
    assert.deepEqual(core.recordSessionVisit(stores, null, { visitedAt: 999 }), { visited: false, mru: false })
    assert.equal(stores.visited.getSnapshot(), beforeInvalid)
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistScheduled, 1)
    assert.equal(clock.pending(), 0)
  } finally {
    harness.dispose()
    clock.reset()
    dom.window.localStorage.clear()
  }
})

test('a visit recorded while the final flush is writing is not lost', () => {
  dom.window.localStorage.clear()
  clock.reset()
  resetDiagnostics()
  const harness = createProductionHarness({ clearStorage: false })
  const proto = dom.window.Storage.prototype
  const originalSetItem = proto.setItem
  try {
    const { stores } = harness
    stores.visited.set({ seen: { a: 1 } })
    assert.equal(clock.pending(), 1)
    let injected = false
    proto.setItem = function patchedSetItem(key, value) {
      const result = originalSetItem.call(this, key, value)
      if (!injected && key === visitedKey) {
        injected = true
        stores.visited.set(previous => ({ seen: { ...previous.seen, b: 2 } }))
      }
      return result
    }
    clock.advance(core.VISITED_PERSIST_DELAY_MS)
    proto.setItem = originalSetItem
    assert.equal(injected, true)
    assert.deepEqual(readVisited(), { seen: { a: 1, b: 2 } })
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 2,
      'the flush writes again with the reentrant snapshot')
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistFlushes, 2)
    assert.equal(clock.pending(), 0, 'no timer is left behind')
  } finally {
    proto.setItem = originalSetItem
    harness.dispose()
    clock.reset()
    dom.window.localStorage.clear()
  }
})

test('a visit recorded during the synchronous dispose flush is included before cleanup finishes', () => {
  dom.window.localStorage.clear()
  clock.reset()
  resetDiagnostics()
  const harness = createProductionHarness({ clearStorage: false })
  const proto = dom.window.Storage.prototype
  const originalSetItem = proto.setItem
  try {
    const { stores } = harness
    stores.visited.set({ seen: { a: 1 } })
    let injected = false
    proto.setItem = function patchedSetItem(key, value) {
      const result = originalSetItem.call(this, key, value)
      if (!injected && key === visitedKey) {
        injected = true
        stores.visited.set(previous => ({ seen: { ...previous.seen, b: 2 } }))
      }
      return result
    }
    harness.dispose()
    proto.setItem = originalSetItem
    assert.equal(injected, true)
    assert.deepEqual(readVisited(), { seen: { a: 1, b: 2 } })
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 2)
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistFlushes, 2)
    assert.equal(clock.pending(), 0, 'the reentrant set does not arm a timer after dispose')
  } finally {
    proto.setItem = originalSetItem
    harness.dispose()
    clock.reset()
    dom.window.localStorage.clear()
  }
})

test('pagehide, hidden visibilitychange and plugin unload flush synchronously without duplicate writes', () => {
  dom.window.localStorage.clear()
  clock.reset()
  resetDiagnostics()
  clientWindow.listeners.clear()
  const harness = createProductionHarness({ clearStorage: false })
  setVisibility('visible')
  try {
    const { stores } = harness
    assert.equal(clientWindow.listenerCount('pagehide'), 1, 'one fixed pagehide listener per applied store')
    const visibilityBefore = document.listenerCount?.('visibilitychange')

    stores.visited.set({ seen: { a: 1 } })
    assert.equal(clock.pending(), 1)
    clientWindow.dispatch('pagehide')
    assert.deepEqual(readVisited(), { seen: { a: 1 } })
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 1)
    assert.equal(clock.pending(), 0, 'pagehide clears the scheduled timer')
    clientWindow.dispatch('pagehide')
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 1,
      'a second pagehide does not rewrite clean state')

    stores.visited.set({ seen: { a: 1, b: 2 } })
    assert.equal(clock.pending(), 1)
    setVisibility('visible')
    document.dispatchEvent(new dom.window.Event('visibilitychange'))
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 1,
      'becoming visible does not flush')
    assert.equal(clock.pending(), 1, 'the timer stays armed while the page is visible')
    setVisibility('hidden')
    document.dispatchEvent(new dom.window.Event('visibilitychange'))
    assert.deepEqual(readVisited(), { seen: { a: 1, b: 2 } })
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 2)
    assert.equal(clock.pending(), 0)
    setVisibility('visible')
    document.dispatchEvent(new dom.window.Event('visibilitychange'))
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 2)

    stores.visited.set({ seen: { a: 1, b: 2, c: 3 } })
    harness.dispose()
    assert.deepEqual(readVisited(), { seen: { a: 1, b: 2, c: 3 } },
      'plugin unload/HMR disposal flushes synchronously')
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 3)
    assert.equal(clock.pending(), 0, 'dispose clears the timer')
    assert.equal(clientWindow.listenerCount('pagehide'), 0, 'dispose removes the pagehide listener')
    if (typeof visibilityBefore === 'number') {
      assert.equal(document.listenerCount('visibilitychange'), visibilityBefore,
        'dispose removes the visibilitychange listener')
    }

    stores.visited.set({ seen: { a: 1, b: 2, c: 3, d: 4 } })
    assert.equal(clock.pending(), 0, 'a disposed store schedules no timers')
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 3,
      'a disposed store performs no further writes')
    assert.deepEqual(readVisited(), { seen: { a: 1, b: 2, c: 3 } })
  } finally {
    setVisibility('visible')
    harness.dispose()
    clientWindow.listeners.clear()
    clock.reset()
    dom.window.localStorage.clear()
  }
})

test('reload restores visit timestamps and order while MRU, unread and tabs stay synchronously durable', () => {
  dom.window.localStorage.clear()
  clock.reset()
  resetDiagnostics()
  let harness = createProductionHarness({ clearStorage: false })
  try {
    let stores = harness.stores
    stores.tabs.set({ ids: ['a', 'b'] })
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(core.STORAGE.tabs)), { ids: ['a', 'b'] },
      'tabs still persist synchronously')
    stores.unread.set({ ids: ['b'] })
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(core.STORAGE.unread)), { ids: ['b'] },
      'unread still persists synchronously')

    core.recordSessionVisit(stores, 'a', { visitedAt: 100 })
    core.recordSessionVisit(stores, 'b', { visitedAt: 200 })
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(core.STORAGE.mru)).buckets.default.order,
      ['b', 'a'], 'MRU keeps its synchronous persistence and order')
    assert.equal(dom.window.localStorage.getItem(visitedKey), null,
      'visited writes are still coalesced behind the timer')

    const mruRaw = dom.window.localStorage.getItem(core.STORAGE.mru)
    core.recordSessionVisit(stores, 'b', { visitedAt: 200 })
    assert.equal(dom.window.localStorage.getItem(core.STORAGE.mru), mruRaw,
      'a duplicate access does not rewrite MRU')
    core.recordSessionVisit(stores, 'b', { visitedAt: 250, mru: false })
    assert.equal(dom.window.localStorage.getItem(core.STORAGE.mru), mruRaw,
      'mru:false refreshes visited without reordering or rewriting MRU')
    assert.equal(stores.visited.getSnapshot().seen.b, 250)

    clientWindow.dispatch('pagehide')
    assert.deepEqual(readVisited(), { seen: { a: 100, b: 250 } })
    harness.dispose()

    harness = createProductionHarness({ clearStorage: false })
    stores = harness.stores
    assert.deepEqual(stores.visited.getSnapshot(), { seen: { a: 100, b: 250 } },
      'reloading restores the exact latest visited timestamps')
    assert.deepEqual(stores.mru.getSnapshot().buckets.default.order, ['b', 'a'])
    assert.deepEqual(stores.unread.getSnapshot(), { ids: ['b'] })
    assert.deepEqual(stores.tabs.getSnapshot(), { ids: ['a', 'b'] })

    const now = 1_800_000_000_000
    const config = core.normalizeConfig({})
    const list = {
      phase: 'ready',
      ids: ['a', 'b'],
      byId: {
        a: { id: 'a', displayTitle: 'A', updatedAt: now - 1_000, running: false, blank: false },
        b: { id: 'b', displayTitle: 'B', updatedAt: now - 2_000, running: false, blank: false },
      },
      projectionsBySession: {},
    }
    const rows = core.buildAllRows({
      list,
      statuses: new Map(),
      workspaces: { items: [], archivedSessionIds: [], pinnedSessionIds: [] },
      rememberedUnread: new Set(),
      config,
      folders: { folders: [] },
      firstSeen: { seen: {} },
      visited: stores.visited.getSnapshot(),
      t: (key, vars) => core.translate(key, vars),
    })
    assert.deepEqual(core.sortRows(rows, 'visited', config).map(row => row.id), ['b', 'a'],
      'restored timestamps still drive visited ordering')
  } finally {
    harness.dispose()
    clock.reset()
    dom.window.localStorage.clear()
  }
})

test('corrupt visited storage stays untouched while valid legacy state is restored and rewritten in place', () => {
  for (const raw of ['not-json', '[]']) {
    dom.window.localStorage.clear()
    clock.reset()
    resetDiagnostics()
    dom.window.localStorage.setItem(visitedKey, raw)
    const harness = createProductionHarness({ clearStorage: false })
    try {
      core.recordSessionVisit(harness.stores, 'a', { visitedAt: 100 })
      assert.equal(harness.stores.visited.getSnapshot().seen.a, 100)
      clock.advance(core.VISITED_PERSIST_DELAY_MS)
      assert.equal(dom.window.localStorage.getItem(visitedKey), raw,
        'corrupt storage is never overwritten by the deferred flush')
      assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 0)
    } finally {
      harness.dispose()
      clock.reset()
      dom.window.localStorage.clear()
    }
  }

  resetDiagnostics()
  dom.window.localStorage.setItem(visitedKey, JSON.stringify({ seen: { old: 7, newer: 9 } }))
  const harness = createProductionHarness({ clearStorage: false })
  try {
    assert.deepEqual(harness.stores.visited.getSnapshot(), { seen: { old: 7, newer: 9 } })
    core.recordSessionVisit(harness.stores, 'old', { visitedAt: 12, mru: false })
    clock.advance(core.VISITED_PERSIST_DELAY_MS)
    assert.deepEqual(readVisited(), { seen: { old: 12, newer: 9 } })
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 1)
  } finally {
    harness.dispose()
    clock.reset()
    dom.window.localStorage.clear()
  }
})

function createDeferredVisitedStore() {
  return core.createStore(visitedKey, { seen: {} }, {
    deferMs: core.VISITED_PERSIST_DELAY_MS,
    persistDiagnostics: core.VISITED_PERSIST_DIAGNOSTICS,
  })
}

test('a replacement deferred store flushes old pending state before loading and the old instance cannot overwrite it', () => {
  dom.window.localStorage.clear()
  clock.reset()
  resetDiagnostics()
  const pagehideBefore = clientWindow.listenerCount('pagehide')
  let oldStore
  let newStore
  let reloaded
  try {
    oldStore = createDeferredVisitedStore()
    oldStore.set({ seen: { A: 100, B: 200 } })
    assert.equal(dom.window.localStorage.getItem(visitedKey), null)
    assert.equal(clock.pending(), 1)

    newStore = createDeferredVisitedStore()
    assert.deepEqual(newStore.getSnapshot(), { seen: { A: 100, B: 200 } },
      'the replacement reads the old pending snapshot before loading storage')
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200 } },
      'the old pending snapshot is flushed synchronously before the new store reads it')
    assert.equal(clock.pending(), 0, 'the old timer is cleared and the fresh store has no pending write')

    newStore.set(previous => ({ seen: { ...previous.seen, C: 300 } }))
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200 } },
      'the new store keeps its own write deferred')
    newStore.flush()
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200, C: 300 } })
    assert.equal(clock.pending(), 0)

    oldStore.set({ seen: { stale: 999 } })
    assert.equal(clock.pending(), 0, 'a superseded store callback cannot schedule a write')
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200, C: 300 } })
    const writesBeforeOldDispose = core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites
    oldStore.dispose()
    oldStore.dispose()
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, writesBeforeOldDispose,
      'disposing superseded stores does not flush their stale snapshot')
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200, C: 300 } })
    assert.equal(clientWindow.listenerCount('pagehide'), pagehideBefore + 1,
      'only the replacement lifecycle listener remains')

    reloaded = createDeferredVisitedStore()
    assert.deepEqual(reloaded.getSnapshot(), { seen: { A: 100, B: 200, C: 300 } })
  } finally {
    oldStore?.dispose()
    newStore?.dispose()
    reloaded?.dispose()
    clientWindow.listeners.clear()
    clock.reset()
    dom.window.localStorage.clear()
  }
})

test('replacing a deferred store while its successor has a pending write keeps the successor timer and storage intact', () => {
  dom.window.localStorage.clear()
  clock.reset()
  resetDiagnostics()
  const pagehideBefore = clientWindow.listenerCount('pagehide')
  let oldStore
  let newStore
  let reloaded
  try {
    oldStore = createDeferredVisitedStore()
    oldStore.set({ seen: { old: 100 } })
    newStore = createDeferredVisitedStore()
    newStore.set(previous => ({ seen: { ...previous.seen, fresh: 200 } }))
    const writesBeforeDispose = core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites
    assert.equal(clock.pending(), 1)

    oldStore.dispose()
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, writesBeforeDispose,
      'the old dispose performs no storage write')
    assert.equal(clock.pending(), 1, 'the new pending timer is not cancelled by the old dispose')
    assert.deepEqual(readVisited(), { seen: { old: 100 } },
      'the new pending write remains deferred until its own timer')
    assert.equal(clientWindow.listenerCount('pagehide'), pagehideBefore + 1)

    clock.advance(core.VISITED_PERSIST_DELAY_MS)
    assert.deepEqual(readVisited(), { seen: { old: 100, fresh: 200 } })
    assert.equal(clock.pending(), 0)

    newStore.dispose()
    assert.equal(clientWindow.listenerCount('pagehide'), pagehideBefore)
    const writesAfterFinalDispose = core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites
    newStore.dispose()
    oldStore.dispose()
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, writesAfterFinalDispose,
      'repeated dispose calls are idempotent')

    reloaded = createDeferredVisitedStore()
    assert.deepEqual(reloaded.getSnapshot(), { seen: { old: 100, fresh: 200 } },
      'the final disposed store flushed, so a later create reloads the complete visited state')
  } finally {
    oldStore?.dispose()
    newStore?.dispose()
    reloaded?.dispose()
    clientWindow.listeners.clear()
    clock.reset()
    dom.window.localStorage.clear()
  }
})

test('different deferred keys keep independent owners and pending timers', () => {
  const otherKey = 'dsh-session-control:test:deferred-other'
  dom.window.localStorage.clear()
  clock.reset()
  resetDiagnostics()
  let first
  let replacement
  let other
  let otherReplacement
  try {
    first = createDeferredVisitedStore()
    other = core.createStore(otherKey, { seen: {} }, {
      deferMs: core.VISITED_PERSIST_DELAY_MS,
      persistDiagnostics: core.VISITED_PERSIST_DIAGNOSTICS,
    })
    first.set({ seen: { a: 1 } })
    other.set({ seen: { b: 2 } })
    assert.equal(clock.pending(), 2)

    replacement = createDeferredVisitedStore()
    assert.deepEqual(replacement.getSnapshot(), { seen: { a: 1 } })
    assert.equal(dom.window.localStorage.getItem(otherKey), null,
      'replacing the visited owner does not flush another key')
    assert.equal(clock.pending(), 1, 'the other key keeps its own pending timer')
    assert.deepEqual(other.getSnapshot(), { seen: { b: 2 } })

    replacement.set(previous => ({ seen: { ...previous.seen, c: 3 } }))
    otherReplacement = core.createStore(otherKey, { seen: {} }, {
      deferMs: core.VISITED_PERSIST_DELAY_MS,
      persistDiagnostics: core.VISITED_PERSIST_DIAGNOSTICS,
    })
    assert.deepEqual(otherReplacement.getSnapshot(), { seen: { b: 2 } })
    assert.equal(dom.window.localStorage.getItem(otherKey) === null, false)
    assert.equal(clock.pending(), 1, 'the visited replacement timer survives another key handoff')

    clock.advance(core.VISITED_PERSIST_DELAY_MS)
    assert.deepEqual(readVisited(), { seen: { a: 1, c: 3 } })
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem(otherKey)), { seen: { b: 2 } })
    assert.equal(clock.pending(), 0)
  } finally {
    first?.dispose()
    replacement?.dispose()
    other?.dispose()
    otherReplacement?.dispose()
    dom.window.localStorage.removeItem(otherKey)
    clientWindow.listeners.clear()
    clock.reset()
    dom.window.localStorage.clear()
  }
})

test('reentrant set and repeated dispose during a deferred flush finish cleanly and stop all later writes', () => {
  dom.window.localStorage.clear()
  clock.reset()
  resetDiagnostics()
  const pagehideBefore = clientWindow.listenerCount('pagehide')
  const proto = dom.window.Storage.prototype
  const originalSetItem = proto.setItem
  let store
  try {
    store = createDeferredVisitedStore()
    store.set({ seen: { a: 1 } })
    let injected = false
    proto.setItem = function patchedSetItem(key, value) {
      const result = originalSetItem.call(this, key, value)
      if (!injected && key === visitedKey) {
        injected = true
        store.set(previous => ({ seen: { ...previous.seen, b: 2 } }))
        store.dispose()
        store.dispose()
      }
      return result
    }
    clock.advance(core.VISITED_PERSIST_DELAY_MS)
    proto.setItem = originalSetItem
    assert.equal(injected, true)
    assert.deepEqual(readVisited(), { seen: { a: 1, b: 2 } })
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 2)
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistFlushes, 2)
    assert.equal(clock.pending(), 0)
    assert.equal(clientWindow.listenerCount('pagehide'), pagehideBefore)

    store.set({ seen: { a: 1, b: 2, c: 3 } })
    store.dispose()
    clock.advance(core.VISITED_PERSIST_DELAY_MS)
    assert.deepEqual(readVisited(), { seen: { a: 1, b: 2 } },
      'a disposed store never writes after its final flush')
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, 2)
    assert.equal(clock.pending(), 0)
  } finally {
    proto.setItem = originalSetItem
    store?.dispose()
    clientWindow.listeners.clear()
    clock.reset()
    dom.window.localStorage.clear()
  }
})

test('HMR mounting a new apply before the old one disposes preserves pending visits and ignores stale old callbacks', () => {
  dom.window.localStorage.clear()
  clock.reset()
  resetDiagnostics()
  const pagehideBefore = clientWindow.listenerCount('pagehide')
  const harnesses = []
  try {
    const oldHarness = createProductionHarness({ clearStorage: false })
    harnesses.push(oldHarness)
    const oldStores = oldHarness.stores
    core.recordSessionVisit(oldStores, 'A', { visitedAt: 100, mru: false })
    core.recordSessionVisit(oldStores, 'B', { visitedAt: 200, mru: false })
    assert.deepEqual(oldStores.visited.getSnapshot(), { seen: { A: 100, B: 200 } })
    assert.equal(dom.window.localStorage.getItem(visitedKey), null)
    assert.equal(clock.pending(), 1)

    const newHarness = createProductionHarness({ clearStorage: false })
    harnesses.push(newHarness)
    const newStores = newHarness.stores
    assert.deepEqual(newStores.visited.getSnapshot(), { seen: { A: 100, B: 200 } },
      'the new apply reads visits that were still deferred in the old apply')
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200 } })
    assert.equal(clock.pending(), 0)

    core.recordSessionVisit(newStores, 'C', { visitedAt: 300, mru: false })
    assert.deepEqual(newStores.visited.getSnapshot(), { seen: { A: 100, B: 200, C: 300 } })
    newStores.visited.flush()
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200, C: 300 } })
    const writesBeforeOldDispose = core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites

    // Correct HMR order for this ordering bug: the replacement is already
    // mounted, and only then do the old plugin effects clean up.
    oldHarness.dispose()
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, writesBeforeOldDispose,
      'the old apply dispose does not flush its superseded snapshot over the new value')
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200, C: 300 } })
    assert.equal(clientWindow.listenerCount('pagehide'), pagehideBefore + 1,
      'the old apply removed only its own pagehide listener')
    assert.equal(clock.pending(), 0)

    oldStores.visited.set({ seen: { stale: 999 } })
    assert.equal(clock.pending(), 0, 'a late callback from the old apply schedules no write')
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200, C: 300 } })
    oldHarness.dispose()

    core.recordSessionVisit(newStores, 'D', { visitedAt: 400, mru: false })
    assert.equal(clock.pending(), 1)
    newHarness.dispose()
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200, C: 300, D: 400 } },
      'visiting D updates only its own timestamp and the final live apply dispose flushes it')
    assert.equal(clock.pending(), 0)
    assert.equal(clientWindow.listenerCount('pagehide'), pagehideBefore)

    const reloaded = createProductionHarness({ clearStorage: false })
    harnesses.push(reloaded)
    assert.deepEqual(reloaded.stores.visited.getSnapshot(), { seen: { A: 100, B: 200, C: 300, D: 400 } },
      'a fresh apply after the final dispose reloads the complete visited history')
  } finally {
    for (const harness of harnesses.reverse()) harness.dispose()
    clientWindow.listeners.clear()
    clock.reset()
    dom.window.localStorage.clear()
  }
})

test('HMR that evaluates the client module again hands pending visits from the old plugin closure to the new one', () => {
  dom.window.localStorage.clear()
  clock.reset()
  resetDiagnostics()
  const pagehideBefore = clientWindow.listenerCount('pagehide')
  const harnesses = []
  try {
    const oldHarness = createProductionHarness({ clearStorage: false })
    harnesses.push(oldHarness)
    const oldStores = oldHarness.stores
    core.recordSessionVisit(oldStores, 'A', { visitedAt: 100, mru: false })
    core.recordSessionVisit(oldStores, 'B', { visitedAt: 200, mru: false })
    assert.equal(dom.window.localStorage.getItem(visitedKey), null)

    const reloadedPlugin = instantiatePlugin(loadAdditionalClientModule())
    const reloadedCore = reloadedPlugin.__test
    const newHarness = createProductionHarness({
      clearStorage: false,
      pluginOverride: reloadedPlugin,
      coreOverride: reloadedCore,
    })
    harnesses.push(newHarness)
    const newStores = newHarness.stores
    assert.deepEqual(newStores.visited.getSnapshot(), { seen: { A: 100, B: 200 } },
      'the reloaded module shares the active deferred owner registry and reads the flushed pending state')
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200 } })
    assert.equal(clock.pending(), 0)

    reloadedCore.recordSessionVisit(newStores, 'C', { visitedAt: 300, mru: false })
    newStores.visited.flush()
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200, C: 300 } })
    const oldWritesBeforeDispose = core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites

    oldHarness.dispose()
    assert.equal(core.VISITED_PERSIST_DIAGNOSTICS.visitedPersistWrites, oldWritesBeforeDispose,
      'the old module dispose cannot flush stale state over the reloaded module value')
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200, C: 300 } })
    assert.equal(clientWindow.listenerCount('pagehide'), pagehideBefore + 1)

    oldStores.visited.set({ seen: { stale: 999 } })
    assert.equal(clock.pending(), 0, 'a callback captured by the old module schedules no write')
    reloadedCore.recordSessionVisit(newStores, 'D', { visitedAt: 400, mru: false })
    newHarness.dispose()
    assert.deepEqual(readVisited(), { seen: { A: 100, B: 200, C: 300, D: 400 } })
    assert.equal(clock.pending(), 0)
    assert.equal(clientWindow.listenerCount('pagehide'), pagehideBefore)
  } finally {
    for (const harness of harnesses.reverse()) harness.dispose()
    clientWindow.listeners.clear()
    clock.reset()
    dom.window.localStorage.clear()
  }
})
