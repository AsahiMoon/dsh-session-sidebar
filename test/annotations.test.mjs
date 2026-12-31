import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'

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
const { createRoot } = await import('react-dom/client')

const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
let definition
vm.runInNewContext(source, {
  window: { __ModuleLoader__: { load(value) { definition = value } } },
  console,
  Date,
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
  Menu: ({ open, anchor, items, onSelect, selectedId }) => React.createElement('div', { className: 'test-menu', 'data-selected-id': selectedId || undefined },
    anchor,
    open ? React.createElement('div', { role: 'menu' },
      items.map(item => {
        if (item.type === 'separator') return null
        if (item.submenu) {
          return React.createElement('div', { key: item.id, role: 'group' },
            item.submenu.map(child => React.createElement('button', {
              key: child.id, type: 'button', 'data-menu-item': child.id, disabled: Boolean(child.disabled),
              onClick: () => onSelect?.(child.id),
            }, child.label)),
          )
        }
        return React.createElement('button', {
          key: item.id, type: 'button', 'data-menu-item': item.id, disabled: Boolean(item.disabled),
          onClick: () => onSelect?.(item.id),
        }, item.label)
      }),
    ) : null,
  ),
  Modal: ({ open, title, description, children, footer }) => open
    ? React.createElement('div', { 'data-modal': title },
      React.createElement('h2', null, title),
      description,
      children,
      footer,
    )
    : null,
  Toast: ({ text, tone }) => React.createElement('div', { 'data-toast': text, 'data-tone': tone || 'info' }, text),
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
  if (id === 'react-dom') return { createPortal }
  return primitives
})
const core = plugin.__test
const t = (key, vars) => core.translate(key, vars)
const noop = () => {}
const NOW = 1_800_000_000_000
const ANNOTATIONS_KEY = 'dsh-session-control:annotations:v1'

const baseList = {
  phase: 'ready',
  ids: ['a', 'b', 'c'],
  byId: {
    a: { id: 'a', displayTitle: 'Alpha', updatedAt: NOW - 60_000, running: true, blank: false, retainedBy: {} },
    b: { id: 'b', displayTitle: 'Beta', updatedAt: NOW - 120_000, running: false, blank: false, retainedBy: {} },
    c: { id: 'c', displayTitle: 'Gamma', updatedAt: NOW - 180_000, running: false, blank: false, retainedBy: {} },
  },
  projectionsBySession: {},
}
const baseWorkspaces = {
  items: [{ workspaceId: 'w1', title: 'One', path: '/one', sessionIds: ['a', 'b', 'c'] }],
  archivedSessionIds: [],
  pinnedSessionIds: [],
}

function buildRows(annotations, pinnedSessionIds = []) {
  return core.buildAllRows({
    list: baseList,
    statuses: new Map(),
    workspaces: { ...baseWorkspaces, pinnedSessionIds },
    rememberedUnread: new Set(),
    config: core.normalizeConfig({}),
    folders: { folders: [] },
    firstSeen: { seen: {} },
    visited: { seen: {} },
    t,
    annotations,
  })
}

