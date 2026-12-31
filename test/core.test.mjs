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
const plugin = definition.factory((id) => {
  if (id === 'react') return react
  if (id === 'react-dom') return { createPortal: noop }
  return primitives
})
const core = plugin.__test

const t = (key, vars) => core.translate(key, vars)
const config = core.normalizeConfig({})
const baseView = {
  viewMode: 'grouped',
  sortBy: 'updated',
  filter: 'all',
  workspaceId: null,
  collapsed: {},
  pinnedWorkspaces: [],
  pinnedAreaCollapsed: false,
}

function sample() {
  const list = {
    phase: 'ready',
    ids: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    byId: {
      a: { id: 'a', displayTitle: 'Alpha', updatedAt: 500, running: true, blank: false, retainedBy: {} },
      b: { id: 'b', displayTitle: 'Beta', updatedAt: 400, running: false, blank: false, retainedBy: {} },
      c: { id: 'c', displayTitle: 'Gamma', updatedAt: 300, running: false, blank: false, retainedBy: {} },
      d: { id: 'd', displayTitle: 'Delta', updatedAt: 200, running: false, blank: false, retainedBy: {} },
      e: { id: 'e', displayTitle: 'Empty', updatedAt: 100, running: false, blank: true, retainedBy: {} },
      f: { id: 'f', displayTitle: 'Child', updatedAt: 90, running: true, blank: false, origin: 'subagent', retainedBy: {} },
      g: { id: 'g', displayTitle: 'Archived', updatedAt: 80, running: false, blank: false, retainedBy: {} },
    },
    projectionsBySession: {
      c: { values: { subagentCatalog: [{ id: 'f' }] } },
    },
  }
  const statuses = new Map([
    ['a', { running: true, completionUnread: false, pendingInteraction: undefined }],
    ['b', { running: false, completionUnread: true, pendingInteraction: undefined }],
    ['c', { running: false, completionUnread: false, pendingInteraction: undefined }],
    ['d', { running: false, completionUnread: false, pendingInteraction: { kind: 'approval' } }],
    ['f', { running: true, completionUnread: false, pendingInteraction: undefined }],
  ])
  const workspaces = {
    items: [
      { workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a', 'b', 'g'] },
      { workspaceId: 'w2', title: 'Two', path: '/two', sessionIds: ['c', 'd'] },
    ],
    archivedSessionIds: ['g'],
    pinnedSessionIds: ['b'],
  }
  return { list, statuses, workspaces }
}

test('manifest exposes one native settings section and the expected config fields', () => {
  assert.equal(definition.id, 'dsh-session-sidebar')
  assert.deepEqual(plugin.inject, [
    'slots', 'locale', 'configForms', 'contextMenus', 'remote',
    'remoteAccess', 'sessions', 'modelDirectories', 'uiSession', 'uiSession.sessionStatus', 'workspaces', 'uiWorkspace',
  ])
  assert.equal(core.CONFIG_FIELDS.length, 74)
  assert.deepEqual(new Set(core.CONFIG_FIELDS.map(item => item.key)), new Set(Object.keys(core.DEFAULTS)))
  assert.equal(core.DEFAULTS.enabled, true)
  assert.equal(core.DEFAULTS.stopSession, true)
  assert.equal(core.DEFAULTS.confirmStop, true)
  assert.equal(core.DEFAULTS.hideUnavailableStop, true)
  assert.equal(core.DEFAULTS.dockPersistCollapsed, true)
  assert.equal(core.DEFAULTS.pinMode, 'global')
  assert.equal(core.DEFAULTS.pinMaxHeight, 'auto')
  assert.equal(core.DEFAULTS.pinKeepGlobalDuplicates, false)
  assert.equal(core.DEFAULTS.displayDensity, 'compact', 'compact density is the new default')
  assert.equal(core.DEFAULTS.showSessionBranch, true)
  assert.equal(core.DEFAULTS.compact, true)
  assert.equal(core.DEFAULTS.nestSubfolderWorkspaces, true)
  assert.equal(core.DEFAULTS.defaultViewMode, 'grouped')
  assert.equal(core.DEFAULTS.defaultFilter, 'all')
  assert.equal(core.DEFAULTS.workspaceIcons, true)
  assert.equal(core.DEFAULTS.providerIcons, true)
  assert.equal(core.DEFAULTS.replyPreviewMode, 'none', 'recent-answer previews stay off unless requested')
  assert.equal(core.DEFAULTS.previewSessionLimit, '5')
  assert.equal(core.DEFAULTS.dockHideWhenEmpty, false)
  assert.equal(core.DEFAULTS.dockDisplayMode, 'auto')
  assert.equal(core.DEFAULTS.dockNarrowBadge, true)
  for (const key of ['pinShowWorkspace', 'pinDragSort', 'pinPersistCollapsed', 'pinHideDuplicates']) {
    assert.equal(core.DEFAULTS[key], true, `${key} should default on`)
  }
  for (const key of ['locateCurrentSession', 'locateSwitchWorkspace', 'locateExpandCollapsed']) {
    assert.equal(core.DEFAULTS[key], true, `${key} should default on`)
  }
for (const key of ['timeGroupsRecent', 'timeGroupsSingle', 'timeGroupsHideRowTime']) {
  assert.equal(core.DEFAULTS[key], true, `${key} should default on`)
}
assert.equal(core.DEFAULTS.timeGroupsMode, 'all')
  assert.equal(core.DEFAULTS.timeGroupsCollapsible, true, 'time-group labels are collapsible by default')
  for (const dimension of ['timeGroupToday', 'timeGroupWeek', 'timeGroupEarlier']) {
    assert.equal(core.DEFAULTS[dimension], true, `${dimension} defaults on`)
  }
  for (const dimension of ['timeGroupYesterday', 'timeGroupMonth']) {
    assert.equal(core.DEFAULTS[dimension], false, `${dimension} folds into the coarser default bucket unless explicitly enabled`)
  }
  assert.equal(core.DEFAULTS.sessionTimeDisplay, 'smart')
  for (const key of ['sessionSearch', 'stableOrder', 'rememberScroll']) {
    assert.equal(core.DEFAULTS[key], true, `${key} should default on`)
  }
  for (const key of ['collapseWorkspaces', 'collapseIndividualWorkspaces', 'collapseFunctions', 'collapsePlugins', 'collapsePinned', 'collapseDock', 'rememberCollapsed']) {
    assert.equal(core.DEFAULTS[key], true, `${key} should default on`)
  }
})

test('normalizeConfig keeps defaults and only accepts booleans', () => {
  const value = core.normalizeConfig({ enabled: false, compact: 'yes', showFilters: false })
  assert.equal(value.enabled, false)
  assert.equal(value.compact, true)
  assert.equal(value.showFilters, false)
  assert.equal(value.dockEnabled, true)
  assert.equal(value.pinMode, 'global')
  assert.equal(value.pinMaxHeight, 'auto')
  const pins = core.normalizeConfig({ pinMode: 'workspace', pinMaxHeight: '180', pinHideDuplicates: false })
  assert.equal(pins.pinMode, 'workspace')
  assert.equal(pins.pinMaxHeight, '180')
  assert.equal(pins.pinHideDuplicates, false)
  assert.equal(pins.pinKeepGlobalDuplicates, true, 'legacy pinHideDuplicates:false migrates to keeping global pinned sessions in ordinary lists')
  assert.equal(core.normalizeConfig({ pinHideDuplicates: true }).pinKeepGlobalDuplicates, false)
  assert.equal(core.normalizeConfig({ pinKeepGlobalDuplicates: true }).pinKeepGlobalDuplicates, true)
  assert.equal(core.normalizeConfig({ pinKeepGlobalDuplicates: true, pinHideDuplicates: true }, {}).pinKeepGlobalDuplicates, true, 'new explicit field wins over legacy value')
  assert.equal(core.normalizeConfig({ pinKeepGlobalDuplicates: false, pinHideDuplicates: false }, {}).pinKeepGlobalDuplicates, false)
  assert.equal(core.normalizeConfig({ pinKeepGlobalDuplicates: 'yes' }, {}).pinKeepGlobalDuplicates, false)
  assert.equal(core.normalizeConfig({}).displayDensity, 'compact')
  assert.equal(core.normalizeConfig({ compact: true }).displayDensity, 'compact')
  assert.equal(core.normalizeConfig({ compact: true }).compact, true)
  assert.equal(core.normalizeConfig({ compact: false }).displayDensity, 'standard', 'legacy compact:false migrates to the new standard mode')
  assert.equal(core.normalizeConfig({ displayDensity: 'compact' }).displayDensity, 'compact')
  assert.equal(core.normalizeConfig({ displayDensity: 'compact' }).compact, true)
  assert.equal(core.normalizeConfig({ displayDensity: 'standard' }).displayDensity, 'standard')
  assert.equal(core.normalizeConfig({ displayDensity: 'standard' }).compact, false)
  assert.equal(core.normalizeConfig({ displayDensity: 'relaxed' }).displayDensity, 'relaxed')
  assert.equal(core.normalizeConfig({ displayDensity: 'comfortable' }).displayDensity, 'standard', 'old comfortable choice migrates to standard')
  assert.equal(core.normalizeConfig({ displayDensity: 'comfortable' }).compact, false)
  assert.equal(core.normalizeConfig({ displayDensity: 'comfortable', compact: true }, { displayDensity: 'comfortable' }).displayDensity, 'standard', 'new explicit density wins over legacy compact')
  assert.equal(core.normalizeConfig({ displayDensity: 'compact', compact: false }, { displayDensity: 'compact' }).displayDensity, 'compact', 'new explicit density works even when legacy compact remains false')
  assert.equal(core.normalizeConfig({ displayDensity: 'giant' }).displayDensity, 'compact')
  assert.deepEqual([...core.DENSITY_MODES], ['compact', 'standard', 'relaxed'])
  assert.equal(core.normalizeConfig({ pinMode: 'auto' }).pinMode, 'auto')
  assert.equal(core.normalizeConfig({ defaultViewMode: 'flat', defaultFilter: 'pending' }).defaultViewMode, 'flat')
  assert.equal(core.normalizeConfig({ defaultViewMode: 'flat', defaultFilter: 'pending' }).defaultFilter, 'pending')
  assert.equal(core.normalizeConfig({ replyPreviewMode: 'inline' }).replyPreviewMode, 'inline')
  assert.equal(core.normalizeConfig({ previewSessionLimit: '8' }).previewSessionLimit, '8')
  assert.equal(core.normalizeConfig({ defaultViewMode: 'other', defaultFilter: 'bogus', replyPreviewMode: 'always', previewSessionLimit: '999' }).replyPreviewMode, 'none')
  assert.equal(core.normalizeConfig({ defaultViewMode: 'other' }).defaultViewMode, 'grouped')
  assert.equal(core.normalizeConfig({ previewSessionLimit: '999' }).previewSessionLimit, '5')
  assert.equal(core.normalizeConfig({ dockDisplayMode: 'always' }).dockDisplayMode, 'always')
  assert.equal(core.normalizeConfig({ dockDisplayMode: 'hidden' }).dockDisplayMode, 'hidden')
  assert.equal(core.normalizeConfig({ dockDisplayMode: 'sticky' }).dockDisplayMode, 'auto')
  assert.equal(core.normalizeConfig({ ...core.DEFAULTS, dockHideWhenEmpty: false }, { dockHideWhenEmpty: false }).dockDisplayMode, 'always',
    'explicit legacy show-empty preference migrates to always')
  assert.equal(core.normalizeConfig({ ...core.DEFAULTS, dockHideWhenEmpty: true }, { dockHideWhenEmpty: true }).dockDisplayMode, 'auto',
    'explicit legacy hide-empty preference maps to auto display')
  assert.equal(core.normalizeConfig({ ...core.DEFAULTS, dockDisplayMode: 'hidden', dockHideWhenEmpty: false }, { dockDisplayMode: 'hidden', dockHideWhenEmpty: false }).dockDisplayMode, 'hidden',
    'new explicit mode wins over legacy empty-state preference')
  assert.equal(core.normalizeConfig({ nestSubfolderWorkspaces: false }).nestSubfolderWorkspaces, false)
  assert.equal(core.normalizeConfig({ nestSubfolderWorkspaces: 'off' }).nestSubfolderWorkspaces, true)
  const invalid = core.normalizeConfig({ pinMode: 'everything', pinMaxHeight: '9999' })
  assert.equal(invalid.pinMode, 'global')
  assert.equal(invalid.pinMaxHeight, 'auto')
})

test('branch labels resolve from session or workspace metadata without affecting grouping', () => {
  assert.equal(core.sessionBranchLabel({ gitBranch: 'refs/heads/feature/sidebar' }, null), 'feature/sidebar')
  assert.equal(core.sessionBranchLabel({ branch: '  hotfix/ui  ' }, null), 'hotfix/ui')
  assert.equal(core.sessionBranchLabel({}, { git: { currentBranch: 'release/v2' } }), 'release/v2')
  assert.equal(core.sessionBranchLabel({ git: { branch: 'nested' } }, { branchName: 'fallback' }), 'nested')
  assert.equal(core.sessionBranchLabel({}, { branch: '   ' }), '')
  assert.equal(core.sessionBranchLabel(null, null), '')
})

test('pending kinds map to the native labels', () => {
  assert.equal(core.pendingKind('plan-review'), 'plan')
  assert.equal(core.pendingKind('approval'), 'approval')
  assert.equal(core.pendingKind('permission'), 'approval')
  assert.equal(core.pendingKind('question'), 'answer')
  assert.equal(core.pendingKind(undefined), 'answer')
})

test('running child ids follow the subagent catalog and live status table', () => {
  const { list, statuses } = sample()
  assert.deepEqual(core.runningChildIds(list, 'c', statuses), ['f'])
  assert.deepEqual(core.runningChildIds(list, 'a', statuses), [])
  assert.deepEqual(core.runningChildIds(list, 'missing', statuses), [])
})

test('session state priority is pending, running, child running, unread, idle', () => {
  const { list, statuses } = sample()
  const pending = core.sessionState('d', list.byId.d, list, statuses, new Set(), config)
  assert.equal(pending.labelKey, 'state.approval')
  assert.equal(pending.tone, 'pending')
  assert.equal(pending.live, true)

  const running = core.sessionState('a', list.byId.a, list, statuses, new Set(), config)
  assert.equal(running.labelKey, 'state.running')
  assert.equal(running.tone, 'running')

  const child = core.sessionState('c', list.byId.c, list, statuses, new Set(), config)
  assert.equal(child.labelKey, 'state.subagent')
  assert.equal(child.childRunning, true)
  assert.equal(child.live, true)

  const unread = core.sessionState('b', list.byId.b, list, statuses, new Set(), config)
  assert.equal(unread.labelKey, 'state.done')
  assert.equal(unread.tone, 'unread')

  const remembered = core.sessionState('b', list.byId.b, list, statuses, new Set(['b']), config)
  assert.equal(remembered.unread, true)
  const disabled = core.sessionState('b', list.byId.b, list, statuses, new Set(['b']), { ...config, completionUnread: false })
  assert.equal(disabled.unread, false)
})

test('deriveRows shows blank New session rows while hiding subagent, side, and archived rows and computes counts', () => {
  const { list, statuses, workspaces } = sample()
  const derived = core.deriveRows({
    list, statuses, workspaces, rememberedUnread: new Set(), config, view: baseView,
    folders: { folders: [] }, firstSeen: { seen: { a: 10, b: 20, c: 30, d: 40 } }, t,
  })
  assert.deepEqual(derived.rows.map(row => row.id), ['a', 'b', 'c', 'd', 'e'])
  assert.equal(derived.rows.find(row => row.id === 'e').title, '新会话')
  assert.deepEqual(derived.pinnedRows.map(row => row.id), ['b'])
  assert.deepEqual(derived.rest.map(row => row.id), ['a', 'c', 'd', 'e'])
  assert.deepEqual(derived.counts, { all: 5, running: 2, pending: 1, unread: 1 })
})

test('buildAllRows plus selectRows is equivalent to deriveRows', () => {
  const { list, statuses, workspaces } = sample()
  const args = {
    list, statuses, workspaces, rememberedUnread: new Set(), config,
    folders: { folders: [] }, firstSeen: { seen: { a: 10, b: 20, c: 30, d: 40 } }, t,
  }
  const view = { ...baseView, filter: 'running', workspaceId: 'w2', sortBy: 'created' }
  assert.deepEqual(
    core.selectRows(core.buildAllRows(args), view, config),
    core.deriveRows({ ...args, view }),
  )
})

test('status filters, workspace scope, and created-time sorting work', () => {
  const { list, statuses, workspaces } = sample()
  const args = {
    list, statuses, workspaces, rememberedUnread: new Set(), config,
    folders: { folders: [] }, firstSeen: { seen: { a: 10, b: 20, c: 30, d: 40 } }, t,
  }
  const running = core.deriveRows({ ...args, view: { ...baseView, filter: 'running' } })
  assert.deepEqual(running.rows.map(row => row.id), ['a', 'c'])
  const pending = core.deriveRows({ ...args, view: { ...baseView, filter: 'pending' } })
  assert.deepEqual(pending.rows.map(row => row.id), ['d'])
  const unread = core.deriveRows({ ...args, view: { ...baseView, filter: 'unread' } })
  assert.deepEqual(unread.rows.map(row => row.id), ['b'])
  const scoped = core.deriveRows({ ...args, view: { ...baseView, workspaceId: 'w2' } })
  assert.deepEqual(scoped.rows.map(row => row.id), ['c', 'd'])
  assert.deepEqual(scoped.counts, { all: 2, running: 1, pending: 1, unread: 0 })
  const created = core.deriveRows({ ...args, view: { ...baseView, sortBy: 'created' } })
  assert.deepEqual(created.rows.map(row => row.id), ['e', 'd', 'c', 'b', 'a'])
})

test('groupRows promotes pinned workspaces ahead of ordinary folders and time-grouped workspaces', () => {
  const { list, statuses, workspaces } = sample()
  const derived = core.deriveRows({
    list, statuses, workspaces, rememberedUnread: new Set(), config,
    view: { ...baseView, pinnedWorkspaces: ['w2'] },
    folders: { folders: [{ id: 'f1', name: 'Focus', sessionIds: ['d'] }] },
    firstSeen: { seen: {} }, t,
  })
  const groups = core.groupRows(derived.rest, workspaces, { ...baseView, pinnedWorkspaces: ['w2'] }, config, {
    folders: [{ id: 'f1', name: 'Focus', sessionIds: ['d'] }],
  }, t)
  assert.deepEqual(groups.map(group => group.key), ['workspace:w2', 'folder:f1', 'workspace:w1', 'ungrouped'])
  assert.deepEqual(groups[0].rows.map(row => row.id), ['c'])
  assert.deepEqual(groups[1].rows.map(row => row.id), ['d'])
  assert.deepEqual(groups[2].rows.map(row => row.id), ['a'])
  assert.deepEqual(groups[3].rows.map(row => row.id), ['e'])
  assert.equal(groups[0].pinned, true)
})

test('nested workspace directories become child groups under the nearest parent workspace', () => {
  const nestedWorkspaces = {
    items: [
      { workspaceId: 'root', title: 'Root', path: 'C:\\Work\\Root' },
      { workspaceId: 'childA', title: 'Alpha', path: 'C:\\Work\\Root\\Alpha' },
      { workspaceId: 'childB', title: 'Beta', path: 'C:\\Work\\Root\\Beta' },
      { workspaceId: 'grand', title: 'Deep', path: 'C:\\work\\root\\beta\\Deep' },
      { workspaceId: 'sibling', title: 'Rootish', path: 'C:\\Work\\Rootish' },
      { workspaceId: 'emptyParent', title: 'Container', path: 'C:\\Work\\Root\\Container' },
      { workspaceId: 'leaf', title: 'Leaf', path: 'C:\\Work\\Root\\Container\\Leaf' },
    ],
  }
  assert.equal(core.normalizeWorkspacePath('C:\\Work\\Root\\'), 'c:/work/root')
  assert.equal(core.normalizeWorkspacePath('/Users/me/Repo/'), '/Users/me/Repo')
  const parents = core.workspaceParentMap(nestedWorkspaces)
  assert.equal(parents.get('childA'), 'root')
  assert.equal(parents.get('childB'), 'root')
  assert.equal(parents.get('grand'), 'childB')
  assert.equal(parents.get('emptyParent'), 'root')
  assert.equal(parents.get('leaf'), 'emptyParent')
  assert.equal(parents.get('sibling'), undefined, 'a sibling whose name only shares a prefix is not a child')
  assert.equal(parents.get('root'), undefined)

  const row = (id, workspaceId, updatedAt) => ({
    id, title: id, workspaceId, folderId: null, pinnedSession: false,
    updatedAt, createdAt: updatedAt, state: { primary: 'idle', tone: 'idle' },
  })
  const rows = [
    row('r1', 'root', 900),
    row('s1', 'sibling', 200),
    row('a1', 'childA', 300),
    row('b1', 'childB', 400),
    row('g1', 'grand', 500),
    row('l1', 'leaf', 600),
  ]
  const view = { ...baseView, sortBy: 'updated' }
  const config = core.normalizeConfig({})
  assert.equal(config.nestSubfolderWorkspaces, true, 'subfolder nesting is an enabled default option')
  const groups = core.groupRows(rows, nestedWorkspaces, view, config, { folders: [] }, t)
  assert.deepEqual(groups.map(group => group.key), ['workspace:root', 'workspace:sibling'], 'only root workspaces are top-level groups')
  const root = groups[0]
  assert.deepEqual(root.children.map(group => group.key), ['workspace:emptyParent', 'workspace:childB', 'workspace:childA'], 'children sort by group time and placeholders use descendant time')
  const container = root.children.find(group => group.key === 'workspace:emptyParent')
  assert.equal(container.count, 0)
  assert.deepEqual(container.rows, [])
  assert.deepEqual(container.children.map(group => group.key), ['workspace:leaf'], 'a parent workspace with no own sessions is kept as a placeholder for its visible child')
  assert.equal(container.parentWorkspaceId, 'root')
  assert.equal(container.children[0].parentWorkspaceId, 'emptyParent')
  const beta = root.children.find(group => group.key === 'workspace:childB')
  assert.deepEqual(beta.children.map(group => group.key), ['workspace:grand'], 'multi-level ancestry uses the nearest matching workspace parent')
  assert.deepEqual(core.findGroupLineage(groups, 'workspace:grand').map(group => group.key), ['workspace:root', 'workspace:childB', 'workspace:grand'])
  assert.equal(core.findGroupLineage(groups, 'workspace:missing'), null)

  const pinnedChild = core.groupRows(rows, nestedWorkspaces, { ...view, pinnedWorkspaces: ['childB'] }, config, { folders: [] }, t)
  assert.deepEqual(pinnedChild.map(group => group.key), ['workspace:childB', 'workspace:root', 'workspace:sibling'], 'a pinned nested workspace is promoted to the priority folder list')
  assert.equal(pinnedChild[0].pinned, true)
  assert.equal(pinnedChild[0].parentWorkspaceId, null)
  assert.deepEqual(pinnedChild[0].children.map(group => group.key), ['workspace:grand'], 'its own unpinned descendants remain nested')
  assert.equal(pinnedChild.some(group => group.key === 'workspace:root' && group.children.some(child => child.key === 'workspace:childB')), false, 'promotion never duplicates the pinned folder')

  const flatConfig = core.normalizeConfig({ nestSubfolderWorkspaces: false })
  const flat = core.groupRows(rows, nestedWorkspaces, view, flatConfig, { folders: [] }, t)
  assert.deepEqual(flat.map(group => group.key), [
    'workspace:root', 'workspace:leaf', 'workspace:grand', 'workspace:childB', 'workspace:childA', 'workspace:sibling',
  ], 'turning the switch off restores the previous flat ordering')
  assert.ok(flat.every(group => group.children.length === 0))
})

test('folder groups and their sessions follow the active sort mode', () => {
  const { list, statuses, workspaces } = sample()
  const folders = {
    folders: [
      { id: 'f1', name: 'Older folder', createdAt: 100, sessionIds: ['a', 'd'] },
      { id: 'f2', name: 'Newer folder', createdAt: 200, sessionIds: ['c'] },
      { id: 'f3', name: 'Empty folder', createdAt: 1_000, sessionIds: [] },
    ],
  }
  const args = {
    list, statuses, workspaces, rememberedUnread: new Set(), config,
    folders, firstSeen: { seen: { a: 10, b: 20, c: 30, d: 40 } }, t,
  }
  const updated = core.deriveRows({ ...args, view: { ...baseView, sortBy: 'updated' } })
  const updatedGroups = core.groupRows(updated.rest, workspaces, { ...baseView, sortBy: 'updated' }, config, folders, t)
  assert.deepEqual(updatedGroups.filter(group => group.type === 'folder').map(group => group.key), ['folder:f1', 'folder:f2', 'folder:f3'])
  assert.deepEqual(updatedGroups[0].rows.map(row => row.id), ['a', 'd'])

  const created = core.deriveRows({ ...args, view: { ...baseView, sortBy: 'created' } })
  const createdGroups = core.groupRows(created.rest, workspaces, { ...baseView, sortBy: 'created' }, config, folders, t)
  assert.deepEqual(createdGroups.filter(group => group.type === 'folder').map(group => group.key), ['folder:f3', 'folder:f2', 'folder:f1'])
  assert.deepEqual(createdGroups.find(group => group.key === 'folder:f1').rows.map(row => row.id), ['d', 'a'])
})

test('unpinned workspace groups follow sort mode while pinned workspaces stay first', () => {
  const { list, statuses, workspaces } = sample()
  const args = {
    list, statuses, workspaces, rememberedUnread: new Set(), config,
    folders: { folders: [] }, firstSeen: { seen: { a: 10, b: 20, c: 30, d: 40 } }, t,
  }
  const updated = core.deriveRows({ ...args, view: { ...baseView, sortBy: 'updated' } })
  const updatedGroups = core.groupRows(updated.rest, workspaces, { ...baseView, sortBy: 'updated' }, config, { folders: [] }, t)
  assert.deepEqual(updatedGroups.filter(group => group.type === 'workspace').map(group => group.key), ['workspace:w1', 'workspace:w2'])

  const created = core.deriveRows({ ...args, view: { ...baseView, sortBy: 'created' } })
  const createdGroups = core.groupRows(created.rest, workspaces, { ...baseView, sortBy: 'created' }, config, { folders: [] }, t)
  assert.deepEqual(createdGroups.filter(group => group.type === 'workspace').map(group => group.key), ['workspace:w2', 'workspace:w1'])

  const pinnedView = { ...baseView, sortBy: 'created', pinnedWorkspaces: ['w1'] }
  const pinned = core.deriveRows({ ...args, view: pinnedView })
  const pinnedGroups = core.groupRows(pinned.rest, workspaces, pinnedView, config, { folders: [] }, t)
  assert.deepEqual(pinnedGroups.filter(group => group.type === 'workspace').map(group => group.key), ['workspace:w1', 'workspace:w2'])
})

test('relative time and translation fall back cleanly', () => {
  assert.equal(core.formatRelativeTime(1_000, 1_000, t), '刚刚')
  assert.equal(core.formatRelativeTime(1_000, 61_000, t), '1 分钟前')
  assert.equal(core.formatRelativeTime(1_000, 3_601_000, t), '1 小时前')
  assert.equal(core.translate('missing.key', null), 'missing.key')
  assert.equal(core.translate('confirm.stoppedSession', { n: 3 }, key => core.DICTS.en[key]), 'Requested stopping the main session and its 3 subagents.')
  assert.equal(core.translate('stop.stopping', null, key => core.DICTS.en[key]), 'Stopping…')
  assert.equal(core.translate('toast.stopping', null, key => core.DICTS.en[key]), 'Stopping running tasks…')
})

test('interruptChildren counts rejected and failed stop requests', async () => {
  const calls = []
  const remote = {
    subagents: {
      async interruptByUser(id) {
        calls.push(id)
        if (id === 'throws') throw new Error('transport')
        if (id === 'refused') return { ok: false }
        return { ok: true }
      },
    },
  }
  assert.equal(await core.interruptChildren(remote, ['ok', 'refused', 'throws']), 2)
  assert.deepEqual(calls, ['ok', 'refused', 'throws'])
  assert.equal(await core.interruptChildren({}, ['a', 'b']), 2)
})

function fakeStopRemote(options = {}) {
  const calls = { cancel: [], state: [], updateQueue: [], interrupt: [] }
  const remote = {
    calls,
    session: {
      async cancel(request) {
        calls.cancel.push(request.sessionId)
        return typeof options.cancel === 'function' ? options.cancel(request) : (options.cancel ?? { ok: true })
      },
      async state(request, signal) {
        calls.state.push(request.sessionId)
        return typeof options.state === 'function' ? options.state(request, signal) : { ok: true, value: options.state ?? { queue: [] } }
      },
      async updateQueue(request) {
        calls.updateQueue.push(request)
        return typeof options.updateQueue === 'function' ? options.updateQueue(request) : (options.updateQueue ?? { ok: true })
      },
    },
    subagents: {
      async interruptByUser(id) {
        calls.interrupt.push(id)
        const value = options.subagents?.[id]
        return typeof value === 'function' ? value(id) : (value ?? { ok: true })
      },
    },
  }
  return remote
}

test('stop session availability follows live main and subagent state', () => {
  const mainOnly = { mainRunning: true, childIds: [] }
  const childOnly = { mainRunning: false, childIds: ['c1'] }
  const idle = { mainRunning: false, childIds: [] }
  assert.equal(core.stopSessionAvailable(mainOnly, config), true)
  assert.equal(core.stopSessionAvailable(childOnly, config), true)
  assert.equal(core.stopSessionAvailable(idle, config), false)
  assert.equal(core.stopSessionAvailable(mainOnly, { ...config, stopSession: false }), false)
  assert.equal(core.stopSessionAvailable({ ...mainOnly, allowed: false }, config), false)
})

test('stop menu action hides or disables unavailable session stop', () => {
  const childOnly = { mainRunning: false, childIds: ['c1'] }
  const available = core.buildStopMenuAction(childOnly, config, t)
  assert.equal(available.available, true)
  assert.equal(available.label, '停止运行')

  const idle = { mainRunning: false, childIds: [] }
  assert.equal(core.buildStopMenuAction(idle, config, t), null)
  const disabled = core.buildStopMenuAction(idle, { ...config, hideUnavailableStop: false }, t)
  assert.equal(disabled.available, false)
  assert.ok(disabled.label.includes('没有运行中的任务'))
  assert.equal(core.buildStopMenuAction({ mainRunning: true, childIds: [] }, { ...config, stopSession: false }, t), null)
})

test('stop running cancels main and interrupts running children without touching the pending inbox', async () => {
  const remote = fakeStopRemote({
    state: {
      queue: [
        { id: 'q1', placement: 'queued' },
        { id: 'q2', placement: 'steering' },
        { id: 'ctx', placement: 'context' },
      ],
    },
  })
  const result = await core.executeStop('s1', { mainRunning: true, childIds: ['c1', 'c2'] }, remote)
  assert.deepEqual(remote.calls.state, [], 'stopping must not depend on reading or mutating the queue')
  assert.deepEqual(remote.calls.updateQueue, [], 'keepInbox is the host default; the stop path leaves queued work alone')
  assert.deepEqual(remote.calls.cancel, ['s1'])
  assert.deepEqual(remote.calls.interrupt, ['c1', 'c2'])
  assert.equal(result.main.ok, true)
  assert.equal(result.subagents.succeeded, 2)
  assert.equal(result.main.error, null)
  assert.equal(core.formatStopResult(result, t).message, '已请求停止主会话及其 2 个子智能体。')
  assert.ok(!remote.calls.cancel.includes('s2'))
  assert.ok(!remote.calls.state.includes('s2'))
  assert.ok(!remote.calls.interrupt.includes('s2'))
})

test('stop running still interrupts children when the main session already stopped', async () => {
  const remote = fakeStopRemote()
  const result = await core.executeStop('s1', { mainRunning: false, childIds: ['c1'] }, remote)
  assert.deepEqual(remote.calls.cancel, [])
  assert.deepEqual(remote.calls.state, [])
  assert.deepEqual(remote.calls.interrupt, ['c1'])
  assert.equal(result.main.attempted, false)
  assert.equal(result.subagents.succeeded, 1)
  assert.equal(core.formatStopResult(result, t).message, '已请求停止该会话的 1 个子智能体（主会话未运行）。')
})

test('stop running with main only cancels main without touching the queue', async () => {
  const remote = fakeStopRemote()
  const result = await core.executeStop('s1', { mainRunning: true, childIds: [] }, remote)
  assert.deepEqual(remote.calls.state, [])
  assert.deepEqual(remote.calls.updateQueue, [])
  assert.deepEqual(remote.calls.cancel, ['s1'])
  assert.deepEqual(remote.calls.interrupt, [])
  assert.equal(core.formatStopResult(result, t).message, '已请求停止主会话。')
})

test('stop results report partial failures and real reasons', async () => {
  const remote = fakeStopRemote({
    subagents: {
      c1: { ok: true },
      c2: { ok: false, error: { message: 'busy' } },
    },
  })
  const result = await core.executeStop('s1', { mainRunning: false, childIds: ['c1', 'c2'] }, remote)
  assert.equal(result.subagents.succeeded, 1)
  assert.equal(result.subagents.failed, 1)
  const formatted = core.formatStopResult(result, t)
  assert.equal(formatted.ok, false)
  assert.ok(formatted.message.includes('部分失败'))
  assert.ok(formatted.message.includes('busy'))

  const cancelFailure = fakeStopRemote({ cancel: { ok: false, error: { message: 'not running' } } })
  const failed = await core.executeStop('s1', { mainRunning: true, childIds: [] }, cancelFailure)
  const failedText = core.formatStopResult(failed, t)
  assert.equal(failedText.ok, false)
  assert.ok(failedText.message.includes('停止失败'))
  assert.ok(failedText.message.includes('not running'))

  const partialCancel = fakeStopRemote({
    cancel: { ok: false, error: { message: 'main busy' } },
    subagents: { c1: { ok: true } },
  })
  const partial = await core.executeStop('s1', { mainRunning: true, childIds: ['c1'] }, partialCancel)
  const partialText = core.formatStopResult(partial, t)
  assert.equal(partialText.ok, false)
  assert.ok(partialText.message.includes('部分失败'))
  assert.ok(partialText.message.includes('main busy'))
  assert.deepEqual(partialCancel.calls.interrupt, ['c1'], 'a main failure does not block or cancel child interrupts')
})

test('stop guard prevents duplicate pending and running submissions', () => {
  const guard = core.createStopGuard()
  assert.equal(guard.reserve('s1'), true)
  assert.equal(guard.reserve('s1'), false)
  assert.equal(guard.start('s1'), true)
  assert.equal(guard.reserve('s1'), false)
  guard.finish('s1')
  assert.equal(guard.reserve('s1'), true)
  guard.cancel('s1')
  assert.equal(guard.reserve('s1'), true)
})

test('collapse status counters use one primary state per row', () => {
  const counts = core.countRowStates([
    { state: { running: true } },
    { state: { childRunning: true, pending: true } },
    { state: { unread: true } },
    { state: { pending: true, unread: true, running: true, childRunning: true } },
  ])
  // pending wins over running and unread; running includes subagents; each row
  // contributes to exactly one primary bucket.
  assert.deepEqual(counts, { running: 1, pending: 2, unread: 1 })
})

test('session state keeps raw running flags while primary state follows the unified priority', () => {
  const statuses = new Map([
    ['both', { running: true, completionUnread: true, pendingInteraction: { kind: 'approval' } }],
    ['running', { running: true, completionUnread: true, pendingInteraction: undefined }],
    ['unread', { running: false, completionUnread: true, pendingInteraction: undefined }],
  ])
  const list = {
    ids: ['both', 'running', 'unread'],
    byId: {
      both: { id: 'both', updatedAt: 1, running: true },
      running: { id: 'running', updatedAt: 2, running: true },
      unread: { id: 'unread', updatedAt: 3, running: false },
    },
    projectionsBySession: {
      running: { values: { subagentCatalog: [{ id: 'child' }] } },
    },
  }
  statuses.set('child', { running: true, completionUnread: false, pendingInteraction: undefined })

  const pending = core.sessionState('both', list.byId.both, list, statuses, new Set(), config)
  assert.equal(pending.primary, 'pending')
  assert.equal(pending.running, true, 'raw main-running flag stays available for stop controls')
  assert.equal(pending.unread, false)
  assert.equal(pending.labelKey, 'state.approval')

  const running = core.sessionState('running', list.byId.running, list, statuses, new Set(), config)
  assert.equal(running.primary, 'running')
  assert.equal(running.childRunning, true)
  assert.equal(running.unreadCandidate, true)
  assert.equal(running.unread, false)
  assert.equal(running.labelKey, 'state.running')

  const unread = core.sessionState('unread', list.byId.unread, list, statuses, new Set(), config)
  assert.equal(unread.primary, 'unread')
  assert.equal(unread.labelKey, 'state.done')
  assert.equal(core.primaryState({ pending: {}, running: true, unread: true }), 'pending')
  assert.equal(core.primaryState({ running: true, childRunning: true, unread: true }), 'running')
})

test('status counts, filters, and dock rows share the same primary classification', () => {
  const rows = [
    { id: 'p', title: 'Pending wins', workspaceId: 'w1', state: { primary: 'pending', running: true, pending: {}, unread: false } },
    { id: 'r', title: 'Running', workspaceId: 'w1', state: { primary: 'running', running: true, pending: undefined, unread: false } },
    { id: 'c', title: 'Child running', workspaceId: 'w2', state: { primary: 'running', running: false, childRunning: true, pending: undefined, unread: false } },
    { id: 'u', title: 'Unread', workspaceId: 'w2', state: { primary: 'unread', running: false, pending: undefined, unread: true } },
  ].map(row => ({ ...row, updatedAt: 10, createdAt: 10 }))
  const counts = core.selectRows(rows, { ...baseView, filter: 'all' }, config).counts
  assert.deepEqual(counts, { all: 4, running: 2, pending: 1, unread: 1 })
  assert.deepEqual(core.selectRows(rows, { ...baseView, filter: 'pending' }, config).rows.map(row => row.id), ['p'])
  assert.deepEqual(core.selectRows(rows, { ...baseView, filter: 'running' }, config).rows.map(row => row.id), ['c', 'r'])
  assert.deepEqual(core.selectRows(rows, { ...baseView, filter: 'unread' }, config).rows.map(row => row.id), ['u'])
})

test('recent sessions are truly global while grouped view restores the stored workspace scope', () => {
  const { list, statuses, workspaces } = sample()
  const args = {
    list, statuses, workspaces, rememberedUnread: new Set(), config,
    folders: { folders: [] }, firstSeen: { seen: { a: 10, b: 20, c: 30, d: 40 } }, t,
  }
  const recent = core.deriveRows({ ...args, view: { ...baseView, viewMode: 'flat', workspaceId: 'w1' } })
  assert.deepEqual(recent.rows.map(row => row.id), ['a', 'b', 'c', 'd', 'e'])
  assert.deepEqual(recent.counts, { all: 5, running: 2, pending: 1, unread: 1 })
  assert.equal(core.effectiveWorkspaceId({ viewMode: 'flat', workspaceId: 'w1' }), null)

  const grouped = core.deriveRows({ ...args, view: { ...baseView, viewMode: 'grouped', workspaceId: 'w1' } })
  assert.deepEqual(grouped.rows.map(row => row.id), ['a', 'b'])
  assert.deepEqual(grouped.counts, { all: 2, running: 1, pending: 0, unread: 1 })
})

test('single workspace helpers isolate per-workspace sort and scroll keys while all workspaces keep the global sort', () => {
  const single = {
    ...baseView,
    workspaceId: 'w1',
    sortBy: 'updated',
    workspaceSortBy: { w1: 'created', w2: 'updated' },
  }
  assert.equal(core.singleWorkspaceIdFor(single), 'w1')
  assert.equal(core.singleWorkspaceIdFor({ ...single, viewMode: 'flat' }), null)
  assert.equal(core.singleWorkspaceIdFor({ ...baseView, workspaceId: null }), null)
  assert.equal(core.sortByForView(single), 'created')
  assert.equal(core.sortByForView({ ...single, workspaceId: 'w2' }), 'updated')
  assert.equal(core.sortByForView({ ...single, workspaceId: 'w3' }), 'updated')
  assert.equal(core.sortByForView({ ...single, viewMode: 'flat' }), 'updated')
  assert.equal(core.sortByForView({ ...baseView, workspaceId: 'w1', sortBy: 'created' }), 'created')
  assert.equal(core.workspaceScrollKey(single), 'workspace:w1')
  assert.equal(core.workspaceScrollKey({ ...single, viewMode: 'flat' }), 'all:flat')
  assert.equal(core.workspaceScrollKey(baseView), 'all:grouped')
  assert.equal(core.singleWorkspaceCollapseKey('w1'), 'single-workspace:w1')
  assert.equal(core.singleWorkspaceCollapseKey(''), null)
  assert.equal(core.singleWorkspaceCollapseKey(null), null)
  assert.equal(core.rowMatchesStatusFilter({ state: { primary: 'running' } }, 'running', config), true)
  assert.equal(core.rowMatchesStatusFilter({ state: { primary: 'running' } }, 'pending', config), false)
  assert.equal(core.rowMatchesStatusFilter({ state: { primary: 'pending' } }, 'running', { ...config, showFilters: false }), true)
  assert.equal(core.rowMatchesStatusFilter({ state: { primary: 'unread' } }, 'all', config), true)

  const rows = [
    { id: 'a', workspaceId: 'w1', updatedAt: 20, createdAt: 10, state: { primary: 'idle' } },
    { id: 'b', workspaceId: 'w1', updatedAt: 10, createdAt: 30, state: { primary: 'idle' } },
    { id: 'c', workspaceId: 'w2', updatedAt: 40, createdAt: 40, state: { primary: 'idle' } },
  ]
  const updated = core.selectRows(rows, { ...baseView, workspaceId: 'w1', workspaceSortBy: { w1: 'updated' } }, config, [])
  assert.deepEqual(updated.rows.map(row => row.id), ['a', 'b'])
  const created = core.selectRows(rows, { ...baseView, workspaceId: 'w1', workspaceSortBy: { w1: 'created' } }, config, [])
  assert.deepEqual(created.rows.map(row => row.id), ['b', 'a'])
  assert.deepEqual(created.counts, { all: 2, running: 0, pending: 0, unread: 0 })
})

test('local quick search matches titles and workspace names and combines with filters', () => {
  const rows = [
    { id: 'a', title: 'Alpha Plan', workspaceName: 'One' },
    { id: 'b', title: 'Beta Report', workspaceName: 'Two' },
    { id: 'c', title: 'Gamma', workspaceName: 'Two' },
  ]
  assert.deepEqual(core.filterRowsBySearch(rows, '  '), rows)
  assert.deepEqual(core.filterRowsBySearch(rows, 'ALPHA').map(row => row.id), ['a'])
  assert.deepEqual(core.filterRowsBySearch(rows, 'two').map(row => row.id), ['b', 'c'])
  assert.deepEqual(core.filterRowsBySearch(rows, 'gamma two').map(row => row.id), ['c'])
  assert.deepEqual(core.filterRowsBySearch(rows, 'alpha two'), [])
  assert.equal(core.matchesSearch(rows[1], 'beta report'), true)
})

test('archived visibility modes include archived rows only when requested and hide side-origin sessions', () => {
  const sampleSet = sample()
  const side = {
    ...sampleSet.list,
    ids: [...sampleSet.list.ids, 'h'],
    byId: {
      ...sampleSet.list.byId,
      h: { id: 'h', displayTitle: 'Side conversation', updatedAt: 70, blank: false, origin: 'side', retainedBy: {} },
    },
  }
  const args = {
    list: side, statuses: sampleSet.statuses, workspaces: sampleSet.workspaces,
    rememberedUnread: new Set(), config, folders: { folders: [] }, firstSeen: { seen: {} }, t,
  }
  const hidden = core.deriveRows({ ...args, view: { ...baseView, archivedFilter: 'hide' } })
  assert.deepEqual(hidden.rows.map(row => row.id), ['a', 'b', 'c', 'd', 'e'])
  assert.equal(hidden.rows.some(row => row.id === 'h'), false, 'side conversations stay hidden like native')
  const shown = core.deriveRows({ ...args, includeArchived: true, view: { ...baseView, archivedFilter: 'show' } })
  assert.deepEqual(shown.rows.map(row => row.id), ['a', 'b', 'c', 'd', 'e', 'g'])
  assert.equal(shown.rows.find(row => row.id === 'g').archived, true)
  assert.equal(shown.rows.find(row => row.id === 'g').pinnedSession, false, 'archived rows are never pinned rows')
  const only = core.deriveRows({ ...args, includeArchived: true, view: { ...baseView, archivedFilter: 'only' } })
  assert.deepEqual(only.rows.map(row => row.id), ['g'])
  assert.equal(core.archivedFilterForView({ archivedFilter: 'bogus' }), 'hide')
})

test('manual sorting follows stored session and workspace order without changing tie safety', () => {
  const rows = [
    { id: 'a', workspaceId: 'w1', updatedAt: 50, createdAt: 10, state: { primary: 'idle', tone: 'idle' } },
    { id: 'b', workspaceId: 'w2', updatedAt: 40, createdAt: 20, state: { primary: 'idle', tone: 'idle' } },
    { id: 'c', workspaceId: 'w1', updatedAt: 30, createdAt: 30, state: { primary: 'idle', tone: 'idle' } },
    { id: 'd', workspaceId: 'w2', updatedAt: 20, createdAt: 40, state: { primary: 'idle', tone: 'idle' } },
  ]
  assert.ok(core.SORT_MODES.includes('manual'))
  assert.equal(core.sortLabelKey('manual'), 'more.manual')
  assert.deepEqual(core.sortRows(rows, 'manual', config, ['c', 'a']).map(row => row.id), ['c', 'a', 'b', 'd'])
  assert.deepEqual(core.sortRows(rows, 'manual', config, []).map(row => row.id), ['a', 'b', 'c', 'd'])
  const view = { ...baseView, sortBy: 'manual', manualSessionOrder: ['d', 'b', 'a', 'c'], manualWorkspaceOrder: ['w2', 'w1'] }
  const selected = core.selectRows(rows, view, config, [])
  assert.deepEqual(selected.rows.map(row => row.id), ['d', 'b', 'a', 'c'])
  const workspaces = {
    items: [
      { workspaceId: 'w1', title: 'One', path: '/one' },
      { workspaceId: 'w2', title: 'Two', path: '/two' },
    ],
  }
  const groups = core.groupRows(selected.rest, workspaces, view, config, { folders: [] }, t)
  assert.deepEqual(groups.map(group => group.key), ['workspace:w2', 'workspace:w1'])
  const reversed = core.groupRows(selected.rest, workspaces, { ...view, manualWorkspaceOrder: ['w1', 'w2'] }, config, { folders: [] }, t)
  assert.deepEqual(reversed.map(group => group.key), ['workspace:w1', 'workspace:w2'])
})

test('duplicate workspace titles receive distinguishing native path suffixes', () => {
  const suffixes = core.distinguishingPathSuffixes([
    { id: 'a', title: 'Repo', path: '/work/alpha/repo' },
    { id: 'b', title: 'Repo', path: '/work/beta/repo' },
    { id: 'c', title: 'Unique', path: '/work/unique' },
  ])
  assert.equal(suffixes.get('a'), 'alpha/repo')
  assert.equal(suffixes.get('b'), 'beta/repo')
  assert.equal(suffixes.has('c'), false)
})

test('large counts compact only for narrow display while retaining exact values', () => {
  assert.equal(core.formatCompactCount(0), '0')
  assert.equal(core.formatCompactCount(999), '999')
  assert.equal(core.formatCompactCount(1000), '1k')
  assert.equal(core.formatCompactCount(1234), '1.2k')
  assert.equal(core.formatCompactCount(999999), '999k')
  assert.equal(core.formatCompactCount(1000000), '1M')
  assert.equal(core.formatCompactCount(12500000), '12.5M')
})

test('collapse store serialization can exclude collapse keys while keeping other view state', () => {
  const memory = new Map()
  sandbox.localStorage = {
    getItem: key => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: key => memory.delete(key),
  }
  try {
    let remember = true
    const serialize = (state) => {
      if (remember) return state
      const { collapsed, pinnedAreaCollapsed, workspacesCollapsed, functionsCollapsed, pluginsCollapsed, ...rest } = state
      return rest
    }
    const initial = {
      viewMode: 'grouped', sortBy: 'updated', filter: 'all', workspaceId: null,
      pinnedWorkspaces: [], collapsed: {}, pinnedAreaCollapsed: false,
      workspacesCollapsed: false, functionsCollapsed: false, pluginsCollapsed: false,
    }
    const store = core.createStore('test:view', initial, { serialize })
    store.set({
      ...store.getSnapshot(),
      collapsed: { 'workspace:w1': true },
      pinnedAreaCollapsed: true,
      workspacesCollapsed: true,
      functionsCollapsed: true,
      pluginsCollapsed: true,
    })
    assert.equal(JSON.parse(memory.get('test:view')).workspacesCollapsed, true)

    remember = false
    store.set({ ...store.getSnapshot(), sortBy: 'created' })
    const saved = JSON.parse(memory.get('test:view'))
    assert.equal(saved.sortBy, 'created')
    for (const key of ['collapsed', 'pinnedAreaCollapsed', 'workspacesCollapsed', 'functionsCollapsed', 'pluginsCollapsed']) {
      assert.equal(saved[key], undefined, `${key} should not be persisted when remembering is off`)
    }
    const reloaded = core.createStore('test:view', initial, { serialize })
    assert.equal(reloaded.getSnapshot().sortBy, 'created')
    assert.equal(reloaded.getSnapshot().workspacesCollapsed, false)
    assert.deepEqual(reloaded.getSnapshot().collapsed, {})
  } finally {
    delete sandbox.localStorage
  }
})

test('pinned order helpers prepend new pins, keep manual order, and move rows', () => {
  assert.deepEqual(core.reconcilePinnedOrder(['b', 'a'], ['c', 'a', 'b']), ['c', 'b', 'a'])
  assert.deepEqual(core.reconcilePinnedOrder(['x', 'b', 'a'], ['a', 'b']), ['b', 'a'])
  assert.deepEqual(core.reconcilePinnedOrder([], ['c', 'a']), ['c', 'a'])

  const order = ['a', 'b', 'c', 'd']
  assert.deepEqual(core.reorderPinnedOrder(order, 'd', 'b', false), ['a', 'd', 'b', 'c'])
  assert.deepEqual(core.reorderPinnedOrder(order, 'a', 'c', true), ['b', 'c', 'a', 'd'])
  assert.deepEqual(core.reorderPinnedOrder(order, 'missing', 'b', false), order)
  assert.deepEqual(core.reorderPinnedOrder(order, 'a', 'missing', true), order)
})

test('orderPinnedRows follows manual pin order independently of row order', () => {
  const { list, statuses, workspaces } = sample()
  const pinnedWorkspaces = { ...workspaces, pinnedSessionIds: ['b', 'a', 'd'] }
  const rows = core.buildAllRows({
    list, statuses, workspaces: pinnedWorkspaces, rememberedUnread: new Set(), config,
    folders: { folders: [] }, firstSeen: { seen: {} }, t,
  })
  assert.deepEqual(core.orderPinnedRows(rows, ['d', 'b', 'a']).map(row => row.id), ['d', 'b', 'a'])
  assert.deepEqual(core.orderPinnedRows(rows, ['b', 'd']).map(row => row.id), ['b', 'd', 'a'])
  assert.deepEqual(core.orderPinnedRows(rows, []).map(row => row.id), ['b', 'a', 'd'])
})

test('unique session IDs drive counts and partitioned rows when display rows repeat', () => {
  const config = core.normalizeConfig({})
  const now = new Date(2026, 5, 17, 12).getTime()
  const rowA = { id: 'a', workspaceId: 'w1', folderId: null, workspaceName: 'One', title: 'A', updatedAt: now - 60_000, createdAt: now - 86_400_000, state: { primary: 'running' } }
  const rowB = { id: 'b', workspaceId: 'w1', folderId: null, workspaceName: 'One', title: 'B', updatedAt: now - 86_400_000, createdAt: now - 172_800_000, state: { primary: 'unread' } }
  const rows = [rowA, { ...rowA }, rowB, { ...rowB }]
  const workspaces = { items: [{ workspaceId: 'w1', title: 'One', sessionIds: ['a', 'b'] }] }
  const view = { viewMode: 'grouped', workspaceId: null, filter: 'all', sortBy: 'updated' }
  const derived = core.selectRows(rows, view, config, [])
  assert.deepEqual(derived.counts, { all: 2, running: 1, pending: 0, unread: 1 }, 'duplicate row references do not inflate filter counts')
  assert.deepEqual(derived.rows.map(row => row.id), ['a', 'b'])
  const groups = core.groupRows(rows, workspaces, { sortBy: 'updated', pinnedWorkspaces: [] }, config, { folders: [] }, t)
  assert.equal(groups.length, 1)
  assert.equal(groups[0].count, 2)
  assert.deepEqual(groups[0].rows.map(row => row.id), ['a', 'b'])
  const buckets = core.buildTimeGroups(rows, 'updated', now)
  assert.deepEqual(buckets.map(group => [group.bucket, group.rows.map(row => row.id)]), [['today', ['a']], ['week', ['b']]])
})

test('global-scoped pins stay independent of workspace, filter, and ordinary sort', () => {
  const { list, statuses, workspaces } = sample()
  const pinnedWorkspaces = { ...workspaces, pinnedSessionIds: ['b', 'a'] }
  const args = {
    list, statuses, workspaces: pinnedWorkspaces, rememberedUnread: new Set(), config,
    folders: { folders: [] }, firstSeen: { seen: {} }, t,
  }
  const allRows = core.buildAllRows(args)
  const globalConfig = { ...config }
  const scopedView = {
    ...baseView, workspaceId: 'w2', filter: 'pending', sortBy: 'created',
    pinnedOrder: ['b', 'a'], pinScopes: { a: 'global', b: 'global' },
  }
  const scopedDerived = core.selectRows(allRows, scopedView, globalConfig, scopedView.pinnedOrder)
  const scoped = core.buildPinView(allRows, scopedDerived, scopedView, globalConfig)
  assert.equal(scoped.active, true)
  assert.deepEqual(scoped.globalPinnedRows.map(row => row.id), ['b', 'a'])
  assert.equal(scoped.globalPinnedRows[0].workspaceName, 'One')
  assert.equal(scoped.globalPinnedRows[0].state.unread, true)

  const allView = { ...baseView, pinnedOrder: ['b', 'a'], pinScopes: { a: 'global', b: 'global' } }
  const allDerived = core.selectRows(allRows, allView, globalConfig, allView.pinnedOrder)
  const kept = core.buildPinView(allRows, allDerived, allView, { ...globalConfig, pinKeepGlobalDuplicates: true })
  assert.deepEqual(kept.globalPinnedRows.map(row => row.id), ['b', 'a'])
  assert.ok(kept.listRows.some(row => row.id === 'b'), 'turning duplicate hiding off keeps pinned rows in the ordinary list')
  const keptGroups = core.groupRows(kept.listRows, pinnedWorkspaces, allView, globalConfig, { folders: [] }, t)
  const originalWorkspace = keptGroups.find(group => group.key === 'workspace:w1')
  assert.ok(originalWorkspace.rows.some(row => row.id === 'b'), 'the pinned session stays in its original workspace group')

  const duplicatesHidden = core.buildPinView(allRows, allDerived, allView, globalConfig)
  assert.ok(!duplicatesHidden.listRows.some(row => row.id === 'b'), 'global pins are hidden from ordinary lists by default')

  const hidden = core.buildPinView(allRows, allDerived, allView, { ...globalConfig, pinSessions: false })
  assert.equal(hidden.active, false)
  assert.deepEqual(hidden.globalPinnedRows, [])
  assert.ok(hidden.listRows.some(row => row.id === 'b'))
})

test('global and workspace scopes coexist on the same session set and sort in their own regions', () => {
  const { list, statuses, workspaces } = sample()
  const pinnedWorkspaces = { ...workspaces, pinnedSessionIds: ['a', 'b', 'd'] }
  const args = {
    list, statuses, workspaces: pinnedWorkspaces, rememberedUnread: new Set(), config,
    folders: { folders: [] }, firstSeen: { seen: {} }, t,
  }
  const allRows = core.buildAllRows(args)
  const pinConfig = { ...config, pinKeepGlobalDuplicates: true }
  const order = ['d', 'b', 'a']
  const pinScopes = { a: 'global', b: 'workspace', d: 'workspace' }
  const view = { ...baseView, pinnedOrder: order, pinScopes }
  const derived = core.selectRows(allRows, view, pinConfig, order)
  const pinView = core.buildPinView(allRows, derived, view, pinConfig)
  assert.deepEqual(pinView.globalPinnedRows.map(row => row.id), ['a'])
  assert.deepEqual(pinView.workspacePinnedRows.map(row => row.id), ['d', 'b'])
  const groups = core.groupRows(pinView.listRows, pinnedWorkspaces, view, pinConfig, { folders: [] }, t)
  const w1 = groups.find(group => group.key === 'workspace:w1')
  const w2 = groups.find(group => group.key === 'workspace:w2')
  assert.deepEqual(w1.rows.map(row => row.id), ['b', 'a'])
  assert.deepEqual(w2.rows.map(row => row.id), ['d', 'c'])

  const withoutGlobalDuplicate = core.buildPinView(allRows, derived, view, { ...pinConfig, pinKeepGlobalDuplicates: false })
  assert.deepEqual(withoutGlobalDuplicate.globalPinnedRows.map(row => row.id), ['a'])
  const groupsWithoutGlobal = core.groupRows(withoutGlobalDuplicate.listRows, pinnedWorkspaces, view, pinConfig, { folders: [] }, t)
  assert.deepEqual(groupsWithoutGlobal.find(group => group.key === 'workspace:w1').rows.map(row => row.id), ['b'])

  const flatView = { ...view, viewMode: 'flat' }
  const flatDerived = core.selectRows(allRows, flatView, pinConfig, order)
  const flatPinView = core.buildPinView(allRows, flatDerived, flatView, pinConfig)
  assert.deepEqual(flatPinView.globalPinnedRows.map(row => row.id), ['a'])
  assert.deepEqual(flatPinView.listRows.map(row => row.id), ['a', 'b', 'c', 'd', 'e'])

  const scopedView = { ...view, workspaceId: 'w2' }
  const scopedDerived = core.selectRows(allRows, scopedView, pinConfig, order)
  const scopedPinView = core.buildPinView(allRows, scopedDerived, scopedView, pinConfig)
  assert.deepEqual(scopedPinView.globalPinnedRows.map(row => row.id), ['a'], 'global scope ignores the selected workspace')
  assert.deepEqual(scopedPinView.workspacePinnedRows.map(row => row.id), ['d'])
})

test('default pin scope resolves settings and auto recommendations', () => {
  assert.equal(core.defaultPinScopeFor({ pinMode: 'global' }, { viewMode: 'grouped', workspaceId: 'w1' }), 'global')
  assert.equal(core.defaultPinScopeFor({ pinMode: 'workspace' }, { viewMode: 'flat', workspaceId: null }), 'workspace')
  assert.equal(core.defaultPinScopeFor({ pinMode: 'auto' }, { viewMode: 'flat', workspaceId: null }), 'global')
  assert.equal(core.defaultPinScopeFor({ pinMode: 'auto' }, { viewMode: 'flat', workspaceId: 'w1' }), 'workspace')
  assert.equal(core.defaultPinScopeFor({ pinMode: 'auto' }, { viewMode: 'grouped', workspaceId: null }), 'workspace')
  assert.equal(core.resolvePinScope('global', 'workspace'), 'global')
  assert.equal(core.resolvePinScope(undefined, 'workspace'), 'workspace')
})

test('pin scope reconciliation preserves existing scopes and prunes invalid ids', () => {
  assert.deepEqual(
    core.reconcilePinScopes({ a: 'global', x: 'workspace' }, ['a', 'b'], 'workspace'),
    { a: 'global', b: 'workspace' },
  )
  assert.deepEqual(core.reconcilePinScopes({}, ['a'], 'global'), { a: 'global' })
})

test('movePinnedRecord converts scope and moves pin order across regions', () => {
  const scopes = { a: 'global', b: 'workspace', c: 'global' }
  assert.deepEqual(
    core.movePinnedRecord(['a', 'b', 'c'], scopes, 'b', { scope: 'global', targetId: 'c', after: true }),
    { pinnedOrder: ['a', 'c', 'b'], pinScopes: { a: 'global', b: 'global', c: 'global' } },
  )
  assert.deepEqual(
    core.movePinnedRecord(['a', 'b', 'c'], scopes, 'c', { scope: 'workspace', targetId: 'b', after: false }),
    { pinnedOrder: ['a', 'c', 'b'], pinScopes: { a: 'global', b: 'workspace', c: 'workspace' } },
  )
  assert.deepEqual(
    core.movePinnedRecord(['a', 'b', 'c'], scopes, 'a', { scope: 'workspace', targetId: null }),
    { pinnedOrder: ['a', 'b', 'c'], pinScopes: { a: 'workspace', b: 'workspace', c: 'global' } },
  )
  assert.deepEqual(
    core.movePinnedRecord(['a', 'b', 'c'], scopes, 'b', { scope: 'workspace', targetId: 'c', after: false }),
    { pinnedOrder: ['a', 'b', 'c'], pinScopes: { a: 'global', b: 'workspace', c: 'global' } },
  )
})

test('time group boundaries use local calendar days, Monday week starts, and exclusive buckets', () => {
  const local = (y, m, d, h = 12, mi = 0, s = 0) => new Date(y, m - 1, d, h, mi, s).getTime()
  const now = local(2026, 6, 17, 12)
  assert.deepEqual(core.localTimeGroupBounds(now), {
    today: local(2026, 6, 17, 0),
    yesterday: local(2026, 6, 16, 0),
    week: local(2026, 6, 15, 0),
    month: local(2026, 6, 1, 0),
  }, 'the test date is Wednesday 2026-06-17; the local week begins Monday 2026-06-15')
  const expected = [
    [local(2026, 6, 17, 0, 0, 0), 'today'],
    [local(2026, 6, 17, 23, 59, 59), 'today'],
    [local(2026, 6, 16, 0, 0, 0), 'yesterday'],
    [local(2026, 6, 16, 23, 59, 59), 'yesterday'],
    [local(2026, 6, 15, 0, 0, 0), 'week'],
    [local(2026, 6, 14, 23, 59, 59), 'month'],
    [local(2026, 6, 1, 0, 0, 0), 'month'],
    [local(2026, 5, 31, 23, 59, 59), 'earlier'],
    [0, 'earlier'],
  ]
  for (const [timestamp, bucket] of expected) {
    assert.equal(core.timeGroupForTimestamp(timestamp, now), bucket, `${new Date(timestamp).toString()} should be ${bucket}`)
  }
  assert.equal(core.timeGroupForTimestamp(Number.NaN, now), 'earlier')
  const aprilNow = local(2026, 4, 1, 12)
  assert.equal(core.timeGroupForTimestamp(local(2026, 3, 31, 12), aprilNow), 'yesterday')
  assert.equal(core.timeGroupForTimestamp(local(2026, 3, 30, 12), aprilNow), 'week', 'a Monday in the previous month belongs to this week')
  assert.equal(core.timeGroupForTimestamp(local(2026, 3, 29, 12), aprilNow), 'earlier', 'before this week and this month is earlier')
  const defaults = core.normalizeConfig({})
  assert.equal(core.effectiveTimeGroupForTimestamp(local(2026, 6, 16, 12), now, undefined, defaults), 'week', 'default hides Yesterday and folds it into This week')
  assert.equal(core.effectiveTimeGroupForTimestamp(local(2026, 6, 10, 12), now, undefined, defaults), 'earlier', 'default hides This month and folds it into Earlier')
  const splitMonths = core.normalizeConfig({ timeGroupYesterday: true, timeGroupMonth: true })
  assert.equal(core.effectiveTimeGroupForTimestamp(local(2026, 6, 16, 12), now, undefined, splitMonths), 'yesterday')
  assert.equal(core.effectiveTimeGroupForTimestamp(local(2026, 6, 10, 12), now, undefined, splitMonths), 'month')
  const partial = core.buildTimeGroups([
    { id: 'a', createdAt: local(2026, 6, 17, 9), updatedAt: now, visitedAt: now },
    { id: 'b', createdAt: local(2026, 6, 1, 9), updatedAt: now, visitedAt: now },
  ], 'created', now)
  assert.deepEqual(partial.map(group => group.bucket), ['today', 'earlier'], 'default off Yesterday/Month fold into the coarser bucket')
  assert.deepEqual(partial.map(group => group.titleKey), ['timeGroup.today', 'timeGroup.earlier'])
  const fiveBuckets = core.normalizeConfig({ timeGroupYesterday: true, timeGroupMonth: true })
  const partialFive = core.buildTimeGroups([
    { id: 'a', createdAt: local(2026, 6, 17, 9), updatedAt: now, visitedAt: now },
    { id: 'b', createdAt: local(2026, 6, 1, 9), updatedAt: now, visitedAt: now },
  ], 'created', now, fiveBuckets)
  assert.deepEqual(partialFive.map(group => group.bucket), ['today', 'month'], 'explicitly enabled dimensions split out separately again')
  assert.deepEqual(partialFive.map(group => group.titleKey), ['timeGroup.today', 'timeGroup.month'])
})

test('updated, visited, and created sort bases drive both row order and time buckets', () => {
  const local = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime()
  const now = local(2026, 6, 17, 12)
  const rows = [
    { id: 'a', updatedAt: local(2026, 6, 17, 9), visitedAt: local(2026, 6, 10, 12), createdAt: local(2026, 5, 1, 12) },
    { id: 'b', updatedAt: local(2026, 6, 16, 15), visitedAt: local(2026, 6, 17, 9), createdAt: local(2026, 6, 10, 12) },
    { id: 'c', updatedAt: local(2026, 6, 15, 10), visitedAt: local(2026, 6, 15, 11), createdAt: local(2026, 6, 17, 8) },
    { id: 'd', updatedAt: local(2026, 6, 10, 12), visitedAt: local(2026, 5, 20, 12), createdAt: local(2026, 6, 16, 9) },
    { id: 'e', updatedAt: local(2026, 5, 20, 12), visitedAt: local(2026, 6, 16, 17), createdAt: local(2026, 6, 15, 9) },
  ]
  const groupsFor = sortBy => Object.fromEntries(
    core.buildTimeGroups(core.sortRows(rows, sortBy, {}), sortBy, now)
      .map(group => [group.bucket, group.rows.map(row => row.id)]),
  )
  assert.deepEqual(groupsFor('updated'), {
    today: ['a'], week: ['b', 'c'], earlier: ['d', 'e'],
  })
  assert.deepEqual(groupsFor('visited'), {
    today: ['b'], week: ['e', 'c'], earlier: ['a', 'd'],
  })
  assert.deepEqual(groupsFor('created'), {
    today: ['c'], week: ['d', 'e'], earlier: ['b', 'a'],
  })
  const explicitFive = core.normalizeConfig({ timeGroupYesterday: true, timeGroupMonth: true })
  const groupsWithFive = sortBy => Object.fromEntries(
    core.buildTimeGroups(core.sortRows(rows, sortBy, {}), sortBy, now, explicitFive)
      .map(group => [group.bucket, group.rows.map(row => row.id)]),
  )
  assert.deepEqual(groupsWithFive('updated'), {
    today: ['a'], yesterday: ['b'], week: ['c'], month: ['d'], earlier: ['e'],
  })
  assert.deepEqual(groupsWithFive('visited'), {
    today: ['b'], yesterday: ['e'], week: ['c'], month: ['a'], earlier: ['d'],
  })
  assert.deepEqual(groupsWithFive('created'), {
    today: ['c'], yesterday: ['d'], week: ['e'], month: ['b'], earlier: ['a'],
  })
  const ties = [
    { id: 'z', visitedAt: 1000 },
    { id: 'a', visitedAt: 1000 },
    { id: 'm', visitedAt: 2000 },
  ]
  assert.deepEqual(core.sortRows(ties, 'visited', {}).map(row => row.id), ['m', 'a', 'z'], 'ties stay deterministic by id')
  assert.deepEqual(core.TIME_GROUP_BUCKETS, ['today', 'yesterday', 'week', 'month', 'earlier'])
})

test('time grouping mode covers off, recent, recent-single, single, and all views', () => {
  const defaults = core.normalizeConfig({})
  assert.equal(defaults.timeGroupsMode, 'all')
  assert.equal(defaults.timeGroupsCollapsible, true)
  assert.equal(core.timeGroupingForView({ viewMode: 'flat' }, defaults), true)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: 'w1' }, defaults), true)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: null }, defaults), true, 'new default groups top-level folders by time')
  const recentSingle = core.normalizeConfig({ timeGroupsMode: 'recent-single' }, { timeGroupsMode: 'recent-single' })
  assert.equal(core.timeGroupingForView({ viewMode: 'flat' }, recentSingle), true)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: 'w1' }, recentSingle), true)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: null }, recentSingle), false)
  const all = core.normalizeConfig({ timeGroupsMode: 'all' }, { timeGroupsMode: 'all' })
  assert.equal(core.timeGroupingForView({ viewMode: 'flat' }, all), true)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: 'w1' }, all), true)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: null }, all), true, 'all views groups top-level folders by time')
  assert.equal(core.sessionTimeGroupingForView({ viewMode: 'grouped', workspaceId: null }, all), false, 'All workspaces buckets top-level folders by their latest activity, not each session inside them')
  assert.equal(core.sessionTimeGroupingForView({ viewMode: 'flat' }, all), true)
  assert.equal(core.sessionTimeGroupingForView({ viewMode: 'grouped', workspaceId: 'w1' }, all), true)
  const now = new Date(2026, 5, 17, 12).getTime()
  const group = { type: 'folder', title: 'One', rows: [
    { updatedAt: new Date(2026, 5, 17, 9).getTime() },
    { updatedAt: new Date(2026, 4, 20, 9).getTime() },
  ] }
  assert.equal(core.timeGroupForGroup(group, 'updated', now), 'today', 'a folder is bucketed by its existing group sort value (latest activity), not by each child session')
  const recent = core.normalizeConfig({ timeGroupsMode: 'recent' }, { timeGroupsMode: 'recent' })
  assert.equal(core.timeGroupingForView({ viewMode: 'flat' }, recent), true)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: 'w1' }, recent), false)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: null }, recent), false)
  const single = core.normalizeConfig({ timeGroupsMode: 'single' }, { timeGroupsMode: 'single' })
  assert.equal(core.timeGroupingForView({ viewMode: 'flat' }, single), false)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: 'w1' }, single), true)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: null }, single), false)
  const off = core.normalizeConfig({ timeGroupsMode: 'off' }, { timeGroupsMode: 'off' })
  assert.equal(core.timeGroupingForView({ viewMode: 'flat' }, off), false)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: 'w1' }, off), false)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: null }, off), false)
  const disabled = core.normalizeConfig({ timeGroupsRecent: false, timeGroupsSingle: false, timeGroupsCollapsible: false, timeGroupsHideRowTime: false })
  assert.equal(disabled.timeGroupsRecent, false)
  assert.equal(disabled.timeGroupsSingle, false)
  assert.equal(disabled.timeGroupsCollapsible, false)
  assert.equal(disabled.timeGroupsHideRowTime, false)
  assert.equal(disabled.timeGroupsMode, 'off')
  assert.equal(disabled.sessionTimeDisplay, 'always')
  assert.equal(core.timeGroupingForView({ viewMode: 'flat' }, disabled), false)
  assert.equal(core.timeGroupingForView({ viewMode: 'grouped', workspaceId: 'w1' }, disabled), false)
  assert.equal(core.timeGroupCollapseKey('today'), 'time-group:today')
  assert.equal(core.sortLabelKey('visited'), 'more.visited')
  assert.equal(core.sortByForView({ viewMode: 'grouped', workspaceId: 'w1', sortBy: 'updated', workspaceSortBy: { w1: 'visited' } }), 'visited')
  assert.equal(core.sortByForView({ viewMode: 'flat', sortBy: 'created' }), 'created')
})

