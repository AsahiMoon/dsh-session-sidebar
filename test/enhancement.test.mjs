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

test('unified stop targets nested catalogs and never sends session.cancel for a subagent target', async () => {
  const interrupted = []
  const cancelled = []
  const remote = {
    session: { cancel: async request => { cancelled.push(request.sessionId); return { ok: true, value: { accepted: true } } } },
    subagents: { interruptByUser: async id => { interrupted.push(id); return { ok: true, value: { accepted: true } } } },
  }
  const list = {
    byId: {
      'parent-a': { id: 'parent-a', origin: 'main', running: false },
      'child-1': { id: 'child-1', origin: 'subagent', parentSessionId: 'parent-a', running: true },
      'grandchild-1': { id: 'grandchild-1', origin: 'subagent', parentSessionId: 'child-1', running: true },
    },
    projectionsBySession: {
      'parent-a': { values: { subagentCatalog: [{ id: 'child-1', mode: 'continuable' }, { id: 'child-2', mode: 'one-shot' }] } },
      'child-1': { values: { subagentCatalog: [{ id: 'grandchild-1', mode: 'one-shot' }] } },
    },
  }
  const statuses = new Map([
    ['child-1', { running: true }],
    ['grandchild-1', { running: true }],
    ['child-2', { running: true }],
    ['unused', { running: false }],
  ])
  const mainTargets = core.collectStopTargets(list, statuses, 'parent-a')
  assert.equal(mainTargets.mainRunning, false)
  assert.deepEqual(mainTargets.descendantIds, ['child-1', 'child-2', 'grandchild-1'])
  const result = await core.executeStop('parent-a', mainTargets, remote)
  assert.deepEqual(interrupted, ['child-1', 'child-2', 'grandchild-1'], 'every running descendant is interrupted once')
  assert.deepEqual(cancelled, [])
  assert.equal(result.main.attempted, false)
  assert.equal(result.subagents.succeeded, 3)
  const childTargets = core.collectStopTargets(list, statuses, 'child-1')
  assert.equal(childTargets.targetIsSubagent, true)
  assert.equal(childTargets.mainRunning, false)
  assert.deepEqual(childTargets.subagentIds, ['child-1', 'grandchild-1'])
  interrupted.length = 0
  const childResult = await core.executeStop('child-1', childTargets, remote)
  assert.deepEqual(cancelled, [], 'a subagent target is never passed to session.cancel')
  assert.deepEqual(interrupted, ['child-1', 'grandchild-1'])
  assert.equal(childResult.main.attempted, false)
  assert.equal(childResult.subagents.succeeded, 2)
  const t = key => core.translate(key, null)
  assert.equal(core.stopSessionAvailable(childTargets, config), true)
  assert.equal(core.stopSessionAvailable({ mainRunning: true, subagentIds: ['x'] }, { ...config, stopSession: false }), false)
  assert.equal(core.buildStopMenuAction({ mainRunning: false, subagentIds: [] }, config, t), null)
  const disabled = core.buildStopMenuAction({ mainRunning: false, subagentIds: [] }, { ...config, hideUnavailableStop: false }, t)
  assert.equal(disabled.available, false)
  assert.ok(disabled.label.includes('没有运行中的任务'))
  assert.equal(core.buildStopMenuAction(childTargets, config, t).label, '停止运行')
})

test('native pin/archive style result objects are checked so rejected writes never look successful', () => {
  assert.throws(() => core.ensureRemoteAccepted({ ok: false, error: { message: 'permission denied' } }), /permission denied/)
  assert.throws(() => core.ensureRemoteAccepted({ ok: false }), /operation rejected/)
  const accepted = { ok: true, value: { accepted: true } }
  assert.equal(core.ensureRemoteAccepted(accepted), accepted)
  assert.equal(core.ensureRemoteAccepted(undefined), undefined)
})

