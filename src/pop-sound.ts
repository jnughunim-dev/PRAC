import { popVariant } from './bubbles.ts'

/** Three short rubber-pop sounds synthesized locally; no downloads or autoplay. */
export function createPopSound() {
  let context: AudioContext | null = null
  let output: DynamicsCompressorNode | null = null
  let noise: AudioBuffer | null = null
  let lastSound = -Infinity

  async function unlock() {
    try {
      if (!window.AudioContext) return false
      if (!context) {
        context = new AudioContext()
        output = context.createDynamicsCompressor()
        output.threshold.value = -16
        output.knee.value = 15
        output.ratio.value = 5
        output.connect(context.destination)
        noise = context.createBuffer(1, Math.ceil(context.sampleRate * .16), context.sampleRate)
        const samples = noise.getChannelData(0)
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
      }
      if (context.state !== 'running') await context.resume()
      return context.state === 'running'
    } catch { return false }
  }

  async function play() {
    if (!await unlock() || !context || !output || !noise) return
    const now = Math.max(context.currentTime, lastSound + .012)
    lastSound = now
    const variant = popVariant()
    const voices = [
      { start: 580, end: 110, cutoff: 1900, duration: .105, noise: .55, tone: .5, type: 'sine' },
      { start: 360, end: 65, cutoff: 1050, duration: .145, noise: .37, tone: .65, type: 'triangle' },
      { start: 1050, end: 160, cutoff: 3400, duration: .075, noise: .7, tone: .3, type: 'sine' },
    ] as const
    const voice = voices[variant]
    const pitch = .94 + Math.random() * .12
    const oscillator = context.createOscillator()
    const toneGain = context.createGain()
    oscillator.type = voice.type
    oscillator.frequency.setValueAtTime(voice.start * pitch, now)
    oscillator.frequency.exponentialRampToValueAtTime(voice.end * pitch, now + voice.duration)
    toneGain.gain.setValueAtTime(.0001, now)
    toneGain.gain.exponentialRampToValueAtTime(voice.tone * .28, now + .002)
    toneGain.gain.exponentialRampToValueAtTime(.0001, now + voice.duration)
    oscillator.connect(toneGain).connect(output)

    const crackle = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const noiseGain = context.createGain()
    crackle.buffer = noise
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(voice.cutoff * pitch, now)
    filter.Q.value = .7
    noiseGain.gain.setValueAtTime(voice.noise * .24, now)
    noiseGain.gain.exponentialRampToValueAtTime(.0001, now + voice.duration * .7)
    crackle.connect(filter).connect(noiseGain).connect(output)
    oscillator.start(now)
    crackle.start(now)
    oscillator.stop(now + voice.duration + .01)
    crackle.stop(now + voice.duration + .01)
    oscillator.onended = () => { oscillator.disconnect(); toneGain.disconnect() }
    crackle.onended = () => { crackle.disconnect(); filter.disconnect(); noiseGain.disconnect() }
  }

  return { unlock, play }
}