test('legacy time-group booleans migrate losslessly until the new dropdown is explicitly set', () => {
  const derive = legacy => core.normalizeConfig({ ...core.DEFAULTS, timeGroupsRecent: legacy.recent, timeGroupsSingle: legacy.single, timeGroupsMode: core.DEFAULTS.timeGroupsMode })
  assert.equal(derive({ recent: false, single: false }).timeGroupsMode, 'off')
  assert.equal(derive({ recent: true, single: false }).timeGroupsMode, 'recent')
  assert.equal(derive({ recent: false, single: true }).timeGroupsMode, 'single', 'legacy single-only remains supported internally')
  assert.equal(derive({ recent: false, single: true }).timeGroupsRecent, false, 'legacy values stay inspectable')
  assert.equal(derive({ recent: false, single: true }).timeGroupsSingle, true)
  const explicitLegacyDefaults = core.normalizeConfig(
    { ...core.DEFAULTS, timeGroupsRecent: true, timeGroupsSingle: true },
    { timeGroupsRecent: true, timeGroupsSingle: true },
  )
  assert.equal(explicitLegacyDefaults.timeGroupsMode, 'recent-single', 'explicit old defaults are preserved, not overwritten by the new default')
  assert.equal(core.normalizeConfig({}).timeGroupsMode, 'all', 'fresh configuration uses the new default')
  const keepExplicitNew = core.normalizeConfig(
    { ...core.DEFAULTS, timeGroupsRecent: false, timeGroupsSingle: false, timeGroupsMode: 'recent-single' },
    { timeGroupsMode: 'recent-single', timeGroupsRecent: false, timeGroupsSingle: false },
  )
  assert.equal(keepExplicitNew.timeGroupsMode, 'recent-single', 'an explicit 0.13 choice survives the default change')
  const explicit = core.normalizeConfig({
    ...core.DEFAULTS,
    timeGroupsRecent: false,
    timeGroupsSingle: false,
    timeGroupsMode: 'all',
  }, { timeGroupsMode: 'all' })
  assert.equal(explicit.timeGroupsMode, 'all', 'an explicit new selection wins over old overrides')
  assert.equal(core.resolvedTimeGroupsMode({ timeGroupsMode: 'all', timeGroupsRecent: false }), 'all')
  assert.equal(core.resolvedTimeGroupsMode({ timeGroupsRecent: false, timeGroupsSingle: false }), 'off')
})

