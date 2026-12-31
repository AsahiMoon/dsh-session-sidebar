import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React from 'react'

// Store-level contract for the host-derived current channel and the dormant
// legacy fallback. The React/runtime regressions (synchronous host bursts and
// a transiently missing host list) live in current-session-isolation.test.mjs.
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

const { createPortal } = await import('react-dom')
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
const primitives = new Proxy({
  Button: ({ children, ...props }) => React.createElement('button', { type: 'button', ...props }, children),
  Menu: () => null,
  Modal: () => null,
  Toast: ({ text }) => React.createElement('div', { 'data-toast': text }, text),
}, {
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

function externalStore(initial) {
  let state = initial
  const listeners = new Set()
  return {
    getSnapshot: () => state,
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
    set: next => { state = next; for (const listener of [...listeners]) listener() },
  }
}

test('host current adapter multiplexes one host subscription and releases it when consumers leave', () => {
  const raw = externalStore({
    ids: ['a', 'b', 'c'],
    byId: { a: { retainedBy: { mainView: 1 } }, b: {}, c: {} },
  })
  let hostSubscribes = 0
  let hostUnsubscribes = 0
  const hostList = {
    getSnapshot: raw.getSnapshot,
    subscribe(listener) {
      hostSubscribes += 1
      const stop = raw.subscribe(listener)
      return () => { hostUnsubscribes += 1; stop() }
    },
  }
  const adapter = core.createHostCurrentSessionStore(hostList)
  assert.equal(adapter.getCurrent(), 'a')
  assert.equal(hostSubscribes, 0, 'reading the adapter never subscribes to the host')

  const seenA = []
  const seenB = []
  const stopA = adapter.subscribeId('a', () => seenA.push(adapter.getSnapshotFor('a')))
  const stopB = adapter.subscribeId('b', () => seenB.push(adapter.getSnapshotFor('b')))
  assert.equal(hostSubscribes, 1, 'the first consumer subscribes to the host once')

  raw.set({
    ids: ['a', 'b', 'c'],
    byId: { a: {}, b: { retainedBy: { mainView: 1 } }, c: {} },
  })
  assert.deepEqual(seenA, [false])
  assert.deepEqual(seenB, [true], 'only the previous and next ids are notified')
  assert.equal(hostSubscribes, 1, 'additional consumers reuse the single host subscription')

  stopA()
  assert.equal(hostUnsubscribes, 0, 'the host stays subscribed while one consumer remains')
  raw.set({
    ids: ['a', 'b', 'c'],
    byId: { a: { retainedBy: { mainView: 1 } }, b: {}, c: {} },
  })
  assert.deepEqual(seenA, [false], 'an unsubscribed id listener is never called again')
  assert.deepEqual(seenB, [true, false])

  stopB()
  assert.equal(hostUnsubscribes, 1, 'unsubscribing the last consumer releases the direct host subscription')
  const stopAgain = adapter.subscribe(listener => listener())
  assert.equal(hostSubscribes, 2, 'a new consumer re-subscribes after full release')
  stopAgain()
  assert.equal(hostUnsubscribes, 2)
})

test('legacy fallback store reports subscriber presence and only notifies on real changes', () => {
  const legacy = core.createCurrentSessionStore('a')
  assert.equal(legacy.hasSubscribers(), false)
  const current = []
  const seenA = []
  const seenB = []
  const stopCurrent = legacy.subscribe(() => current.push(legacy.getCurrent()))
  const stopA = legacy.subscribeId('a', () => seenA.push(legacy.getSnapshotFor('a')))
  assert.equal(legacy.hasSubscribers(), true, 'current-id and id listeners both count as subscribers')
  legacy.setCurrent('a')
  assert.deepEqual(current, [], 'setting the same current is a no-op')
  assert.deepEqual(seenA, [])
  const stopB = legacy.subscribeId('b', () => seenB.push(legacy.getSnapshotFor('b')))
  legacy.setCurrent('b')
  assert.deepEqual(current, ['b'])
  assert.deepEqual(seenA, [false])
  assert.deepEqual(seenB, [true])
  stopCurrent()
  stopA()
  assert.equal(legacy.hasSubscribers(), true, 'one id listener remains')
  stopB()
  assert.equal(legacy.hasSubscribers(), false, 'the dormant fallback can be synced without notifying anyone')
})
