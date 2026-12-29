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
    mutate: async () => true,
  }
  const state = {
    list: {
      phase: 'ready',
      ids: ['s1', 's2'],
      byId: {
        s1: { id: 's1', displayTitle: 'Alpha', updatedAt: 100, running: true, blank: false, retainedBy: {} },
        s2: { id: 's2', displayTitle: 'Beta', updatedAt: 90, running: false, blank: false, retainedBy: {} },
      },
      projectionsBySession: {
        s1: { values: { subagentCatalog: [{ id: 'c1' }, { id: 'c2' }] } },
      },
    },
    statuses: new Map([
      ['s1', { running: true, completionUnread: false, pendingInteraction: undefined }],
      ['c1', { running: true, completionUnread: false, pendingInteraction: undefined }],
      ['c2', { running: true, completionUnread: false, pendingInteraction: undefined }],
    ]),
  }
  const calls = { cancel: [], state: [], updateQueue: [], interrupt: [] }
  const remote = {
    session: {
      async cancel(request) {
        calls.cancel.push(request.sessionId)
        return { ok: true, value: { accepted: true } }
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
        return { ok: true, value: { accepted: true } }
      },
    },
  }
  const registrations = []
  const contributions = []
  const effects = []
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
    sessions: { list: { getSnapshot: () => state.list } },
    uiSession: { sessionStatus: { getSnapshot: () => state.statuses } },
    remote,
  }
  if (options.remoteAccess) services.remoteAccess = options.remoteAccess
  if (options.workspaces) {
    services.workspaces = {
      list: {
        getSnapshot: () => options.workspaces,
        subscribe: () => () => {},
      },
    }
  }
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
  const settings = registrations.find(entry => entry.options.name === 'settings.section')
  const injected = footer.options.inject()
  return { ctx, form, state, remote, calls, registrations, contributions, effects, footer, settings, injected }
}

test('apply registers one settings page, one footer action, the pin slot, and scoped menu contributions', () => {
  const harness = createHarness()
  assert.equal(harness.settings.options.id, 'session-control')
  assert.equal(harness.footer.options.id, 'session-control')
  const settingsInjected = harness.settings.options.inject()
  assert.equal(settingsInjected.stores.view.getSnapshot().sidebarMode, 'enhanced')
  assert.equal(typeof settingsInjected.stores.view.set, 'function')
  assert.equal(harness.contributions.length, 4)
  const stop = harness.contributions.find(entry => entry.id === 'session-control.stop-session.v2')
  assert.equal(stop.target, 'session')
  assert.equal(stop.order, 550)
  const children = harness.contributions.find(entry => entry.id === 'session-control.stop-children.v1')
  assert.equal(children.target, 'session')
  assert.equal(children.order, 560)
  const workspace = harness.contributions.find(entry => entry.id === 'session-control.workspace-actions.v1')
  assert.equal(workspace.target, 'workspace')
  const sessionColor = harness.contributions.find(entry => entry.id === 'session-control.session-color.v1')
  assert.equal(sessionColor.target, 'session')
  assert.equal(sessionColor.order, 540)
  assert.ok(harness.registrations.some(entry => entry.options.name === 'sidebar.workspaces.session.menu.item'),
    'the custom pin menu row is registered even when no remote-access wrapper is available')
})

test('context menu resolves one stop-session action and keeps it when main stopped', () => {
  const harness = createHarness()
  const contribution = harness.contributions.find(entry => entry.id === 'session-control.stop-session.v2')
  const target = { sessionId: 's1', displayTitle: 'Alpha' }

  let actions = contribution.resolve(target)
  assert.deepEqual(actions.map(action => action.id), ['stop-session'])
  assert.equal(actions[0].label, '停止会话')
  assert.equal(actions[0].separatorBefore, true)
  assert.equal(actions[0].disabled, false)

  harness.state.statuses.set('s1', { running: false, completionUnread: false, pendingInteraction: undefined })
  actions = contribution.resolve(target)
  assert.deepEqual(actions.map(action => action.id), ['stop-session'])
  assert.equal(actions[0].separatorBefore, true)
  assert.equal(actions[0].disabled, false)

  harness.state.statuses.set('c1', { running: false, completionUnread: false, pendingInteraction: undefined })
  harness.state.statuses.set('c2', { running: false, completionUnread: false, pendingInteraction: undefined })
  harness.form.set('hideUnavailableStop', false)
  actions = contribution.resolve(target)
  assert.deepEqual(actions.map(action => action.id), ['stop-session'])
  assert.equal(actions[0].disabled, true)
  assert.ok(actions[0].label.includes('没有可停止的任务'))

  harness.form.set('stopSession', false)
  assert.deepEqual(harness.contributions.map(entry => entry.id), ['session-control.session-color.v1', 'session-control.workspace-actions.v1'],
    'turning off stop removes both stop contributions while leaving color and workspace actions registered')
  harness.form.set('stopSession', true)
  assert.equal(harness.contributions.filter(entry => entry.target === 'session').length, 3)
})

