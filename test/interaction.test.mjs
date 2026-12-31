import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'

const here = path.dirname(fileURLToPath(import.meta.url))
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
globalThis.window = dom.window
globalThis.document = dom.window.document
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
globalThis.HTMLElement = dom.window.HTMLElement
globalThis.Node = dom.window.Node
globalThis.MutationObserver = dom.window.MutationObserver
globalThis.requestAnimationFrame = callback => setTimeout(callback, 0)
globalThis.cancelAnimationFrame = id => clearTimeout(id)
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
let definition
vm.runInNewContext(source, {
  window: { __ModuleLoader__: { load(value) { definition = value } } },
  console,
  setInterval,
  clearInterval,
  setTimeout,
  clearTimeout,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
  MutationObserver: globalThis.MutationObserver,
  document: globalThis.document,
  localStorage: dom.window.localStorage,
}, { filename: 'client.js' })

const icon = name => function Icon() { return React.createElement('span', { 'data-icon': name }) }
const primitives = {
  Button: ({ children, ...props }) => React.createElement('button', { type: 'button', ...props }, children),
  Switch: ({ checked, label, onChange, disabled }) => React.createElement('button', {
    type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label, disabled,
    onClick: () => onChange(!checked),
  }),
  SegmentedControl: ({ options, value, onChange, label }) => React.createElement('div', { 'data-segmented': label },
    options.map(option => React.createElement('button', {
      key: option.value, type: 'button', 'data-active': option.value === value,
      onClick: () => onChange(option.value),
    }, option.label)),
  ),
  Menu: ({ open, anchor, items, onSelect }) => React.createElement('div', null,
    anchor,
    open ? React.createElement('div', { 'data-menu-popup': true },
      items.map(item => {
        if (item.type === 'separator') return null
        if (item.submenu) {
          return React.createElement('div', { key: item.id },
            item.submenu.map(child => React.createElement('button', {
              key: child.id, type: 'button', onClick: () => onSelect?.(child.id),
            }, child.label)),
          )
        }
        return React.createElement('button', {
          key: item.id, type: 'button', onClick: () => onSelect?.(item.id),
        }, item.label)
      }),
    ) : null,
  ),
  Modal: ({ open, title, children, footer }) => open
    ? React.createElement('div', { 'data-modal': title }, React.createElement('h2', null, title), children, footer)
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
const rows = [
  {
    id: 'a', title: 'Alpha', workspaceName: 'One', updatedAt: now - 60_000,
    state: { running: false, childRunning: false, childIds: [], pending: undefined, unread: false, live: false, labelKey: null, tone: 'idle' },
    pinnedSession: false, folderId: null, folderName: '',
  },
  {
    id: 'b', title: 'Beta', workspaceName: 'One', updatedAt: now - 120_000,
    state: { running: false, childRunning: false, childIds: [], pending: undefined, unread: false, live: false, labelKey: null, tone: 'idle' },
    pinnedSession: false, folderId: null, folderName: '',
  },
]
const view = {
  viewMode: 'grouped', sortBy: 'updated', filter: 'all', workspaceId: null,
  collapsed: {}, pinnedWorkspaces: [], pinnedAreaCollapsed: false,
}
const workspaces = {
  items: [{ workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a', 'b'] }],
  archivedSessionIds: [], pinnedSessionIds: [],
}
const derived = { rows, pinnedRows: [], rest: rows, counts: { all: 2, running: 0, pending: 0, unread: 0 } }
const groups = [{
  key: 'workspace:w1', type: 'workspace', title: 'One', workspaceId: 'w1',
  folderId: null, pinned: false, rows, count: 2,
}]
const noop = () => {}
const useContextMenu = () => ({ getTriggerProps: (_target, handlers = {}) => handlers })

function Harness() {
  const [selection, setSelection] = React.useState({ active: false, ids: [] })
  const actions = {
    toggleSelectionMode: () => setSelection(current => current.active ? { active: false, ids: [] } : { active: true, ids: [] }),
    toggleSelect: id => setSelection(current => current.active
      ? { ...current, ids: current.ids.includes(id) ? current.ids.filter(item => item !== id) : [...current.ids, id] }
      : current),
    selectAll: () => setSelection(current => ({ ...current, ids: rows.map(row => row.id) })),
    clearSelection: () => setSelection(current => ({ ...current, ids: [] })),
    exitSelection: () => setSelection({ active: false, ids: [] }),
    openSession: noop, pinSession: noop, archiveSession: noop, unarchiveSession: noop,
    setFilter: noop, setViewMode: noop, setSortBy: noop, setWorkspace: noop,
    togglePinnedArea: noop, toggleGroup: noop, toggleWorkspacePin: noop,
    moveToFolder: noop, createFolder: noop, deleteFolder: noop, moveSelected: noop,
    archiveSelected: noop, pinSelected: noop, addWorkspace: noop,
    openFolderDialog: noop, openArchivedDialog: noop, requestStop: noop,
  }
  return React.createElement(core.DailySidebar, {
    config, view, folders: { folders: [] }, selection, derived, groups,
    currentStore: core.createCurrentSessionStore(null), t, actions, useContextMenu, now,
    compact: false, animations: true, workspaces,
  })
}

function click(element) {
  element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
}

test('multi-select mode shows checkboxes, selects rows, and exits cleanly', async () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => { root.render(React.createElement(Harness)) })

  const moreButton = container.querySelector('button[aria-label^="更多操作"]')
  assert.ok(moreButton, 'More button should exist')
  await act(async () => { click(moreButton) })
  const enterButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent.includes('多选模式'))
  assert.ok(enterButton, 'multi-select menu row should exist')
  await act(async () => { click(enterButton) })

  assert.equal(container.querySelectorAll('input[type="checkbox"]').length, 2)
  assert.ok(container.textContent.includes('已选 0 项'))
  assert.ok(container.querySelector('.dsh-sc-selection-banner'), 'multi-select banner should be visible')

  const sessionRows = container.querySelectorAll('.dsh-sc-row')
  await act(async () => { click(sessionRows[0]) })
  assert.ok(container.querySelectorAll('input[type="checkbox"]')[0].checked)
  assert.ok(container.textContent.includes('已选 1 项'))

  await act(async () => { click(sessionRows[1]) })
  assert.ok(container.querySelectorAll('input[type="checkbox"]')[1].checked)
  assert.ok(container.textContent.includes('已选 2 项'))

  await act(async () => { click(moreButton) })
  const exitButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent.includes('退出多选模式'))
  assert.ok(exitButton, 'exit multi-select menu row should exist')
  await act(async () => { click(exitButton) })
  assert.equal(container.querySelectorAll('input[type="checkbox"]').length, 0)
  assert.ok(!container.textContent.includes('已选 2 项'))
  assert.equal(container.querySelector('.dsh-sc-selection-banner'), null)

  await act(async () => { root.unmount() })
  container.remove()
})

