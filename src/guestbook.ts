import { supabase } from './supabase'

interface Entry {
  id: string
  name: string
  message: string
  created_at: string
}

const PAGE_SIZE = 24
const COLUMNS = 'id, name, message, created_at'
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
          <button class="primary-button" type="submit">작성하기</button>
          <p class="form-notice">남긴 이름과 이야기는 누구나 볼 수 있어요.</p>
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
  let pendingSubmission: { id: string; name: string; message: string } | null = null
  const requests = new Set<AbortController>()

  function setFormStatus(text: string, error = false) {
    formStatus.textContent = text
    formStatus.classList.toggle('is-error', error)
  }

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
    if (!client || saving) return
    const name = nameInput.value.trim()
    const message = messageInput.value.trim()
    nameInput.setCustomValidity(name ? '' : '이름을 입력해 주세요.')
    messageInput.setCustomValidity(message ? '' : '하고 싶은 말을 입력해 주세요.')
    if (!form.reportValidity()) return
    saving = true
    submitButton.disabled = true
    submitButton.textContent = '붙이는 중…'
    nameInput.readOnly = messageInput.readOnly = true
    setFormStatus('')
    // Reuse the ID after an ambiguous network failure to avoid duplicate posts on retry.
    if (!pendingSubmission || pendingSubmission.name !== name || pendingSubmission.message !== message) {
      pendingSubmission = { id: crypto.randomUUID(), name, message }
    }
    const submission = pendingSubmission
    const controller = new AbortController()
    requests.add(controller)
    const timeout = window.setTimeout(() => controller.abort(), 15_000)
    try {
      const { data, error } = await client.from('guestbook_entries')
        .insert(submission).select(COLUMNS).abortSignal(controller.signal).single()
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
      setFormStatus('메모가 붙었어요. 마음을 남겨주셔서 고마워요!')
    } catch {
      if (active) setFormStatus('저장 여부를 확인하지 못했어요. 연결을 확인한 뒤 다시 눌러주세요. 입력한 내용은 그대로 남아 있어요.', true)
    } finally {
      window.clearTimeout(timeout)
      requests.delete(controller)
      saving = false
      if (active) {
        submitButton.disabled = false
        submitButton.textContent = '작성하기'
        nameInput.readOnly = messageInput.readOnly = false
      }
    }
  })
  retryButton.addEventListener('click', () => void loadEntries())
  moreButton.addEventListener('click', () => void loadEntries(true))

  if (!client) {
    nameInput.disabled = messageInput.disabled = submitButton.disabled = true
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
    for (const request of requests) request.abort()
    window.clearInterval(interval)
    document.removeEventListener('visibilitychange', onReturn)
    window.removeEventListener('online', onReturn)
    void client.removeChannel(channel)
  }
}
