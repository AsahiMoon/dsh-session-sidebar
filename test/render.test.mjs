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

function fakeForm(value = core.DEFAULTS) {
  const snapshot = { status: 'ready', value, writable: true, revision: 1, base: {}, user: {} }
  return {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    set: async () => true,
    unset: async () => true,
    mutate: async () => true,
  }
}

test('settings page renders every required group and the reset action', () => {
  const renderSettings = sidebarMode => renderToStaticMarkup(React.createElement(core.SettingsPage, {
    form: fakeForm(),
    locale: null,
    stores: { view: core.createStore(null, { sidebarMode }) },
  }))
  const html = renderSettings('enhanced')
  for (const text of ['Session Control', '基础设置', '侧栏模式', '当前使用增强会话侧栏', '切换到原生侧栏', '会话列表', '最近会话视图启用时间分组', '单独工作区启用时间分组', '时间分组支持折叠', '隐藏会话行重复时间', '当前会话定位', '启用当前会话定位按钮', '定位时自动切换工作区', '定位时自动展开折叠区域', '置顶管理', '区域折叠', '进行中会话坞', '会话停止操作', '配置管理', '恢复默认设置', '插件总开关', '完成未读提醒', '启用停止会话', '停止前二次确认', '隐藏不可用的停止操作', '启用会话置顶', '置顶范围', '全局置顶', '工作区内置顶', '自动推荐', '显示所属工作区名称', '启用拖拽排序', '记住置顶区域折叠状态', '隐藏普通列表中的重复置顶会话', '全局置顶区域最大高度', '自动限制', '120 px', '180 px', '260 px', '启用工作区区域折叠', '启用独立工作区折叠', '启用功能区域折叠', '启用插件区域折叠', '启用置顶区域折叠', '启用进行中会话坞折叠', '记住折叠状态']) {
    assert.ok(html.includes(text), `missing ${text}`)
  }
  assert.ok(html.includes('data-dsh-sc-sidebar-mode="enhanced"'))
  assert.equal((html.match(/role="switch"/g) || []).length, 36)
  assert.equal((html.match(/data-segmented=/g) || []).length, 2)
  const nativeHtml = renderSettings('native')
  assert.ok(nativeHtml.includes('data-dsh-sc-sidebar-mode="native"'))
  assert.ok(nativeHtml.includes('当前使用 DSH 原生工作区浏览器'))
  assert.ok(nativeHtml.includes('恢复增强侧栏'))
})

test('pin menu row offers one action and a compact default scope selector', () => {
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
  assert.ok(defaultRow.includes('置顶会话'))
  assert.ok(defaultRow.includes('>项目</button>'))
  assert.ok(defaultRow.includes('dsh-sc-pin-scope-option is-active">全局</button>'))
  assert.equal((defaultRow.match(/role="menuitem"/g) || []).length, 1)

  const workspaceDefault = renderMenu({ values: { pinMode: 'workspace' } })
  assert.ok(workspaceDefault.includes('dsh-sc-pin-scope-option is-active">项目</button>'))

  const autoGrouped = renderMenu({ values: { pinMode: 'auto' }, viewOverrides: { viewMode: 'grouped' } })
  assert.ok(autoGrouped.includes('dsh-sc-pin-scope-option is-active">项目</button>'))
  const autoFlat = renderMenu({ values: { pinMode: 'auto' }, viewOverrides: { viewMode: 'flat' } })
  assert.ok(autoFlat.includes('dsh-sc-pin-scope-option is-active">全局</button>'))

  const pinnedRow = renderMenu({ pinned: ['a'] })
  assert.ok(pinnedRow.includes('取消置顶'))
  assert.ok(!pinnedRow.includes('置顶会话'))
  assert.ok(!pinnedRow.includes('radiogroup'))
  assert.ok(!pinnedRow.includes('dsh-sc-pin-scope-option'))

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
  assert.ok(renderMenu().includes('置顶会话'))
  assert.equal(renderMenu({ viewOverrides: { sidebarMode: 'native' } }), '')
  assert.equal(renderMenu({ runtimeFallback: true }), '')
  assert.equal(renderMenu({ allowed: false }), '')
  assert.equal(renderMenu({ archived: ['a'] }), '')
})

test('daily sidebar renders workspace switcher, filters, more menu, and session rows', () => {
  const html = renderToStaticMarkup(React.createElement(core.DailySidebar, {
    config, view, folders: { folders: [] }, selection: { active: false, ids: [] },
    derived, groups, currentSessionId: 'a', t, actions, useContextMenu, now,
    compact: false, animations: true, workspaces,
  }))
  for (const text of ['全部 1', '运行中 1', '待确认 0', '未读 0', 'Alpha', 'One', '更多操作']) {
    assert.ok(html.includes(text), `missing ${text}`)
  }
  for (const text of ['按工作区分组', '全局平铺', '最近活动时间', '创建时间', '新建文件夹', '已归档会话', '多选模式']) {
    assert.ok(html.includes(text), `missing More menu row ${text}`)
  }
  assert.ok(html.includes('data-icon="check"'), 'the active view and sort options should be marked')
  assert.ok(html.includes('dsh-sc-view-switch-row'))
  assert.ok(html.includes('dsh-sc-view-switch'))
  assert.ok(html.includes('dsh-sc-filter-tabs'))
  assert.ok(html.includes('aria-label="会话视图切换"'))
  assert.ok(html.includes('aria-pressed="true"'))
  assert.ok(!html.includes('role="tab"'), 'custom switchers must not trigger theme-wide tab overrides')
  assert.ok(!html.includes('aria-selected="true"'), 'custom switchers must not trigger theme-wide tab overrides')
  assert.ok(html.includes('>工作区</span>'))
  assert.ok(html.includes('>最近会话</span>'))
  assert.ok(html.includes('data-icon="folder-open"'))
  assert.ok(html.includes('data-icon="clock"'))
})

