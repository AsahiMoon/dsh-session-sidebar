import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

let definition
vm.runInNewContext(source, {
  window: { __ModuleLoader__: { load(value) { definition = value } } },
  console,
}, { filename: 'client.js' })

const icon = name => function Icon() { return React.createElement('span', { 'data-icon': name }) }
const primitives = {
  Button: ({ children, ...props }) => React.createElement('button', props, children),
  Switch: ({ checked, label, onChange, disabled }) => React.createElement('button', {
    type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label, disabled,
    onClick: () => onChange(!checked),
  }),
  SegmentedControl: ({ options, value, label }) => React.createElement('div', { 'data-segmented': label },
    options.map(option => React.createElement('button', { key: option.value, 'data-active': option.value === value }, option.label)),
  ),
  Menu: ({ anchor, items }) => React.createElement('span', { 'data-menu': items.length },
    anchor,
    items.map(item => item.type === 'separator'
      ? null
      : React.createElement('span', { key: item.id, 'data-menu-item': item.id },
        item.label,
        item.submenu ? item.submenu.map(child => React.createElement('span', { key: child.id, 'data-menu-item': child.id }, child.label)) : null,
      )),
  ),
  Modal: ({ open, title, description, children, footer }) => open
    ? React.createElement('div', { 'data-modal': title },
      React.createElement('h2', null, title),
      description,
      children,
      footer,
    )
    : null,
  Toast: ({ text }) => React.createElement('div', { 'data-toast': text }, text),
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
  if (id === 'react-dom') return { createPortal: node => node }
  return primitives
})
const core = plugin.__test
const t = (key, vars) => core.translate(key, vars)
const config = core.normalizeConfig({})
const now = Date.now()
const row = {
  id: 'a',
  title: 'Alpha',
  workspaceName: 'One',
  updatedAt: now - 60_000,
  state: {
    running: true,
    childRunning: false,
    childIds: [],
    pending: undefined,
    unread: false,
    live: true,
    labelKey: 'state.running',
    tone: 'running',
  },
  pinnedSession: false,
  folderId: null,
  folderName: '',
}
const view = {
  viewMode: 'grouped',
  sortBy: 'updated',
  filter: 'all',
  workspaceId: null,
  collapsed: {},
  pinnedWorkspaces: [],
  pinnedAreaCollapsed: false,
}
const workspaces = {
  items: [{ workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a'] }],
  archivedSessionIds: [],
  pinnedSessionIds: [],
}
const actions = new Proxy({}, { get: () => () => {} })
const useContextMenu = () => ({ getTriggerProps: () => ({}) })
const derived = {
  rows: [row],
  pinnedRows: [],
  rest: [row],
  counts: { all: 1, running: 1, pending: 0, unread: 0 },
}
const groups = [{
  key: 'workspace:w1', type: 'workspace', title: 'One', workspaceId: 'w1',
  folderId: null, pinned: false, rows: [row], count: 1,
}]

function fakeForm(value = core.DEFAULTS, user = {}) {
  const snapshot = { status: 'ready', value, writable: true, revision: 1, base: {}, user }
  return {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    set: async () => true,
    unset: async () => true,
    mutate: async () => true,
  }
}

test('settings page keeps the master switch and four task-oriented categories with low-frequency folds closed', () => {
  const renderSettings = ({ sidebarMode = 'enhanced', overrides = {}, user = {}, initialCategory } = {}) => renderToStaticMarkup(React.createElement(core.SettingsPage, {
    form: fakeForm({ ...core.DEFAULTS, ...overrides }, user),
    locale: null,
    stores: { view: core.createStore(null, { sidebarMode }) },
    initialCategory,
  }))
  const html = renderSettings()
  for (const text of [
    'Session Control', '插件总开关', '常规与布局', '会话与工作区', '活动会话', '高级设置',
    '侧栏模式', '当前使用增强会话侧栏', '切换到原生侧栏', '默认会话视图', '默认状态筛选', '显示密度',
    '记忆视图及滚动位置', '记住折叠状态',
  ]) assert.ok(html.includes(text), `missing ${text}`)
  for (const option of ['紧凑模式', '标准模式', '宽松模式']) {
    assert.ok(html.includes(`>${option}</option>`), `missing display density option ${option}`)
  }
  assert.ok(html.includes('<option value="compact" selected="">紧凑模式</option>'), 'compact density is the default')
  assert.ok(html.includes('<option value="grouped" selected="">工作区</option>'))
  assert.ok(html.includes('<option value="all" selected="">全部</option>'))
  assert.ok(html.includes('data-dsh-sc-setting="displayDensity"'))
  assert.ok(!html.includes('data-dsh-sc-setting="compact"'), 'legacy compact boolean is replaced by the density select')
  assert.ok(html.includes('data-dsh-sc-settings-master'))
  assert.ok(html.includes('data-dsh-sc-sidebar-mode="enhanced"'))
  assert.equal((html.match(/data-segmented=/g) || []).length, 1, 'one compact category navigation')
  assert.ok(html.includes('data-segmented="设置分类"'))
  assert.ok(html.includes('data-dsh-sc-settings-category="general"'))
  assert.ok(!html.includes('data-dsh-sc-setting="timeGroupsRecent"'))
  assert.ok(!html.includes('data-dsh-sc-setting="timeGroupsSingle"'))
  assert.ok(!html.includes('data-dsh-sc-setting="timeGroupsHideRowTime"'))
  assert.ok(!html.includes('data-dsh-sc-setting="showUpdatedAt"'))
  assert.ok(!html.includes('恢复默认设置'), 'reset lives in Advanced, not the default tab')
  assert.ok(!html.includes('class="dsh-sc-setting-desc"'), 'descriptions are hover tooltips instead of repeated helper rows')

  const session = renderSettings({ initialCategory: 'session' })
  for (const text of [
    '启用全局置顶区', '默认置顶范围', '置顶工作区', '拖拽排序', '隐藏重复置顶对象',
    '全局置顶区域最大高度', '记住置顶区域折叠', '自定义工作区图标', '最近回答预览', '默认展示会话数量',
    '嵌套子文件夹工作区', '时间分组', '时间维度', '今天', '昨天', '本周', '本月', '更早',
    '允许折叠时间分组', '相对时间', '分支标识', '状态筛选栏', '筛选栏数量统计',
  ]) assert.ok(session.includes(text), `missing Session & workspaces text ${text}`)
  for (const option of ['不显示预览', '悬停时显示预览', '最近会话列表内显示预览']) {
    assert.ok(session.includes(`>${option}</option>`), `missing preview option ${option}`)
  }
  assert.ok(session.includes('data-dsh-sc-setting="replyPreviewMode"'))
  assert.ok(session.includes('data-dsh-sc-setting="workspaceIcons"'))
  assert.ok(session.includes('data-dsh-sc-setting="pinKeepGlobalDuplicates"'))
  assert.ok(!session.includes('data-dsh-sc-setting="pinShowWorkspace"'), 'the obsolete subtitle switch is hidden; global pins always show their workspace')
  assert.ok(!session.includes('data-dsh-sc-setting="pinHideDuplicates"'))
  for (const option of ['关闭', '仅最近会话', '最近会话及单独工作区', '所有视图', '智能显示', '始终显示', '始终隐藏', '悬停显示', '自动限制', '120', '180', '260']) {
    assert.ok(session.includes(option), `missing select option ${option}`)
  }
  assert.ok(session.includes('<option value="all" selected="">所有视图</option>'))
  assert.ok(session.includes('<option value="smart" selected="">智能显示</option>'))
  assert.ok(session.includes('<option value="none" selected="">不显示预览</option>'))
  assert.ok(session.includes('<option value="5" selected="">5 条</option>'))

  const activity = renderSettings({ initialCategory: 'activity' })
  for (const text of ['启用活动组件', '显示所属工作区', '完成未读提醒', '显示详细状态', '活动会话显示模式', '自动显示', '始终显示', '完全隐藏', '窄侧边栏状态徽标', '启用活动会话折叠', '记住会话坞折叠状态']) {
    assert.ok(activity.includes(text), `missing Activity text ${text}`)
  }
  assert.ok(activity.includes('data-dsh-sc-setting="dockDisplayMode"'))
  assert.ok(activity.includes('<option value="auto" selected="">自动显示</option>'))

  const advanced = renderSettings({ initialCategory: 'advanced' })
  for (const text of ['高级性能选项', '兼容性选项', '列表顺序稳定模式', '界面动画', '快捷视图切换', '启用当前会话定位按钮', '会话搜索', '右键停止操作', '恢复默认设置']) {
    assert.ok(advanced.includes(text), `missing Advanced text ${text}`)
  }
  assert.ok(advanced.includes('data-dsh-sc-setting="reset"'))
  assert.equal((advanced.match(/data-dsh-sc-settings-fold=/g) || []).length, 2)
  assert.ok(!/<details[^>]*\bopen\b/.test(advanced), 'low-frequency advanced groups start collapsed')

  const nativeHtml = renderSettings({ sidebarMode: 'native' })
  assert.ok(nativeHtml.includes('data-dsh-sc-sidebar-mode="native"'))
  assert.ok(nativeHtml.includes('当前使用 DSH 原生工作区浏览器'))
  assert.ok(nativeHtml.includes('恢复增强侧栏'))
})

test('settings children follow their parent switches inside the new categories and restore with them', () => {
  const renderSettings = (overrides, initialCategory, user = {}) => renderToStaticMarkup(React.createElement(core.SettingsPage, {
    form: fakeForm({ ...core.DEFAULTS, ...overrides }, user),
    locale: null,
    stores: { view: core.createStore(null, { sidebarMode: 'enhanced' }) },
    initialCategory,
  }))
  const listOff = renderSettings({ showFilters: false }, 'session')
  assert.ok(listOff.includes('data-dsh-sc-setting="showFilters"'))
  assert.ok(!listOff.includes('data-dsh-sc-setting="showCounts"'))
  const listOn = renderSettings({ showFilters: true }, 'session')
  assert.ok(listOn.includes('data-dsh-sc-setting="showCounts"'))
  const groupingOff = renderSettings({ timeGroupsMode: 'off' }, 'session', { timeGroupsMode: 'off' })
  assert.ok(groupingOff.includes('data-dsh-sc-setting="timeGroupsMode"'))
  assert.ok(!groupingOff.includes('data-dsh-sc-setting="timeGroupsCollapsible"'), 'collapsible time groups hide when grouping is off')
  assert.ok(!groupingOff.includes('data-dsh-sc-setting="timeGroupDimensions"'), 'dimension toggles hide when grouping is off')
  assert.ok(groupingOff.includes('data-dsh-sc-setting="sessionTimeDisplay"'), 'session time remains independently configurable when grouping is off')
  const groupingOn = renderSettings({}, 'session')
  assert.ok(groupingOn.includes('data-dsh-sc-setting="timeGroupsCollapsible"'))
  assert.ok(groupingOn.includes('data-dsh-sc-setting="timeGroupDimensions"'))

  const pinsOff = renderSettings({ pinSessions: false }, 'session')
  assert.ok(pinsOff.includes('data-dsh-sc-setting="pinSessions"'))
  for (const key of ['pinMode', 'pinWorkspaces', 'pinDragSort', 'pinKeepGlobalDuplicates', 'pinMaxHeight', 'pinPersistCollapsed']) {
    assert.ok(!pinsOff.includes(`data-dsh-sc-setting="${key}"`), `${key} should hide when pins are off`)
  }
  const pinsRestored = renderSettings({ pinSessions: true }, 'session')
  for (const key of ['pinMode', 'pinWorkspaces', 'pinDragSort', 'pinKeepGlobalDuplicates', 'pinMaxHeight', 'pinPersistCollapsed']) {
    assert.ok(pinsRestored.includes(`data-dsh-sc-setting="${key}"`), `${key} should restore when pins return`)
  }
  const pinsRememberOff = renderSettings({ pinSessions: true, rememberCollapsed: false }, 'session')
  assert.ok(!pinsRememberOff.includes('data-dsh-sc-setting="pinPersistCollapsed"'))

  const quickOff = renderSettings({ locateCurrentSession: false, stopSession: false }, 'advanced')
  for (const key of ['locateSwitchWorkspace', 'locateExpandCollapsed', 'confirmStop', 'hideUnavailableStop']) {
    assert.ok(!quickOff.includes(`data-dsh-sc-setting="${key}"`), `${key} should hide under its disabled parent`)
  }
  assert.ok(quickOff.includes('data-dsh-sc-setting="sessionSearch"'))
  const quickRestored = renderSettings({ locateCurrentSession: true, stopSession: true }, 'advanced')
  for (const key of ['locateSwitchWorkspace', 'locateExpandCollapsed', 'confirmStop', 'hideUnavailableStop']) {
    assert.ok(quickRestored.includes(`data-dsh-sc-setting="${key}"`), `${key} should restore with its parent`)
  }

  const advancedOff = renderSettings({ dockEnabled: false, rememberCollapsed: false }, 'activity')
  assert.ok(advancedOff.includes('data-dsh-sc-setting="dockEnabled"'))
  for (const key of ['dockCounts', 'dockDisplayMode', 'dockNarrowBadge', 'collapseDock', 'dockPersistCollapsed']) {
    assert.ok(!advancedOff.includes(`data-dsh-sc-setting="${key}"`), `${key} hides when the activity component is off`)
  }
  assert.ok(renderSettings({}, 'advanced').includes('data-dsh-sc-setting="stableOrder"'))
  const advancedRestored = renderSettings({ dockEnabled: true, collapseDock: true, rememberCollapsed: true }, 'activity')
  for (const key of ['dockCounts', 'dockDisplayMode', 'dockNarrowBadge', 'collapseDock', 'dockPersistCollapsed']) {
    assert.ok(advancedRestored.includes(`data-dsh-sc-setting="${key}"`))
  }
})

test('pin menu row offers two independent scope buttons with active labels and icons', () => {
  const renderMenu = ({ pinned = [], values = {}, viewOverrides = {} } = {}) => {
    const viewStore = core.createStore(null, { ...view, pinnedOrder: [], pinScopes: {}, ...viewOverrides })
    const toastStore = core.createStore(null, { message: null, tone: 'info', seq: 0 })
    const list = { getSnapshot: () => ({ pinnedSessionIds: pinned }), subscribe: () => () => {} }
    return renderToStaticMarkup(React.createElement(core.PinMenuItem, {
      sessionId: 'a',
      useMenuOpenState: () => [true, () => {}],
      scForm: fakeForm({ ...core.DEFAULTS, ...values }),
      scLocale: null,
      scServices: {
        workspaces: { list },
        uiWorkspace: { pinSession: async () => {}, unpinSession: async () => {} },
      },
      scStores: { view: viewStore, toast: toastStore },
    }))
  }

  const defaultRow = renderMenu()
  assert.ok(defaultRow.includes('data-dsh-sc-pin-menu-row'))
  assert.ok(defaultRow.includes('data-dsh-sc-pin-menu-scope="workspace"'))
  assert.ok(defaultRow.includes('data-dsh-sc-pin-menu-scope="global"'))
  assert.ok(defaultRow.includes('置顶到工作区') && defaultRow.includes('置顶到全局'))
  assert.equal((defaultRow.match(/role="menuitem"/g) || []).length, 2)
  assert.ok(defaultRow.includes('data-icon="workspace-tree"') && defaultRow.includes('data-icon="pin"'), 'workspace and global buttons use distinct icons')

  const globalRow = renderMenu({ pinned: ['a'], viewOverrides: { pinScopes: { a: 'global' } } })
  assert.ok(globalRow.includes('取消全局置顶') && globalRow.includes('置顶到工作区'))
  assert.ok(globalRow.includes('aria-pressed="true"') && globalRow.includes('aria-pressed="false"'))
  const workspaceRow = renderMenu({ pinned: ['a'], viewOverrides: { pinScopes: { a: 'workspace' } } })
  assert.ok(workspaceRow.includes('置顶到全局') && workspaceRow.includes('取消工作区内置顶'))
  const bothRow = renderMenu({ pinned: ['a'], viewOverrides: { pinScopes: { a: 'both' } } })
  assert.ok(bothRow.includes('取消全局置顶') && bothRow.includes('取消工作区内置顶'))
  assert.ok(!bothRow.includes('radiogroup'))

  assert.equal(renderMenu({ values: { pinSessions: false } }), '')
  assert.equal(renderMenu({ values: { enabled: false } }), '')
})

test('pin menu row disappears in native/fallback modes and for denied or archived sessions', () => {
  const renderMenu = ({ values = {}, viewOverrides = {}, runtimeFallback = false, allowed = true, archived = [] } = {}) => {
    const viewStore = core.createStore(null, { ...view, pinnedOrder: [], pinScopes: {}, ...viewOverrides })
    const toastStore = core.createStore(null, { message: null, tone: 'info', seq: 0 })
    const runtimeStore = core.createStore(null, { fallbackNative: runtimeFallback })
    const list = { getSnapshot: () => ({ pinnedSessionIds: [], archivedSessionIds: archived }), subscribe: () => () => {} }
    return renderToStaticMarkup(React.createElement(core.PinMenuItem, {
      sessionId: 'a',
      useMenuOpenState: () => [true, () => {}],
      scForm: fakeForm({ ...core.DEFAULTS, ...values }),
      scLocale: null,
      scServices: {
        workspaces: { list },
        uiWorkspace: { pinSession: async () => {}, unpinSession: async () => {} },
        pinAllowed: () => allowed,
      },
      scStores: { view: viewStore, toast: toastStore, runtime: runtimeStore },
    }))
  }
  const defaultMenu = renderMenu()
  assert.ok(defaultMenu.includes('置顶到工作区') && defaultMenu.includes('置顶到全局'))
  assert.equal(renderMenu({ viewOverrides: { sidebarMode: 'native' } }), '')
  assert.equal(renderMenu({ runtimeFallback: true }), '')
  assert.equal(renderMenu({ allowed: false }), '')
  assert.equal(renderMenu({ archived: ['a'] }), '')
})

test('daily sidebar renders workspace switcher, filters, more menu, and session rows', () => {
  const html = renderToStaticMarkup(React.createElement(core.DailySidebar, {
    config, view, folders: { folders: [] }, selection: { active: false, ids: [] },
    derived, groups, currentStore: core.createCurrentSessionStore('a'), t, actions, useContextMenu, now,
    compact: false, animations: true, workspaces,
  }))
  for (const text of ['全部 1', '运行中 1', '待确认 0', '未读 0', 'Alpha', 'One', '更多操作']) {
    assert.ok(html.includes(text), `missing ${text}`)
  }
  for (const text of ['按工作区分组', '全局平铺', '最近活动时间', '创建时间', '新建文件夹', '已归档会话', '多选模式']) {
    assert.ok(html.includes(text), `missing More menu row ${text}`)
  }
  assert.ok(html.includes('data-icon="check"'), 'the active view and sort options should be marked')
  assert.ok(!html.includes('dsh-sc-view-switch-row'), 'the old full-row text switch is gone')
  assert.ok(html.includes('dsh-sc-topbar-view-toggle'))
  assert.ok(!html.includes('dsh-sc-view-switch'))
  assert.ok(html.includes('dsh-sc-filter-tabs'))
  assert.ok(html.includes('aria-label="当前：工作区 · 点击切换到最近会话"'))
  assert.ok(html.includes('data-dsh-sc-view-toggle="grouped"'))
  assert.ok(!html.includes('role="tab"'), 'custom switchers must not trigger theme-wide tab overrides')
  assert.ok(!html.includes('aria-selected="true"'), 'custom switchers must not trigger theme-wide tab overrides')
  assert.ok(html.includes('data-icon="workspace-tree"'))
  assert.ok(html.includes('data-icon="loading-outline"') && html.includes('data-icon="clock"') && html.includes('data-icon="mail-unread"'), 'the three non-All filters use semantic status icons')
})

test('dock display modes: auto hides when idle, always keeps one title row, hidden never renders', () => {
  const auto = renderToStaticMarkup(React.createElement(core.Dock, {
    config, rows: [], collapsed: false, onToggle: () => {}, onOpen: () => {}, t, now, wide: true,
  }))
  assert.equal(auto, '', 'auto mode renders nothing without active work')
  const always = renderToStaticMarkup(React.createElement(core.Dock, {
    config: { ...config, dockDisplayMode: 'always' }, rows: [], collapsed: false, onToggle: () => {}, onOpen: () => {}, t, now, wide: true,
  }))
  assert.ok(always.includes('data-dsh-sc-dock-empty'))
  assert.ok(always.includes('活动会话'))
  assert.ok(!always.includes('暂无活动会话'), 'always-idle shows only the one-line title, not an empty message')
  assert.ok(!always.includes('dsh-sc-dock-toggle'), 'an idle title row has no fold button')
  assert.equal(renderToStaticMarkup(React.createElement(core.Dock, {
    config: { ...config, dockDisplayMode: 'hidden' }, rows: [row], collapsed: false, onToggle: () => {}, onOpen: () => {}, t, now, wide: true,
  })), '')
  assert.equal(renderToStaticMarkup(React.createElement(core.Dock, {
    config: { ...config, dockEnabled: false }, rows: [row], collapsed: false, onToggle: () => {}, onOpen: () => {}, t, now, wide: true,
  })), '')
})

test('a duplicated global pin keeps only one current-row highlight', () => {
  const pinnedRow = { ...row, id: 'a', pinnedSession: true, workspaceName: 'One' }
  const html = renderToStaticMarkup(React.createElement(core.DailySidebar, {
    config: { ...config, pinKeepGlobalDuplicates: true, pinShowWorkspace: true },
    view: { ...view, viewMode: 'flat', pinScopes: { a: 'global' } },
    folders: { folders: [] },
    selection: { active: false, ids: [] },
    derived: { ...derived, rows: [pinnedRow], pinnedRows: [pinnedRow], rest: [] },
    groups: [],
    globalPinnedRows: [pinnedRow],
    pinnedCollapsed: false,
    visibleRows: [pinnedRow],
    currentStore: core.createCurrentSessionStore('a'),
    t,
    actions,
    useContextMenu,
    now,
    compact: false,
    animations: true,
    workspaces,
  }))
  assert.equal((html.match(/data-session-id="a"/g) || []).length, 2)
  assert.equal((html.match(/dsh-sc-row is-current/g) || []).length, 1)
})

test('collapsed sidebar regions hide rows but keep their headers and status hints', () => {
  const html = renderToStaticMarkup(React.createElement(core.DailySidebar, {
    config,
    view: { ...view, workspacesCollapsed: true, pinnedAreaCollapsed: true, collapsed: { 'workspace:w1': true } },
    folders: { folders: [] },
    selection: { active: false, ids: [] },
    derived: { ...derived, pinnedRows: [row] },
    groups,
    currentStore: core.createCurrentSessionStore('a'),
    t,
    actions,
    useContextMenu,
    now,
    compact: false,
    animations: true,
    workspaces,
  }))
  assert.ok(!html.includes('dsh-sc-workspace-region-head'))
  assert.ok(html.includes('dsh-sc-workspace-collapse-toggle'))
  assert.ok(html.indexOf('dsh-sc-workspace-collapse-toggle') < html.indexOf('dsh-sc-workspace-btn'))
  assert.ok(html.includes('aria-expanded="false"'))
  assert.ok(html.includes('展开工作区'))
  assert.ok(html.includes('展开全局置顶'))
  assert.ok(html.includes('dsh-sc-status-hints'))
  assert.ok(html.includes('dsh-sc-collapse is-collapsed'))
  assert.ok(html.includes('aria-hidden="true"'))
  assert.ok(html.includes('inert'), 'collapsed rows should not remain interactive')
  assert.ok(html.includes('dsh-sc-chevron is-collapsed'))
  assert.ok(!html.includes('dsh-sc-row-title'), 'initially collapsed regions leave hidden rows unmounted')
})

test('global pinned area sits above the workspace switcher with a workspace subtitle, no repeated pin action, and hidden default time', () => {
  const pinnedRow = { ...row, pinnedSession: true, workspaceName: 'One' }
  const html = renderToStaticMarkup(React.createElement(core.DailySidebar, {
    config,
    view,
    folders: { folders: [] },
    selection: { active: false, ids: [] },
    derived: { ...derived, rows: [pinnedRow], pinnedRows: [pinnedRow], rest: [] },
    groups: [],
    globalPinnedRows: [pinnedRow],
    pinnedCollapsed: false,
    visibleRows: [],
    currentStore: core.createCurrentSessionStore(null),
    t,
    actions,
    useContextMenu,
    now,
    compact: false,
    animations: true,
    workspaces,
  }))
  assert.ok(html.includes('dsh-sc-pinned-section'))
  assert.ok(html.indexOf('dsh-sc-pinned-section') < html.indexOf('dsh-sc-topbar'))
  assert.ok(html.includes('全局置顶'))
  assert.ok(html.includes('dsh-sc-row-ws'))
  assert.ok(html.includes('>One<'))
  assert.ok(html.includes('data-dsh-sc-time-hidden=""'), 'smart time strategy hides concrete time on pinned rows')
  assert.ok(html.includes('data-dsh-sc-time-display="smart-hidden"'))
  assert.ok(html.includes('data-dsh-sc-row-pin="global"') && html.includes('data-dsh-sc-row-pin="workspace"'),
    'pinned rows keep direct independent pin controls, with the active state visible')
  assert.ok(html.includes('dsh-sc-row-more'), 'the hover-revealed menu remains available for unpin and scope actions')
  assert.ok(html.includes('运行中'))
  assert.ok(html.includes('max-height:min(32vh, 220px)'))
})

test('workspace pin mode has no global pinned area and keeps pinned rows first in their group', () => {
  const pinnedRow = { ...row, id: 'pinned-row', title: 'Pinned', pinnedSession: true, workspaceName: 'One' }
  const normalRow = { ...row, id: 'normal-row', title: 'Beta', pinnedSession: false, workspaceName: 'One' }
  const group = { ...groups[0], rows: [pinnedRow, normalRow], count: 2 }
  const html = renderToStaticMarkup(React.createElement(core.DailySidebar, {
    config,
    view: { ...view, pinScopes: { 'pinned-row': 'workspace' } },
    folders: { folders: [] },
    selection: { active: false, ids: [] },
    derived: { ...derived, rows: [pinnedRow, normalRow], pinnedRows: [pinnedRow], rest: [normalRow] },
    groups: [group],
    globalPinnedRows: [],
    pinnedCollapsed: false,
    visibleRows: [pinnedRow, normalRow],
    currentStore: core.createCurrentSessionStore(null),
    t,
    actions,
    useContextMenu,
    now,
    compact: false,
    animations: true,
    workspaces,
  }))
  assert.ok(!html.includes('dsh-sc-pinned-section'))
  assert.ok(html.includes('dsh-sc-pinned-item'))
  assert.ok(html.includes('draggable="true"'))
  assert.ok(html.indexOf('data-session-id="pinned-row"') < html.indexOf('data-session-id="normal-row"'))
})

test('collapse settings remove fold controls and force collapsed regions open', () => {
  const lockedView = { ...view, workspacesCollapsed: true, pinnedAreaCollapsed: true, collapsed: { 'workspace:w1': true } }
  const lockedConfig = core.normalizeConfig({
    collapseWorkspaces: false,
    collapseIndividualWorkspaces: false,
    collapsePinned: false,
    collapseDock: false,
  })
  const html = renderToStaticMarkup(React.createElement(core.DailySidebar, {
    config: lockedConfig,
    view: lockedView,
    folders: { folders: [] },
    selection: { active: false, ids: [] },
    derived: { ...derived, pinnedRows: [row] },
    groups,
    currentStore: core.createCurrentSessionStore('a'),
    t,
    actions,
    useContextMenu,
    now,
    compact: false,
    animations: true,
    workspaces,
  }))
  assert.ok(html.includes('Alpha'))
  assert.ok(!html.includes('dsh-sc-workspace-region-head'))
  assert.ok(!html.includes('aria-label="折叠全局置顶"'))
  assert.ok(!html.includes('aria-label="折叠工作区"'))
  assert.ok(html.includes('is-static'))

  const dock = renderToStaticMarkup(React.createElement(core.Dock, {
    config: lockedConfig, rows: [row], collapsed: true, onToggle: () => {}, onOpen: () => {}, t, now, wide: true,
  }))
  assert.ok(dock.includes('Alpha'))
  assert.ok(!dock.includes('dsh-sc-dock-toggle'))
  assert.ok(dock.includes('data-dsh-sc-dock'))

  const foldedDock = renderToStaticMarkup(React.createElement(core.Dock, {
    config, rows: [row], collapsed: true, onToggle: () => {}, onOpen: () => {}, t, now, wide: true,
  }))
  assert.ok(!foldedDock.includes('Alpha'), 'an initially collapsed dock does not mount hidden rows')
  assert.ok(!foldedDock.includes('dsh-sc-dock-row'))
  assert.ok(foldedDock.includes('dsh-sc-collapse is-collapsed'))
  assert.ok(foldedDock.includes('dsh-sc-chevron is-collapsed'))
  assert.ok(foldedDock.includes('aria-hidden="true"'))
  assert.ok(foldedDock.includes('inert'))
})

test('dock, row, and dialogs render without throwing', () => {
  const dock = renderToStaticMarkup(React.createElement(core.Dock, {
    config, rows: [row], collapsed: false, onToggle: () => {}, onOpen: () => {}, t, now, wide: true,
  }))
  assert.ok(dock.includes('活动会话'))
  assert.ok(dock.includes('Alpha'))

  const sessionRow = renderToStaticMarkup(React.createElement(core.SidebarNowContext.Provider, { value: now },
    React.createElement(core.SessionRow, {
      row, config, t, current: false, selection: { active: false, ids: [] },
      onToggleSelect: () => {}, onOpen: () => {}, onPin: () => {}, onArchive: () => {},
      onMove: () => {}, useContextMenu, showWorkspace: true,
      folders: [],
    })))
  assert.ok(sessionRow.includes('Alpha'))
  assert.ok(sessionRow.includes('运行中'))

  const confirm = renderToStaticMarkup(React.createElement(core.ConfirmDialog, {
    request: { sessionId: 'a', title: 'Alpha', childIds: ['x', 'y'], mainRunning: true },
    t, onConfirm: () => {}, onCancel: () => {},
  }))
  assert.ok(confirm.includes('停止运行？'))
  assert.ok(confirm.includes('2'))
  assert.ok(confirm.includes('停止其 2 个运行中的子智能体'))
  assert.ok(confirm.includes('停止运行'))
  assert.ok(!confirm.includes('清除该会话待处理的排队消息'))

  const confirmNoChildren = renderToStaticMarkup(React.createElement(core.ConfirmDialog, {
    request: { sessionId: 'a', title: 'Alpha', childIds: [], mainRunning: true },
    t, onConfirm: () => {}, onCancel: () => {},
  }))
  assert.ok(confirmNoChildren.includes('停止运行？'))
  assert.ok(confirmNoChildren.includes('主会话当前运行'))
  assert.ok(!confirmNoChildren.includes('清除该会话待处理的排队消息'))
  assert.ok(!confirmNoChildren.includes('个子智能体'))

  const confirmChildrenOnly = renderToStaticMarkup(React.createElement(core.ConfirmDialog, {
    request: { sessionId: 'a', title: 'Alpha', childIds: ['x'], mainRunning: false },
    t, onConfirm: () => {}, onCancel: () => {},
  }))
  assert.ok(confirmChildrenOnly.includes('停止运行？'))
  assert.ok(confirmChildrenOnly.includes('主会话当前未运行'))
  assert.ok(confirmChildrenOnly.includes('1 个运行中的子智能体'))

  const confirmSubagent = renderToStaticMarkup(React.createElement(core.ConfirmDialog, {
    request: {
      sessionId: 'a', title: 'Alpha', mainRunning: false, targetIsSubagent: true, targetRunning: true,
      descendantIds: ['x', 'y'], subagentIds: ['a', 'x', 'y'],
    },
    t, onConfirm: () => {}, onCancel: () => {},
  }))
  assert.ok(confirmSubagent.includes('停止运行？'))
  assert.ok(confirmSubagent.includes('将中断子智能体「Alpha」当前运行'))
  assert.ok(confirmSubagent.includes('2 个运行中的后代子智能体'))

  const folder = renderToStaticMarkup(React.createElement(core.FolderDialog, {
    open: true, t, onClose: () => {}, onCreate: () => {},
  }))
  assert.ok(folder.includes('新建文件夹'))

  const archived = renderToStaticMarkup(React.createElement(core.ArchivedDialog, {
    open: true, t, rows: [{ id: 'g', title: 'Old', workspaceName: 'One', updatedAt: now }],
    onRestore: () => {}, onClose: () => {},
  }))
  assert.ok(archived.includes('已归档会话'))
  assert.ok(archived.includes('Old'))
})