test('stop controller confirms once, prevents duplicate submission, and calls native endpoints', async () => {
  const harness = createHarness()
  const { stopController, stores } = harness.injected
  harness.state.statuses.set('s1', { running: true, completionUnread: false, pendingInteraction: undefined })

  stopController.request('s1', 'Alpha')
  const first = stores.confirm.getSnapshot().request
  assert.equal(first.sessionId, 's1')
  assert.equal(first.mainRunning, true)
  stopController.request('s1', 'Alpha')
  assert.equal(stores.confirm.getSnapshot().request, first)
  await stopController.confirm()
  assert.equal(stores.confirm.getSnapshot().request, null)
  assert.deepEqual(harness.calls.cancel, ['s1'])
  assert.deepEqual(harness.calls.interrupt, ['c1', 'c2'])
  assert.deepEqual(harness.calls.state, ['s1'])

  stopController.request('s1', 'Alpha')
  await stopController.confirm()
  assert.deepEqual(harness.calls.cancel, ['s1', 's1'])
  assert.deepEqual(harness.calls.interrupt, ['c1', 'c2', 'c1', 'c2'])
})

test('stop controller executes immediately when confirmation is disabled', async () => {
  const harness = createHarness()
  const { stopController, stores } = harness.injected
  harness.form.set('confirmStop', false)
  harness.state.statuses.set('s1', { running: false, completionUnread: false, pendingInteraction: undefined })
  stopController.request('s1', 'Alpha')
  assert.equal(stores.confirm.getSnapshot().request, null)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(harness.calls.interrupt, ['c1', 'c2'])
  assert.deepEqual(harness.calls.cancel, [])
})

test('collapse preference sync resets only collapse state when remembering is disabled', () => {
  const harness = createHarness()
  const { stores } = harness.injected
  stores.view.set({
    ...stores.view.getSnapshot(),
    filter: 'running',
    collapsed: { 'workspace:w1': true, 'time-group:today': true },
    pinnedOrder: ['s2', 's1'],
    pinnedAreaCollapsed: true,
    workspacesCollapsed: true,
    functionsCollapsed: true,
    pluginsCollapsed: true,
  })
  stores.dock.set({ collapsed: true })
  stores.syncCollapsePrefs({ ...core.DEFAULTS, rememberCollapsed: true, dockPersistCollapsed: true })
  assert.equal(stores.view.getSnapshot().collapsed['time-group:today'], true, 'time-group collapse persists with other collapse state')

  stores.syncCollapsePrefs({ ...core.DEFAULTS, rememberCollapsed: false, dockPersistCollapsed: false })
  const view = stores.view.getSnapshot()
  assert.equal(view.filter, 'running', 'non-collapse view preferences should survive')
  assert.deepEqual(view.pinnedOrder, ['s2', 's1'], 'manual pin order should survive the collapse persistence switch')
  assert.deepEqual(view.collapsed, {})
  assert.equal(view.pinnedAreaCollapsed, false)
  assert.equal(view.workspacesCollapsed, false)
  assert.equal(view.functionsCollapsed, false)
  assert.equal(view.pluginsCollapsed, false)
  assert.equal(stores.dock.getSnapshot().collapsed, false)

  stores.view.set({ ...stores.view.getSnapshot(), workspacesCollapsed: true })
  stores.syncCollapsePrefs({ ...core.DEFAULTS, rememberCollapsed: true, dockPersistCollapsed: false })
  assert.equal(stores.view.getSnapshot().workspacesCollapsed, true)
  assert.equal(stores.dock.getSnapshot().collapsed, false)
})

