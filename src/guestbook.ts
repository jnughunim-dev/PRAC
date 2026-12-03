import { supabase } from './supabase'

interface Entry {
  id: string
  name: string
  message: string
  created_at: string
  image_path?: string | null
}

const PAGE_SIZE = 24
const COLUMNS = 'id, name, message, created_at, image_path'
const IMAGE_BUCKET = 'guestbook-images'
const MAX_IMAGE_SIZE = 5 * 1024 * 1024
const IMAGE_EXTENSIONS = new Map([
  ['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp'], ['image/gif', 'gif'],
])
const IMAGE_PATH_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|gif)$/

async function validateImage(file: File): Promise<void> {
  if (!IMAGE_EXTENSIONS.has(file.type)) throw new Error('JPG, PNG, WebP, GIF 이미지를 선택해 주세요.')
  if (!file.size || file.size > MAX_IMAGE_SIZE) throw new Error('이미지는 5MB 이하의 비어 있지 않은 파일로 선택해 주세요.')
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const startsWith = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte)
  const matches = file.type === 'image/jpeg' ? startsWith(0xff, 0xd8, 0xff)
    : file.type === 'image/png' ? startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
    : file.type === 'image/gif' ? startsWith(0x47, 0x49, 0x46, 0x38) && [0x37, 0x39].includes(bytes[4]) && bytes[5] === 0x61
    : startsWith(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  if (!matches) throw new Error('이미지 파일을 확인할 수 없어요. 다른 이미지를 선택해 주세요.')
}

interface PendingSubmission {
  id: string
  name: string
  message: string
  image: File | null
  imagePath: string | null
  uploaded: boolean
}
const dateFormatter = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
})

