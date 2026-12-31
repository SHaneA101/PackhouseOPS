import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const config = readFileSync(new URL('../JavaScript/supabase-config.js', import.meta.url), 'utf8')
const hour = 3600000
async function browser({ storage = new Map(), pathname = '/Pages/index.html', offline = false } = {}) {
  const events = {}
  const redirects = []
  const scopes = []
  let now = hour * 10
  let timer
  let key
  const auth = {
    getSession: async () => ({ data: { session: { user: {} } } }),
    signOut: async ({ scope }) => {
      scopes.push(scope)
      return { error: offline ? new Error('offline') : null }
    },
  }
  const addEventListener = (name, listener) => { events[name] = listener }
  const window = { addEventListener, supabase: { createClient(url, anon, options) {
    key = options.auth.storageKey
    storage.set(key, 'session')
    return { auth }
  } } }
  runInNewContext(config, {
    window, URL, document: { addEventListener, documentElement: {} },
    location: { pathname, replace: url => redirects.push(url) },
    Date: { now: () => now },
    localStorage: {
      getItem: k => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, v),
      removeItem: k => storage.delete(k),
    },
    setTimeout(fn, delay) { timer = { fn, delay } },
    clearTimeout() { timer = null },
  })
  await window.packhouseSupabaseReady
  return { events, scopes, redirects, storage, key, get timer() { return timer },
    advance(ms) { now += ms } }
}

test('one hour of inactivity expires the browser session, including after a background check', async () => {
  const tab = await browser()
  tab.advance(hour - 1)
  tab.events.focus()
  assert.equal(tab.timer.delay, 1)
  tab.advance(1)
  await tab.timer.fn()
  assert.deepEqual(tab.scopes, ['local'])
  assert.deepEqual(tab.redirects, ['/Pages/login.html'])
})

test('real input in another tab extends the deadline, synthetic input does not', async () => {
  const first = await browser()
  const second = await browser({ storage: first.storage })
  second.advance(5000)
  second.events.keydown({ isTrusted: true })
  first.advance(hour)
  first.events.click({ isTrusted: false })
  await first.timer.fn()
  assert.equal(first.timer.delay, 5000)
  assert.deepEqual(first.scopes, [])
})

test('resuming after sleep cannot revive an expired session with a click', async () => {
  const tab = await browser()
  tab.advance(hour + 100)
  let blocked = false
  tab.events.click({ isTrusted: true, preventDefault() {}, stopImmediatePropagation() { blocked = true } })
  assert.ok(blocked)
  assert.deepEqual(tab.scopes, ['local'])
})

test('reopening an expired session clears local credentials even offline', async () => {
  const storage = new Map([['packhouseLastActivity', String(hour)], ['packhouseSession', 'profile']])
  const tab = await browser({ storage, offline: true })
  assert.equal(storage.has(tab.key), false)
  assert.equal(storage.has('packhouseSession'), false)
  assert.deepEqual(tab.redirects, ['/Pages/login.html'])
})

test('public authentication pages allow a new sign-in', async () => {
  for (const pathname of ['/Pages/login.html', '/Pages/register.html']) {
    const tab = await browser({ pathname })
    assert.equal(tab.timer, undefined)
  }
})
