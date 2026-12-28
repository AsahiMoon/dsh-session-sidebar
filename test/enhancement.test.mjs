import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
let definition
vm.runInNewContext(fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8'), {
  window: { __ModuleLoader__: { load(value) { definition = value } } },
  console, setTimeout, clearTimeout,
}, { filename: 'client.js' })

const noop = () => null
const plugin = definition.factory(id => id === 'react' ? new Proxy({}, { get: () => noop })
  : id === 'react-dom' ? { createPortal: noop } : new Proxy({}, { get: () => noop }))
const core = plugin.__test
const config = core.normalizeConfig({})

test('view scope contexts isolate filters and folds while migrating legacy state losslessly', () => {
  const legacy = {
    viewMode: 'grouped', workspaceId: null, filter: 'pending', archivedFilter: 'show',
    collapsed: { 'workspace:w1': true, 'time-group:today': true }, workspacesCollapsed: true, pinnedAreaCollapsed: true,
  }
  const migrated = core.hydrateViewContexts(legacy, config, true)
  assert.equal(migrated.contexts.workspaces.filter, 'pending')
  assert.equal(migrated.contexts.recent.filter, 'pending', 'legacy shared filter is copied before scopes diverge')
  assert.equal(migrated.contexts.recent.collapsed['workspace:w1'], true)
  assert.equal(migrated.contexts.workspaces.pinnedAreaCollapsed, true)

  let view = core.activateViewScope(migrated, { viewMode: 'flat', workspaceId: null, allViewMode: 'flat' }, config)
  assert.equal(view.viewMode, 'flat')
  assert.equal(view.filter, 'pending')
  view = { ...view, filter: 'unread', collapsed: { 'time-group:today': true }, workspacesCollapsed: false }
  const back = core.activateViewScope(view, { viewMode: 'grouped', workspaceId: null, allViewMode: 'grouped' }, config)
  assert.equal(back.filter, 'pending')
  assert.equal(back.collapsed['workspace:w1'], true)
  assert.equal(back.collapsed['time-group:today'], true)
  assert.equal(back.pinnedAreaCollapsed, true)
  assert.equal(back.workspacesCollapsed, true)

  const recentAgain = core.activateViewScope(back, { viewMode: 'flat', workspaceId: null, allViewMode: 'flat' }, config)
  assert.equal(recentAgain.filter, 'unread')
  assert.deepEqual(recentAgain.collapsed, { 'time-group:today': true })
  assert.equal(recentAgain.pinnedAreaCollapsed, true, 'the global pinned area keeps its fold while views switch')
  const foldedPins = core.activateViewScope({ ...recentAgain, pinnedAreaCollapsed: false }, { viewMode: 'grouped', workspaceId: null, allViewMode: 'grouped' }, config)
  assert.equal(foldedPins.pinnedAreaCollapsed, false, 'a new user fold is preserved by the next view switch')

  // A fresh store is not mistaken for legacy shared state: first use of
  // Recent gets configured defaults rather than inheriting grouped state.
  const fresh = { viewMode: 'grouped', workspaceId: null, filter: 'pending', collapsed: { 'time-group:today': true } }
  const flat = core.activateViewScope(fresh, { viewMode: 'flat', workspaceId: null, allViewMode: 'flat' }, core.normalizeConfig({ defaultFilter: 'unread' }))
  assert.equal(flat.filter, 'unread')
  assert.deepEqual(flat.collapsed, {})
  assert.equal(core.viewScopeKey({ viewMode: 'grouped', workspaceId: 'w1' }), 'workspace:w1')
})