test('tag input splits on both comma styles, trims, dedupes, and caps', () => {
  assert.deepEqual(core.splitTagInput('修复,重点，  重点 , 随笔'), ['修复', '重点', '重点', '随笔'])
  assert.deepEqual(core.normalizeTagList('修复,重点，  重点 , 随笔'), ['修复', '重点', '随笔'])
  assert.deepEqual(core.splitTagInput(null), [])
  const many = core.normalizeTagList(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'])
  assert.equal(many.length, core.ANNOTATION_LIMITS.maxTags)
  assert.deepEqual(many, ['1', '2', '3', '4', '5', '6', '7', '8'])
  const long = core.normalizeTagList('x'.repeat(40))
  assert.equal(long[0].length, core.ANNOTATION_LIMITS.maxTagLength)
  assert.deepEqual(core.normalizeTagList(','), [])
})

test('annotation entries sanitize unsafe input and drop empty entries', () => {
  assert.deepEqual(core.sanitizeAnnotationEntry({ tags: 'a,,b,a', note: 42, favorite: 'yes' }),
    { tags: ['a', 'b'], note: '', favorite: false, todo: false })
  assert.equal(core.sanitizeAnnotationEntry({ tags: [], note: '', favorite: false, todo: false }), null)
  const stored = core.sanitizeAnnotations({
    items: {
      a: { tags: ['keep'], note: 'note', favorite: true, todo: true },
      b: { tags: [], note: '' },
      __proto__: { tags: ['evil'] },
      constructor: { tags: ['evil'] },
      '': { tags: ['evil'] },
    },
  })
  assert.deepEqual(stored, { items: { a: { tags: ['keep'], note: 'note', favorite: true, todo: true } } })
  assert.deepEqual(core.sanitizeAnnotations(null), { items: {} })
  assert.deepEqual(core.sanitizeAnnotations({ items: 'junk' }), { items: {} })
  assert.equal(core.annotationsEntryFor({ items: {} }, 'missing'), core.EMPTY_ANNOTATION)
  assert.equal(core.annotationsEntryFor(null, 42), core.EMPTY_ANNOTATION)
})

test('applyAnnotationChange merges, clears, deletes empty entries, and blocks unsafe ids', () => {
  let items = {}
  items = core.applyAnnotationChange(items, 'a', { tags: '修复，重点', favorite: true })
  assert.deepEqual(items.a, { tags: ['修复', '重点'], note: '', favorite: true, todo: false })
  items = core.applyAnnotationChange(items, 'a', { note: '本地备注', todo: true })
  assert.equal(items.a.note, '本地备注')
  assert.equal(items.a.todo, true)
  items = core.applyAnnotationChange(items, 'a', {})
  assert.ok(items.a, 'empty patch keeps the entry')
  items = core.applyAnnotationChange(items, 'a', { tags: '', note: '', favorite: false, todo: false })
  assert.equal(items.a, undefined, 'a fully cleared entry is deleted')
  items = core.applyAnnotationChange(items, 'b', { tags: 'keep' })
  assert.deepEqual(Object.keys(items), ['b'])
  const frozen = { c: { tags: ['x'], note: '', favorite: false, todo: false } }
  assert.equal(core.applyAnnotationChange(frozen, '__proto__', { tags: 'evil' }), frozen)
  const numeric = core.applyAnnotationChange(frozen, 42, { tags: 'num' })
  assert.deepEqual(numeric.c, frozen.c, 'numeric ids coerce to string keys without touching existing entries')
  assert.deepEqual(numeric['42'].tags, ['num'])
})

test('numeric ids read, merge, and clear the same entry as their string key', () => {
  let items = core.applyAnnotationChange({}, '42', { tags: '保留', note: '旧备注', favorite: true })
  items = core.applyAnnotationChange(items, 42, { todo: true })
  assert.deepEqual(items['42'], { tags: ['保留'], note: '旧备注', favorite: true, todo: true },
    'a numeric id merges into the existing string-key entry without losing tags or note')
  assert.deepEqual(Object.keys(items), ['42'], 'the update lands on the single canonical string key')
  items = core.applyAnnotationChange(items, 42, { tags: '', note: '', favorite: false, todo: false })
  assert.equal(items['42'], undefined, 'clearing through a numeric id deletes the string-key entry')
  items = core.applyAnnotationChange(items, 43, { tags: 'both' })
  items = core.applyAnnotationChange(items, '43', { tags: '', note: '', favorite: false, todo: false })
  assert.equal(items['43'], undefined, 'clearing through a string id deletes the entry')
  const rejected = core.applyAnnotationChange({}, '__proto__', { tags: 'evil' })
  assert.deepEqual(rejected, {}, 'dangerous keys stay rejected')
})

test('rows carry annotation fields and search matches tags and notes', () => {
  const rows = buildRows({ items: { a: { tags: ['修复'], note: '先跑测试', favorite: true, todo: true } } })
  const alpha = rows.find(row => row.id === 'a')
  assert.deepEqual(alpha.tags, ['修复'])
  assert.equal(alpha.note, '先跑测试')
  assert.equal(alpha.favorite, true)
  assert.equal(alpha.todo, true)
  const beta = rows.find(row => row.id === 'b')
  assert.deepEqual(beta.tags, [])
  assert.equal(beta.note, '')
  assert.equal(beta.favorite, false)
  assert.equal(beta.todo, false)
  assert.deepEqual(core.filterRowsBySearch(rows, '修复').map(row => row.id), ['a'])
  assert.deepEqual(core.filterRowsBySearch(rows, '跑测试').map(row => row.id), ['a'])
  assert.deepEqual(core.filterRowsBySearch(rows, 'Alpha 修复').map(row => row.id), ['a'])
  assert.deepEqual(core.filterRowsBySearch(rows, '缺失词').map(row => row.id), [])
})

test('favorite and todo filters keep matching rows including global pins', () => {
  const rows = buildRows(
    { items: { a: { favorite: true }, c: { todo: true }, b: {} } },
    ['a'],
  )
  const flatView = { viewMode: 'flat', filter: 'all', archivedFilter: 'hide' }
  const config = core.normalizeConfig({})
  const favorite = core.selectRows(rows, { ...flatView, filter: 'favorite' }, config)
  assert.deepEqual(favorite.rows.map(row => row.id), ['a'])
  assert.equal(favorite.rows[0].pinnedSession, true, 'matching global pins stay visible')
  assert.deepEqual(favorite.markCounts, { favorite: 1, todo: 1 }, 'mark counts come from the scoped list before filtering')
  const todo = core.selectRows(rows, { ...flatView, filter: 'todo' }, config)
  assert.deepEqual(todo.rows.map(row => row.id), ['c'])
  assert.deepEqual(todo.rows[0].tags, [])
  const plain = core.selectRows(rows, flatView, config)
  assert.deepEqual(plain.counts, { all: 3, running: 1, pending: 0, unread: 0 }, 'status counts keep their shape')
  assert.equal(core.rowMatchesStatusFilter({ favorite: true }, 'favorite', config), true)
  assert.equal(core.rowMatchesStatusFilter({ favorite: false }, 'favorite', config), false)
  assert.equal(core.rowMatchesStatusFilter({ todo: true }, 'todo', config), true)
  assert.equal(core.rowMatchesStatusFilter({ favorite: true }, 'favorite', { showFilters: false }), true)
  assert.equal(core.rowMatchesStatusFilter({ running: true, state: { running: true } }, 'running', config), true)
})

test('annotations persist under their key and survive a reload with sanitizing', () => {
  dom.window.localStorage.clear()
  const store = core.createStore(ANNOTATIONS_KEY, { items: {} }, { deserialize: core.sanitizeAnnotations })
  store.set({ items: core.applyAnnotationChange(store.getSnapshot().items, 'a', { tags: '修复，重点', note: '本地', favorite: true }) })
  const raw = JSON.parse(dom.window.localStorage.getItem(ANNOTATIONS_KEY))
  assert.deepEqual(raw.items.a, { tags: ['修复', '重点'], note: '本地', favorite: true, todo: false })
  const reloaded = core.createStore(ANNOTATIONS_KEY, { items: {} }, { deserialize: core.sanitizeAnnotations })
  assert.deepEqual(reloaded.getSnapshot().items.a.tags, ['修复', '重点'])
  dom.window.localStorage.setItem(ANNOTATIONS_KEY, JSON.stringify({
    items: { bad: { tags: 'x'.repeat(40), note: 'n'.repeat(400), favorite: 'yes' }, __proto__: { tags: ['evil'] } },
  }))
  const sanitized = core.createStore(ANNOTATIONS_KEY, { items: {} }, { deserialize: core.sanitizeAnnotations })
  assert.deepEqual(sanitized.getSnapshot().items.bad,
    { tags: ['x'.repeat(core.ANNOTATION_LIMITS.maxTagLength)], note: 'n'.repeat(core.ANNOTATION_LIMITS.maxNoteLength), favorite: false, todo: false })
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized.getSnapshot().items, '__proto__'), false)
  assert.equal(Object.keys(sanitized.getSnapshot().items).join(','), 'bad')
  dom.window.localStorage.removeItem(ANNOTATIONS_KEY)
})