test('time dimensions can be enabled independently and produce a stable signature', () => {
  assert.deepEqual(core.TIME_GROUP_DIMENSIONS.map(item => item.bucket), ['today', 'yesterday', 'week', 'month', 'earlier'])
  assert.deepEqual(core.TIME_GROUP_DIMENSIONS.map(item => item.key), [
    'timeGroupToday', 'timeGroupYesterday', 'timeGroupWeek', 'timeGroupMonth', 'timeGroupEarlier',
  ])
  const onlyToday = core.normalizeConfig({
    timeGroupYesterday: false,
    timeGroupWeek: false,
    timeGroupMonth: false,
    timeGroupEarlier: false,
  })
  for (const bucket of ['today', 'yesterday', 'week', 'month', 'earlier']) {
    assert.equal(core.isTimeDimensionEnabled(bucket, onlyToday), bucket === 'today', bucket)
  }
  assert.equal(core.timeDimensionSignature(onlyToday), '10000')
  assert.equal(core.timeDimensionSignature(core.normalizeConfig({})), '10101')
  const now = new Date(2026, 5, 17, 12).getTime()
  const todayRow = { id: 't', updatedAt: new Date(2026, 5, 17, 9).getTime() }
  const monthRow = { id: 'm', updatedAt: new Date(2026, 5, 10, 9).getTime() }
  assert.equal(core.rowTimeDimensionEnabled(todayRow, 'updated', now, onlyToday), true)
  assert.equal(core.rowTimeDimensionEnabled(monthRow, 'updated', now, onlyToday), false)
  assert.equal(core.rowTimeDimensionEnabled({ ...monthRow, visitedAt: now }, 'visited', now, onlyToday), true)
})