test('mixed global pins keep workspaces and sessions independently reorderable and never change pin scope by sorting', () => {
  assert.deepEqual(
    core.reconcileGlobalPinOrder(['session:c', 'workspace:w2', 'missing'], ['w2', 'w1'], ['a', 'c']),
    ['session:c', 'workspace:w2', 'workspace:w1', 'session:a'],
  )
  const view = {
    viewMode: 'grouped', workspaceId: null, pinnedWorkspaces: ['w2'], pinnedOrder: ['a', 'b', 'c'],
    pinScopes: { a: 'global', b: 'workspace', c: 'global' }, pinnedMixedOrder: ['session:a', 'workspace:w2', 'session:c'],
  }
  const moved = core.moveGlobalPinRecord(view, 'workspace:w2', 'session:c', true, config)
  assert.deepEqual(moved.pinnedMixedOrder, ['session:a', 'session:c', 'workspace:w2'])
  assert.deepEqual(moved.pinnedWorkspaces, ['w2'])
  assert.deepEqual(moved.pinScopes, view.pinScopes, 'sorting never rewrites session scope')
  assert.deepEqual(moved.pinnedOrder, ['a', 'c', 'b'])

  const promoted = core.moveGlobalPinRecord(view, 'session:b', 'session:a', false, config)
  assert.equal(promoted.pinScopes.b, 'both', 'adding a global pin position preserves the existing workspace pin')
  assert.equal(promoted.pinnedMixedOrder[0], 'session:b')
  assert.ok(promoted.pinnedWorkspaces.includes('w2'))

  const pinned = core.toggleWorkspacePinRecord(view, 'w1', config)
  assert.deepEqual(pinned.pinnedWorkspaces, ['w1', 'w2'])
  assert.equal(pinned.pinnedMixedOrder[0], 'workspace:w1')
  assert.deepEqual(pinned.pinScopes, view.pinScopes)
  const unpinned = core.toggleWorkspacePinRecord(pinned, 'w2', config)
  assert.deepEqual(unpinned.pinnedWorkspaces, ['w1'])
  assert.deepEqual(unpinned.pinnedMixedOrder, ['workspace:w1', 'session:a', 'session:c'])
  assert.deepEqual(unpinned.pinnedOrder, ['a', 'b', 'c'])
  assert.equal(core.effectivePinnedWorkspaces({ ...view, pinnedWorkspaces: ['w2'] }, { ...config, pinSessions: false }).length, 0)
})

test('assistant previews take only the latest valid assistant text and strip reasoning, tools, and formatting noise', () => {
  assert.equal(core.cleanAssistantPreview('## 标题\n\n**粗体** 与 `code`，[链接](https://example.invalid)\n```js\nsecret()\n```'), '标题 粗体 与 code，链接')
  assert.equal(core.cleanAssistantPreview('*** --- …'), '')
  const entries = [
    { type: 'event', event: { type: 'assistant/message', data: { message: { role: 'assistant', content: [{ type: 'text', text: 'Earlier valid answer' }] } } } },
    { type: 'event', event: { type: 'assistant/message', data: { message: { role: 'assistant', content: [{ type: 'reasoning', text: 'not an answer' }, { type: 'tool-call', text: 'not an answer' }] } } } },
    { type: 'event', event: { type: 'assistant/message', data: { interrupted: true, message: { role: 'assistant', content: [{ type: 'text', text: 'interrupted noise' }] } } } },
    { type: 'transient', event: { type: 'assistant/live-chunk', data: { chunk: 'partial stream' } } },
  ]
  assert.equal(core.previewFromEntries(entries), 'Earlier valid answer')
  assert.equal(core.previewFromEntries([{ type: 'event', event: { type: 'tool/result', data: { text: 'tool output' } } }]), '')
  assert.equal(core.previewFromEntries(null), '')
  assert.equal(core.assistantTextFromContent([{ type: 'text', text: 'hello' }, { type: 'reasoning', text: 'secret' }, { type: 'output_text', text: 'world' }]), 'hello world')
})

