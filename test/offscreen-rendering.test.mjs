import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

// The offscreen containment experiment (content-visibility:auto on large,
// expanded workspace/time-group row lists) was measured in real headless
// Chromium and rolled back: expansion work moved offscreen, but a rapid scroll
// through the expanded groups had to re-layout every skipped list on entry
// (17-29 layouts, +0.6-0.9s layout time, with no task-time win overall). These
// guards keep the rejected CSS from quietly returning without that evidence.
const here = path.dirname(fileURLToPath(import.meta.url))
const source = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
const cssMarker = 'const CSS_TEXT = `'
const cssStart = source.indexOf(cssMarker)
const cssEnd = source.indexOf('\n`', cssStart)
assert.ok(cssStart >= 0 && cssEnd > cssStart, 'client.js must still embed CSS_TEXT')
const css = source.slice(cssStart + cssMarker.length, cssEnd)

test('offscreen containment stays rolled back: no content-visibility rules or opt-in rows attribute', () => {
  assert.doesNotMatch(css, /\bcontent-visibility\s*:/)
  assert.doesNotMatch(css, /\bcontain-intrinsic-size\s*:/)
  assert.doesNotMatch(source, /data-dsh-sc-offscreen-rows/)
  assert.doesNotMatch(source, /offscreenRowsAttrs/)
})

test('rejected experiment did not remove the safe row, collapse, tab or dock base styles', () => {
  // Groups still render ordinary lists and fold via the grid collapse wrapper
  // (never the hidden attribute); tabs, the top bar and dock keep their own
  // rules and are outside any containment selector.
  assert.match(css, /\.dsh-sc-rows \{ display: flex; flex-direction: column; gap: var\(--dsh-sc-list-gap, 2px\); \}/)
  assert.match(css, /\.dsh-sc-collapse \{[\s\S]{0,200}?display: grid; grid-template-rows: 1fr;/)
  assert.match(css, /\.dsh-sc-collapse\.is-collapsed \{[\s\S]{0,120}?grid-template-rows: 0fr;/)
  assert.match(css, /\.dsh-sc-sidebar \{[\s\S]{0,500}?overflow-y: auto;/)
  assert.match(css, /\.dsh-sc-tabsnav\b/)
  assert.match(css, /\.dsh-sc-dock \{/)
  // Collapsed groups remain aria-hidden + inert with their children released,
  // and no experiment selector may reintroduce group/time/tab/dock containment.
  assert.match(source, /'aria-hidden': collapsed \? 'true' : undefined/)
  assert.match(source, /inert: collapsed \? true : undefined/)
})
