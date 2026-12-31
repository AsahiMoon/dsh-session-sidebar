import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import React, { act } from 'react'

const here = path.dirname(fileURLToPath(import.meta.url))
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'http://localhost/' })
globalThis.window = dom.window
globalThis.document = dom.window.document
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
globalThis.HTMLElement = dom.window.HTMLElement
globalThis.Node = dom.window.Node
globalThis.MutationObserver = dom.window.MutationObserver
globalThis.requestAnimationFrame = callback => setTimeout(() => callback(Date.now()), 0)
globalThis.cancelAnimationFrame = id => clearTimeout(id)
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// Load react-dom only after the DOM globals exist, as in a real browser page.
const { createRoot } = await import('react-dom/client')
const { createPortal } = await import('react-dom')

const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
let definition
vm.runInNewContext(source, {
  window: { __ModuleLoader__: { load(value) { definition = value } } },
  console, Date, setInterval, clearInterval, setTimeout, clearTimeout,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
  MutationObserver: globalThis.MutationObserver,
  document: globalThis.document,
  localStorage: dom.window.localStorage,
}, { filename: 'client.js' })

// The host's product icons are inline SVGs that reference the document sprite
// by symbol id. Mirror that shape so the assertions below see the same
// <svg><use href="#dsw-icon-..."></use></svg> relationship as the browser.
const hostIcon = (glyph, weight = 'regular') => {
  const id = `dsw-icon-${glyph}-${weight}`
  return function HostIcon({ size = 16, className }) {
    return React.createElement('svg', {
      width: size, height: size, className, 'data-icon': id, 'aria-hidden': 'true',
    }, React.createElement('use', { href: `#${id}` }))
  }
}

const fallbackIcon = name => hostIcon('other-' + name.toLowerCase())
const primitives = new Proxy({
  Button: ({ children, ...props }) => React.createElement('button', { type: 'button', ...props }, children),
  Switch: ({ checked, label, onChange }) => React.createElement('button', { type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label, onClick: () => onChange(!checked) }),
  SegmentedControl: () => null,
  Menu: () => null,
  Modal: () => null,
  Toast: ({ text }) => React.createElement('div', { 'data-toast': text }, text),
  IconLoadingOutlineRegular: hostIcon('loading-outline'),
  IconClockOutlineRegular: hostIcon('clock-outline'),
  IconMailUnreadOutlineRegular: hostIcon('mail-unread-outline'),
  IconPlayOutlineRegular: hostIcon('play-outline'),
  IconCheckCircleOutlineRegular: hostIcon('check-circle-outline'),
}, {
  get(target, prop) {
    if (prop in target) return target[prop]
    if (typeof prop === 'string' && prop.startsWith('Icon')) return fallbackIcon(prop)
    return undefined
  },
})

const plugin = definition.factory((id) => {
  if (id === 'react') return React
  if (id === 'react-dom') return { createPortal }
  return primitives
})
const core = plugin.__test
const t = (key, vars) => core.translate(key, vars)
const noop = () => {}
const NOW = 1_800_000_000_000

// Apply the plugin's real stylesheet so computed styles exercise the cascade
// that previously hid the host SVGs.
const cssStart = source.indexOf('const CSS_TEXT = `')
const cssBodyStart = cssStart + 'const CSS_TEXT = `'.length
const cssText = source.slice(cssBodyStart, source.indexOf('\n`', cssBodyStart))
const style = document.createElement('style')
style.textContent = cssText
document.head.appendChild(style)

const STATUS = {
  running: { symbol: 'loading-outline', glyph: 'dsw-icon-loading-outline-regular' },
  pending: { symbol: 'clock-outline', glyph: 'dsw-icon-clock-outline-regular' },
  unread: { symbol: 'mail-unread-outline', glyph: 'dsw-icon-mail-unread-outline-regular' },
}