test('pin menu ownership is gated by the original permission source, archive state, mode, and fallback', async () => {
  let allowed = true
  const originalSource = (kind, id, action) => ({ marker: 'orig', getSnapshot: () => allowed })
  const remoteAccess = { source: originalSource }
  const workspaces = { archivedSessionIds: ['s2'], pinnedSessionIds: [], items: [] }
  const harness = createHarness({ remoteAccess, workspaces })
  const wrapped = remoteAccess.source
  assert.notEqual(wrapped, originalSource)
  const { stores, form } = harness.injected

  // Allowed and active: the native duplicate is suppressed for the custom row.
  let observable = wrapped('session', 's1', 'workspace/pinSession')
  assert.equal(observable.getSnapshot(), false)
  assert.equal(observable.marker, undefined)
  assert.equal(harness.injected.services.pinAllowed('s1', false), true)

  // Denied by the original source: keep the original observable, never claim ownership.
  allowed = false
  observable = wrapped('session', 's1', 'workspace/pinSession')
  assert.equal(observable.marker, 'orig')
  assert.equal(observable.getSnapshot(), false)
  assert.equal(harness.injected.services.pinAllowed('s1', false), false)

  // Archived sessions are never taken over even when the raw source allows pinning.
  allowed = true
  observable = wrapped('session', 's2', 'workspace/pinSession')
  assert.equal(observable.marker, 'orig')
  assert.equal(observable.getSnapshot(), true)
  assert.equal(harness.injected.services.pinAllowed('s2', false), false)
  // Non-pin actions and non-session targets are never wrapped.
  assert.equal(wrapped('session', 's1', 'session/rename').marker, 'orig')
  assert.equal(wrapped('workspace', 's1', 'workspace/pinSession').marker, 'orig')

  // Plugin disabled restores the native pin entry.
  await form.set('enabled', false)
  observable = wrapped('session', 's1', 'workspace/pinSession')
  assert.equal(observable.marker, 'orig')
  assert.equal(observable.getSnapshot(), true)
  await form.set('enabled', true)
  assert.equal(wrapped('session', 's1', 'workspace/pinSession').marker, undefined)

  // Turning off enhanced pinning must restore the native pin entry instead of
  // swallowing it through the still-enabled plugin wrapper.
  await form.set('pinSessions', false)
  observable = wrapped('session', 's1', 'workspace/pinSession')
  assert.equal(observable.marker, 'orig')
  assert.equal(observable.getSnapshot(), true)
  await form.set('pinSessions', true)
  assert.equal(wrapped('session', 's1', 'workspace/pinSession').marker, undefined)

  // Native view mode restores the native entry.
  stores.view.set({ ...stores.view.getSnapshot(), sidebarMode: 'native' })
  assert.equal(wrapped('session', 's1', 'workspace/pinSession').marker, 'orig')
  stores.view.set({ ...stores.view.getSnapshot(), sidebarMode: 'enhanced' })
  assert.equal(wrapped('session', 's1', 'workspace/pinSession').marker, undefined)

  // Narrow/error/native fallback restores the native entry.
  stores.runtime.set({ ...stores.runtime.getSnapshot(), fallbackNative: true })
  assert.equal(wrapped('session', 's1', 'workspace/pinSession').marker, 'orig')
  stores.runtime.set({ ...stores.runtime.getSnapshot(), fallbackNative: false })
  assert.equal(wrapped('session', 's1', 'workspace/pinSession').marker, undefined)

  // Plugin unload restores the exact original source function.
  for (const dispose of [...harness.effects].reverse()) {
    if (typeof dispose === 'function') dispose()
  }
  assert.equal(remoteAccess.source, originalSource)
  assert.equal(remoteAccess.source('session', 's1', 'workspace/pinSession').marker, 'orig')
})