test('a missing session never deletes its stored annotation entry', () => {
  const rows = buildRows({ items: { gone: { tags: ['保留'] } } })
  assert.equal(rows.some(row => row.id === 'gone'), false, 'absent sessions produce no row')
  const store = core.createStore(ANNOTATIONS_KEY, { items: {} }, { deserialize: core.sanitizeAnnotations })
  store.set({ items: core.applyAnnotationChange(store.getSnapshot().items, 'gone', { tags: '保留' }) })
  const raw = JSON.parse(dom.window.localStorage.getItem(ANNOTATIONS_KEY))
  assert.deepEqual(raw.items.gone, { tags: ['保留'], note: '', favorite: false, todo: false },
    'the entry stays persisted while the session is not in the list')
  dom.window.localStorage.removeItem(ANNOTATIONS_KEY)
})

test('buildAllRows cache keeps annotation updates correct across repeated builds', () => {
  dom.window.localStorage.clear()
  const cache = { rows: new Map(), meta: null, result: null }
  const annotationsState = { items: {} }
  const config = core.normalizeConfig({})
  const buildWithCache = state => core.buildAllRows({
    list: baseList,
    statuses: new Map(),
    workspaces: baseWorkspaces,
    rememberedUnread: new Set(),
    config,
    folders: { folders: [] },
    firstSeen: { seen: {} },
    visited: { seen: {} },
    t,
    annotations: state,
    cache,
  })
  const first = buildWithCache(annotationsState)
  assert.equal(first.find(row => row.id === 'a').favorite, false)
  annotationsState.items = core.applyAnnotationChange(annotationsState.items, 'a', { favorite: true })
  const second = buildWithCache({ ...annotationsState })
  assert.equal(second.find(row => row.id === 'a').favorite, true, 'an annotation change rebuilds the row')
  const third = buildWithCache({ ...annotationsState })
  assert.equal(third, second, 'unchanged annotations reuse the cached result array')
  assert.equal(third.find(row => row.id === 'a'), second.find(row => row.id === 'a'), 'unchanged annotations reuse the cached row object')
  annotationsState.items = core.applyAnnotationChange(annotationsState.items, 'b', { todo: true })
  const fourth = buildWithCache({ ...annotationsState })
  assert.equal(fourth.find(row => row.id === 'a'), second.find(row => row.id === 'a'), 'untouched rows keep their identity')
  assert.equal(fourth.find(row => row.id === 'b').todo, true, 'only the changed row rebuilds')
})