test('EnabledRuntime multi-select uses the real selection store and actions', async () => {
  const slot = document.createElement('div')
  slot.setAttribute('data-slot', 'sidebar.workspaces')
  const region = document.createElement('div')
  region.appendChild(slot)
  document.body.appendChild(region)

  const list = {
    phase: 'ready',
    ids: ['a', 'b'],
    byId: {
      a: { id: 'a', displayTitle: 'Alpha', updatedAt: now - 60_000, running: false, blank: false, retainedBy: {} },
      b: { id: 'b', displayTitle: 'Beta', updatedAt: now - 120_000, running: false, blank: false, retainedBy: {} },
    },
    projectionsBySession: {},
  }
  const statuses = new Map()
  const stores = {
    view: core.createStore(null, { ...view }),
    folders: core.createStore(null, { folders: [] }),
    selection: core.createStore(null, { active: false, ids: [] }),
    dock: core.createStore(null, { collapsed: false }),
    firstSeen: core.createStore(null, { seen: {} }),
    unread: core.createStore(null, { ids: [] }),
    confirm: core.createStore(null, { request: null }),
    dialog: core.createStore(null, { folder: false, archived: false }),
    toast: core.createStore(null, { message: null, tone: 'info', seq: 0 }),
  }
  const services = {
    uiWorkspace: {
      openSession: noop, pinSession: async () => {}, unpinSession: async () => {},
      archiveSession: async () => {}, unarchiveSession: async () => {},
      pickDirectory: async () => null, openWorkspace: async () => {},
    },
    workspaces: { create: async () => ({ workspaceId: 'w2' }) },
    remote: { subagents: { interruptByUser: async () => ({ ok: true }) } },
  }
  const stopController = { request: noop, confirm: async () => {}, cancel: noop }
  const useSessions = selector => selector(list)
  const useSessionStatus = selector => selector(statuses)
  const useWorkspaces = selector => selector(workspaces)
  const useContextMenu = () => ({ getTriggerProps: (_target, handlers = {}) => handlers })

  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(React.createElement(core.EnabledRuntime, {
      config, form: {}, locale: null, services, stores, stopController, wide: true,
      useSessions, useSessionStatus, useWorkspaces, useContextMenu,
    }))
  })

  const moreButton = document.querySelector('button[aria-label^="更多操作"]')
  assert.ok(moreButton, 'More button should be portaled into the sidebar region')
  await act(async () => { click(moreButton) })
  const enterButton = Array.from(document.querySelectorAll('button')).find(button => button.textContent.includes('多选模式'))
  assert.ok(enterButton)
  await act(async () => { click(enterButton) })
  assert.equal(document.querySelectorAll('input[type="checkbox"]').length, 2)

  const firstRow = document.querySelector('.dsh-sc-row')
  await act(async () => { click(firstRow) })
  assert.ok(document.querySelectorAll('input[type="checkbox"]')[0].checked)
  assert.ok(document.body.textContent.includes('已选 1 项'))

  await act(async () => { root.unmount() })
  container.remove()
  region.remove()
})

test('session row menu does not offer stop actions', async () => {
  const rowWithChild = {
    ...rows[0],
    state: {
      ...rows[0].state,
      childIds: ['c1'],
      childRunning: true,
      live: true,
      labelKey: 'state.subagent',
      tone: 'running',
    },
  }
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(React.createElement(core.SidebarNowContext.Provider, { value: now },
      React.createElement(core.SessionRow, {
        row: rowWithChild, config, t, current: false, selection: { active: false, ids: [] },
        onToggleSelect: noop, onOpen: noop, onPin: noop, onArchive: noop, onMove: noop,
        useContextMenu, showWorkspace: true, folders: [],
      })))
  })
  const moreButton = container.querySelector('button[aria-label="会话操作"]')
  assert.ok(moreButton)
  await act(async () => { click(moreButton) })
  assert.ok(!container.textContent.includes('停止所有子智能体'))
  assert.ok(!container.textContent.includes('停止会话'))
  assert.ok(container.textContent.includes('归档会话'))
  await act(async () => { root.unmount() })
  container.remove()
})
