import test from 'node:test'
import assert from 'node:assert/strict'
import { WordPrompt, WORDS, typingUnits, wordProgress } from '../src/word-prompt.ts'
import { TypeDodgeGame, hitsRunner } from '../src/type-dodge.ts'

function promptFor(word) {
  return new WordPrompt(() => (WORDS.indexOf(word) + .1) / WORDS.length)
}

test('initial and next word selections are English only and never immediately repeat', () => {
  assert.ok(WORDS.length > 1)
  assert.ok(WORDS.every(word => /^[a-z]+$/.test(word)))
  for (const word of WORDS) {
    const prompt = promptFor(word)
    assert.equal(prompt.word, word)
    assert.equal(prompt.update(word), word)
    assert.notEqual(prompt.word, word)
    assert.match(prompt.word, /^[a-z]+$/)
    assert.equal(prompt.value, '')
  }
})

test('only the completed target drops its separate letters, without Enter', () => {
  const prompt = promptFor('rain')
  const game = new TypeDodgeGame(1000, 800)
  for (const value of ['cloud', 'r', 'ra', 'rai', 'raix', 'rainx', 'rain\n']) {
    const completed = prompt.update(value)
    if (completed) game.type(completed)
    assert.equal(game.letters.length, 0)
    assert.equal(prompt.word, 'rain')
  }
  const completed = prompt.update('rain')
  assert.equal(completed, 'rain')
  game.type(completed)
  assert.deepEqual(game.letters.map(letter => letter.key), ['r', 'a', 'i', 'n'])
  assert.equal(game.typed, 1)
  assert.notEqual(prompt.word, 'rain')
  // A duplicate empty input event after clearing cannot submit a second word.
  assert.equal(prompt.update(''), null)
  assert.equal(game.letters.length, 4)
})

test('English matching accepts either case and highlights only the matching prefix', () => {
  const prompt = promptFor('moon')
  prompt.update('MO')
  assert.deepEqual(prompt.progress, { matched: 2, total: 4, invalid: false })
  prompt.update('MOX')
  assert.deepEqual(prompt.progress, { matched: 2, total: 4, invalid: true })
  prompt.update('M')
  assert.equal(prompt.progress.matched, 1)
  assert.equal(prompt.update('MOON'), 'moon')
})

test('Korean input cannot complete or replace the displayed English word', () => {
  const prompt = promptFor('sky')
  for (const value of ['ㅎ', '하', '하늘', '마음', 'sky하']) {
    assert.equal(prompt.update(value), null)
    assert.equal(prompt.progress.invalid, true)
    assert.equal(prompt.word, 'sky')
  }
  assert.equal(prompt.update('sky'), 'sky')
  assert.equal(prompt.value, '')
  assert.match(prompt.word, /^[a-z]+$/)
})

test('compound vowels and final consonants reflect intermediate IME keystrokes', () => {
  assert.deepEqual(typingUnits('과'), ['ㄱ', 'ㅗ', 'ㅏ'])
  assert.deepEqual(typingUnits('괜찮아'), [...'ㄱㅗㅐㄴㅊㅏㄴㅎㅇㅏ'])
  for (const [value, matched] of [['ㄱ', 1], ['고', 2], ['과', 3], ['괘', 3]]) {
    const target = value === '괘' ? '괜찮아' : '과일'
    assert.equal(wordProgress(target, value).matched, matched)
    assert.equal(wordProgress(target, value).invalid, false)
  }
  assert.equal(wordProgress('괜찮아', '괜찬').matched, 7)
  assert.equal(wordProgress('괜찮아', '괜찮').matched, 8)
  assert.deepEqual(typingUnits('하늘'), typingUnits('하늘'))
})

test('mistakes and Backspace do not change the English target', () => {
  const prompt = promptFor('rain')
  prompt.update('rax')
  assert.equal(prompt.progress.invalid, true)
  prompt.update('ra')
  assert.equal(prompt.progress.invalid, false)
  assert.equal(prompt.word, 'rain')
  assert.equal(prompt.update('ㅂㅏㄷㅏ'), null)
  assert.equal(prompt.update('rain'), 'rain')
})

test('syllable blocks spawn fully offscreen and rectangular collision remains accurate', () => {
  const game = new TypeDodgeGame(375, 667)
  game.type('cloud')
  const block = game.letters[0]
  assert.equal(game.letters.length, 5)
  assert.ok(block.y + Math.hypot(block.width, block.size) / 2 < 0)
  const horizontal = { ...block, x: 260, y: 450, width: 200, size: 50, angle: 0 }
  assert.equal(hitsRunner(horizontal, 150, 500), true)
  assert.equal(hitsRunner({ ...horizontal, x: 340 }, 150, 500), false)
})