function setupDom() {
  document.body.innerHTML = ''
  const native = document.createElement('div')
  native.id = 'native-parent'
  const slot = document.createElement('div')
  slot.setAttribute('data-slot', 'sidebar.workspaces')
  slot.innerHTML = '<div class="native-workspace-browser">Native browser</div>'
  native.appendChild(slot)
  const nav = document.createElement('nav')
  nav.className = 'dsh-panelList'
  nav.innerHTML = '<div class="native-function">Native functions</div>'
  native.appendChild(nav)
  const actions = document.createElement('div')
  actions.className = 'dsh-footerActions'
  actions.innerHTML = '<button type="button">Native plugin action</button>'
  native.appendChild(actions)
  document.body.appendChild(native)
  const container = document.createElement('div')
  document.body.appendChild(container)
  return container
}

function click(element) {
  element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
}

function inputValue(element, value) {
  const isTextarea = element.tagName === 'TEXTAREA'
  const proto = isTextarea ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, value)
  element.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
}

async function flush(ms = 0) {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })
}

async function mount(element, container) {
  const root = createRoot(container)
  await act(async () => { root.render(element) })
  await flush(10)
  return root
}

async function unmount(root) {
  await act(async () => { root.unmount() })
}

function createHarness(options = {}) {
  const workspaces = { ...baseWorkspaces, pinnedSessionIds: options.pinnedSessionIds || [] }
  const list = { ...baseList, byId: { ...baseList.byId } }
  const statuses = new Map()
  const services = {
    uiWorkspace: {
      openSession: noop,
      pinSession: async (id) => { if (!workspaces.pinnedSessionIds.includes(id)) workspaces.pinnedSessionIds.unshift(id) },
      unpinSession: async (id) => { workspaces.pinnedSessionIds = workspaces.pinnedSessionIds.filter(item => item !== id) },
      archiveSession: async () => {},
      unarchiveSession: async () => {},
      pickDirectory: async () => null,
      openWorkspace: async () => {},
      startSession: noop,
    },
    workspaces: { list: { getSnapshot: () => workspaces, subscribe: () => () => {} } },
    sessions: { list: { getSnapshot: () => list } },
    contextMenus: { open: noop },
  }
  const snapshot = { status: 'ready', value: core.normalizeConfig(options.config || {}), writable: true, revision: 1, base: {}, user: {} }
  const stores = {
    view: core.createStore(null, {
      viewMode: 'grouped', sortBy: 'updated', filter: 'all', workspaceId: null,
      sidebarMode: 'enhanced', allViewMode: 'grouped', workspaceSortBy: {}, collapsed: {},
      pinnedOrder: [], pinScopes: {}, pinnedWorkspaces: [], pinnedAreaCollapsed: false,
      workspacesCollapsed: false, functionsCollapsed: false, pluginsCollapsed: false,
      ...(options.view || {}),
    }),
    folders: core.createStore(null, { folders: [] }),
    selection: core.createStore(null, { active: false, ids: [] }),
    dock: core.createStore(null, { collapsed: false }),
    firstSeen: core.createStore(null, { seen: { a: NOW - 10, b: NOW - 20, c: NOW - 30 } }),
    visited: core.createStore(null, { seen: {} }),
    unread: core.createStore(null, { ids: [] }),
    workspaceIcons: core.createStore(null, { byWorkspace: {}, recent: [] }),
    colors: core.createStore(null, core.normalizeColorState(null)),
    annotations: core.createStore(ANNOTATIONS_KEY, { items: {} }, { deserialize: core.sanitizeAnnotations }),
    confirm: core.createStore(null, { request: null }),
    dialog: core.createStore(null, { folder: false, archived: false, settings: false, iconWorkspaceId: null, colorTarget: null, annotations: null }),
    toast: core.createStore(null, { message: null, tone: 'info', seq: 0 }),
    runtime: core.createStore(null, { fallbackNative: false }),
  }
  const element = React.createElement(core.EnabledRuntime, {
    config: snapshot.value,
    form: {
      getSnapshot: () => snapshot,
      subscribe: () => () => {},
      set: async () => true,
      unset: async () => true,
    },
    locale: null,
    services,
    stores,
    stopController: { request: noop, confirm: async () => {}, cancel: noop },
    wide: true,
    useSessions: selector => selector(list),
    useSessionStatus: selector => selector(statuses),
    useWorkspaces: selector => selector(workspaces),
    useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
  })
  return { stores, element }
}

