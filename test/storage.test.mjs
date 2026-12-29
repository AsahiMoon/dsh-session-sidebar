import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

let definition
const sandbox = {
  window: {
    __ModuleLoader__: {
      load(value) { definition = value },
    },
  },
  console,
}
vm.runInNewContext(source, sandbox, { filename: 'client.js' })

const noop = () => null
const react = new Proxy({}, { get: () => noop })
const primitives = new Proxy({}, { get: () => noop })
const requireWith = (overrides = {}) => (id) => {
  if (id === 'react') return react
  if (id === 'react-dom') return { createPortal: noop }
  if (overrides[id]) return overrides[id]
  return primitives
}

// Bare `localStorage` resolves against the vm sandbox global, so inject it
// there. Each factory call creates a fresh module scope, including a fresh
// storage health tracker, so tests start isolated without cross-test leakage.
function loadPlugin(localOverrides) {
  const override = localOverrides && localOverrides.localStorage
  if (override) sandbox.localStorage = override
  else delete sandbox.localStorage
  return definition.factory(requireWith(localOverrides))
}

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    map,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: key => { map.delete(key) },
  }
}

function failingWriteStorage(initial = {}, failFirstWrites = 1) {
  const backing = memoryStorage(initial)
  let remaining = failFirstWrites
  return {
    backing,
    getItem: backing.getItem,
    removeItem: backing.removeItem,
    setItem(key, value) {
      if (remaining > 0) {
        remaining -= 1
        throw new Error('QuotaExceededError')
      }
      backing.setItem(key, value)
    },
  }
}

const deniedStorage = () => new Proxy({}, {
  get() { throw new Error('localStorage access denied') },
})

test('persistent store reads, writes, and reloads existing values', () => {
  const plugin = loadPlugin({ localStorage: memoryStorage() })
  const core = plugin.__test
  const storage = sandbox.localStorage
  const store = core.createStore('deck:test:normal', { a: 1, keep: 'x' })
  assert.deepEqual(store.getSnapshot(), { a: 1, keep: 'x' })
  store.set({ a: 2 })
  assert.equal(storage.getItem('deck:test:normal'), '{"a":2}')
  const reloaded = core.createStore('deck:test:normal', { a: 1, keep: 'x' })
  assert.deepEqual(reloaded.getSnapshot(), { a: 2, keep: 'x' })
  const health = core.storageHealth.getSnapshot()
  assert.equal(health.loadFailed, false)
  assert.equal(health.writeFailed, false)
  assert.equal(health.notice, null)
})

test('missing key keeps defaults and raises no notice', () => {
  const plugin = loadPlugin({ localStorage: memoryStorage() })
  const core = plugin.__test
  const storage = sandbox.localStorage
  const store = core.createStore('deck:test:missing', { a: 1 })
  assert.deepEqual(store.getSnapshot(), { a: 1 })
  store.set({ a: 5 })
  assert.equal(storage.getItem('deck:test:missing'), '{"a":5}')
  const health = core.storageHealth.getSnapshot()
  assert.equal(health.loadFailed, false)
  assert.equal(health.writeFailed, false)
  assert.equal(health.notice, null)
})

test('read errors keep memory state, never overwrite storage, and notify once', () => {
  const storage = memoryStorage({ 'deck:test:read': '{"a":9}' })
  const originalGetItem = storage.getItem
  let shouldThrow = true
  storage.getItem = (key) => {
    if (shouldThrow) throw new Error('SecurityError')
    return originalGetItem(key)
  }
  const plugin = loadPlugin({ localStorage: storage })
  const core = plugin.__test
  const first = core.createStore('deck:test:read', { a: 1 })
  assert.deepEqual(first.getSnapshot(), { a: 1 }, 'falls back to in-memory defaults')
  first.set({ a: 2 })
  assert.equal(storage.map.get('deck:test:read'), '{"a":9}', 'original value must stay untouched')
  const second = core.createStore('deck:test:other', { b: 1 })
  second.set({ b: 2 })
  assert.equal(storage.map.has('deck:test:other'), false, 'no writes while load is blocked')
  const health = core.storageHealth.getSnapshot()
  assert.equal(health.loadFailed, true)
  assert.ok(health.notice)
  assert.equal(health.notice.kind, 'read-error')
  core.storageHealth.clearNotice(health.notice.id)
  assert.equal(core.storageHealth.getSnapshot().notice, null)
  shouldThrow = false
  first.set({ a: 3 })
  assert.equal(storage.map.get('deck:test:read'), '{"a":9}', 'load block survives backend recovery until reload')
})