test('reply preview cache bounds entries and concurrency, deduplicates, invalidates stamps, and caches failures', async () => {
  const calls = []
  const resolvers = []
  const cache = core.createReplyPreviewCache({
    maxEntries: 3, maxConcurrent: 2, timeoutMs: 1000,
    loader: (id, stamp) => {
      calls.push(`${id}:${stamp}`)
      return new Promise(resolve => resolvers.push({ id, stamp, resolve }))
    },
  })
  const p1 = cache.request('a', 1)
  const p1again = cache.request('a', 1)
  const p2 = cache.request('b', 1)
  const p3 = cache.request('c', 1)
  assert.equal(p1, p1again, 'in-flight requests are deduplicated')
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(calls.join(','), 'a:1,b:1', 'only two loads start at once')
  assert.deepEqual(cache.stats(), { size: 0, active: 2, queued: 1 })
  resolvers.shift().resolve('**answer a**')
  await p1
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(calls.join(','), 'a:1,b:1,c:1')
  assert.equal(cache.peek('a', 1).text, 'answer a')
  resolvers.shift().resolve('answer b')
  resolvers.shift().resolve('answer c')
  await Promise.all([p2, p3])
  const d = core.createReplyPreviewCache({
    maxEntries: 2, loader: async id => `answer ${id}`,
  })
  await d.request('a', 1)
  await d.request('b', 1)
  await d.request('c', 1)
  assert.equal(d.size, 2)
  assert.equal(d.peek('a', 1), null, 'least recently added entries are evicted')
  assert.equal(d.peek('b', 1).text, 'answer b')
  assert.equal(d.peek('b', 2), null, 'updatedAt stamp changes invalidate by session ID')
  d.invalidate('b', 1)
  await d.request('b', 2)
  assert.equal(d.peek('b', 2).text, 'answer b')

  let failures = 0
  const failed = core.createReplyPreviewCache({
    loader: async () => { failures++; throw new Error('history unavailable') },
  })
  const first = await failed.request('x', 7)
  const second = await failed.request('x', 7)
  assert.equal(first.status, 'error')
  assert.equal(second.status, 'error')
  assert.equal(failures, 1, 'failed stamps are remembered instead of retried on every render')
  const timed = core.createReplyPreviewCache({ timeoutMs: 15, loader: () => new Promise(() => {}) })
  assert.equal((await timed.request('slow', 1)).status, 'error')
})

test('workspace Emoji records are keyed by ID, validated, searchable, and maintain bounded recent glyphs', () => {
  let state = core.normalizeWorkspaceIconState({ byWorkspace: { w1: '🧪', w2: '<script>', '': '🚀' }, recent: ['🚀', '🚀', 'bad', '📚'] })
  assert.deepEqual(state, { byWorkspace: { w1: '🧪' }, recent: ['🚀', '📚'] })
  assert.equal(core.workspaceEmojiFor(state, 'w1'), '🧪')
  assert.equal(core.workspaceEmojiFor(state, 'w2'), '')
  state = core.setWorkspaceEmojiRecord(state, 'w2', '🚀')
  assert.deepEqual(state.byWorkspace, { w1: '🧪', w2: '🚀' })
  state = core.setWorkspaceEmojiRecord(state, 'w1', null)
  assert.deepEqual(state.byWorkspace, { w2: '🚀' })
  assert.equal(state.recent[0], '🚀')
  assert.deepEqual(core.searchWorkspaceEmojis('测试').map(item => item[0]), ['🧪'])
  assert.ok(core.searchWorkspaceEmojis('').length >= 40)
  assert.deepEqual(core.searchWorkspaceEmojis('definitely-not-an-emoji'), [])
  for (let index = 0; index < 20; index++) {
    state = core.setWorkspaceEmojiRecord(state, `ws-${index}`, core.WORKSPACE_EMOJIS[index][0])
  }
  assert.ok(state.recent.length <= 12)
  assert.equal(new Set(state.recent).size, state.recent.length)
})

