import './style.css'

const pages = [
  { id: 'fireworks', label: '폭죽', mount: async () => (await import('./fireworks-page.ts')).mountFireworks() },
  { id: 'bubbles', label: '뽁뽁이', mount: async () => (await import('./bubbles-page.ts')).mountBubbles() },
  { id: 'face', label: '얼굴표정', mount: async () => (await import('./face-page.ts')).mountFace() },
  { id: 'type-dodge', label: '타자 피하기', mount: async () => (await import('./type-dodge-page.ts')).mountTypeDodge() },
  { id: 'claw', label: '러버덕 인형뽑기', mount: async () => (await import('./claw-page.ts')).mountClaw() },
  { id: 'playground', label: '놀이터', mount: async () => (await import('./playground-page.ts')).mountPlayground() },
  { id: 'water-touch', label: 'WaterTouch', mount: async () => (await import('./water-touch-page.ts')).mountWaterTouch() },
  { id: 'snow', label: 'Snow', mount: async () => (await import('./snow-page.ts')).mountSnow() },
  { id: 'pigeon-attack', label: 'Pigeon Attack', mount: async () => (await import('./pigeon-page.ts')).mountPigeonAttack() },
]
const requested = new URLSearchParams(location.search).get('view')
const current = pages.find(page => page.id === requested) ?? pages[8]!
document.title = `${current.label} · Vibe Coding Workshop`
document.body.dataset.page = current.id
document.documentElement.lang = current.id === 'pigeon-attack' ? 'en' : 'ko'
if (current.id === 'type-dodge') {
  const { loadGameFonts } = await import('./typography.ts')
  await loadGameFonts().catch(error => console.warn('웹폰트를 불러오지 못해 대체 서체를 사용합니다.', error))
}
await current.mount()