function stateFor(tone) {
  return {
    primary: tone, running: tone === 'running', childRunning: false, childIds: [],
    pending: tone === 'pending' ? { kind: 'plan' } : undefined,
    unread: tone === 'unread', live: tone === 'running' || tone === 'pending',
    labelKey: tone === 'running' ? 'state.running' : tone === 'pending' ? 'state.plan' : 'state.done',
    tone,
  }
}

function rowFor(tone, id) {
  return {
    id, title: `Session ${tone}`, workspaceName: 'Workspace One', workspaceId: 'w1',
    updatedAt: NOW - 60_000, pinnedSession: false, folderId: null, folderName: '',
    state: stateFor(tone),
  }
}

async function mountNode(element) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => { root.render(element) })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
  return { container, root }
}

async function unmountNode({ container, root }) {
  await act(async () => { root.unmount() })
  container.remove()
}

function assertHostGlyph(glyph, tone, size) {
  assert.ok(glyph, `${tone} status glyph is rendered`)
  assert.equal(glyph.getAttribute('data-dsh-sc-status-icon'), tone)
  const svg = glyph.querySelector(':scope > svg')
  assert.ok(svg, `${tone} uses an SVG, not a CSS-drawn shape`)
  assert.equal(svg.getAttribute('data-icon'), STATUS[tone].glyph)
  const use = svg.querySelector('use')
  assert.equal(use.getAttribute('href'), `#${STATUS[tone].glyph}`)
  assert.equal(svg.getAttribute('width'), String(size))
  assert.equal(svg.getAttribute('height'), String(size))
  assert.equal(glyph.style.width, `${size}px`)
  assert.equal(glyph.style.height, `${size}px`)
  assert.equal(glyph.getAttribute('aria-hidden'), 'true')
  const computed = dom.window.getComputedStyle(svg)
  assert.notEqual(computed.display, 'none', `${tone} host glyph is visibly displayed`)
  assert.notEqual(computed.visibility, 'hidden')
  assert.notEqual(computed.opacity, '0')
  const wrapper = dom.window.getComputedStyle(glyph)
  assert.equal(wrapper.display, 'inline-flex')
  assert.equal(wrapper.borderTopWidth, 'medium', `${tone} wrapper has no CSS-drawn border ring`)
  assert.equal(wrapper.borderRightWidth, 'medium')
  assert.equal(glyph.querySelectorAll('svg').length, 1, `${tone} renders one host sprite icon`)
}

test('Dock uses visible host sprite icons for running, pending and unread with distinct symbols', async () => {
  const config = core.normalizeConfig({ animations: true })
  const rows = [rowFor('running', 'r'), rowFor('pending', 'p'), rowFor('unread', 'u')]
  const mounted = await mountNode(React.createElement(core.Dock, {
    config, rows, collapsed: false, onToggle: noop, onOpen: noop, t, now: NOW, wide: true,
  }))
  try {
    const { container } = mounted
    const headerGlyph = container.querySelector('.dsh-sc-dock-head [data-dsh-sc-status-icon]')
    assertHostGlyph(headerGlyph, 'pending', 14)

    for (const tone of ['running', 'pending', 'unread']) {
      const countGlyph = container.querySelector(`.dsh-sc-dock-count--${tone} .dsh-sc-status-glyph`)
      assertHostGlyph(countGlyph, tone, 12)
      const rowGlyph = container.querySelector(`.dsh-sc-dock-row[data-session-id="${tone[0]}"] .dsh-sc-dock-row-status`)
      assertHostGlyph(rowGlyph, tone, 14)
    }

    const symbols = Array.from(container.querySelectorAll('.dsh-sc-dock-row .dsh-sc-dock-row-status > svg'))
      .map(svg => svg.getAttribute('data-icon'))
    assert.deepEqual(symbols, [STATUS.running.glyph, STATUS.pending.glyph, STATUS.unread.glyph],
      'running / pending / unread are three distinct host shapes, never identical dots')
    assert.ok(!container.querySelector('.dsh-sc-dock-row .dsh-sc-dot'),
      'no CSS dot replaces the running, pending or unread status icon')
    assert.ok(!cssText.includes('.dsh-sc-dot {') && !cssText.includes('.dsh-sc-tab-dot {') &&
      !cssText.includes('.dsh-sc-vtab-state-dot {') && !cssText.includes('.dsh-sc-status-glyph[data-dsh-sc-status-icon="pending"]::before'),
      'legacy border/ring and pseudo-element status drawing is gone')

    const runSvg = container.querySelector('.dsh-sc-dock-row[data-session-id="r"] .dsh-sc-dock-row-status > svg')
    const runGlyph = runSvg.parentElement
    assert.ok(dom.window.getComputedStyle(runGlyph).animation.includes('dsh-sc-spin'),
      'only the real loading glyph rotates while animations are enabled')
    assert.notEqual(dom.window.getComputedStyle(runGlyph).animation, 'none')
    assert.equal(dom.window.getComputedStyle(runSvg).display, 'block')
  } finally {
    await unmountNode(mounted)
  }
})

