import assert from 'node:assert'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const clientSource = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')
const hostSource = fs.readFileSync(path.join(here, '..', 'index.js'), 'utf8')

let definition
vm.runInNewContext(clientSource, {
  window: { __ModuleLoader__: { load(value) { definition = value } } },
  console,
}, { filename: 'client.js' })
const core = definition.factory(() => new Proxy({}, { get: () => () => null })).__test

// Host schema defaults in index.js (`bool(true, …)` / `text('x', …)`) and the
// client DEFAULTS table must stay in sync: the settings page writes schema
// defaults while fresh client state reads DEFAULTS. Parse both sides and
// reconcile every shared key, including the default time-grouping switches.
test('index.js schema defaults match client DEFAULTS for every shared key', () => {
  const hostDefaults = {}
  const fieldPattern = /(\w+): (?:bool|text)\((true|false|'[^']*')/g
  for (const match of hostSource.matchAll(fieldPattern)) {
    const key = match[1]
    const raw = match[2]
    hostDefaults[key] = raw === 'true' ? true : raw === 'false' ? false : raw.slice(1, -1)
  }
  assert.ok(Object.keys(hostDefaults).length >= 50, 'the host schema parser found every field')
  const shared = Object.keys(hostDefaults).filter(key => key in core.DEFAULTS)
  assert.ok(shared.length >= 50, 'most host fields have a client default')
  for (const key of shared) {
    assert.equal(core.DEFAULTS[key], hostDefaults[key], `${key} default diverges between index.js and client DEFAULTS`)
  }
})

test('time-grouping defaults agree across host schema and client DEFAULTS', () => {
  for (const key of ['timeGroupsMode', 'timeGroupsRecent', 'timeGroupsSingle', 'timeGroupsCollapsible', 'sessionTimeDisplay']) {
    assert.ok(key in core.DEFAULTS, `client DEFAULTS carries ${key}`)
  }
  assert.equal(core.DEFAULTS.timeGroupsMode, 'all')
  assert.equal(core.DEFAULTS.timeGroupsRecent, true)
  assert.equal(core.DEFAULTS.timeGroupsSingle, true)
  assert.equal(core.DEFAULTS.sessionTimeDisplay, 'smart')
  const hostTimeGroupsMode = hostSource.match(/timeGroupsMode: text\('([^']+)'/)
  assert.equal(hostTimeGroupsMode?.[1], core.DEFAULTS.timeGroupsMode)
})

test('the default status filter accepts every filter mode and matches the host description', () => {
  assert.equal(core.DEFAULTS.defaultFilter, 'all')
  assert.ok(core.FILTER_MODES.includes('favorite'), 'favorite is a valid filter mode')
  assert.ok(core.FILTER_MODES.includes('todo'), 'todo is a valid filter mode')
  assert.ok(core.FILTER_MODES.includes(core.DEFAULTS.defaultFilter))
  const hostDescription = hostSource.match(/defaultFilter: text\('all', '([^']+)'\)/)?.[1] || ''
  for (const mode of core.FILTER_MODES) {
    assert.ok(hostDescription.includes(mode), `host defaultFilter description lists ${mode}`)
  }
})