test('corrupt JSON keeps the raw value in storage and blocks persistence', () => {
  const storage = memoryStorage({ 'deck:test:corrupt': '{not-json' })
  const plugin = loadPlugin({ localStorage: storage })
  const core = plugin.__test
  const store = core.createStore('deck:test:corrupt', { a: 1 })
  assert.deepEqual(store.getSnapshot(), { a: 1 })
  store.set({ a: 7 })
  assert.equal(storage.map.get('deck:test:corrupt'), '{not-json', 'corrupt raw value is never overwritten')
  const health = core.storageHealth.getSnapshot()
  assert.equal(health.loadFailed, true)
  assert.equal(health.notice.kind, 'corrupt')
})

test('an empty stored string counts as corrupt and keeps the raw value', () => {
  const storage = memoryStorage({ 'deck:test:empty': '' })
  const plugin = loadPlugin({ localStorage: storage })
  const core = plugin.__test
  const store = core.createStore('deck:test:empty', { a: 1 })
  assert.deepEqual(store.getSnapshot(), { a: 1 })
  store.set({ a: 4 })
  assert.equal(storage.map.get('deck:test:empty'), '', 'empty raw value is never overwritten by defaults')
  const health = core.storageHealth.getSnapshot()
  assert.equal(health.loadFailed, true)
  assert.equal(health.notice.kind, 'corrupt')
})

test('illegal payload types count as corrupt and keep the original value', () => {
  const storage = memoryStorage({ 'deck:test:array': '[1,2]' })
  const plugin = loadPlugin({ localStorage: storage })
  const core = plugin.__test
  const store = core.createStore('deck:test:array', { a: 1 })
  assert.deepEqual(store.getSnapshot(), { a: 1 })
  store.set({ a: 3 })
  assert.equal(storage.map.get('deck:test:array'), '[1,2]')
  assert.equal(core.storageHealth.getSnapshot().notice.kind, 'corrupt')
})

test('a second failing store deduplicates the load notice', () => {
  const storage = memoryStorage()
  storage.getItem = () => { throw new Error('SecurityError') }
  const plugin = loadPlugin({ localStorage: storage })
  const core = plugin.__test
  core.createStore('deck:test:d1', { a: 1 })
  const first = core.storageHealth.getSnapshot().notice
  core.createStore('deck:test:d2', { b: 1 })
  const second = core.storageHealth.getSnapshot().notice
  assert.ok(first && second)
  assert.equal(second.id, first.id, 'one notice per session, not per store')
})

test('write failures retry on later changes and recover with a notice', () => {
  const storage = failingWriteStorage({}, 2)
  const plugin = loadPlugin({ localStorage: storage })
  const core = plugin.__test
  const store = core.createStore('deck:test:quota', { a: 1 })
  store.set({ a: 2 })
  assert.deepEqual(store.getSnapshot(), { a: 2 }, 'memory state still updates')
  assert.equal(storage.backing.map.has('deck:test:quota'), false, 'failed write stored nothing')
  let health = core.storageHealth.getSnapshot()
  assert.equal(health.writeFailed, true)
  assert.equal(health.notice.kind, 'write')
  const writeNoticeId = health.notice.id
  store.set({ a: 3 })
  assert.equal(storage.backing.map.has('deck:test:quota'), false, 'first retry still failing')
  store.set({ a: 4 })
  assert.equal(storage.backing.map.get('deck:test:quota'), '{"a":4}', 'retry persists once the backend recovers')
  health = core.storageHealth.getSnapshot()
  assert.equal(health.writeFailed, false)
  assert.equal(health.notice.kind, 'write-recovered')
  assert.notEqual(health.notice.id, writeNoticeId)
  core.storageHealth.clearNotice(health.notice.id)
  store.set({ a: 5 })
  assert.equal(storage.backing.map.get('deck:test:quota'), '{"a":5}')
  assert.equal(core.storageHealth.getSnapshot().notice, null)
})

