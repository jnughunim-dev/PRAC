export const GAME_FONT = '"Pretendard", "sayer-interview-mn", "Sayer Interview MN", "Sayer Interview MN Regular", "Trench Slab", serif'

async function loadAdobeFonts() {
  const url = import.meta.env.VITE_ADOBE_FONTS_CSS_URL?.trim()
  if (!url) return
  if (!/^https:\/\/use\.typekit\.net\/[a-z0-9]+\.css$/i.test(url)) {
    throw new Error('Adobe Fonts 웹 프로젝트의 https://use.typekit.net/…css 링크를 설정하세요.')
  }
  await new Promise<void>((resolve, reject) => {
    const stylesheet = document.createElement('link')
    stylesheet.rel = 'stylesheet'
    stylesheet.href = url
    const timeout = window.setTimeout(() => {
      stylesheet.remove()
      reject(new Error('Adobe Fonts 스타일시트 로딩 시간이 초과되었습니다.'))
    }, 8000)
    stylesheet.onload = () => { clearTimeout(timeout); resolve() }
    stylesheet.onerror = () => {
      clearTimeout(timeout)
      stylesheet.remove()
      reject(new Error('Adobe Fonts 웹 프로젝트를 불러오지 못했습니다.'))
    }
    document.head.append(stylesheet)
  })
}

export async function loadGameFonts() {
  await loadAdobeFonts().catch(error => console.warn(error))
  await Promise.all([
    document.fonts.load(`400 16px ${GAME_FONT}`, 'Type 마'),
    document.fonts.load(`600 16px ${GAME_FONT}`, 'Type 마'),
    document.fonts.load(`700 96px ${GAME_FONT}`, 'Type 마음'),
  ])
}