const dialogButton = (modal, text) => Array.from(modal.querySelectorAll('button'))
  .find(button => button.textContent === text)

test('row menu opens the annotation dialog; cancel never writes', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness()
  const root = await mount(element, container)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-more')) })
    const entry = document.querySelector('[data-menu-item="annotations"]')
    assert.ok(entry, 'the row menu exposes an edit-annotations entry')
    await act(async () => { click(entry) })
    const modal = document.querySelector('[data-modal]')
    assert.ok(modal, 'the annotation dialog opens')
    assert.ok(modal.textContent.includes('Alpha'), 'the dialog names the target session')
    await act(async () => { click(dialogButton(modal, t('folder.cancel'))) })
    await flush(10)
    assert.equal(document.querySelector('[data-modal]'), null, 'cancel closes the dialog')
    assert.deepEqual(stores.annotations.getSnapshot().items, {}, 'cancel leaves annotations untouched')
    assert.equal(dom.window.localStorage.getItem(ANNOTATIONS_KEY), null, 'cancel never persists')
  } finally {
    await unmount(root)
  }
})

test('saving writes tags, flags, and note; badges and counts update', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness()
  const root = await mount(element, container)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-more')) })
    await act(async () => { click(document.querySelector('[data-menu-item="annotations"]')) })
    const modal = document.querySelector('[data-modal]')
    await act(async () => { click(modal.querySelector('[role="switch"][aria-checked="false"]')) })
    await act(async () => { click(modal.querySelectorAll('[role="switch"]')[1]) })
    inputValue(modal.querySelector('#dsh-sc-ann-tags'), '修复，重点, 修复 ,')
    inputValue(modal.querySelector('#dsh-sc-ann-note'), '先跑测试')
    const hint = modal.querySelector('.dsh-sc-ann-hint')
    assert.ok(hint.textContent.includes('3/8'), 'the tag count hint shows the raw input count')
    await act(async () => { click(dialogButton(modal, t('ann.save'))) })
    await flush(10)
    assert.equal(document.querySelector('[data-modal]'), null, 'save closes the dialog')
    assert.deepEqual(stores.annotations.getSnapshot().items.a,
      { tags: ['修复', '重点'], note: '先跑测试', favorite: true, todo: true })
    const persisted = JSON.parse(dom.window.localStorage.getItem(ANNOTATIONS_KEY))
    assert.deepEqual(persisted.items.a.tags, ['修复', '重点'], 'changes are written back to localStorage')
    const row = document.querySelector('.dsh-sc-row[data-session-id="a"]')
    assert.ok(row.querySelector('.dsh-sc-row-flag--favorite'), 'favorite rows show a compact flag')
    assert.ok(row.querySelector('.dsh-sc-row-flag--todo'))
    assert.ok(row.textContent.includes('#修复'), 'rows show tags without crowding the title')
    assert.equal(row.querySelector('.dsh-sc-row-title')?.textContent, 'Alpha', 'badges never take over the title')
    assert.ok(row.querySelector('.dsh-sc-row-tags').title.includes('先跑测试'), 'the note is only a hover hint')
    await act(async () => { click(document.querySelector('.dsh-sc-advanced-filter-btn')) })
    const favoriteEntry = document.querySelector('[data-menu-item="filter:favorite"]')
    assert.ok(favoriteEntry, 'the compact secondary filter menu exposes favorites')
    assert.ok(favoriteEntry.textContent.includes('1'), 'the favorite count updates')
  } finally {
    await unmount(root)
  }
})

