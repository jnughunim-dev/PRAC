import { TypeDodgeGame, RUNNER_HEIGHT } from './type-dodge.ts'
import { WordPrompt, typingUnits } from './word-prompt.ts'
import { drawDotPigeon, drawDotWord } from './dot-art.ts'

export function mountTypeDodge() {
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', '#2d60ff')
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <main class="dodge-scene" aria-label="타자 피하기 게임">
      <header class="dodge-header">
        <div class="dodge-brand"><span class="dodge-dot"></span> TYPE TO DODGE <span class="dodge-edition">/ 004</span></div>
        <div class="dodge-stats" aria-label="게임 기록">
          <div><span>떨어뜨린 단어</span><strong id="dodge-typed">000</strong></div>
          <div><span>피한 글자</span><strong id="dodge-escaped">000</strong></div>
        </div>
      </header>
      <div class="dodge-watermark" aria-hidden="true">[ SKY ]<br><span>// TYPE //</span></div>
      <div class="dodge-prompt">
        <span class="dodge-word-language"></span>
        <h1 class="dodge-word" aria-label="입력할 단어"></h1>
        <p class="dodge-word-guide">단어를 완성하면 글자마다 따로 떨어집니다.</p>
        <span class="dodge-word-feedback" aria-live="polite"></span>
      </div>
      <canvas class="dodge-canvas" aria-hidden="true"></canvas>
      <div class="dodge-runner-note" aria-hidden="true"><span>^ ^</span> 구구, 위를 보는 중</div>
      <footer class="dodge-footer"><span><i></i> <span id="dodge-status">키보드 입력 대기 중</span></span><span>당신은 타이핑을, 회피는 비둘기가.</span><button class="dodge-mobile-toggle" type="button">키보드 열기 ↗</button></footer>
      <input class="dodge-mobile-input" type="text" inputmode="text" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="화면 중앙의 단어 입력" aria-describedby="dodge-target-description" maxlength="24" />
      <span id="dodge-target-description" class="dodge-announcement"></span>
      <section class="dodge-end" role="dialog" aria-modal="true" aria-labelledby="dodge-end-title" hidden>
        <div class="dodge-result">
          <span class="dodge-eyebrow">비둘기의 회피 실패</span>
          <canvas class="dodge-impact-key" width="280" height="280" aria-hidden="true"></canvas>
          <h2 id="dodge-end-title">구구, 맞았다!</h2>
          <p class="dodge-result-copy"></p>
          <button class="dodge-restart" type="button">다시 시작 <span>↗</span></button>
          <span class="dodge-restart-hint">다시 한번, 키보드로 비를 내려 보세요.</span>
        </div>
      </section>
      <p class="dodge-announcement" role="status" aria-live="polite"></p>
    </main>`

  const scene = document.querySelector<HTMLElement>('.dodge-scene')!
  const canvas = scene.querySelector<HTMLCanvasElement>('canvas')!
  const ctx = canvas.getContext('2d')!
  const wordElement = scene.querySelector<HTMLElement>('.dodge-word')!
  const language = scene.querySelector<HTMLElement>('.dodge-word-language')!
  const feedback = scene.querySelector<HTMLElement>('.dodge-word-feedback')!
  const targetDescription = scene.querySelector<HTMLElement>('#dodge-target-description')!
  const note = scene.querySelector<HTMLElement>('.dodge-runner-note')!
  const typed = scene.querySelector<HTMLElement>('#dodge-typed')!
  const escaped = scene.querySelector<HTMLElement>('#dodge-escaped')!
  const status = scene.querySelector<HTMLElement>('#dodge-status')!
  const end = scene.querySelector<HTMLElement>('.dodge-end')!
  const restart = scene.querySelector<HTMLButtonElement>('.dodge-restart')!
  const input = scene.querySelector<HTMLInputElement>('.dodge-mobile-input')!
  const announcement = scene.querySelector<HTMLElement>('[role="status"]')!
  let game = new TypeDodgeGame(scene.clientWidth, scene.clientHeight)
  let prompt = new WordPrompt()
  let frame = 0, previous = 0, accumulator = 0, time = 0
  let finished = false
  let lastTyped = -1, lastDodged = -1
  let composing = false
  let resettingInput = false
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')

  function resize() {
    const width = scene.clientWidth, height = scene.clientHeight
    game.resize(width, height)
    const ratio = Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  }

  function drawRunner() {
    const running = Math.abs(game.runnerV) > 5 && game.status !== 'over'
    const step = Math.sin(time * 18)
    const bob = reduced.matches ? 0 : running ? Math.abs(step) * 2 : Math.sin(time * 3) * .8
    const threat = game.letters.filter(letter => !letter.settled).sort((a, b) => b.y - a.y)[0]
    const left = threat ? threat.x < game.runnerX : game.runnerV < 0
    ctx.save()
    ctx.translate(game.runnerX, game.ground - bob)
    if (game.status === 'over') ctx.rotate(left ? .2 : -.2)
    drawDotPigeon(ctx, running && !reduced.matches, step, game.status === 'over', left, RUNNER_HEIGHT)
    if (running && !reduced.matches) {
      ctx.strokeStyle = '#edf6ff70'
      ctx.lineWidth = 1.1
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.arc((left ? 1 : -1) * (99 + i * 9), -5 + i * 2, 1.5, 0, Math.PI * 2); ctx.stroke()
      }
    }
    ctx.restore()
    note.style.left = `${game.runnerX}px`
    note.style.top = `${game.ground - RUNNER_HEIGHT - 42}px`
  }

  function draw() {
    ctx.clearRect(0, 0, game.width, game.height)
    ctx.fillStyle = '#ecf5ff47'
    for (let x = 28; x < game.width - 28; x += 7) {
      ctx.beginPath(); ctx.arc(x, game.ground + 8, .8, 0, Math.PI * 2); ctx.fill()
    }
    for (const letter of game.letters) {
      ctx.save()
      ctx.globalAlpha = letter.settled ? Math.max(0, 1 - letter.age / 1.8) * .65 : 1
      ctx.translate(letter.x, letter.y)
      ctx.rotate(letter.angle)
      drawDotWord(ctx, letter.key, letter.width ?? letter.size, letter.size, letter.accent)
      ctx.restore()
    }
    drawRunner()
  }

  function finish() {
    finished = true
    note.hidden = true
    status.textContent = '게임 종료'
    const impact = scene.querySelector<HTMLCanvasElement>('.dodge-impact-key')!
    const impactContext = impact.getContext('2d')!
    impactContext.clearRect(0, 0, impact.width, impact.height)
    impactContext.save()
    impactContext.translate(140, 140)
    drawDotWord(impactContext, game.hitKey, 250, 250)
    impactContext.restore()
    scene.querySelector<HTMLElement>('.dodge-result-copy')!.textContent = `${game.typed}개 단어를 완성했어요. 비둘기는 ${game.dodged}글자를 피하고, ‘${game.hitKey}’에 맞았어요.`
    announcement.textContent = `게임 종료. ${game.hitKey}에 맞았습니다. 다시 시작 버튼을 누르세요.`
    input.blur()
    end.hidden = false
    restart.focus({ preventScroll: true })
  }

  function animate(now: number) {
    frame = 0
    const dt = previous ? Math.min((now - previous) / 1000, .05) : 0
    previous = now
    if (game.status !== 'over') time += dt
    accumulator += dt
    while (accumulator >= 1 / 120) {
      game.step(1 / 120)
      accumulator -= 1 / 120
    }
    if (lastTyped !== game.typed) { typed.textContent = String(game.typed).padStart(3, '0'); lastTyped = game.typed }
    if (lastDodged !== game.dodged) { escaped.textContent = String(game.dodged).padStart(3, '0'); lastDodged = game.dodged }
    draw()
    if (game.status === 'over' && !finished) finish()
    if (!document.hidden) frame = requestAnimationFrame(animate)
  }

  function renderPrompt() {
    const { matched, invalid } = prompt.progress
    let offset = 0
    const characters = [...prompt.word].map(char => {
      const units = typingUnits(char)
      const filled = Math.max(0, Math.min(units.length, matched - offset))
      offset += units.length
      const cell = document.createElement('span')
      cell.className = 'dodge-word-character'
      cell.style.setProperty('--word-fill', `${filled / units.length * 100}%`)
      const glyph = document.createElement('span')
      glyph.className = 'dodge-word-glyph'
      glyph.textContent = char
      cell.append(glyph)
      if (/[가-힣]/.test(char)) {
        const jamo = document.createElement('span')
        jamo.className = 'dodge-word-jamo'
        units.forEach((unit, index) => {
          const part = document.createElement('span')
          part.className = index < filled ? 'is-entered' : ''
          part.textContent = unit
          jamo.append(part)
        })
        cell.append(jamo)
      }
      return cell
    })
    wordElement.replaceChildren(...characters)
    wordElement.setAttribute('aria-label', `입력할 단어: ${prompt.word}`)
    targetDescription.textContent = `입력할 단어: ${prompt.word}`
    language.textContent = 'ENGLISH · 영문으로 입력'
    feedback.textContent = invalid ? '입력이 달라요. Backspace로 지워 주세요.' : 'ENTER 없이, 마지막 글자까지'
    feedback.classList.toggle('is-invalid', invalid)
  }

  function resetInput() {
    resettingInput = true
    // Blurring ends the old IME session, preventing its final syllable from leaking
    // into the next word. Completion is triggered by input, even while composing.
    if (composing) input.blur()
    input.value = ''
    composing = false
    input.focus({ preventScroll: true })
    resettingInput = false
  }

  function consumeInput() {
    if (resettingInput || game.status === 'over') return
    const completed = prompt.update(input.value)
    if (completed && game.type(completed)) {
      resetInput()
      note.hidden = true
      status.textContent = '비둘기가 피하는 중'
      announcement.textContent = `다음 단어: ${prompt.word}`
    }
    renderPrompt()
  }

  function onKey(event: KeyboardEvent) {
    if (game.status === 'over' && event.key === 'Tab') {
      event.preventDefault()
      restart.focus()
      return
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || composing || game.status === 'over') return
    if (event.key === 'Enter') { event.preventDefault(); return }
    if (event.target !== input && (event.key.length === 1 || event.key === 'Process' || event.key === 'Backspace')) input.focus({ preventScroll: true })
  }
  input.addEventListener('compositionstart', () => { if (!resettingInput) composing = true })
  input.addEventListener('compositionend', () => { composing = false; consumeInput() })
  input.addEventListener('input', consumeInput)
  input.addEventListener('paste', event => event.preventDefault())
  input.addEventListener('drop', event => event.preventDefault())
  input.addEventListener('beforeinput', event => {
    if (['insertFromPaste', 'insertFromDrop', 'insertReplacementText'].includes((event as InputEvent).inputType)) event.preventDefault()
  })
  scene.addEventListener('pointerdown', event => {
    if (game.status === 'over' || (event.target as HTMLElement).closest('button, a')) return
    event.preventDefault()
    input.focus({ preventScroll: true })
  })
  scene.querySelector('.dodge-mobile-toggle')!.addEventListener('click', () => input.focus())
  restart.addEventListener('click', () => {
    game = new TypeDodgeGame(scene.clientWidth, scene.clientHeight)
    prompt = new WordPrompt()
    end.hidden = true
    finished = false
    accumulator = 0
    resetInput()
    renderPrompt()
    note.hidden = false
    status.textContent = '키보드 입력 대기 중'
    announcement.textContent = `새 게임. 입력할 단어: ${prompt.word}`
  })
  function visibility() {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0 }
    else if (!frame) { previous = 0; accumulator = 0; frame = requestAnimationFrame(animate) }
  }
  const observer = new ResizeObserver(resize)
  observer.observe(scene)
  window.addEventListener('keydown', onKey)
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', () => {
    observer.disconnect(); cancelAnimationFrame(frame)
    window.removeEventListener('keydown', onKey)
    document.removeEventListener('visibilitychange', visibility)
  }, { once: true })
  resize()
  renderPrompt()
  if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true })
  frame = requestAnimationFrame(animate)
}