test('subagent-only stop targets only the selected parent catalog and never cancels the main session', async () => {
  const interrupted = []
  const cancelled = []
  const remote = {
    session: { cancel: async request => { cancelled.push(request.sessionId); return { ok: true, value: { accepted: true } } } },
    subagents: { interruptByUser: async id => { interrupted.push(id); return { ok: true, value: { accepted: true } } } },
  }
  const result = await core.executeStopChildren('parent-a', ['child-1', 'child-2', 'child-1'], remote)
  assert.deepEqual(interrupted, ['child-1', 'child-2'], 'only the supplied parent catalog is interrupted, once per child')
  assert.deepEqual(cancelled, [])
  assert.equal(result.main.attempted, false)
  assert.equal(result.subagents.succeeded, 2)
  const t = key => core.translate(key, null)
  assert.equal(core.stopChildrenAvailable({ childIds: ['x'] }, config), true)
  assert.equal(core.stopChildrenAvailable({ childIds: [] }, config), false)
  assert.equal(core.stopChildrenAvailable({ childIds: ['x'] }, { ...config, stopSession: false }), false)
  assert.equal(core.buildStopChildrenMenuAction({ childIds: [] }, config, t), null)
  const disabled = core.buildStopChildrenMenuAction({ childIds: [] }, { ...config, hideUnavailableStop: false }, t)
  assert.equal(disabled.available, false)
  assert.ok(disabled.label.includes('没有运行中的子智能体'))
  assert.equal(core.buildStopChildrenMenuAction({ childIds: ['x'] }, config, t).label, '停止所有子智能体')
})

test('native pin/archive style result objects are checked so rejected writes never look successful', () => {
  assert.throws(() => core.ensureRemoteAccepted({ ok: false, error: { message: 'permission denied' } }), /permission denied/)
  assert.throws(() => core.ensureRemoteAccepted({ ok: false }), /operation rejected/)
  const accepted = { ok: true, value: { accepted: true } }
  assert.equal(core.ensureRemoteAccepted(accepted), accepted)
  assert.equal(core.ensureRemoteAccepted(undefined), undefined)
})

test('dual pin state transitions keep global and workspace scopes independent', () => {
  const config = core.normalizeConfig({ pinMode: 'global', pinKeepGlobalDuplicates: false })
  const base = { viewMode: 'grouped', workspaceId: null, pinnedOrder: [], pinScopes: {}, pinnedWorkspaces: [], pinnedMixedOrder: [] }
  assert.deepEqual(core.pinStateForScope('both', 'global'), { global: true, workspace: true })
  assert.deepEqual(core.pinStateForScope('workspace', 'global'), { global: false, workspace: true })
  assert.equal(core.pinScopeValue({ global: true, workspace: true }), 'both')
  assert.equal(core.pinScopeValue({ global: false, workspace: false }), null)

  const first = core.planPinScopeToggle(base, 'a', 'workspace', config, false)
  assert.equal(first.active, true)
  assert.equal(first.nativeAction, 'pin')
  assert.equal(first.nextView.pinScopes.a, 'workspace')
  assert.deepEqual(first.nextView.pinnedOrder, ['a'])
  assert.deepEqual(first.nextView.pinnedMixedOrder, [])

  const addGlobal = core.planPinScopeToggle(first.nextView, 'a', 'global', config, true)
  assert.equal(addGlobal.nativeAction, null, 'adding the second scope does not call native pin again')
  assert.equal(addGlobal.nextView.pinScopes.a, 'both')
  assert.deepEqual(addGlobal.nextView.pinnedMixedOrder, ['session:a'])

  const removeGlobal = core.planPinScopeToggle(addGlobal.nextView, 'a', 'global', config, true)
  assert.equal(removeGlobal.active, false)
  assert.equal(removeGlobal.nativeAction, null, 'removing one scope keeps the native record for the other')
  assert.equal(removeGlobal.nextView.pinScopes.a, 'workspace')
  assert.deepEqual(removeGlobal.nextView.pinnedOrder, ['a'])
  assert.deepEqual(removeGlobal.nextView.pinnedMixedOrder, [])

  const bothAgain = core.planPinScopeToggle(removeGlobal.nextView, 'a', 'global', config, true)
  const removeWorkspace = core.planPinScopeToggle(bothAgain.nextView, 'a', 'workspace', config, true)
  assert.equal(removeWorkspace.nativeAction, null)
  assert.equal(removeWorkspace.nextView.pinScopes.a, 'global')
  assert.deepEqual(removeWorkspace.nextView.pinnedOrder, ['a'])
  assert.deepEqual(removeWorkspace.nextView.pinnedMixedOrder, ['session:a'])

  const last = core.planPinScopeToggle(removeWorkspace.nextView, 'a', 'global', config, true)
  assert.equal(last.nativeAction, 'unpin')
  assert.equal(last.nextView.pinScopes.a, undefined)
  assert.deepEqual(last.nextView.pinnedOrder, [])
  assert.deepEqual(last.nextView.pinnedMixedOrder, [])
})