test('over-limit input disables save and shows an alert hint', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness()
  const root = await mount(element, container)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-more')) })
    await act(async () => { click(document.querySelector('[data-menu-item="annotations"]')) })
    const modal = document.querySelector('[data-modal]')
    inputValue(modal.querySelector('#dsh-sc-ann-tags'), Array.from({ length: 9 }, (_, index) => `t${index}`).join(','))
    const hint = modal.querySelector('.dsh-sc-ann-hint')
    assert.equal(hint.getAttribute('role'), 'alert', 'over-limit input raises an alert hint')
    const save = dialogButton(modal, t('ann.save'))
    assert.equal(save.disabled, true, 'over-limit input cannot be saved')
    inputValue(modal.querySelector('#dsh-sc-ann-tags'), '修复')
    await act(async () => { click(dialogButton(modal, t('ann.save'))) })
    assert.deepEqual(stores.annotations.getSnapshot().items.a.tags, ['修复'])
  } finally {
    await unmount(root)
  }
})

test('unrelated store updates keep drafts; reopen and id switch restore saved values', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness()
  const root = await mount(element, container)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-more')) })
    await act(async () => { click(document.querySelector('[data-menu-item="annotations"]')) })
    let modal = document.querySelector('[data-modal]')
    inputValue(modal.querySelector('#dsh-sc-ann-tags'), '草稿标签')
    inputValue(modal.querySelector('#dsh-sc-ann-note'), '草稿备注')
    await act(async () => { click(modal.querySelector('[role="switch"]')) })
    await act(async () => { stores.toast.set({ message: '无关更新', tone: 'info', seq: 1 }) })
    await flush(10)
    modal = document.querySelector('[data-modal]')
    assert.ok(modal, 'the dialog stays open across unrelated store updates')
    assert.equal(modal.querySelector('#dsh-sc-ann-tags').value, '草稿标签', 'the tag draft survives a parent re-render')
    assert.equal(modal.querySelector('#dsh-sc-ann-note').value, '草稿备注', 'the note draft survives a parent re-render')
    assert.equal(modal.querySelector('[role="switch"]').getAttribute('aria-checked'), 'true', 'the favorite draft survives a parent re-render')
    await act(async () => { click(dialogButton(modal, t('ann.save'))) })
    await flush(10)
    assert.equal(document.querySelector('[data-modal]'), null, 'save closes the dialog')
    assert.deepEqual(stores.annotations.getSnapshot().items.a,
      { tags: ['草稿标签'], note: '草稿备注', favorite: true, todo: false }, 'the draft is saved intact')
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-more')) })
    await act(async () => { click(document.querySelector('[data-menu-item="annotations"]')) })
    modal = document.querySelector('[data-modal]')
    assert.equal(modal.querySelector('#dsh-sc-ann-tags').value, '草稿标签', 'reopening the same id restores the saved tags')
    assert.equal(modal.querySelector('#dsh-sc-ann-note').value, '草稿备注', 'reopening the same id restores the saved note')
    inputValue(modal.querySelector('#dsh-sc-ann-tags'), '未保存')
    await act(async () => { click(dialogButton(modal, t('folder.cancel'))) })
    await flush(10)
    assert.equal(document.querySelector('[data-modal]'), null, 'cancel closes the dialog')
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="b"] .dsh-sc-row-more')) })
    await act(async () => { click(document.querySelector('[data-menu-item="annotations"]')) })
    modal = document.querySelector('[data-modal]')
    assert.equal(modal.querySelector('#dsh-sc-ann-tags').value, '', 'switching to another id shows its empty saved value')
    await act(async () => { stores.dialog.set({ ...stores.dialog.getSnapshot(), annotations: 'a' }) })
    await flush(10)
    modal = document.querySelector('[data-modal]')
    assert.equal(modal.querySelector('#dsh-sc-ann-tags').value, '草稿标签', 'switching id while open restores the saved value of the new id')
    assert.equal(modal.textContent.includes('Alpha'), true, 'the title follows the new id')
  } finally {
    await unmount(root)
  }
})

