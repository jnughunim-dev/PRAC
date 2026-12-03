import './style.css'
import heroImg from './assets/hero.png'
import typescriptLogo from './assets/typescript.svg'
import viteLogo from './assets/vite.svg'
import { setupCounter } from './counter.ts'

const assetBase = import.meta.env.BASE_URL

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
<nav class="site-nav" aria-label="페이지 이동">
  <a class="home-link" href="#/" hidden>메인으로</a>
  <a class="guestbook-link" href="#/guestbook">방명록</a>
</nav>
<main id="home-page" tabindex="-1">
<section id="center">
  <div class="hero">
    <img src="${heroImg}" class="base" width="170" height="179">
    <img src="${typescriptLogo}" class="framework" alt="TypeScript logo"/>
    <img src="${viteLogo}" class="vite" alt="Vite logo" />
  </div>
  <div>
    <h1>Get started</h1>
    <p>Edit <code>src/main.ts</code> and save to test <code>HMR</code></p>
  </div>
  <button id="counter" type="button" class="counter"></button>
</section>

<div class="ticks"></div>

<section id="next-steps">
  <div id="docs">
    <svg class="icon" role="presentation" aria-hidden="true"><use href="${assetBase}icons.svg#documentation-icon"></use></svg>
    <h2>Documentation</h2>
    <p>Your questions, answered</p>
    <ul>
      <li>
        <a href="https://vite.dev/" target="_blank">
          <img class="logo" src="${viteLogo}" alt="" />
          Explore Vite
        </a>
      </li>
      <li>
        <a href="https://www.typescriptlang.org" target="_blank">
          <img class="button-icon" src="${typescriptLogo}" alt="">
          Learn more
        </a>
      </li>
    </ul>
  </div>
  <div id="social">
    <svg class="icon" role="presentation" aria-hidden="true"><use href="${assetBase}icons.svg#social-icon"></use></svg>
    <h2>Connect with us</h2>
    <p>Join the Vite community</p>
    <ul>
      <li><a href="https://github.com/vitejs/vite" target="_blank"><svg class="button-icon" role="presentation" aria-hidden="true"><use href="${assetBase}icons.svg#github-icon"></use></svg>GitHub</a></li>
      <li><a href="https://chat.vite.dev/" target="_blank"><svg class="button-icon" role="presentation" aria-hidden="true"><use href="${assetBase}icons.svg#discord-icon"></use></svg>Discord</a></li>
      <li><a href="https://x.com/vite_js" target="_blank"><svg class="button-icon" role="presentation" aria-hidden="true"><use href="${assetBase}icons.svg#x-icon"></use></svg>X.com</a></li>
      <li><a href="https://bsky.app/profile/vite.dev" target="_blank"><svg class="button-icon" role="presentation" aria-hidden="true"><use href="${assetBase}icons.svg#bluesky-icon"></use></svg>Bluesky</a></li>
    </ul>
  </div>
</section>

<div class="ticks"></div>
<section id="spacer"></section>
</main>
<main id="guestbook-page" tabindex="-1" hidden></main>
`

setupCounter(document.querySelector<HTMLButtonElement>('#counter')!)

const homePage = document.querySelector<HTMLElement>('#home-page')!
const guestbookPage = document.querySelector<HTMLElement>('#guestbook-page')!
const homeLink = document.querySelector<HTMLAnchorElement>('.home-link')!
const guestbookLink = document.querySelector<HTMLAnchorElement>('.guestbook-link')!
let cleanupGuestbook: (() => void) | undefined
let routeVersion = 0

async function renderRoute(moveFocus = false) {
  const version = ++routeVersion
  cleanupGuestbook?.()
  cleanupGuestbook = undefined
  const isGuestbook = window.location.hash === '#/guestbook'
  homePage.hidden = isGuestbook
  guestbookPage.hidden = !isGuestbook
  homeLink.hidden = !isGuestbook
  if (isGuestbook) guestbookLink.setAttribute('aria-current', 'page')
  else guestbookLink.removeAttribute('aria-current')
  document.title = isGuestbook ? '방명록 | livecode_prac2' : 'livecode_prac2'
  if (isGuestbook) {
    guestbookPage.textContent = '방명록을 불러오고 있어요.'
    try {
      const { mountGuestbook } = await import('./guestbook')
      if (version !== routeVersion) return
      cleanupGuestbook = mountGuestbook(guestbookPage)
    } catch {
      if (version !== routeVersion) return
      guestbookPage.innerHTML = '<p class="board-status">페이지를 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.</p>'
    }
  }
  if (moveFocus && version === routeVersion) {
    const targetPage = isGuestbook ? guestbookPage : homePage
    targetPage.focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
  }
}

window.addEventListener('hashchange', () => void renderRoute(true))
void renderRoute()