export function mountGuestbook(root: HTMLElement): () => void {
  const client = supabase
  root.innerHTML = `
    <header class="guestbook-heading">
      <p class="eyebrow">GUESTBOOK</p>
      <h1>머물다 간 마음들</h1>
      <p>반가운 인사도, 소소한 이야기도 좋아요.<br>당신의 한마디를 이곳에 붙여주세요.</p>
    </header>
    <div class="guestbook-layout">
      <section class="guestbook-compose" aria-labelledby="compose-title">
        <span class="compose-mark" aria-hidden="true">✎</span>
        <h2 id="compose-title">메모 한 장 남기기</h2>
        <p class="compose-description">오늘의 방문을 기억할 수 있도록.</p>
        <form id="guestbook-form">
          <label for="guest-name">이름 <span>최대 30자</span></label>
          <input id="guest-name" name="name" placeholder="어떤 이름으로 남길까요?" maxlength="30" required autocomplete="nickname">
          <label for="guest-message">하고 싶은 말</label>
          <textarea id="guest-message" name="message" placeholder="여기에 자유롭게 적어주세요." maxlength="500" rows="7" required aria-describedby="message-counter"></textarea>
          <p id="message-counter" class="message-counter">0 / 500</p>
          <div class="image-attachment">
            <input id="guest-image" type="file" accept="image/jpeg,image/png,image/webp,image/gif" aria-label="첨부할 이미지 선택" hidden>
            <button id="attach-image" class="secondary-button attach-image-button" type="button" aria-describedby="image-hint">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m9 13 6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l9-9"/><path d="m7 15 8-8"/></svg>
              <span>이미지 첨부하기</span>
            </button>
            <p id="image-hint" class="image-hint">JPG, PNG, WebP, GIF · 한 장 · 최대 5MB</p>
            <figure id="image-preview" class="image-preview" hidden>
              <img id="image-preview-content" alt="첨부할 이미지 미리보기">
              <figcaption><span id="image-file-name"></span><button id="remove-image" type="button">첨부 취소</button></figcaption>
            </figure>
            <p id="image-status" class="image-status" role="status" aria-live="polite"></p>
          </div>
          <button class="primary-button" type="submit">작성하기</button>
          <p class="form-notice">이름, 이야기와 첨부 이미지는 누구나 볼 수 있어요.</p>
          <p id="form-status" class="form-status" role="status" aria-live="polite"></p>
        </form>
      </section>
      <section class="guestbook-wall" aria-labelledby="wall-title">
        <div class="wall-heading">
          <div><h2 id="wall-title">우리의 작은 메모들</h2><p id="entry-count">마음이 모이는 공간</p></div>
          <span id="realtime-status" class="realtime-status" role="status">연결 중</span>
        </div>
        <p id="board-status" class="board-status" role="status" aria-live="polite">메모를 불러오고 있어요.</p>
        <button id="retry-load" class="secondary-button" type="button" hidden>다시 불러오기</button>
        <ul id="guestbook-entries" class="postit-grid" aria-label="방명록 목록"></ul>
        <button id="load-more" class="secondary-button load-more" type="button" hidden>이전 메모 더 보기</button>
      </section>
    </div>
  `

  const form = root.querySelector<HTMLFormElement>('#guestbook-form')!
  const nameInput = root.querySelector<HTMLInputElement>('#guest-name')!
  const messageInput = root.querySelector<HTMLTextAreaElement>('#guest-message')!
  const submitButton = form.querySelector<HTMLButtonElement>('button[type="submit"]')!
  const formStatus = root.querySelector<HTMLElement>('#form-status')!
  const boardStatus = root.querySelector<HTMLElement>('#board-status')!
  const realtimeStatus = root.querySelector<HTMLElement>('#realtime-status')!
  const list = root.querySelector<HTMLUListElement>('#guestbook-entries')!
  const count = root.querySelector<HTMLElement>('#entry-count')!
  const counter = root.querySelector<HTMLElement>('#message-counter')!
  const retryButton = root.querySelector<HTMLButtonElement>('#retry-load')!
  const moreButton = root.querySelector<HTMLButtonElement>('#load-more')!
  const imageInput = root.querySelector<HTMLInputElement>('#guest-image')!
  const attachButton = root.querySelector<HTMLButtonElement>('#attach-image')!
  const attachLabel = attachButton.querySelector('span')!
  const preview = root.querySelector<HTMLElement>('#image-preview')!
  const previewImage = root.querySelector<HTMLImageElement>('#image-preview-content')!
  const fileName = root.querySelector<HTMLElement>('#image-file-name')!
  const removeImageButton = root.querySelector<HTMLButtonElement>('#remove-image')!
  const imageStatus = root.querySelector<HTMLElement>('#image-status')!
  const entries = new Map<string, Entry>()
  const cards = new Map<string, HTMLLIElement>()
  let active = true
  let loading = false
  let saving = false
  let cursor: Entry | null = null
  let syncCursor: Entry | null = null
  let hasMore = false
  let reconcilePending = false
  let connected = false
  let selectedImage: File | null = null
  let previewUrl: string | null = null
  let imageSelectionVersion = 0
  let validatingImage = false
  let pendingSubmission: PendingSubmission | null = null
  const requests = new Set<AbortController>()

  function setFormStatus(text: string, error = false) {
    formStatus.textContent = text
    formStatus.classList.toggle('is-error', error)
  }

  function resetImage() {
    imageSelectionVersion++
    validatingImage = false
    submitButton.disabled = saving || !client
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    previewUrl = null
    selectedImage = null
    imageInput.value = ''
    previewImage.removeAttribute('src')
    preview.hidden = true
    fileName.textContent = ''
    imageStatus.textContent = ''
    imageStatus.classList.remove('is-error')
    attachLabel.textContent = '이미지 첨부하기'
  }

  attachButton.addEventListener('click', () => imageInput.click())
  removeImageButton.addEventListener('click', () => {
    if (saving) return
    resetImage()
    attachButton.focus()
  })
  imageInput.addEventListener('change', async () => {
    const file = imageInput.files?.[0]
    if (!file || saving || !client) return
    const version = ++imageSelectionVersion
    validatingImage = true
    submitButton.disabled = true
    attachLabel.textContent = '이미지 확인 중…'
    imageStatus.textContent = ''
    try {
      await validateImage(file)
      if (!active || version !== imageSelectionVersion) return
      const nextUrl = URL.createObjectURL(file)
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      previewUrl = nextUrl
      selectedImage = file
      previewImage.src = nextUrl
      fileName.textContent = file.name
      preview.hidden = false
      imageStatus.textContent = '작성하기를 누르면 이미지도 함께 저장돼요.'
      imageStatus.classList.remove('is-error')
    } catch (error) {
      if (!active || version !== imageSelectionVersion) return
      imageStatus.textContent = error instanceof Error ? error.message : '이미지를 읽지 못했어요. 다시 선택해 주세요.'
      imageStatus.classList.add('is-error')
    } finally {
      if (active && version === imageSelectionVersion) {
        validatingImage = false
        imageInput.value = ''
        attachLabel.textContent = selectedImage ? '이미지 변경하기' : '이미지 첨부하기'
        submitButton.disabled = saving
      }
    }
  })

  function render(incoming: Entry[], animate = false) {
    for (const entry of incoming) {
      entries.set(entry.id, entry)
      if (cards.has(entry.id)) continue
      const card = document.createElement('li')
      card.className = `postit${animate ? ' postit-new' : ''}`
      const seed = [...entry.id].reduce((sum, char) => sum + char.charCodeAt(0), 0)
      card.dataset.color = String(seed % 5)
      card.style.setProperty('--tilt', `${(seed % 5 - 2) * 0.7}deg`)
      const message = document.createElement('p')
      message.className = 'postit-message'
      message.textContent = entry.message
      const footer = document.createElement('footer')
      const author = document.createElement('strong')
      author.textContent = entry.name
      const date = document.createElement('time')
      date.dateTime = entry.created_at
      date.textContent = dateFormatter.format(new Date(entry.created_at))
      footer.append(author, date)
      card.append(message, footer)
      if (entry.image_path && IMAGE_PATH_PATTERN.test(entry.image_path) && entry.image_path.startsWith(`${entry.id}/`) && client) {
        const { data } = client.storage.from(IMAGE_BUCKET).getPublicUrl(entry.image_path)
        const figure = document.createElement('figure')
        figure.className = 'postit-attachment'
        const link = document.createElement('a')
        link.href = data.publicUrl
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
        link.className = 'postit-image-link'
        link.setAttribute('aria-label', `${entry.name}님의 첨부 이미지 크게 보기`)
        const image = document.createElement('img')
        image.src = data.publicUrl
        image.alt = `${entry.name}님의 첨부 이미지`
        image.loading = 'lazy'
        image.decoding = 'async'
        image.className = 'postit-image'
        const errorMessage = document.createElement('figcaption')
        errorMessage.className = 'postit-image-error'
        errorMessage.textContent = '이미지를 불러오지 못했어요.'
        errorMessage.hidden = true
        image.addEventListener('error', () => { link.hidden = true; errorMessage.hidden = false }, { once: true })
        link.append(image)
        figure.append(link, errorMessage)
        card.insertBefore(figure, message)
      }
      cards.set(entry.id, card)
    }
    const ordered = [...entries.values()].sort((a, b) =>
      Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id))
    // Move only cards whose position changed, preserving existing animations.
    ordered.forEach((entry, index) => {
      const card = cards.get(entry.id)!
      if (list.children[index] !== card) list.insertBefore(card, list.children[index] ?? null)
    })
    count.textContent = `${entries.size}개의 메모${hasMore ? ' · 이전 메모가 더 있어요' : ''}`
    if (entries.size) boardStatus.textContent = ''
  }

  async function loadEntries(older = false) {
    if (!client || !active) return
    if (loading) {
      if (!older) reconcilePending = true
      return
    }
    loading = true
    moreButton.disabled = true
    retryButton.hidden = true
    if (!entries.size) boardStatus.textContent = '메모를 불러오고 있어요.'
    const controller = new AbortController()
    requests.add(controller)
    const timeout = window.setTimeout(() => controller.abort(), 15_000)
    try {
      const syncing = !older && syncCursor !== null
      let query = client.from('guestbook_entries').select(COLUMNS)
        .order('created_at', { ascending: syncing }).order('id', { ascending: syncing }).limit(PAGE_SIZE)
      // Walk forward from the last fetched row to catch every missed insert,
      // even when more than one page was posted while this tab was offline.
      if (syncing && syncCursor) {
        query = query.or(`created_at.gt.${syncCursor.created_at},and(created_at.eq.${syncCursor.created_at},id.gt.${syncCursor.id})`)
      }
      if (older && cursor) {
        query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`)
      }
      const { data, error } = await query.abortSignal(controller.signal)
      if (!active) return
      if (error) throw error
      const rows = data as Entry[]
      if (older || !syncing) {
        cursor = rows.at(-1) ?? cursor
        hasMore = rows.length === PAGE_SIZE
      }
      if (syncing) {
        syncCursor = rows.at(-1) ?? syncCursor
        if (rows.length === PAGE_SIZE) reconcilePending = true
      } else if (!older) {
        syncCursor = rows[0] ?? null
      }
      render(rows)
      moreButton.hidden = !hasMore
      boardStatus.textContent = entries.size ? '' : '아직 메모가 없어요. 첫 번째 인사를 남겨주세요!'
    } catch {
      if (!active) return
      boardStatus.textContent = '메모를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
      retryButton.hidden = false
    } finally {
      window.clearTimeout(timeout)
      requests.delete(controller)
      loading = false
      if (active) {
        moreButton.disabled = false
        if (reconcilePending) {
          reconcilePending = false
          void loadEntries()
        }
      }
    }
  }

  messageInput.addEventListener('input', () => {
    counter.textContent = `${messageInput.value.length} / 500`
    messageInput.setCustomValidity('')
  })
  nameInput.addEventListener('input', () => nameInput.setCustomValidity(''))
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!client || saving || validatingImage) return
    const name = nameInput.value.trim()
    const message = messageInput.value.trim()
    nameInput.setCustomValidity(name ? '' : '이름을 입력해 주세요.')
    messageInput.setCustomValidity(message ? '' : '하고 싶은 말을 입력해 주세요.')
    if (!form.reportValidity()) return
    saving = true
    submitButton.disabled = true
    submitButton.textContent = '붙이는 중…'
    nameInput.readOnly = messageInput.readOnly = true
    attachButton.disabled = imageInput.disabled = removeImageButton.disabled = true
    setFormStatus('')
    // Reuse the ID after an ambiguous network failure to avoid duplicate posts on retry.
    if (!pendingSubmission || pendingSubmission.name !== name || pendingSubmission.message !== message || pendingSubmission.image !== selectedImage) {
      const id = crypto.randomUUID()
      pendingSubmission = {
        id, name, message, image: selectedImage, uploaded: false,
        imagePath: selectedImage ? `${id}/${crypto.randomUUID()}.${IMAGE_EXTENSIONS.get(selectedImage.type)}` : null,
      }
    }
    const submission = pendingSubmission
    const controller = new AbortController()
    requests.add(controller)
    const timeout = window.setTimeout(() => controller.abort(), submission.image ? 60_000 : 15_000)
    try {
      if (submission.image && submission.imagePath && !submission.uploaded) {
        submitButton.textContent = '이미지 올리는 중…'
        const { error } = await client.storage.from(IMAGE_BUCKET).upload(submission.imagePath, submission.image, {
          contentType: submission.image.type, upsert: false, cacheControl: '31536000',
        })
        if (!active) return
        controller.signal.throwIfAborted()
        // A lost upload response may be retried at the same unpredictable UUID path.
        if (error && !('statusCode' in error && String(error.statusCode) === '409')) {
          throw new Error('이미지를 올리지 못했어요. 연결 상태를 확인한 뒤 다시 눌러주세요. 글과 이미지는 그대로 남아 있어요.')
        }
        submission.uploaded = true
        submitButton.textContent = '붙이는 중…'
      }
      const payload = {
        id: submission.id, name: submission.name, message: submission.message,
        ...(submission.imagePath ? { image_path: submission.imagePath } : {}),
      }
      const { data, error } = await client.from('guestbook_entries')
        .insert(payload).select(COLUMNS).abortSignal(controller.signal).single()
      if (!active) return
      let saved = data as Entry | null
      if (error?.code === '23505') {
        const result = await client.from('guestbook_entries').select(COLUMNS)
          .eq('id', submission.id).abortSignal(controller.signal).single()
        if (!active) return
        if (result.error) throw result.error
        saved = result.data as Entry
      } else if (error) {
        throw error
      }
      if (!saved) throw new Error('No entry returned')
      render([saved], true)
      pendingSubmission = null
      messageInput.value = ''
      counter.textContent = '0 / 500'
      resetImage()
      setFormStatus('메모가 붙었어요. 마음을 남겨주셔서 고마워요!')
    } catch (error) {
      if (active) setFormStatus(error instanceof Error && error.message.startsWith('이미지를 올리지')
        ? error.message
        : '저장 여부를 확인하지 못했어요. 연결을 확인한 뒤 다시 눌러주세요. 글과 첨부 이미지는 그대로 남아 있어요.', true)
    } finally {
      window.clearTimeout(timeout)
      requests.delete(controller)
      saving = false
      if (active) {
        submitButton.disabled = false
        submitButton.textContent = '작성하기'
        nameInput.readOnly = messageInput.readOnly = false
        attachButton.disabled = imageInput.disabled = removeImageButton.disabled = false
      }
    }
  })
  retryButton.addEventListener('click', () => void loadEntries())
  moreButton.addEventListener('click', () => void loadEntries(true))

  if (!client) {
    nameInput.disabled = messageInput.disabled = submitButton.disabled = attachButton.disabled = imageInput.disabled = true
    boardStatus.textContent = '방명록을 준비 중이에요. 연결이 완료되면 메모를 남길 수 있어요.'
    realtimeStatus.textContent = '준비 중'
    return () => { active = false }
  }

  const channel = client.channel(`guestbook-${crypto.randomUUID()}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'guestbook_entries' }, (payload) => {
      if (active) render([payload.new as Entry], true)
    })
    .subscribe((status) => {
      if (!active) return
      connected = status === 'SUBSCRIBED'
      realtimeStatus.textContent = connected ? '실시간 연결됨' : '연결 재시도 중'
      realtimeStatus.classList.toggle('is-connected', connected)
      // Catch inserts between the initial fetch and subscription, and on reconnect.
      if (connected) void loadEntries()
    })
  void loadEntries()
  // Reconcile missed events while offline, and keep working if Realtime is unavailable.
  const interval = window.setInterval(() => {
    if (document.visibilityState === 'visible') void loadEntries()
  }, 30_000)
  const onReturn = () => {
    if (document.visibilityState === 'visible') void loadEntries()
  }
  document.addEventListener('visibilitychange', onReturn)
  window.addEventListener('online', onReturn)

  return () => {
    active = false
    imageSelectionVersion++
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    for (const request of requests) request.abort()
    window.clearInterval(interval)
    document.removeEventListener('visibilitychange', onReturn)
    window.removeEventListener('online', onReturn)
    void client.removeChannel(channel)
  }
}