test('pin permission wrapper survives HMR re-apply without self-blocking later plugin instances', () => {
  const originalSource = (kind, id, action) => ({ marker: 'orig', getSnapshot: () => true })
  const remoteAccess = { source: originalSource }
  const first = createHarness({ remoteAccess })
  const dispatcher = remoteAccess.source
  assert.notEqual(dispatcher, originalSource)
  assert.equal(first.registrations.some(entry => entry.options.name === 'sidebar.workspaces.session.menu.item'), true)
  assert.equal(first.injected.services.pinAllowed('s1', false), true)
  assert.equal(dispatcher('session', 's1', 'workspace/pinSession').getSnapshot(), false, 'native duplicate is suppressed while the first instance owns the pin UI')

  // HMR can mount the new plugin instance before the previous effects run
  // their disposers. It must reuse the installed dispatcher and read host
  // permission from the unwrapped base instead of treating its own blocked
  // source as a denial.
  const second = createHarness({ remoteAccess })
  assert.equal(remoteAccess.source, dispatcher, 'a second apply reuses the dispatcher instead of wrapping the wrapper')
  assert.equal(second.injected.services.pinAllowed('s1', false), true)
  assert.equal(second.injected.services.pinAllowed('s1', true), true)
  assert.equal(remoteAccess.source('session', 's1', 'workspace/pinSession').getSnapshot(), false)

  // The old instance's late cleanup must not deactivate or unwrap the new one.
  for (const dispose of [...first.effects].reverse()) {
    if (typeof dispose === 'function') dispose()
  }
  assert.equal(remoteAccess.source, dispatcher)
  assert.equal(second.injected.services.pinAllowed('s1', false), true)
  assert.equal(remoteAccess.source('session', 's1', 'workspace/pinSession').getSnapshot(), false)

  // A real unload with no newer owner restores the host's exact source.
  for (const dispose of [...second.effects].reverse()) {
    if (typeof dispose === 'function') dispose()
  }
  assert.equal(remoteAccess.source, originalSource)
  assert.equal(remoteAccess.source('session', 's1', 'workspace/pinSession').getSnapshot(), true)

  // Re-enabling the plugin after a clean unload starts a fresh dispatcher.
  const third = createHarness({ remoteAccess })
  assert.notEqual(remoteAccess.source, originalSource)
  assert.equal(third.injected.services.pinAllowed('s1', false), true)
  assert.equal(remoteAccess.source('session', 's1', 'workspace/pinSession').getSnapshot(), false)
})

test('native workspace session/create permission is read from the original source and stays independent from pin wrapping', () => {
  const denied = new Set(['w2'])
  const requested = []
  const originalSource = (kind, id, action) => {
    requested.push(`${kind}:${id}:${action}`)
    return {
      getSnapshot: () => (kind === 'workspace' && action === 'session/create' ? !denied.has(id) : true),
    }
  }
  const remoteAccess = { source: originalSource }
  const harness = createHarness({
    remoteAccess,
    workspaces: { archivedSessionIds: [], pinnedSessionIds: [], items: [] },
  })
  const { services } = harness.injected
  assert.equal(services.sessionCreateAllowed('w1'), true)
  assert.equal(services.sessionCreateAllowed('w2'), false)
  assert.ok(requested.includes('workspace:w1:session/create'))
  assert.ok(requested.includes('workspace:w2:session/create'))

  denied.delete('w2')
  assert.equal(services.sessionCreateAllowed('w2'), true, 'permission changes are observed on the next check')
  const source = remoteAccess.source('workspace', 'w1', 'session/create')
  assert.equal(source.getSnapshot(), true, 'workspace create checks pass through the pin-menu wrapper')
})