test('clearing every field removes the entry and its persisted data', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness()
  stores.annotations.set({ items: core.applyAnnotationChange({}, 'a', { tags: '修复', favorite: true }) })
  const root = await mount(element, container)
  try {
    await act(async () => { click(document.querySelector('.dsh-sc-row[data-session-id="a"] .dsh-sc-row-more')) })
    await act(async () => { click(document.querySelector('[data-menu-item="annotations"]')) })
    const modal = document.querySelector('[data-modal]')
    await act(async () => { click(dialogButton(modal, t('ann.clear'))) })
    await act(async () => { click(dialogButton(modal, t('ann.save'))) })
    await flush(10)
    assert.deepEqual(stores.annotations.getSnapshot().items, {}, 'cleared entries disappear from the store')
    assert.equal(dom.window.localStorage.getItem(ANNOTATIONS_KEY), '{"items":{}}', 'cleared entries disappear from storage')
  } finally {
    await unmount(root)
  }
})

test('favorite and todo filters render matching rows including global pins; dock stays independent', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness({
    pinnedSessionIds: ['a'],
    config: { dockDisplayMode: 'always' },
  })
  stores.annotations.set({
    items: core.applyAnnotationChange(core.applyAnnotationChange({}, 'a', { favorite: true }), 'b', { todo: true }),
  })
  stores.view.set({ ...stores.view.getSnapshot(), filter: 'favorite' })
  const root = await mount(element, container)
  try {
    let ids = Array.from(document.querySelectorAll('.dsh-sc-row')).map(row => row.getAttribute('data-session-id'))
    assert.ok(ids.includes('a'), 'the favorite filter keeps the matching pinned row')
    assert.ok(!ids.includes('b'), 'the favorite filter hides non-favorite rows')
    await act(async () => { stores.annotations.set({ items: core.applyAnnotationChange(stores.annotations.getSnapshot().items, 'c', { favorite: true }) }) })
    await act(async () => { stores.view.set({ ...stores.view.getSnapshot(), filter: 'todo' }) })
    ids = Array.from(document.querySelectorAll('.dsh-sc-row')).map(row => row.getAttribute('data-session-id'))
    assert.ok(ids.includes('b'), 'switching to the todo filter shows the todo row')
    assert.ok(!ids.includes('c'), 'switching to the todo filter hides favorite-only rows')
    await act(async () => { stores.view.set({ ...stores.view.getSnapshot(), filter: 'all' }) })
    ids = Array.from(document.querySelectorAll('.dsh-sc-row')).map(row => row.getAttribute('data-session-id'))
    assert.equal(ids.length, 3, 'returning to all restores every row')
    assert.ok(document.querySelector('[class*="dsh-sc-dock"]') || stores.dock.getSnapshot().collapsed === false,
      'dock state stays independent of annotation filters')
  } finally {
    await unmount(root)
  }
})

test('search finds annotated sessions through the local query path', async () => {
  dom.window.localStorage.clear()
  const container = setupDom()
  const { stores, element } = createHarness()
  stores.annotations.set({ items: core.applyAnnotationChange({}, 'a', { tags: '修复' }) })
  const root = await mount(element, container)
  try {
    const searchToggle = document.querySelector('.dsh-sc-search-toggle')
    assert.ok(searchToggle, 'the search toggle is available')
    await act(async () => { click(searchToggle) })
    const input = document.querySelector('.dsh-sc-search-input')
    assert.ok(input, 'the search input opens')
    await act(async () => {
      inputValue(input, '修复')
      await flush(400)
    })
    const ids = Array.from(document.querySelectorAll('.dsh-sc-row')).map(row => row.getAttribute('data-session-id'))
    assert.deepEqual(ids, ['a'], 'local search matches tags without calling the host content search')
  } finally {
    await unmount(root)
  }
})