test('legacy globally pinned workspaces migrate into folder priority and ordinary workspace folds without touching session pins', () => {
  const config = core.normalizeConfig({ pinWorkspaces: true, pinSessions: true })
  const legacy = {
    pinnedWorkspaces: ['w1', 'w2'],
    pinnedMixedOrder: ['workspace:w2', 'session:g', 'workspace:w1', 'session:a'],
    pinnedOrder: ['g', 'a'], pinScopes: { g: 'global', a: 'both' },
    collapsed: { 'workspace:w1': true, 'pinned-workspace:w2': true, 'time-group:today': true },
  }
  const migrated = core.migratePinnedWorkspaceState(legacy)
  assert.deepEqual(migrated.pinnedWorkspaces, ['w2', 'w1'], 'mixed workspace tokens preserve their old relative priority')
  assert.deepEqual(migrated.pinnedOrder, legacy.pinnedOrder)
  assert.deepEqual(migrated.pinScopes, legacy.pinScopes)
  assert.deepEqual(migrated.pinnedMixedOrder, legacy.pinnedMixedOrder, 'legacy records remain archived without driving display')
  assert.equal(migrated.collapsed['workspace:w2'], true, 'the legacy pinned-worktree fold migrates to the ordinary workspace key')
  assert.equal(migrated.collapsed['workspace:w1'], true, 'an existing ordinary workspace fold is retained')
  assert.equal(migrated.collapsed['pinned-workspace:w2'], true, 'the legacy key is not destroyed')
  assert.equal(migrated.collapsed['time-group:today'], true)
  assert.equal(legacy.collapsed['workspace:w2'], undefined, 'migration does not mutate the persisted source object')
  assert.equal(core.migratePinnedWorkspaceState(migrated), migrated, 'migration is idempotent')
  assert.equal(core.migratePinnedWorkspaceState({ ...migrated, pinnedWorkspaces: [], pinnedMixedOrder: ['session:g'], collapsed: {} }).pinnedWorkspaces.length, 0)
  assert.equal(config.pinWorkspaces, true)
})

test('pinned workspace reordering changes only folder priority and keeps global pin membership and order', () => {
  const config = core.normalizeConfig({ pinWorkspaces: true, pinSessions: true })
  const view = {
    pinnedWorkspaces: ['w1', 'w2', 'w3'],
    pinnedMixedOrder: ['workspace:w1', 'session:g', 'workspace:w2', 'workspace:w3'],
    pinnedOrder: ['g', 'a'], pinScopes: { g: 'global', a: 'workspace' },
  }
  const moved = core.movePinnedWorkspaceRecord(view, 'w1', 'w3', true, config)
  assert.deepEqual(moved.pinnedWorkspaces, ['w2', 'w3', 'w1'])
  assert.deepEqual(moved.pinnedMixedOrder.filter(token => token.startsWith('workspace:')).map(token => token.slice('workspace:'.length)), ['w2', 'w3', 'w1'])
  assert.deepEqual(moved.pinnedOrder, view.pinnedOrder)
  assert.deepEqual(moved.pinScopes, view.pinScopes)
  const before = core.movePinnedWorkspaceRecord(view, 'w2', 'w1', false, config)
  assert.deepEqual(before.pinnedWorkspaces, ['w2', 'w1', 'w3'])
  assert.equal(core.movePinnedWorkspaceRecord(view, 'missing', 'w1', true, config), view)
  assert.equal(core.movePinnedWorkspaceRecord(view, 'w1', 'w1', true, config), view)
  assert.equal(core.movePinnedWorkspaceRecord(view, 'w1', 'w2', true, { ...config, pinWorkspaces: false }), view)
})