test('recovery is only announced once every failed key has been rewritten', () => {
  const storage = failingWriteStorage({}, 2)
  const plugin = loadPlugin({ localStorage: storage })
  const core = plugin.__test
  const first = core.createStore('deck:test:multi1', { a: 1 })
  const second = core.createStore('deck:test:multi2', { b: 1 })
  first.set({ a: 2 })
  second.set({ b: 2 })
  let health = core.storageHealth.getSnapshot()
  assert.equal(health.writeFailed, true)
  const noticeId = health.notice.id
  assert.equal(health.notice.kind, 'write')
  first.set({ a: 3 })
  health = core.storageHealth.getSnapshot()
  assert.equal(storage.backing.map.get('deck:test:multi1'), '{"a":3}')
  assert.equal(health.writeFailed, true, 'still failing while the second key has not recovered')
  assert.equal(health.notice.kind, 'write', 'no recovery toast yet')
  assert.equal(health.notice.id, noticeId, 'no duplicate failure toast either')
  second.set({ b: 3 })
  health = core.storageHealth.getSnapshot()
  assert.equal(storage.backing.map.get('deck:test:multi2'), '{"b":3}')
  assert.equal(health.writeFailed, false)
  assert.equal(health.notice.kind, 'write-recovered', 'recovery is announced only after all keys succeed')
  assert.notEqual(health.notice.id, noticeId)
})

test('recovery is not claimed while any key remains load-blocked', () => {
  const storage = memoryStorage({ 'deck:test:blocked': '{bad' })
  let failing = true
  storage.setItem = (key, value) => {
    if (failing) throw new Error('QuotaExceededError')
    storage.map.set(key, String(value))
  }
  const plugin = loadPlugin({ localStorage: storage })
  const core = plugin.__test
  const blocked = core.createStore('deck:test:blocked', { a: 1 })
  assert.equal(blocked.getSnapshot().a, 1, 'load of the corrupt key falls back to defaults')
  const writable = core.createStore('deck:test:writable', { b: 1 })
  writable.set({ b: 2 })
  let health = core.storageHealth.getSnapshot()
  assert.equal(health.loadFailed, true)
  assert.equal(health.writeFailed, true)
  const loadNotice = health.notice
  assert.equal(loadNotice.kind, 'corrupt', 'the first-read notice is kept')
  failing = false
  writable.set({ b: 3 })
  health = core.storageHealth.getSnapshot()
  assert.equal(storage.map.get('deck:test:writable'), '{"b":3}', 'retry succeeds for the writable key')
  assert.equal(health.writeFailed, true, 'degraded state persists while a key stays load-blocked')
  assert.equal(health.notice, loadNotice, 'no recovery toast replaces the load notice')
  assert.equal(storage.map.get('deck:test:blocked'), '{bad', 'corrupt key still untouched')
})

test('a write failure never displaces a pending first-read notice', () => {
  const storage = memoryStorage({ 'deck:test:held': '{bad' })
  storage.setItem = () => { throw new Error('QuotaExceededError') }
  const plugin = loadPlugin({ localStorage: storage })
  const core = plugin.__test
  core.createStore('deck:test:held', { a: 1 })
  let health = core.storageHealth.getSnapshot()
  const loadNotice = health.notice
  assert.equal(loadNotice.kind, 'corrupt')
  const writer = core.createStore('deck:test:writer', { b: 1 })
  writer.set({ b: 2 })
  health = core.storageHealth.getSnapshot()
  assert.equal(health.writeFailed, true)
  assert.equal(health.notice, loadNotice, 'load notice keeps the slot')
  core.storageHealth.clearNotice(loadNotice.id)
  health = core.storageHealth.getSnapshot()
  assert.equal(health.notice.kind, 'write', 'write notice is promoted after the load notice clears')
  writer.set({ b: 3 })
  health = core.storageHealth.getSnapshot()
  assert.equal(storage.map.has('deck:test:writer'), false, 'writes stay failing')
  assert.equal(health.notice.kind, 'write', 'failure notice stays stable across repeated failures')
})