test('compact dock renders nothing when empty or disabled', () => {
  assert.equal(renderToStaticMarkup(React.createElement(core.Dock, {
    config, rows: [], collapsed: false, onToggle: () => {}, onOpen: () => {}, t, now, wide: true,
  })), '')
  assert.equal(renderToStaticMarkup(React.createElement(core.Dock, {
    config: { ...config, dockEnabled: false }, rows: [row], collapsed: false, onToggle: () => {}, onOpen: () => {}, t, now, wide: true,
  })), '')
})

test('a duplicated global pin keeps only one current-row highlight', () => {
  const pinnedRow = { ...row, id: 'a', pinnedSession: true, workspaceName: 'One' }
  const html = renderToStaticMarkup(React.createElement(core.DailySidebar, {
    config: { ...config, pinHideDuplicates: false, pinShowWorkspace: true },
    view: { ...view, viewMode: 'flat', pinScopes: { a: 'global' } },
    folders: { folders: [] },
    selection: { active: false, ids: [] },
    derived: { ...derived, rows: [pinnedRow], pinnedRows: [pinnedRow], rest: [] },
    groups: [],
    globalPinnedRows: [pinnedRow],
    pinnedCollapsed: false,
    visibleRows: [pinnedRow],
    currentSessionId: 'a',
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
    currentSessionId: 'a',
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
  assert.ok(html.includes('dsh-sc-row-title'), 'rows stay mounted so collapse and expand can animate')
})

test('global pinned area sits above the workspace switcher and shows workspace and time in its subtitle', () => {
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
    currentSessionId: null,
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
  assert.ok(html.includes('dsh-sc-meta-sep'))
  assert.ok(html.includes('>·<'))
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
    currentSessionId: null,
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
  assert.ok(html.indexOf('title="Pinned"') < html.indexOf('title="Beta"'))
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
    currentSessionId: 'a',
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
  assert.ok(foldedDock.includes('Alpha'), 'collapsed dock rows stay mounted for animation')
  assert.ok(foldedDock.includes('dsh-sc-collapse is-collapsed'))
  assert.ok(foldedDock.includes('dsh-sc-chevron is-collapsed'))
  assert.ok(foldedDock.includes('aria-hidden="true"'))
  assert.ok(foldedDock.includes('inert'))
})

test('dock, row, and dialogs render without throwing', () => {
  const dock = renderToStaticMarkup(React.createElement(core.Dock, {
    config, rows: [row], collapsed: false, onToggle: () => {}, onOpen: () => {}, t, now, wide: true,
  }))
  assert.ok(dock.includes('进行中'))
  assert.ok(dock.includes('Alpha'))

  const sessionRow = renderToStaticMarkup(React.createElement(core.SessionRow, {
    row, config, t, current: false, selection: { active: false, ids: [] },
    onToggleSelect: () => {}, onOpen: () => {}, onPin: () => {}, onArchive: () => {},
    onMove: () => {}, useContextMenu, showWorkspace: true,
    folders: [], now,
  }))
  assert.ok(sessionRow.includes('Alpha'))
  assert.ok(sessionRow.includes('运行中'))

  const confirm = renderToStaticMarkup(React.createElement(core.ConfirmDialog, {
    request: { sessionId: 'a', title: 'Alpha', childIds: ['x', 'y'], mainRunning: true },
    t, onConfirm: () => {}, onCancel: () => {},
  }))
  assert.ok(confirm.includes('停止会话？'))
  assert.ok(confirm.includes('2'))
  assert.ok(confirm.includes('清除该会话待处理的排队消息'))

  const confirmNoChildren = renderToStaticMarkup(React.createElement(core.ConfirmDialog, {
    request: { sessionId: 'a', title: 'Alpha', childIds: [], mainRunning: true },
    t, onConfirm: () => {}, onCancel: () => {},
  }))
  assert.ok(confirmNoChildren.includes('停止会话？'))
  assert.ok(confirmNoChildren.includes('清除该会话待处理的排队消息'))
  assert.ok(!confirmNoChildren.includes('个子智能体'))

  const confirmChildrenOnly = renderToStaticMarkup(React.createElement(core.ConfirmDialog, {
    request: { sessionId: 'a', title: 'Alpha', childIds: ['x'], mainRunning: false },
    t, onConfirm: () => {}, onCancel: () => {},
  }))
  assert.ok(confirmChildrenOnly.includes('停止会话？'))
  assert.ok(confirmChildrenOnly.includes('主会话当前未运行'))
  assert.ok(confirmChildrenOnly.includes('1 个子智能体'))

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