test('animations=false keeps the complete host loading SVG static instead of a half CSS ring', async () => {
  const config = core.normalizeConfig({ animations: false })
  document.documentElement.setAttribute('data-dsh-sc-animations', 'off')
  const rows = [rowFor('running', 'r')]
  const mounted = await mountNode(React.createElement(core.Dock, {
    config, rows, collapsed: false, onToggle: noop, onOpen: noop, t, now: NOW, wide: true,
  }))
  try {
    const glyph = mounted.container.querySelector('.dsh-sc-dock-row[data-session-id="r"] .dsh-sc-dock-row-status')
    assertHostGlyph(glyph, 'running', 14)
    assert.equal(dom.window.getComputedStyle(glyph).animation, 'none',
      'animations=false stops rotation without hiding or shrinking the glyph')
    assert.equal(dom.window.getComputedStyle(glyph.querySelector(':scope > svg')).display, 'block')
    assert.equal(glyph.querySelectorAll(':scope > svg').length, 1)
    assert.ok(!cssText.includes('.dsh-sc-status-glyph[data-dsh-sc-status-icon="running"] > svg { display: none; }'))
    assert.ok(!cssText.includes('border-top-color: currentColor; border-right-color: currentColor;'))
    assert.ok(!cssText.includes('.dsh-sc-status-glyph[data-dsh-sc-status-icon="running"]::before'),
      'no pseudo-element spinner replaces the static host glyph')

    // The sidebar-level motion class uses the same animation:none reset.
    assert.ok(cssText.includes('.dsh-sc-no-anim *, .dsh-sc-no-anim *::before, .dsh-sc-no-anim *::after { animation: none !important; transition: none !important; }'))
    assert.ok(cssText.includes('@media (prefers-reduced-motion: reduce)'))
  } finally {
    document.documentElement.removeAttribute('data-dsh-sc-animations')
    await unmountNode(mounted)
  }
})

test('SessionRow keeps a visible size-12 host status icon with the localized state name', async () => {
  const config = core.normalizeConfig({})
  for (const tone of ['running', 'pending', 'unread']) {
    const row = rowFor(tone, tone)
    const mounted = await mountNode(React.createElement(core.SidebarNowContext.Provider, { value: NOW },
      React.createElement(core.SessionRow, {
        row, config, t, current: false, selection: { active: false, ids: [] },
        onToggleSelect: noop, onOpen: noop, onPin: noop, onArchive: noop, onMove: noop,
        useContextMenu: () => ({ getTriggerProps: (_target, handlers = {}) => handlers }),
        showWorkspace: true, folders: [],
      })))
    try {
      const meta = mounted.container.querySelector('.dsh-sc-row-status')
      assert.ok(meta, `${tone} row keeps its status slot`)
      assert.equal(meta.getAttribute('role'), 'img')
      assert.ok(meta.getAttribute('aria-label').includes(t(row.state.labelKey)),
        `${tone} row exposes its localized state name`)
      assert.ok(meta.getAttribute('title').includes(t(row.state.labelKey)))
      assertHostGlyph(meta.querySelector('.dsh-sc-status-glyph'), tone, 12)
    } finally {
      await unmountNode(mounted)
    }
  }
})

