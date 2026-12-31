import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
let definition
vm.runInNewContext(source, {
  window: { __ModuleLoader__: { load(value) { definition = value } } },
  console,
}, { filename: 'client.js' })

const noop = () => null
const react = new Proxy({}, { get: () => noop })
const primitives = new Proxy({}, { get: () => noop })
const plugin = definition.factory((id) => {
  if (id === 'react') return react
  if (id === 'react-dom') return { createPortal: noop }
  return primitives
})
const core = plugin.__test

const status = running => ({ running, completionUnread: false, pendingInteraction: undefined })

function createObservable(initial) {
  let value = initial
  const listeners = new Set()
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set(next) {
      value = next
      for (const listener of [...listeners]) listener()
    },
  }
}

function createDefaultList() {
  const summary = (id, running, extra = {}) => ({ id, displayTitle: id, running, updatedAt: 1, blank: false, retainedBy: {}, ...extra })
  const child = (id, parentSessionId, running) => summary(id, running, { origin: 'subagent', parentSessionId })
  return {
    phase: 'ready',
    ids: ['s1', 's2', 's3', 'c1', 'c2', 'g1', 'g2', 'g3', 'gg1', 'd1', 'dg1'],
    byId: {
      s1: summary('s1', true, { displayTitle: 'Alpha' }),
      s2: summary('s2', false, { displayTitle: 'Beta' }),
      s3: summary('s3', false, { displayTitle: 'Gamma' }),
      c1: child('c1', 's1', true),
      c2: child('c2', 's1', true),
      g1: child('g1', 'c1', true),
      g2: child('g2', 'c1', false),
      g3: child('g3', 'c2', true),
      gg1: child('gg1', 'g1', true),
      d1: child('d1', 's2', true),
      dg1: child('dg1', 'd1', true),
    },
    projectionsBySession: {
      s1: { values: { subagentCatalog: [{ id: 'c1', mode: 'continuable' }, { id: 'c2', mode: 'continuable' }] } },
      s2: { values: { subagentCatalog: [{ id: 'd1', mode: 'continuable' }] } },
      s3: { values: { subagentCatalog: [] } },
      c1: { values: { subagentCatalog: [{ id: 'g1', mode: 'continuable' }, { id: 'g2', mode: 'one-shot' }] } },
      c2: { values: { subagentCatalog: [{ id: 'g3', mode: 'one-shot' }] } },
      g1: { values: { subagentCatalog: [{ id: 'gg1', mode: 'one-shot' }] } },
      g2: { values: { subagentCatalog: [] } },
      g3: { values: { subagentCatalog: [] } },
      gg1: { values: { subagentCatalog: [] } },
      d1: { values: { subagentCatalog: [{ id: 'dg1', mode: 'one-shot' }] } },
      dg1: { values: { subagentCatalog: [] } },
    },
  }
}

