import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { stripTypeScriptTypes } from 'node:module'
import { Window } from 'happy-dom'

const source = await readFile(new URL('../src/guestbook.ts', import.meta.url), 'utf8')
const js = stripTypeScriptTypes(source.replace(
  "import { supabase } from './supabase'",
  'const supabase = globalThis.__guestbookTestClient',
), { mode: 'strip' })
let moduleId = 0
const flush = () => new Promise((resolve) => setImmediate(resolve))
async function settle() { await flush(); await flush() }

function entry(number, extra = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
    name: `방문자 ${number}`,
    message: `메모 ${number}`,
    created_at: new Date(Date.UTC(2026, 0, 1, 0, number)).toISOString(),
    ...extra,
  }
}

function fakeClient() {
  const state = { reads: [], writes: [], queries: [], insertResults: [], readResults: [], removed: false }
  const client = {
    from(table) {
      assert.equal(table, 'guestbook_entries')
      const query = { kind: 'read', filters: [], orders: [], signal: null }
      state.queries.push(query)
      const builder = {
        select() { return this },
        order(column, options) { query.orders.push([column, options]); return this },
        limit(value) { query.limit = value; return this },
        or(value) { query.filters.push(value); return this },
        eq(column, value) { query.filters.push([column, value]); return this },
        abortSignal(signal) { query.signal = signal; return this },
        single() { return this },
        insert(value) { query.kind = 'write'; query.body = value; return this },
        then(resolve, reject) {
          if (query.kind === 'write') {
            state.writes.push({ ...query.body })
            const result = state.insertResults.shift() ?? { data: { ...query.body, created_at: entry(100).created_at }, error: null }
            return Promise.resolve(result).then(resolve, reject)
          }
          state.reads.push(query)
          return Promise.resolve(state.readResults.shift() ?? { data: [], error: null }).then(resolve, reject)
        },
      }
      return builder
    },
    channel() {
      return {
        on(_type, filter, callback) { state.filter = filter; state.onInsert = callback; return this },
        subscribe(callback) { state.onStatus = callback; return this },
      }
    },
    removeChannel() { state.removed = true; return Promise.resolve() },
  }
  return { client, state }
}

async function mount(t, initial = [], configured = true) {
  const window = new Window({ url: 'http://localhost/#/guestbook' })
  globalThis.window = window
  globalThis.document = window.document
  const { client, state } = fakeClient()
  state.readResults.push({ data: initial, error: null })
  globalThis.__guestbookTestClient = configured ? client : null
  const module = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}#${moduleId++}`)
  const root = document.createElement('main')
  document.body.append(root)
  const cleanup = module.mountGuestbook(root)
  t.after(() => { cleanup(); window.close(); delete globalThis.__guestbookTestClient })
  await settle()
  const find = (selector) => root.querySelector(selector)
  const submit = async (name, message) => {
    find('#guest-name').value = name
    find('#guest-message').value = message
    find('#guestbook-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
    await settle()
  }
  return { root, find, submit, state, cleanup, window }
}

test('unconfigured guestbook disables posting and explains its state', async (t) => {
  const { find, state } = await mount(t, [], false)
  assert.equal(find('button[type="submit"]').disabled, true)
  assert.match(find('#board-status').textContent, /준비 중/)
  assert.equal(state.reads.length, 0)
})

test('loads existing messages newest first and renders HTML as text', async (t) => {
  const { root, find } = await mount(t, [entry(1), entry(2, { message: '<img src=x onerror=alert(1)>' })])
  assert.equal(root.querySelectorAll('.postit').length, 2)
  assert.equal(find('.postit-message').textContent, '<img src=x onerror=alert(1)>')
  assert.equal(root.querySelectorAll('.postit img').length, 0)
  assert.match(find('#entry-count').textContent, /2개의/)
})

test('saves trimmed input, displays the returned row, clears message and retains name', async (t) => {
  const { find, state, submit } = await mount(t)
  await submit('  민수  ', '  반가워요!\n좋은 하루 보내세요.  ')
  assert.equal(state.writes.length, 1)
  assert.equal(state.writes[0].name, '민수')
  assert.equal(state.writes[0].message, '반가워요!\n좋은 하루 보내세요.')
  assert.equal(find('.postit-message').textContent, state.writes[0].message)
  assert.equal(find('#guest-message').value, '')
  assert.equal(find('#guest-name').value.trim(), '민수')
  assert.match(find('#form-status').textContent, /메모가 붙었어요/)
})