test('color state accepts only palette tags, keeps scoped mappings independent, and resolves nearest background precedence', () => {
  assert.deepEqual([...core.COLOR_KEYS], ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'])
  assert.deepEqual([...core.COLOR_FILTERS], ['all', ...core.COLOR_KEYS])
  const dirty = {
    sessions: { a: 'red', bad: 'chartreuse', __proto__: 'blue', constructor: 'green' },
    workspaces: { w1: 'blue', w2: 42 },
    folders: { f1: 'yellow', '': 'red' },
    recent: ['red', 'red', 'nope', 'blue', 'orange', 'green', 'teal', 'purple', 'pink', 'gray'],
  }
  const normalized = core.normalizeColorState(dirty)
  assert.deepEqual(normalized.sessions, { a: 'red' })
  assert.deepEqual(normalized.workspaces, { w1: 'blue' })
  assert.deepEqual(normalized.folders, { f1: 'yellow' })
  assert.deepEqual(normalized.recent, ['red', 'blue', 'orange', 'green', 'teal', 'purple'])
  assert.deepEqual(core.normalizeColorState('broken'), { sessions: {}, workspaces: {}, folders: {}, recent: [] })
  let state = core.setColorRecord(normalized, 'session', 'a', 'blue')
  assert.equal(state.sessions.a, 'blue')
  assert.equal(state.workspaces.w1, 'blue', 'changing a session never rewrites folder or workspace mappings')
  assert.deepEqual(state.recent, ['blue', 'red', 'orange', 'green', 'teal', 'purple'])
  state = core.setColorRecord(state, 'workspace', 'w1', 'green')
  state = core.setColorRecord(state, 'folder', 'f1', 'pink')
  assert.equal(state.workspaces.w1, 'green')
  assert.equal(state.folders.f1, 'pink')
  assert.deepEqual(core.colorUsageCounts(state), { red: 0, orange: 0, yellow: 0, green: 1, teal: 0, blue: 1, purple: 0, pink: 1, gray: 0 })
  const cleared = core.setColorRecord(state, 'session', 'a', null)
  assert.equal(cleared.sessions.a, undefined)
  assert.equal(cleared.workspaces.w1, 'green')
  assert.equal(cleared.folders.f1, 'pink')
  assert.ok(cleared.recent.includes('blue'), 'clearing a surface keeps the recently used palette quick choices')
  assert.deepEqual(core.setColorRecord(state, 'session', 'a', 'chartreuse'), state)
  assert.deepEqual(core.setColorRecord(state, 'unknown', 'a', 'red'), state)
  assert.equal(core.normalizeColorFilter('violet'), 'all')

  const row = { id: 'a', workspaceId: 'w1', folderId: 'f1' }
  assert.equal(core.colorKeyForRow(row, state), 'blue', 'explicit session color wins')
  assert.equal(core.colorKeyForRow({ ...row, id: 'other' }, state), 'pink', 'custom folder color overrides workspace color')
  assert.equal(core.colorKeyForRow({ id: 'other', workspaceId: 'w1' }, state), 'green')
  assert.equal(core.colorKeyForRow({ id: 'plain', workspaceId: 'w9' }, state), null)
  assert.equal(core.colorKeyForGroup({ type: 'workspace', workspaceId: 'w1' }, state), 'green')
  assert.equal(core.colorKeyForGroup({ type: 'folder', folderId: 'f1' }, state), 'pink')
})

test('color filter keeps matching groups, matching descendants, and matching empty folders without inventing flat rows', () => {
  const colors = core.normalizeColorState({
    sessions: { redRow: 'red', blueRow: 'blue' },
    workspaces: { redWorkspace: 'red' },
    folders: { yellowFolder: 'yellow' },
  })
  const groups = [
    { key: 'workspace:redWorkspace', type: 'workspace', workspaceId: 'redWorkspace', rows: [], children: [] },
    { key: 'workspace:plain', type: 'workspace', workspaceId: 'plain', rows: [{ id: 'blueRow' }], children: [] },
    { key: 'folder:yellowFolder', type: 'folder', folderId: 'yellowFolder', rows: [], children: [] },
    { key: 'workspace:parent', type: 'workspace', workspaceId: 'parent', rows: [], children: [
      { key: 'folder:yellowFolder', type: 'folder', folderId: 'yellowFolder', rows: [], children: [] },
    ] },
  ]
  assert.equal(core.filterGroupsByColor(groups, colors, 'all'), groups)
  assert.deepEqual(core.filterGroupsByColor(groups, colors, 'red').map(group => group.key), ['workspace:redWorkspace'])
  assert.deepEqual(core.filterGroupsByColor(groups, colors, 'blue').map(group => group.key), ['workspace:plain'])
  const yellow = core.filterGroupsByColor(groups, colors, 'yellow')
  assert.deepEqual(yellow.map(group => group.key), ['folder:yellowFolder', 'workspace:parent'])
  assert.deepEqual(yellow[1].children.map(group => group.key), ['folder:yellowFolder'])
  assert.deepEqual(core.filterGroupsByColor(groups, colors, 'gray'), [])
})

test('provider mapping prioritizes the route, adds distinct vendor and transit marks, and embeds every brand asset', () => {
  assert.equal(core.PROVIDER_BRAND_KEYS.length, 24)
  assert.deepEqual([...core.PROVIDER_BRAND_KEYS].sort(), Object.keys(core.PROVIDER_ICON_SVG).sort())
  for (const brand of core.PROVIDER_BRAND_KEYS) {
    assert.ok(core.PROVIDER_ICON_SVG[brand].startsWith('<svg'), `${brand} has an embedded SVG`)
    assert.ok(core.PROVIDER_ICON_SVG[brand].endsWith('</svg>'), `${brand} SVG is complete`)
  }
  assert.equal(core.normalizeProviderIdentity('  @scope/dsh-DeepSeek-Official '), 'deepseek-official')
  assert.equal(core.providerBrandOf('deepseek-official'), 'deepseek')
  assert.equal(core.providerBrandOf('claude'), 'anthropic')
  assert.equal(core.providerBrandOf('codex'), 'openai')
  assert.equal(core.providerBrandOf('opencode-go'), 'opencode')
  assert.equal(core.providerBrandOf('traex'), 'trae')
  assert.equal(core.providerBrandOf('dsh-magpie-connect'), 'magpie')
  assert.equal(core.providerBrandOf('workbuddy'), 'workbuddy')
  assert.equal(core.providerBrandOf('workbuddy-intl'), 'workbuddy')
  assert.equal(core.providerBrandOf('dsh-connect-workbuddy'), 'workbuddy')
  assert.equal(core.providerBrandOf('dsh-opencode-go'), 'opencode')
  assert.equal(core.providerBrandOf('zai-coding-cn'), 'glm')
  assert.equal(core.providerBrandOf('zhipu'), 'glm')
  assert.equal(core.providerBrandOf('openai-codex'), 'openai')
  assert.equal(core.providerBrandOf('acme-router'), undefined, 'unknown routes are never guessed from display text')
  assert.equal(core.modelBrandOf('deepseek-v4-pro'), 'deepseek')
  assert.equal(core.modelBrandOf('gpt-6.5'), 'openai')
  assert.equal(core.modelBrandOf('claude-opus-5'), 'anthropic')
  assert.equal(core.modelBrandOf('Gemini-3.1-Pro'), 'gemini')
  assert.equal(core.modelBrandOf('Qwen3.8-Max'), 'qwen')
  assert.equal(core.modelBrandOf('Kimi-K2.7'), 'kimi')
  assert.equal(core.modelBrandOf('glm-5.3'), 'glm')
  assert.equal(core.modelBrandOf('grok-5'), 'grok')
  assert.equal(core.modelBrandOf('omen-alpha'), undefined)

  assert.deepEqual(core.providerBadgeBrands('deepseek-official', 'deepseek-v4-pro'), { primary: 'deepseek', secondary: undefined, transit: undefined })
  assert.deepEqual(core.providerBadgeBrands('claude', 'claude-opus-5'), { primary: 'anthropic', secondary: undefined, transit: undefined }, 'same-brand route and model render one mark')
  assert.deepEqual(core.providerBadgeBrands('opencode-go', 'deepseek-v4-flash'), { primary: 'opencode', secondary: 'deepseek', transit: undefined })
  assert.deepEqual(core.providerBadgeBrands('opencode-go', 'private-model'), { primary: 'opencode', secondary: undefined, transit: undefined })
  assert.deepEqual(core.providerBadgeBrands('dsh-magpie-connect', 'opencode-go/deepseek-v4.1-flash'), { primary: 'magpie', secondary: 'deepseek', transit: 'opencode' })
  assert.deepEqual(core.providerBadgeBrands('dsh-magpie-connect', 'claude/claude-haiku-5-5'), { primary: 'magpie', secondary: 'anthropic', transit: undefined }, 'a direct vendor behind the gateway collapses its duplicate transit mark')
  assert.deepEqual(core.providerBadgeBrands('acme-router', 'deepseek-v4-pro'), { primary: 'deepseek', secondary: undefined, transit: undefined }, 'an unknown route falls back to the model vendor')
  assert.deepEqual(core.providerBadgeBrands('workbuddy', 'deepseek-v4.1-flash'), { primary: 'workbuddy', secondary: 'deepseek', transit: undefined }, 'the real WorkBuddy route keeps WorkBuddy as primary and DeepSeek as the model vendor')
  assert.deepEqual(core.providerBadgeBrands('workbuddy', 'hy4std'), { primary: 'workbuddy', secondary: 'hunyuan', transit: undefined })
  assert.deepEqual(core.providerBadgeBrands('workbuddy', 'hy4flash-free'), { primary: 'workbuddy', secondary: 'hunyuan', transit: undefined })
  assert.deepEqual(core.providerBadgeBrands('workbuddy', 'minimax-m4'), { primary: 'workbuddy', secondary: 'minimax', transit: undefined })
  assert.deepEqual(core.providerBadgeBrands('workbuddy', 'glm-5.3'), { primary: 'workbuddy', secondary: 'glm', transit: undefined })
  assert.deepEqual(core.providerBadgeBrands('dsh-opencode-go', 'deepseek-v4.1-flash'), { primary: 'opencode', secondary: 'deepseek', transit: undefined })

  const single = core.providerBadgeHtml('deepseek-official', 'deepseek-v4-pro')
  assert.ok(single.startsWith('<svg') && single.includes('width="14"') && single.includes('height="14"'))
  const composite = core.providerBadgeHtml('opencode-go', 'deepseek-v4-flash')
  assert.ok(composite.includes('data-composite') && composite.includes('data-sub-brand="deepseek"'))
  assert.ok(!composite.includes('data-transit-brand'))
  const workbuddy = core.providerBadgeHtml('workbuddy', 'deepseek-v4.1-flash')
  assert.ok(workbuddy.includes('data-composite') && workbuddy.includes('<title>WorkBuddy</title>') && workbuddy.includes('data:image/png;base64,'))
  assert.ok(workbuddy.includes('data-sub-brand="deepseek"') && !workbuddy.includes('data-transit-brand'), 'WorkBuddy gateway keeps its own primary mark and adds the upstream model vendor only')
  assert.ok(workbuddy.includes('width="14"') && workbuddy.includes('height="14"') && workbuddy.includes('<image '), 'the embedded WorkBuddy wrapper receives the same per-instance sizing as SVG marks')
  const triple = core.providerBadgeHtml('dsh-magpie-connect', 'opencode-go/deepseek-v4.1-flash')
  assert.ok(triple.includes('data-sub-brand="deepseek"') && triple.includes('data-transit-brand="opencode"'))
  assert.equal((triple.match(/data-sub-brand=/g) || []).length, 1)
  assert.equal((triple.match(/data-transit-brand=/g) || []).length, 1)
  const unknown = core.providerBadgeHtml('acme-router', '<private>')
  assert.ok(unknown.includes('background:#8a9199') && unknown.includes('&lt;') && !unknown.includes('<private>'), 'unknown identities use an escaped neutral initial, not an invented logo')
  assert.equal(core.providerBadgeTitle('opencode-go', 'deepseek-v4-flash'), 'opencode-go · deepseek-v4-flash')
})

test('provider selections prefer live observation, then durable model selection, then last-request fallback per session', () => {
  const list = {
    ids: ['a', 'b', 'c', 'd', 'e'],
    byId: {
      a: { id: 'a', projectionValues: { modelSelection: { next: { provider: 'anthropic', model: 'claude-opus-5' } }, provider: { provider: 'old', model: 'old-model' } } },
      b: { id: 'b', projectionValues: { provider: { provider: 'dsh-magpie-connect', model: 'opencode-go/deepseek-v4.1-flash' } } },
      c: { id: 'c', modelSelection: { next: { provider: 'codex', model: 'gpt-6.5' } } },
      d: { id: 'd', projectionValues: { modelSelection: { next: null }, provider: null } },
      e: { id: 'e' },
    },
    projectionsBySession: {
      e: { values: { modelSelection: { next: { provider: 'opencode-go', model: 'kimi-k2.7' } } } },
    },
  }
  assert.deepEqual(core.providerSelectionFromSnapshot({ current: { provider: 'openai', model: 'gpt-6.5' } }), { provider: 'openai', model: 'gpt-6.5' })
  assert.deepEqual(core.providerSelectionFromSnapshot({ provider: 'xai', model: 'grok-5' }), { provider: 'xai', model: 'grok-5' })
  assert.equal(core.providerSelectionFromSnapshot({ current: { provider: '', model: 'orphan' } }), null)
  assert.equal(core.providerSelectionFromSnapshot({ current: null }), null)
  assert.deepEqual(core.durableProviderSelection(list.byId.a, undefined), { provider: 'anthropic', model: 'claude-opus-5' }, 'selected next intent wins over the last request')
  assert.deepEqual(core.durableProviderSelection(list.byId.b, undefined), { provider: 'dsh-magpie-connect', model: 'opencode-go/deepseek-v4.1-flash' })
  assert.deepEqual(core.durableProviderSelection(list.byId.e, list.projectionsBySession.e.values), { provider: 'opencode-go', model: 'kimi-k2.7' })
  assert.equal(core.durableProviderSelection(list.byId.d, undefined), null)
  assert.equal(core.durableProviderSelection(list.byId.e, undefined), null)
  const observed = { sessionId: 'a', provider: 'opencode-go', model: 'deepseek-v4-flash' }
  const map = core.providerSelectionsForList(list, observed)
  assert.deepEqual([...map.keys()], ['a', 'b', 'c', 'e'])
  assert.deepEqual(map.get('a'), { provider: 'opencode-go', model: 'deepseek-v4-flash' }, 'verifiable live composer selection overrides durable data')
  assert.deepEqual(map.get('b'), { provider: 'dsh-magpie-connect', model: 'opencode-go/deepseek-v4.1-flash' })
  assert.equal(map.has('d'), false, 'sessions without evidence receive no badge')
  const other = core.providerSelectionsForList(list, { sessionId: 'b', provider: 'gemini', model: 'gemini-3.1-pro' })
  assert.deepEqual(other.get('a'), { provider: 'anthropic', model: 'claude-opus-5' }, 'an observation never leaks onto another session')
  assert.deepEqual(other.get('b'), { provider: 'gemini', model: 'gemini-3.1-pro' })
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