test('non-persistent stores never touch storage or the health tracker', () => {
  const storage = memoryStorage()
  const plugin = loadPlugin({ localStorage: storage })
  const core = plugin.__test
  const store = core.createStore(null, { message: null, tone: 'info', seq: 0 })
  store.set({ message: 'hi', tone: 'info', seq: 1 })
  assert.equal(storage.map.size, 0)
  assert.equal(core.storageHealth.getSnapshot().notice, null)
})

test('environment without localStorage stays memory-only and silent', () => {
  const plugin = loadPlugin()
  const core = plugin.__test
  const store = core.createStore('deck:test:novm', { a: 1 })
  store.set({ a: 2 })
  assert.deepEqual(store.getSnapshot(), { a: 2 })
  const health = core.storageHealth.getSnapshot()
  assert.equal(health.notice, null)
  assert.equal(health.loadFailed, false)
  assert.equal(health.writeFailed, false)
})

test('a storage backend that starts failing mid-session counts as write failure', () => {
  const storage = memoryStorage()
  const plugin = loadPlugin({ localStorage: storage })
  const core = plugin.__test
  const store = core.createStore('deck:test:midfail', { a: 1 })
  store.set({ a: 2 })
  assert.equal(storage.map.get('deck:test:midfail'), '{"a":2}', 'first write succeeds')
  sandbox.localStorage = deniedStorage()
  store.set({ a: 3 })
  assert.deepEqual(store.getSnapshot(), { a: 3 }, 'memory state keeps working')
  const health = core.storageHealth.getSnapshot()
  assert.equal(health.writeFailed, true, 'a backend that turns hostile is a write failure, not silence')
  assert.equal(health.notice.kind, 'write')
  assert.equal(health.loadFailed, false)
})

// Node's vm cannot emulate a throwing window.localStorage getter on first
// touch (typeof simply reports undefined), so simulate an access-denied
// backend with a proxy that throws on every access; it exercises the same
// read-error path as a throwing getter.
test('an access-denied localStorage degrades to a read-error notice', () => {
  const localSandbox = {
    window: {
      __ModuleLoader__: {
        load(value) { localDefinition = value },
      },
    },
    console,
  }
  let localDefinition
  localSandbox.localStorage = deniedStorage()
  vm.runInNewContext(source, localSandbox, { filename: 'client.js' })
  const plugin = localDefinition.factory(requireWith())
  const core = plugin.__test
  const store = core.createStore('deck:test:getter', { a: 1 })
  store.set({ a: 2 })
  assert.deepEqual(store.getSnapshot(), { a: 2 })
  const health = core.storageHealth.getSnapshot()
  assert.equal(health.loadFailed, true)
  assert.equal(health.notice.kind, 'read-error')
})

test('storage notice keys exist in both dictionaries', () => {
  const plugin = loadPlugin()
  const core = plugin.__test
  for (const key of Object.values(core.STORAGE_NOTICE_KEYS)) {
    assert.ok(typeof core.DICTS.zh[key] === 'string' && core.DICTS.zh[key].length > 0, `zh missing ${key}`)
    assert.ok(typeof core.DICTS.en[key] === 'string' && core.DICTS.en[key].length > 0, `en missing ${key}`)
  }
})

test('storage health subscribe/unsubscribe stops notifications', () => {
  const plugin = loadPlugin({ localStorage: memoryStorage() })
  const core = plugin.__test
  const seen = []
  const unsubscribe = core.storageHealth.subscribe(() => seen.push(1))
  unsubscribe()
  core.storageHealth.reportWriteFailure('deck:test:sub')
  assert.deepEqual(seen, [])
  assert.equal(core.storageHealth.getSnapshot().writeFailed, true)
})