function createHarness(options = {}) {
  let configValue = { ...core.DEFAULTS }
  const formListeners = new Set()
  const form = {
    getSnapshot: () => ({ status: 'ready', value: configValue, writable: true, revision: 1 }),
    subscribe: (listener) => {
      formListeners.add(listener)
      return () => { formListeners.delete(listener) }
    },
    set: async (field, value) => {
      configValue = { ...configValue, [field]: value }
      for (const listener of [...formListeners]) listener()
      return true
    },
  }
  const list = options.list ?? createDefaultList()
  const statuses = options.statuses ?? new Map([
    ['s1', status(true)], ['s2', status(false)], ['c1', status(true)], ['c2', status(true)],
    ['g1', status(true)], ['g2', status(false)], ['g3', status(true)], ['gg1', status(true)],
    ['d1', status(true)], ['dg1', status(true)],
  ])
  const listSource = createObservable(list)
  const statusSource = createObservable(statuses)
  const localeSource = createObservable({ revision: 1 })
  const state = { list, statuses }
  const calls = { cancel: [], interrupt: [], state: [], updateQueue: [] }
  const remote = {
    session: {
      async cancel(request) {
        calls.cancel.push(request.sessionId)
        return options.cancel ? options.cancel(request) : { ok: true, value: { accepted: true } }
      },
      async state(request) {
        calls.state.push(request.sessionId)
        return { ok: true, value: { queue: [] } }
      },
      async updateQueue(request) {
        calls.updateQueue.push(request)
        return { ok: true, value: { accepted: true } }
      },
    },
    subagents: {
      async interruptByUser(id) {
        calls.interrupt.push(id)
        return options.interrupt ? options.interrupt(id) : { ok: true, value: { accepted: true } }
      },
    },
  }
  const contributions = []
  const registrations = []
  const effects = []
  const locale = {
    register: () => () => {},
    bind: () => key => core.DICTS.zh[key] ?? key,
    subscribe: localeSource.subscribe,
    getSnapshot: localeSource.getSnapshot,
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
    sessions: { list: listSource },
    uiSession: { sessionStatus: statusSource },
    remote,
  }
  if (options.remoteAccess) services.remoteAccess = options.remoteAccess
  const ctx = {
    configForms: { get: () => form },
    slots: {
      inject: (_name, callback) => callback(),
      register: (entry, component) => {
        const registration = { options: entry, component }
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
      effects.push(dispose)
      return dispose
    },
    get: name => services[name],
  }
  plugin.apply(ctx)
  const footer = registrations.find(entry => entry.options.name === 'sidebar.footer.action')
  const injected = footer.options.inject()
  return {
    form,
    state,
    listSource,
    statusSource,
    localeSource,
    locale,
    remote,
    calls,
    contributions,
    effects,
    injected,
    setStatus(id, value) {
      const next = new Map(state.statuses)
      next.set(id, value)
      state.statuses = next
      statusSource.set(next)
    },
  }
}

function observedMenu(harness, target) {
  const contribution = harness.contributions.find(entry => entry.id === 'session-control.stop-running.v1')
  let actions = []
  let refreshes = 0
  const refresh = () => {
    actions = contribution.resolve(target)
    refreshes++
  }
  const sources = contribution.observe(target)
  const offs = sources.map(entry => entry.subscribe(refresh))
  refresh()
  return {
    contribution,
    sources,
    refresh,
    get actions() { return actions },
    get refreshes() { return refreshes },
    dispose() { for (const off of offs) off() },
  }
}

test('apply exposes one stop-running contribution with live status and locale observation', async () => {
  const harness = createHarness()
  assert.equal(harness.contributions.filter(entry => entry.id.includes('stop')).length, 1)
  const contribution = harness.contributions.find(entry => entry.id === 'session-control.stop-running.v1')
  assert.equal(contribution.target, 'session')
  assert.equal(contribution.order, 550)
  assert.equal(typeof contribution.observe, 'function')
  assert.equal(harness.contributions.some(entry => entry.id.includes('stop-children')), false)

  const menu = observedMenu(harness, { sessionId: 's3', displayTitle: 'Gamma' })
  assert.ok(menu.sources.includes(harness.listSource), 'the menu observes the session list')
  assert.ok(menu.sources.includes(harness.statusSource), 'the menu observes live session status')
  assert.ok(menu.sources.includes(harness.locale), 'the menu observes locale labels')
  assert.deepEqual(menu.actions, [], 'an idle session has no stop-running action')

  harness.setStatus('s3', status(true))
  assert.equal(menu.actions.length, 1, 'a status publication re-resolves the open menu')
  assert.equal(menu.actions[0].id, 'stop-running')
  assert.equal(menu.actions[0].label, '停止运行')
  assert.equal(menu.actions[0].disabled, false)
  assert.equal(menu.actions[0].icon.key, 'sessionControl.stop')
  assert.ok(menu.refreshes >= 2)

  harness.setStatus('s3', status(false))
  assert.deepEqual(menu.actions, [])
  await harness.form.set('hideUnavailableStop', false)
  menu.refresh()
  assert.equal(menu.actions.length, 1)
  assert.equal(menu.actions[0].disabled, true)
  assert.ok(menu.actions[0].label.includes('没有运行中的任务'))
  menu.dispose()
})

test('main running confirms and then cancels the main once while interrupting every nested running descendant once', async () => {
  const harness = createHarness()
  const { stopController, stores } = harness.injected
  const menu = observedMenu(harness, { sessionId: 's1', displayTitle: 'Alpha' })
  assert.equal(menu.actions.length, 1)
  assert.equal(menu.actions[0].id, 'stop-running')

  menu.actions[0].run()
  assert.deepEqual(harness.calls.cancel, [], 'opening confirmation sends no host request')
  assert.deepEqual(harness.calls.interrupt, [])
  const request = stores.confirm.getSnapshot().request
  assert.equal(request.mainRunning, true)
  assert.equal(request.targetIsSubagent, false)
  assert.deepEqual(request.descendantIds, ['c1', 'c2', 'g1', 'g3', 'gg1'])
  assert.deepEqual(request.subagentIds, ['c1', 'c2', 'g1', 'g3', 'gg1'])

  await stopController.confirm()
  assert.deepEqual(harness.calls.cancel, ['s1'])
  assert.deepEqual(harness.calls.interrupt, ['c1', 'c2', 'g1', 'g3', 'gg1'])
  assert.equal(new Set(harness.calls.interrupt).size, 5)
  assert.equal(harness.calls.interrupt.includes('g2'), false, 'idle descendants are not interrupted')
  assert.deepEqual(harness.calls.state, [], 'stop never depends on reading queued work')
  assert.deepEqual(harness.calls.updateQueue, [], 'stop leaves the pending inbox intact')
  assert.equal(stopController.isBusy('s1'), false, 'the guard is released after success')
  assert.equal(stores.toast.getSnapshot().message, '已请求停止主会话及其 5 个子智能体。')
  assert.equal(stores.toast.getSnapshot().tone, 'success')
  menu.dispose()
})

test('a subagent target only interrupts itself and descendants; an idle main still stops its running descendants', async () => {
  const harness = createHarness()
  const { stopController, stores } = harness.injected
  await harness.form.set('confirmStop', false)

  const childMenu = observedMenu(harness, { sessionId: 'c1', displayTitle: 'Child One' })
  assert.equal(childMenu.actions.length, 1)
  assert.equal(childMenu.actions[0].disabled, false)
  await stopController.request('c1', 'Child One')
  assert.deepEqual(harness.calls.cancel, [], 'a subagent target never reaches session.cancel')
  assert.deepEqual(harness.calls.interrupt, ['c1', 'g1', 'gg1'])
  assert.equal(stores.toast.getSnapshot().message, '已请求停止子智能体「Child One」及其 2 个后代子智能体。')

  harness.calls.cancel.length = 0
  harness.calls.interrupt.length = 0
  const idleMainMenu = observedMenu(harness, { sessionId: 's2', displayTitle: 'Beta' })
  assert.equal(idleMainMenu.actions.length, 1, 'running descendants keep the action available even when the main is idle')
  assert.equal(idleMainMenu.actions[0].disabled, false)
  await stopController.request('s2', 'Beta')
  assert.deepEqual(harness.calls.cancel, [], 'an idle main is not sent a useless cancel request')
  assert.deepEqual(harness.calls.interrupt, ['d1', 'dg1'])
  assert.equal(stores.toast.getSnapshot().message, '已请求停止该会话的 2 个子智能体（主会话未运行）。')

  harness.calls.cancel.length = 0
  harness.calls.interrupt.length = 0
  const idleMenu = observedMenu(harness, { sessionId: 's3', displayTitle: 'Gamma' })
  assert.deepEqual(idleMenu.actions, [])
  await stopController.request('s3', 'Gamma')
  assert.deepEqual(harness.calls.cancel, [])
  assert.deepEqual(harness.calls.interrupt, [])
  assert.equal(stores.toast.getSnapshot().message, '没有可停止的运行任务。')
  childMenu.dispose()
  idleMainMenu.dispose()
  idleMenu.dispose()
})

test('cancel dialog has no side effects, a pending stop blocks duplicate clicks, and a partial failure can be retried', async () => {
  const harness = createHarness()
  const { stopController, stores } = harness.injected
  stopController.request('s1', 'Alpha')
  assert.notEqual(stores.confirm.getSnapshot().request, null)
  assert.equal(stopController.isBusy('s1'), true)
  assert.deepEqual(harness.calls.cancel, [])
  assert.deepEqual(harness.calls.interrupt, [])
  stopController.cancel()
  assert.equal(stores.confirm.getSnapshot().request, null)
  assert.equal(stopController.isBusy('s1'), false)
  assert.deepEqual(harness.calls.cancel, [])
  assert.deepEqual(harness.calls.interrupt, [])

  await harness.form.set('confirmStop', false)
  let releaseCancel
  harness.remote.session.cancel = (request) => {
    harness.calls.cancel.push(request.sessionId)
    return new Promise((resolve) => { releaseCancel = resolve })
  }
  const originalInterrupt = harness.remote.subagents.interruptByUser
  harness.remote.subagents.interruptByUser = async (id) => {
    harness.calls.interrupt.push(id)
    if (id === 'c1') return { ok: false, error: { message: 'c1 refused' } }
    return { ok: true, value: { accepted: true } }
  }
  const first = stopController.request('s1', 'Alpha')
  assert.equal(stopController.isBusy('s1'), true)
  stopController.request('s1', 'Alpha')
  assert.deepEqual(harness.calls.cancel, ['s1'], 'a duplicate click while pending sends no second cancel')
  assert.deepEqual(harness.calls.interrupt, ['c1', 'c2', 'g1', 'g3', 'gg1'],
    'every interrupt is dispatched once even while the main cancel is pending and one child refuses')
  assert.equal(stopController.isBusy('s1'), true)
  releaseCancel({ ok: false, error: { message: 'main refused' } })
  await first
  assert.equal(stopController.isBusy('s1'), false)
  const partial = stores.toast.getSnapshot()
  assert.equal(partial.tone, 'info')
  assert.ok(partial.message.includes('部分失败'))
  assert.ok(partial.message.includes('main refused'))
  assert.ok(partial.message.includes('c1 refused'))

  harness.remote.session.cancel = async (request) => {
    harness.calls.cancel.push(request.sessionId)
    return { ok: true, value: { accepted: true } }
  }
  harness.remote.subagents.interruptByUser = originalInterrupt
  await stopController.request('s1', 'Alpha')
  assert.equal(stopController.isBusy('s1'), false)
  assert.deepEqual(harness.calls.cancel, ['s1', 's1'])
  assert.deepEqual(harness.calls.interrupt, ['c1', 'c2', 'g1', 'g3', 'gg1', 'c1', 'c2', 'g1', 'g3', 'gg1'])
  assert.equal(stores.toast.getSnapshot().message, '已请求停止主会话及其 5 个子智能体。')
  assert.deepEqual(harness.calls.state, [])
  assert.deepEqual(harness.calls.updateQueue, [])
})

test('denied cancel or interrupt permission hides or disables the action and sends no host request', async () => {
  const denied = new Set()
  const remoteAccess = {
    source: (_kind, id, action) => {
      const allowed = !denied.has(`${action}:${id}`)
      return { getSnapshot: () => allowed, subscribe: () => () => {} }
    },
  }
  const harness = createHarness({ remoteAccess })
  const { stopController, stores } = harness.injected
  await harness.form.set('hideUnavailableStop', false)
  await harness.form.set('confirmStop', false)
  const menu = observedMenu(harness, { sessionId: 's1', displayTitle: 'Alpha' })
  assert.equal(menu.actions[0].disabled, false)

  denied.add('subagents/interruptByUser:c1')
  menu.refresh()
  assert.equal(menu.actions[0].disabled, true, 'a denied descendant interrupt disables the unified action')
  await stopController.request('s1', 'Alpha')
  assert.deepEqual(harness.calls.cancel, [], 'a disabled action sends no main cancel')
  assert.deepEqual(harness.calls.interrupt, [], 'no child interrupt is attempted without access')
  assert.equal(stores.toast.getSnapshot().message, '没有可停止的运行任务。')

  denied.clear()
  menu.refresh()
  assert.equal(menu.actions[0].disabled, false)
  denied.add('session/cancel:s1')
  menu.refresh()
  assert.equal(menu.actions[0].disabled, true, 'a denied main cancel also disables the action')
  await stopController.request('s1', 'Alpha')
  assert.deepEqual(harness.calls.cancel, [])
  assert.deepEqual(harness.calls.interrupt, [])
  menu.dispose()
})

test('target collection skips external nodes while keeping valid descendants and tolerating duplicates, dangling, missing, and cyclic entries', () => {
  const list = {
    byId: { root: { id: 'root', running: true } },
    projectionsBySession: {
      root: {
        values: {
          subagentCatalog: [
            { id: 'c1', mode: 'continuable' },
            { sessionId: 'c2', mode: 'one-shot' },
            { id: 'external', mode: 'external' },
            { sessionId: 'external-alias', mode: 'external' },
            { id: 'dangling', mode: 'one-shot' },
            { id: 'c1', mode: 'continuable' },
            { id: 'cycle-a' },
            { id: 'cycle-b' },
            { id: 'late-valid', mode: 'one-shot' },
          ],
        },
      },
      c1: { values: { subagentCatalog: [{ id: 'root' }, { id: 'c1' }, { id: 'grandchild' }] } },
      c2: { values: { subagentCatalog: [{ id: 'c2-child' }] } },
      external: { values: { subagentCatalog: [{ id: 'external-child' }] } },
      'cycle-a': { values: { subagentCatalog: [{ id: 'cycle-b' }] } },
      'cycle-b': { values: { subagentCatalog: [{ id: 'cycle-a' }] } },
    },
  }
  const statuses = new Map([
    ['root', status(true)], ['c1', status(true)], ['c2', status(true)],
    ['external', status(true)], ['external-alias', status(true)], ['external-child', status(true)],
    ['cycle-a', status(true)], ['cycle-b', status(true)], ['grandchild', status(true)],
    ['c2-child', status(true)], ['late-valid', status(true)],
  ])
  const targets = core.collectStopTargets(list, statuses, 'root')
  assert.equal(targets.mainRunning, true)
  // A host status publication can never make an external node locally
  // interruptible; its external-only projection is not traversed either.
  assert.deepEqual([...targets.descendantIds].sort(), ['c1', 'c2', 'c2-child', 'cycle-a', 'cycle-b', 'grandchild', 'late-valid'])
  assert.equal(targets.descendantIds.includes('external'), false)
  assert.equal(targets.descendantIds.includes('external-alias'), false)
  assert.equal(targets.descendantIds.includes('external-child'), false)
  assert.equal(new Set(targets.descendantIds).size, targets.descendantIds.length)
  assert.equal(targets.descendantIds.includes('dangling'), false)
  assert.equal(targets.descendantIds.includes('root'), false)
  assert.deepEqual([...targets.subagentIds].sort(), [...targets.descendantIds].sort())
  const missing = core.collectStopTargets(list, statuses, 'missing')
  assert.equal(missing.mainRunning, false)
  assert.deepEqual(missing.descendantIds, [])
  assert.deepEqual(missing.subagentIds, [])

  // With no summary, classification falls back to catalog membership. An
  // external alias listed by a parent is not a local child, while a real
  // catalog child still is (and remains independent of external siblings).
  const fallbackList = {
    byId: { parent: { id: 'parent', running: false } },
    projectionsBySession: {
      parent: {
        values: {
          subagentCatalog: [
            { id: 'external-alias', mode: 'external' },
            { sessionId: 'local-child', mode: 'one-shot' },
          ],
        },
      },
    },
  }
  const fallbackStatuses = new Map([['external-alias', status(true)], ['local-child', status(true)]])
  const externalTarget = core.collectStopTargets(fallbackList, fallbackStatuses, 'external-alias')
  assert.equal(externalTarget.targetIsSubagent, false, 'an external alias is not classified as a local subagent from catalog fallback')
  assert.deepEqual(externalTarget.subagentIds, [])
  const localTarget = core.collectStopTargets(fallbackList, fallbackStatuses, 'local-child')
  assert.equal(localTarget.targetIsSubagent, true, 'a real catalog child is still classified from the same fallback scan')
  assert.deepEqual(localTarget.subagentIds, ['local-child'])
})