test('stop requests expose visible progress, block duplicates, and then report success or full failure', async () => {
  const harness = createHarness()
  const { stopController, stores } = harness.injected
  harness.form.set('confirmStop', false)
  harness.state.statuses.set('s1', { running: true, completionUnread: false, pendingInteraction: undefined })
  let releaseCancel
  let cancelCalls = 0
  harness.remote.session.cancel = () => {
    cancelCalls++
    return new Promise(resolve => { releaseCancel = () => resolve({ ok: true, value: { accepted: true } }) })
  }
  stopController.request('s1', 'Alpha')
  assert.equal(stopController.isBusy('s1'), true)
  assert.equal(stores.toast.getSnapshot().message, '正在停止会话及其运行中的任务…')
  let actions = harness.contributions[0].resolve({ sessionId: 's1', displayTitle: 'Alpha' })
  assert.equal(actions.length, 1)
  assert.equal(actions[0].label, '正在停止…')
  assert.equal(actions[0].disabled, true)
  stopController.request('s1', 'Alpha')
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(cancelCalls, 1, 'a duplicate stop request while busy is ignored')
  assert.deepEqual(harness.calls.interrupt, [], 'children wait for the main cancel call')
  assert.equal(stores.toast.getSnapshot().message, '正在停止会话及其运行中的任务…')
  releaseCancel()
  await new Promise(resolve => setTimeout(resolve, 0))
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(stopController.isBusy('s1'), false)
  assert.deepEqual(harness.calls.interrupt, ['c1', 'c2'])
  assert.equal(stores.toast.getSnapshot().message, '已请求停止会话及其 2 个子智能体。')
  actions = harness.contributions[0].resolve({ sessionId: 's1', displayTitle: 'Alpha' })
  assert.equal(actions[0].label, '停止会话')
  assert.equal(actions[0].disabled, false)

  const failing = createHarness()
  failing.form.set('confirmStop', false)
  failing.state.statuses.set('s1', { running: true, completionUnread: false, pendingInteraction: undefined })
  failing.state.statuses.set('c1', { running: false, completionUnread: false, pendingInteraction: undefined })
  failing.state.statuses.set('c2', { running: false, completionUnread: false, pendingInteraction: undefined })
  failing.remote.session.cancel = async () => ({ ok: false, error: { message: 'boom' } })
  failing.injected.stopController.request('s1', 'Alpha')
  await new Promise(resolve => setTimeout(resolve, 0))
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(failing.injected.stopController.isBusy('s1'), false)
  assert.ok(failing.injected.stores.toast.getSnapshot().message.includes('停止失败'))
  assert.ok(failing.injected.stores.toast.getSnapshot().message.includes('boom'))
})

test('stop-children contribution is scoped to the selected parent, hides when inapplicable, and never cancels unrelated sessions', async () => {
  const harness = createHarness()
  const { stopController, stores } = harness.injected
  const contribution = harness.contributions.find(entry => entry.id === 'session-control.stop-children.v1')
  const target = { sessionId: 's1', displayTitle: 'Alpha' }
  let actions = contribution.resolve(target)
  assert.deepEqual(actions.map(action => action.id), ['stop-children'])
  assert.equal(actions[0].label, '停止所有子智能体')
  assert.equal(actions[0].available, undefined)
  assert.equal(actions[0].disabled, false)

  const unrelated = { sessionId: 's2', displayTitle: 'Beta' }
  assert.deepEqual(contribution.resolve(unrelated), [], 'a session without running children gets no stop-children action')
  harness.form.set('hideUnavailableStop', false)
  actions = contribution.resolve(unrelated)
  assert.equal(actions[0].disabled, true)
  assert.ok(actions[0].label.includes('没有运行中的子智能体'))
  harness.form.set('hideUnavailableStop', true)
  harness.form.set('confirmStop', false)

  // Even if s1 already stopped, only its own still-running children are interrupted.
  harness.state.statuses.set('s1', { running: false, completionUnread: false, pendingInteraction: undefined })
  actions = contribution.resolve(target)
  let release
  const originalInterrupt = harness.remote.subagents.interruptByUser
  harness.remote.subagents.interruptByUser = async id => {
    if (id === 'c1') await new Promise(resolve => { release = resolve })
    return originalInterrupt(id)
  }
  actions[0].run()
  assert.equal(stopController.isBusy('s1'), true)
  assert.equal(stores.toast.getSnapshot().message, '正在停止该会话的子智能体…')
  assert.deepEqual(harness.calls.cancel, [], 'stopping subagents never cancels the main session')
  assert.deepEqual(harness.calls.interrupt, [], 'the first interrupt is waiting on the test gate')
  release()
  await new Promise(resolve => setTimeout(resolve, 0))
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(harness.calls.interrupt, ['c1', 'c2'], 'only children from the selected parent catalog are interrupted')
  assert.deepEqual(harness.calls.cancel, [])
  assert.equal(stopController.isBusy('s1'), false)
  assert.equal(stores.toast.getSnapshot().message, '已请求停止该会话的 2 个子智能体。')
})