test('dual-pinned sessions render in both global and workspace pins while global-only pins follow duplicate settings', () => {
  const config = core.normalizeConfig({ pinMode: 'global', pinKeepGlobalDuplicates: false })
  const makeRow = (id, pinned) => ({
    id, workspaceId: 'w1', workspaceName: 'One', pinnedSession: pinned, updatedAt: 2, createdAt: 2, visitedAt: 2,
    state: { primary: 'idle', running: false, childRunning: false, childIds: [], pending: undefined, unread: false, live: false, labelKey: null, tone: 'idle' },
  })
  const allRows = [makeRow('dual', true), makeRow('plain', false)]
  const derived = { rows: allRows, rest: allRows, counts: { all: 2, running: 0, pending: 0, unread: 0 }, pinnedRows: [allRows[0]] }
  const base = {
    viewMode: 'grouped', workspaceId: null, pinnedOrder: ['dual'], pinScopes: { dual: 'both' },
    pinnedWorkspaces: [], pinnedMixedOrder: ['session:dual'], collapsed: {},
  }
  for (const keep of [false, true]) {
    const pins = core.buildPinView(allRows, derived, base, { ...config, pinKeepGlobalDuplicates: keep })
    assert.deepEqual(pins.globalPinnedRows.map(row => row.id), ['dual'])
    assert.deepEqual(pins.workspacePinnedRows.map(row => row.id), ['dual'])
    assert.deepEqual(pins.groupedListRows.map(row => row.id), ['dual', 'plain'],
      'a dual pin stays at the workspace pinned position even when ordinary global duplicates are hidden')
    assert.deepEqual(pins.flatRows.map(row => row.id), ['dual', 'plain'])
  }

  const globalOnly = { ...base, pinScopes: { dual: 'global' } }
  const hidden = core.buildPinView(allRows, derived, globalOnly, config)
  assert.deepEqual(hidden.globalPinnedRows.map(row => row.id), ['dual'])
  assert.deepEqual(hidden.workspacePinnedRows, [])
  assert.deepEqual(hidden.flatRows.map(row => row.id), ['plain'])
  assert.deepEqual(hidden.groupedListRows.map(row => row.id), ['plain'])
  const kept = core.buildPinView(allRows, derived, globalOnly, { ...config, pinKeepGlobalDuplicates: true })
  assert.deepEqual(kept.flatRows.map(row => row.id), ['dual', 'plain'])
  assert.deepEqual(kept.groupedListRows.map(row => row.id), ['dual', 'plain'])

  const pinnedWorktree = core.buildPinView(allRows, derived, { ...base, pinnedWorkspaces: ['w1'] }, config)
  assert.deepEqual(pinnedWorktree.globalPinnedRows.map(row => row.id), ['dual'], 'global pins remain available while their workspace is pinned')
  assert.deepEqual(pinnedWorktree.workspacePinnedRows.map(row => row.id), ['dual'], 'workspace pins stay available to their own folder even when the workspace itself is pinned')
  assert.deepEqual(pinnedWorktree.flatRows.map(row => row.id), ['dual', 'plain'], 'Recent keeps regular rows in the common flat catalog')
  assert.deepEqual(pinnedWorktree.groupedListRows.map(row => row.id), ['dual', 'plain'], 'the folder owns one unified ordered row list with no separate pinned worktree')

  const soloRows = [makeRow('solo', true), makeRow('ordinary', false)]
  const soloDerived = { rows: soloRows, rest: soloRows, counts: { all: 2, running: 0, pending: 0, unread: 0 }, pinnedRows: [soloRows[0]] }
  const soloView = {
    ...base, pinnedWorkspaces: ['w1'], pinScopes: { solo: 'global' }, pinnedOrder: ['solo'],
    pinnedMixedOrder: ['session:solo'],
  }
  assert.deepEqual(core.buildPinView(soloRows, soloDerived, soloView, config).flatRows.map(row => row.id), ['ordinary'],
    'only the global-only pin is deduplicated by default; ordinary folder members remain in the ordinary list')
  assert.deepEqual(core.buildPinView(soloRows, soloDerived, soloView, { ...config, pinKeepGlobalDuplicates: true }).flatRows.map(row => row.id),
    ['solo', 'ordinary'], 'an explicit keep-duplicates preference allows the global-only session in the flat ordinary list')
})
