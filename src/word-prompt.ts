export const WORDS = [
  'rain', 'moon', 'cloud', 'star', 'dream', 'light', 'river', 'apple',
  'green', 'hello', 'dance', 'ocean', 'music', 'happy', 'wind', 'space',
  'sky', 'breeze', 'sunset', 'forest', 'summer', 'winter', 'smile', 'planet',
  'flower', 'garden', 'feather', 'pigeon', 'spark', 'pearl', 'wave', 'heart',
  'stone', 'field', 'water', 'leaf', 'morning', 'rainbow', 'shadow', 'spring',
]

const INITIAL = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ']
const MEDIAL = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ']
const FINAL = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ']
const COMPOUND: Record<string, string> = {
  'ㅘ': 'ㅗㅏ', 'ㅙ': 'ㅗㅐ', 'ㅚ': 'ㅗㅣ', 'ㅝ': 'ㅜㅓ', 'ㅞ': 'ㅜㅔ', 'ㅟ': 'ㅜㅣ', 'ㅢ': 'ㅡㅣ',
  'ㄳ': 'ㄱㅅ', 'ㄵ': 'ㄴㅈ', 'ㄶ': 'ㄴㅎ', 'ㄺ': 'ㄹㄱ', 'ㄻ': 'ㄹㅁ', 'ㄼ': 'ㄹㅂ',
  'ㄽ': 'ㄹㅅ', 'ㄾ': 'ㄹㅌ', 'ㄿ': 'ㄹㅍ', 'ㅀ': 'ㄹㅎ', 'ㅄ': 'ㅂㅅ',
}

// Compare keystroke progress while an IME still holds an unfinished syllable.
export function typingUnits(text: string): string[] {
  let result = ''
  for (const char of text.normalize('NFC').toLowerCase()) {
    const code = char.charCodeAt(0)
    if (code >= 0xac00 && code <= 0xd7a3) {
      const offset = code - 0xac00
      result += INITIAL[Math.floor(offset / 588)]! + MEDIAL[Math.floor(offset / 28) % 21]! + FINAL[offset % 28]!
    } else if (code >= 0x1100 && code <= 0x1112) result += INITIAL[code - 0x1100]
    else if (code >= 0x1161 && code <= 0x1175) result += MEDIAL[code - 0x1161]
    else if (code >= 0x11a8 && code <= 0x11c2) result += FINAL[code - 0x11a7]
    else result += char
  }
  return [...result].flatMap(char => [...(COMPOUND[char] ?? char)])
}

export function wordProgress(target: string, value: string) {
  const expected = typingUnits(target), entered = typingUnits(value)
  let matched = 0
  while (matched < entered.length && entered[matched] === expected[matched]) matched++
  return { matched, total: expected.length, invalid: matched < entered.length }
}

export class WordPrompt {
  word: string
  value = ''
  random: () => number

  constructor(random = Math.random) {
    this.random = random
    this.word = WORDS[Math.floor(random() * WORDS.length)]!
  }

  update(value: string): string | null {
    this.value = value.normalize('NFC')
    if (this.value.toLowerCase() !== this.word) return null
    const completed = this.word
    const choices = WORDS.filter(word => word !== completed)
    this.word = choices[Math.floor(this.random() * choices.length)]!
    this.value = ''
    return completed
  }

  get progress() { return wordProgress(this.word, this.value) }
}