test('narrow activity badge reuses the same host status glyph and never collapses back to a plain dot', async () => {
  const config = core.normalizeConfig({})
  const cases = [
    { rows: [rowFor('running', 'r')], tone: 'running' },
    { rows: [rowFor('pending', 'p')], tone: 'pending' },
    { rows: [rowFor('unread', 'u')], tone: 'unread' },
    { rows: [rowFor('unread', 'u'), rowFor('running', 'r'), rowFor('pending', 'p')], tone: 'pending' },
  ]
  for (const entry of cases) {
    const mounted = await mountNode(React.createElement(core.NarrowActivityBadge, { config, rows: entry.rows, t }))
    try {
      const badge = mounted.container.querySelector('[data-dsh-sc-activity-badge]')
      assert.ok(badge)
      assert.ok(badge.getAttribute('aria-label').includes(t('dock.running')))
      const glyph = badge.querySelector(':scope > .dsh-sc-status-glyph')
      assertHostGlyph(glyph, entry.tone, 12)
      assert.ok(!badge.querySelector('.dsh-sc-dot'), 'the narrow rail does not fall back to a solid dot')
      assert.ok(badge.querySelector('.dsh-sc-activity-badge-count'))
    } finally {
      await unmountNode(mounted)
    }
  }
})

test('dock labels include current status in rows and non-collapsible headers expose count summaries', async () => {
  const rows = [rowFor('running', 'r'), rowFor('pending', 'p'), rowFor('unread', 'u')]
  const config = core.normalizeConfig({ animations: false })
  let mounted = await mountNode(React.createElement(core.Dock, {
    config, rows, collapsed: false, onToggle: noop, onOpen: noop, t, now: NOW, wide: true,
  }))
  try {
    const { container } = mounted
    const toggle = container.querySelector('.dsh-sc-dock-toggle')
    assert.equal(toggle.getAttribute('aria-label'), '收起会话坞 · 运行中 1 · 待确认 1 · 未读 1')
    assert.equal(toggle.getAttribute('title'), toggle.getAttribute('aria-label'))

    for (const row of rows) {
      const button = container.querySelector(`.dsh-sc-dock-row[data-session-id="${row.id}"]`)
      const stateLabel = t(row.state.labelKey)
      assert.ok(button.getAttribute('aria-label').includes(row.title), 'button name keeps the session title')
      assert.ok(button.getAttribute('aria-label').includes(stateLabel), 'button name includes the live status')
      assert.ok(button.getAttribute('title').includes(stateLabel), 'tooltip includes the live status')
    }
  } finally {
    await unmountNode(mounted)
  }

  const locked = core.normalizeConfig({ collapseDock: false, animations: false })
  mounted = await mountNode(React.createElement(core.Dock, {
    config: locked, rows, collapsed: false, onToggle: noop, onOpen: noop, t, now: NOW, wide: true,
  }))
  try {
    const head = mounted.container.querySelector('.dsh-sc-dock-head')
    assert.notEqual(head.tagName, 'BUTTON', 'collapseDock=false keeps a static header')
    assert.equal(head.getAttribute('role'), 'group')
    assert.equal(head.getAttribute('aria-label'), '活动会话 · 运行中 1 · 待确认 1 · 未读 1',
      'the non-collapsible header still exposes the count summary instead of only its title')
    assert.equal(head.getAttribute('title'), head.getAttribute('aria-label'))
    assert.equal(head.querySelectorAll('.dsh-sc-dock-count').length, 3)
  } finally {
    await unmountNode(mounted)
  }
})
