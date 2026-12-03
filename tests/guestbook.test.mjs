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
  const state = {
    reads: [], writes: [], queries: [], insertResults: [], readResults: [], removed: false,
    uploads: [], uploadResults: [], operations: [], previewUrls: [], revokedUrls: [],
  }
  const client = {
    storage: {
      from(bucket) {
        assert.equal(bucket, 'guestbook-images')
        return {
          async upload(path, file, options) {
            state.uploads.push({ path, file, options })
            state.operations.push('upload')
            return await (state.uploadResults.shift() ?? { data: { path }, error: null })
          },
          getPublicUrl(path) {
            return { data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/${bucket}/${path}` } }
          },
        }
      },
    },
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
            state.operations.push('insert')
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
  const createObjectURL = URL.createObjectURL
  const revokeObjectURL = URL.revokeObjectURL
  URL.createObjectURL = () => {
    const url = `blob:http://localhost/image-${state.previewUrls.length}`
    state.previewUrls.push(url)
    return url
  }
  URL.revokeObjectURL = (url) => state.revokedUrls.push(url)
  state.readResults.push({ data: initial, error: null })
  globalThis.__guestbookTestClient = configured ? client : null
  const module = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}#${moduleId++}`)
  const root = document.createElement('main')
  document.body.append(root)
  const cleanup = module.mountGuestbook(root)
  t.after(() => {
    cleanup()
    window.close()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
    delete globalThis.__guestbookTestClient
  })
  await settle()
  const find = (selector) => root.querySelector(selector)
  const submit = async (name, message) => {
    find('#guest-name').value = name
    find('#guest-message').value = message
    find('#guestbook-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
    await settle()
  }
  const imageFile = (name = 'photo.png') => new window.File([
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
  ], name, { type: 'image/png' })
  const chooseImage = async (file) => {
    const transfer = new window.DataTransfer()
    transfer.items.add(file)
    find('#guest-image').files = transfer.files
    find('#guest-image').dispatchEvent(new window.Event('change'))
    await settle()
  }
  return { root, find, submit, state, cleanup, window, imageFile, chooseImage }
}

test('unconfigured guestbook disables posting and explains its state', async (t) => {
  const { find, state } = await mount(t, [], false)
  assert.equal(find('button[type="submit"]').disabled, true)
  assert.equal(find('#attach-image').disabled, true)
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

test('attachment button opens the native image picker', async (t) => {
  const { find } = await mount(t)
  let opened = false
  find('#guest-image').click = () => { opened = true }
  find('#attach-image').click()
  assert.equal(opened, true)
  assert.equal(find('#guest-image').getAttribute('accept'), 'image/jpeg,image/png,image/webp,image/gif')
})

test('previews the selected image without uploading, then cancels and releases its URL', async (t) => {
  const { find, state, imageFile, chooseImage, submit } = await mount(t)
  await chooseImage(imageFile('방문 사진.png'))
  assert.equal(find('#image-preview').hidden, false)
  assert.equal(find('#image-file-name').textContent, '방문 사진.png')
  assert.equal(find('#image-preview-content').getAttribute('src'), state.previewUrls[0])
  assert.equal(state.uploads.length, 0)
  find('#remove-image').click()
  assert.equal(find('#image-preview').hidden, true)
  assert.deepEqual(state.revokedUrls, state.previewUrls)
  await submit('방문자', '사진 없이 저장')
  assert.equal(state.uploads.length, 0)
  assert.equal(Object.hasOwn(state.writes[0], 'image_path'), false)
})

test('rejects unsupported, oversized and empty images before any upload', async (t) => {
  const { find, window, state, chooseImage } = await mount(t)
  await chooseImage(new window.File(['<svg/>'], 'image.svg', { type: 'image/svg+xml' }))
  assert.match(find('#image-status').textContent, /JPG, PNG/)
  await chooseImage(new window.File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }))
  assert.match(find('#image-status').textContent, /5MB/)
  await chooseImage(new window.File([], 'empty.png', { type: 'image/png' }))
  assert.match(find('#image-status').textContent, /비어 있지 않은/)
  assert.equal(find('#image-preview').hidden, true)
  assert.equal(find('button[type="submit"]').disabled, false)
  assert.equal(state.uploads.length, 0)
})

test('rejects a fake image header and preserves an earlier valid attachment', async (t) => {
  const { find, window, state, chooseImage, imageFile } = await mount(t)
  await chooseImage(imageFile('valid.png'))
  await chooseImage(new window.File(['<html>not a PNG</html>'], 'fake.png', { type: 'image/png' }))
  assert.match(find('#image-status').textContent, /확인할 수 없어요/)
  assert.equal(find('#image-file-name').textContent, 'valid.png')
  assert.equal(find('#image-preview').hidden, false)
  assert.equal(state.previewUrls.length, 1)
})

test('uploads an image before inserting the post, displays it, and clears the preview', async (t) => {
  const { find, state, imageFile, chooseImage, submit } = await mount(t)
  await chooseImage(imageFile())
  await submit('사진 방문자', '함께 남기는 사진')
  assert.deepEqual(state.operations, ['upload', 'insert'])
  assert.equal(state.uploads.length, 1)
  assert.equal(state.uploads[0].options.upsert, false)
  assert.equal(state.writes[0].image_path, state.uploads[0].path)
  assert.ok(state.writes[0].image_path.startsWith(`${state.writes[0].id}/`))
  assert.match(find('.postit-image').src, /\/storage\/v1\/object\/public\/guestbook-images\//)
  assert.equal(find('.postit-image').alt, '사진 방문자님의 첨부 이미지')
  assert.equal(find('.postit-image-link').target, '_blank')
  assert.equal(find('#image-preview').hidden, true)
  assert.equal(find('#guest-message').value, '')
  assert.deepEqual(state.revokedUrls, state.previewUrls)
})

test('upload failure keeps text and image, then retries the same path successfully', async (t) => {
  const { find, state, imageFile, chooseImage, submit } = await mount(t)
  await chooseImage(imageFile())
  state.uploadResults.push({ data: null, error: { statusCode: '500' } })
  await submit('방문자', '사진 재시도')
  assert.equal(state.writes.length, 0)
  assert.match(find('#form-status').textContent, /이미지를 올리지 못했어요/)
  assert.equal(find('#guest-message').value, '사진 재시도')
  assert.equal(find('#image-preview').hidden, false)
  assert.equal(find('#attach-image').disabled, false)
  await submit('방문자', '사진 재시도')
  assert.equal(state.uploads.length, 2)
  assert.equal(state.uploads[0].path, state.uploads[1].path)
  assert.equal(state.writes.length, 1)
})

test('a failed database insert reuses the uploaded image and original post id', async (t) => {
  const { find, state, imageFile, chooseImage, submit } = await mount(t)
  await chooseImage(imageFile())
  state.insertResults.push({ data: null, error: { code: '08006' } })
  await submit('방문자', '저장 재시도')
  assert.equal(find('#image-preview').hidden, false)
  await submit('방문자', '저장 재시도')
  assert.equal(state.uploads.length, 1)
  assert.equal(state.writes.length, 2)
  assert.equal(state.writes[0].id, state.writes[1].id)
  assert.equal(state.writes[0].image_path, state.writes[1].image_path)
})

test('recovers a lost upload response when the same UUID path already exists', async (t) => {
  const { state, imageFile, chooseImage, submit, find } = await mount(t)
  await chooseImage(imageFile())
  state.uploadResults.push(
    { data: null, error: { statusCode: '500' } },
    { data: null, error: { statusCode: '409' } },
  )
  await submit('방문자', '응답 재시도')
  await submit('방문자', '응답 재시도')
  assert.equal(state.writes.length, 1)
  assert.equal(state.uploads[0].path, state.uploads[1].path)
  assert.ok(find('.postit-image'))
})

test('existing and realtime image posts display alongside legacy text-only posts', async (t) => {
  const old = entry(1)
  const photo = entry(2)
  photo.image_path = `${photo.id}/${entry(3).id}.jpg`
  const { root, state } = await mount(t, [old, photo])
  assert.equal(root.querySelectorAll('.postit').length, 2)
  assert.equal(root.querySelectorAll('.postit-image').length, 1)
  const remote = entry(4)
  remote.image_path = `${remote.id}/${entry(5).id}.webp`
  state.onInsert({ new: remote })
  state.onInsert({ new: remote })
  assert.equal(root.querySelectorAll('.postit').length, 3)
  assert.equal(root.querySelectorAll('.postit-image').length, 2)
})

test('does not load arbitrary external image paths or paths belonging to another post', async (t) => {
  const { root } = await mount(t, [
    entry(1, { image_path: 'https://untrusted.example/image.png' }),
    entry(2, { image_path: `${entry(3).id}/${entry(4).id}.png` }),
  ])
  assert.equal(root.querySelectorAll('.postit-image').length, 0)
})

test('shows a readable fallback if a stored image cannot be loaded', async (t) => {
  const row = entry(1, { image_path: `${entry(1).id}/${entry(2).id}.png` })
  const { find, window } = await mount(t, [row])
  find('.postit-image').dispatchEvent(new window.Event('error'))
  assert.equal(find('.postit-image-link').hidden, true)
  assert.equal(find('.postit-image-error').hidden, false)
  assert.equal(find('.postit-message').textContent, row.message)
})

test('leaving during an upload releases the preview and ignores the late upload response', async (t) => {
  const { root, find, state, imageFile, chooseImage, window, cleanup } = await mount(t)
  await chooseImage(imageFile())
  let finishUpload
  state.uploadResults.push(new Promise((resolve) => { finishUpload = resolve }))
  find('#guest-name').value = '방문자'
  find('#guest-message').value = '올리는 중'
  find('#guestbook-form').dispatchEvent(new window.Event('submit', { cancelable: true }))
  await settle()
  assert.equal(find('#attach-image').disabled, true)
  assert.equal(find('#remove-image').disabled, true)
  find('#guestbook-form').dispatchEvent(new window.Event('submit', { cancelable: true }))
  assert.equal(state.uploads.length, 1)
  cleanup()
  finishUpload({ data: { path: state.uploads[0].path }, error: null })
  await settle()
  assert.equal(state.writes.length, 0)
  assert.equal(root.querySelectorAll('.postit').length, 0)
  assert.ok(state.revokedUrls.includes(state.previewUrls[0]))
})

test('canceling an attachment while its replacement is being checked leaves the form usable', async (t) => {
  const { find, state, imageFile, chooseImage, submit } = await mount(t)
  await chooseImage(imageFile('first.png'))
  const replacement = imageFile('second.png')
  let finishValidation
  replacement.slice = () => ({ arrayBuffer: () => new Promise((resolve) => { finishValidation = resolve }) })
  const choosing = chooseImage(replacement)
  await settle()
  assert.equal(find('button[type="submit"]').disabled, true)
  find('#remove-image').click()
  assert.equal(find('button[type="submit"]').disabled, false)
  finishValidation(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer)
  await choosing
  assert.equal(find('#image-preview').hidden, true)
  await submit('방문자', '첨부 취소 후 글 작성')
  assert.equal(state.uploads.length, 0)
  assert.equal(state.writes.length, 1)
})