test('session time displays merge legacy switches and resolve per row context', () => {
  assert.deepEqual(core.SESSION_TIME_DISPLAY_MODES, ['smart', 'always', 'never', 'hover'])
  const smart = core.normalizeConfig({})
  assert.equal(smart.sessionTimeDisplay, 'smart')
  assert.equal(core.rowTimeDisplayFor(smart, false), 'show')
  assert.equal(core.rowTimeDisplayFor(smart, true), 'smart-hidden')
  const always = core.normalizeConfig({ sessionTimeDisplay: 'always' }, { sessionTimeDisplay: 'always' })
  assert.equal(core.rowTimeDisplayFor(always, true), 'show', 'always overrides grouping-based hiding')
  const never = core.normalizeConfig({ sessionTimeDisplay: 'never' }, { sessionTimeDisplay: 'never' })
  assert.equal(core.rowTimeDisplayFor(never, false), 'never')
  assert.equal(core.rowTimeDisplayFor(never, true), 'never')
  const hover = core.normalizeConfig({ sessionTimeDisplay: 'hover' }, { sessionTimeDisplay: 'hover' })
  assert.equal(core.rowTimeDisplayFor(hover, false), 'hover')
  assert.equal(core.rowTimeDisplayFor(hover, true), 'hover')
  assert.equal(core.normalizeConfig({ showUpdatedAt: false }).sessionTimeDisplay, 'never', 'legacy always-hidden migrates to never')
  assert.equal(core.normalizeConfig({ timeGroupsHideRowTime: false }).sessionTimeDisplay, 'always', 'legacy show-repeated-times migrates to always')
  assert.equal(core.normalizeConfig({ ...core.DEFAULTS, showUpdatedAt: false, sessionTimeDisplay: 'hover' }, { sessionTimeDisplay: 'hover' }).sessionTimeDisplay, 'hover', 'explicit new display wins over legacy overrides')
})

