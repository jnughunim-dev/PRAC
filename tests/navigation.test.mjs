import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'
import { Window } from 'happy-dom'

const original = await readFile(new URL('../src/main.ts', import.meta.url), 'utf8')
const counter = (await readFile(new URL('../src/counter.ts', import.meta.url), 'utf8')).replace('export function', 'function')
let moduleId = 0
const settle = () => new Promise((resolve) => setImmediate(resolve))

test('keeps the homepage and counter, opens guestbook, and cleans up on return', async (t) => {
  const window = new Window({ url: 'http://localhost/project/' })
  globalThis.window = window
  globalThis.document = window.document
  let cleanups = 0
  globalThis.__guestbookRouteModule = {
    mountGuestbook(root) {
      root.innerHTML = '<h1>방명록</h1>'
      return () => { cleanups++ }
    },
  }
  t.after(() => { window.close(); delete globalThis.__guestbookRouteModule })
  document.body.innerHTML = '<div id="app"></div>'
  const code = original
    .replace("import './style.css'", '')
    .replace("import heroImg from './assets/hero.png'", "const heroImg = 'hero.png'")
    .replace("import typescriptLogo from './assets/typescript.svg'", "const typescriptLogo = 'typescript.svg'")
    .replace("import viteLogo from './assets/vite.svg'", "const viteLogo = 'vite.svg'")
    .replace("import { setupCounter } from './counter.ts'", counter)
    .replace('import.meta.env.BASE_URL', "'./'")
    .replace("await import('./guestbook')", 'await Promise.resolve(globalThis.__guestbookRouteModule)')
  const js = stripTypeScriptTypes(code, { mode: 'strip' })
  await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}#${moduleId++}`)
  assert.equal(document.querySelector('#home-page').hidden, false)
  assert.equal(document.querySelector('#home-page h1').textContent, 'Get started')
  document.querySelector('#counter').click()
  assert.equal(document.querySelector('#counter').textContent, 'Count is 1')
  assert.equal(document.querySelector('.guestbook-link').getAttribute('href'), '#/guestbook')
  window.location.hash = '#/guestbook'
  window.dispatchEvent(new window.HashChangeEvent('hashchange'))
  await settle()
  assert.equal(document.querySelector('#home-page').hidden, true)
  assert.equal(document.querySelector('#guestbook-page').hidden, false)
  assert.equal(document.querySelector('.guestbook-link').getAttribute('aria-current'), 'page')
  assert.match(document.title, /방명록/)
  window.location.hash = '#/'
  window.dispatchEvent(new window.HashChangeEvent('hashchange'))
  await settle()
  assert.equal(document.querySelector('#home-page').hidden, false)
  assert.equal(document.querySelector('#guestbook-page').hidden, true)
  assert.equal(document.querySelector('#counter').textContent, 'Count is 1')
  assert.ok(cleanups > 0)
})