test('whitespace-only input never reaches the database', async (t) => {
  const { state, submit } = await mount(t)
  await submit('   ', 'hello')
  await submit('name', '\n  ')
  assert.equal(state.writes.length, 0)
})

test('receives another visitor’s insert and deduplicates repeated realtime events', async (t) => {
  const { root, find, state } = await mount(t)
  assert.equal(state.filter.event, 'INSERT')
  state.onInsert({ new: entry(7) })
  state.onInsert({ new: entry(7) })
  assert.equal(root.querySelectorAll('.postit').length, 1)
  assert.equal(find('.postit-message').textContent, '메모 7')
  assert.equal(find('.postit').classList.contains('postit-new'), true)
})

test('retains input after a failure and reuses the id when retrying', async (t) => {
  const { find, state, submit } = await mount(t)
  state.insertResults.push({ data: null, error: { message: 'network failure' } })
  await submit('방문자', '다시 시도해 볼게요')
  assert.equal(find('#guest-message').value, '다시 시도해 볼게요')
  assert.equal(find('button[type="submit"]').disabled, false)
  assert.match(find('#form-status').textContent, /다시 눌러주세요/)
  await submit('방문자', '다시 시도해 볼게요')
  assert.equal(state.writes[0].id, state.writes[1].id)
  assert.equal(find('.postit-message').textContent, '다시 시도해 볼게요')
})

test('confirms an already saved id after an ambiguous previous response', async (t) => {
  const { root, find, state, submit } = await mount(t)
  state.insertResults.push({ data: null, error: { code: '23505' } })
  state.readResults.push({ data: entry(8, { name: '재시도', message: '이미 저장됨' }), error: null })
  await submit('재시도', '이미 저장됨')
  assert.equal(root.querySelectorAll('.postit').length, 1)
  assert.equal(find('#guest-message').value, '')
  assert.match(find('#form-status').textContent, /메모가 붙었어요/)
})

test('offers retry after a read error and recovers', async (t) => {
  const { find, state } = await mount(t)
  state.readResults.push({ data: null, error: { message: 'offline' } })
  state.onStatus('SUBSCRIBED')
  await settle()
  assert.equal(find('#retry-load').hidden, false)
  state.readResults.push({ data: [entry(3)], error: null })
  find('#retry-load').click()
  await settle()
  assert.equal(find('.postit-message').textContent, '메모 3')
  assert.equal(find('#retry-load').hidden, true)
})

test('loads older pages without duplicates when new realtime entries arrive', async (t) => {
  const initial = Array.from({ length: 24 }, (_, index) => entry(50 - index))
  const { root, find, state } = await mount(t, initial)
  assert.equal(find('#load-more').hidden, false)
  state.onInsert({ new: entry(60) })
  state.readResults.push({ data: [entry(26), entry(25)], error: null })
  find('#load-more').click()
  await settle()
  assert.equal(root.querySelectorAll('.postit').length, 27)
  assert.equal(find('#load-more').hidden, true)
  assert.ok(state.reads.at(-1).filters[0].includes(initial.at(-1).created_at))
})

test('catches more than a page of missed inserts after reconnecting', async (t) => {
  const { root, state, find } = await mount(t, [entry(1)])
  state.readResults.push(
    { data: Array.from({ length: 24 }, (_, index) => entry(index + 2)), error: null },
    { data: [entry(26), entry(27)], error: null },
  )
  state.onStatus('SUBSCRIBED')
  await settle()
  await settle()
  assert.equal(root.querySelectorAll('.postit').length, 27)
  assert.equal(find('.postit-message').textContent, '메모 27')
  assert.equal(find('#realtime-status').textContent, '실시간 연결됨')
})

test('leaving the guestbook removes its realtime channel and ignores late events', async (t) => {
  const { root, state, cleanup } = await mount(t)
  cleanup()
  state.onInsert({ new: entry(4) })
  assert.equal(state.removed, true)
  assert.equal(root.querySelectorAll('.postit').length, 0)
})