test('settings categories cover every config field once with the four requested tabs', () => {
  assert.deepEqual(core.SETTINGS_CATEGORIES.map(group => group.id), ['general', 'session', 'activity', 'tabs', 'advanced'])
  assert.deepEqual(core.SETTINGS_CATEGORIES.map(group => group.titleKey), [
    'settings.category.general', 'settings.category.session', 'settings.category.activity', 'settings.category.tabs', 'settings.category.advanced',
  ])
  const publicKeys = core.SETTINGS_CATEGORIES.flatMap(group => group.items.map(item => item.key))
  assert.equal(new Set(publicKeys).size, publicKeys.length, 'no setting appears twice in the new page structure')
  assert.ok(publicKeys.includes('sidebarMode'))
  for (const hidden of ['timeGroupsRecent', 'timeGroupsSingle', 'timeGroupsHideRowTime', 'showUpdatedAt']) {
    assert.ok(!publicKeys.includes(hidden), `${hidden} is a legacy field hidden from the redesigned page`)
  }
  assert.deepEqual(new Set(core.CONFIG_FIELDS.map(item => item.key)), new Set(Object.keys(core.DEFAULTS)))
  assert.equal(core.CONFIG_FIELDS.length, 74)
  assert.ok(publicKeys.includes('providerIcons'))
  const advanced = core.SETTINGS_CATEGORIES.find(group => group.id === 'advanced')
  assert.ok(advanced.items.some(item => item.key === 'stableOrder' && item.fold === 'performance'))
  assert.ok(advanced.items.some(item => item.key === 'stopSession' && item.fold === 'compatibility'))
  assert.deepEqual(core.TIME_GROUPS_MODE_OPTIONS, ['off', 'recent', 'recent-single', 'all'])
})