test('workspace context contribution pins, opens the icon picker, and folds groups without touching time-group state', () => {
  const workspaces = {
    items: [{ workspaceId: 'w1', title: 'One', path: '/one', sessionIds: [] }],
    archivedSessionIds: [], pinnedSessionIds: [],
  }
  const harness = createHarness({ workspaces })
  const contribution = harness.contributions.find(entry => entry.id === 'session-control.workspace-actions.v1')
  const target = { kind: 'workspace', value: { workspaceId: 'w1', path: '/one', displayTitle: 'One' } }
  const { stores } = harness.injected
  stores.view.set({ ...stores.view.getSnapshot(), collapsed: { 'time-group:today': true, 'workspace:w1': true } })
  let items = contribution.resolve(target)
  assert.deepEqual(items.map(item => item.id), [
    'session-control.toggle-workspace-pin',
    'session-control.change-workspace-icon',
    'session-control.change-workspace-color',
    'session-control.expand-all-workspaces',
    'session-control.collapse-all-workspaces',
  ])
  const byId = id => items.find(item => item.id === id)
  byId('session-control.toggle-workspace-pin').run()
  assert.deepEqual(stores.view.getSnapshot().pinnedWorkspaces, ['w1'])
  assert.deepEqual(stores.view.getSnapshot().pinnedMixedOrder, ['workspace:w1'])
  byId('session-control.change-workspace-icon').run()
  assert.equal(stores.dialog.getSnapshot().iconWorkspaceId, 'w1')
  byId('session-control.collapse-all-workspaces').run()
  assert.equal(stores.view.getSnapshot().collapsed['workspace:w1'], true)
  assert.equal(stores.view.getSnapshot().collapsed['pinned-workspace:w1'], true)
  assert.equal(stores.view.getSnapshot().collapsed['time-group:today'], true, 'workspace folding leaves independent time groups alone')
  byId('session-control.expand-all-workspaces').run()
  assert.equal(stores.view.getSnapshot().collapsed['workspace:w1'], undefined)
  assert.equal(stores.view.getSnapshot().collapsed['pinned-workspace:w1'], undefined)
  assert.equal(stores.view.getSnapshot().collapsed['time-group:today'], true)

  items = contribution.resolve({ kind: 'workspace', value: { workspaceId: 'missing', path: '/missing', displayTitle: 'Missing' } })
  assert.ok(items.length >= 2, 'workspace-targeted actions still resolve for a live workspace target')
  harness.form.set('workspaceIcons', false)
  harness.form.set('pinSessions', false)
  items = contribution.resolve(target)
  assert.deepEqual(items.map(item => item.id), ['session-control.change-workspace-color', 'session-control.expand-all-workspaces', 'session-control.collapse-all-workspaces'])
})

test('session and workspace color menu actions open the shared picker with the right target', () => {
  const workspaces = {
    items: [{ workspaceId: 's1', title: 'Alpha workspace', path: '/alpha', sessionIds: ['s1'] }],
    archivedSessionIds: [], pinnedSessionIds: [],
  }
  const harness = createHarness({ workspaces })
  const { stores } = harness.injected
  const sessionColor = harness.contributions.find(entry => entry.id === 'session-control.session-color.v1')
  const actions = sessionColor.resolve({ sessionId: 's1', displayTitle: 'Alpha' })
  assert.deepEqual(actions.map(action => action.id), ['session-color'])
  assert.equal(actions[0].label, '设置会话背景颜色…')
  actions[0].run()
  assert.deepEqual(stores.dialog.getSnapshot().colorTarget, { kind: 'session', id: 's1', title: 'Alpha' })

  const workspace = harness.contributions.find(entry => entry.id === 'session-control.workspace-actions.v1')
  const workspaceActions = workspace.resolve({ kind: 'workspace', value: { workspaceId: 's1', path: '/alpha', displayTitle: 'Alpha workspace' } })
  const colorAction = workspaceActions.find(action => action.id === 'session-control.change-workspace-color')
  assert.equal(colorAction.label, '设置工作区背景颜色…')
  colorAction.run()
  assert.deepEqual(stores.dialog.getSnapshot().colorTarget, { kind: 'workspace', id: 's1', title: 'Alpha workspace' })

  stores.dialog.set({ ...stores.dialog.getSnapshot(), colorTarget: null })
  harness.form.set('enabled', false)
  assert.equal(harness.contributions.some(entry => entry.id === 'session-control.session-color.v1'), false,
    'disabling the plugin also removes its color menu contribution')
  assert.equal(sessionColor.resolve({ sessionId: 's1', displayTitle: 'Alpha' }).length, 0)
})
