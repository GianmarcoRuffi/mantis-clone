'use client'

let timerAudioContext: AudioContext | null = null

function getTimerAudioContext() {
  if (typeof window.AudioContext !== 'function') {
    throw new Error('Il browser non supporta l’audio del timer.')
  }

  if (!timerAudioContext || timerAudioContext.state === 'closed') {
    timerAudioContext = new window.AudioContext()
  }
  return timerAudioContext
}

export async function prepareTimerAudio() {
  await getTimerAudioContext().resume()
}

export async function playTimerAlarm() {
  const context = getTimerAudioContext()
  if (context.state === 'suspended') {
    await context.resume()
  }
  const master = context.createGain()
  master.gain.setValueAtTime(0.0001, context.currentTime)
  master.gain.exponentialRampToValueAtTime(0.22, context.currentTime + 0.035)
  master.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 1.2)
  master.connect(context.destination)

  for (const [frequency, offset] of [[880, 0], [1320, 0.08], [1760, 0.16]]) {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(offset === 0 ? 1 : 0.65, context.currentTime + offset)
    oscillator.connect(gain)
    gain.connect(master)
    oscillator.start(context.currentTime + offset)
    oscillator.stop(context.currentTime + 1.21)
  }
  const oscillatorCount = 3
  window.setTimeout(() => {
    if (timerAudioContext === context && oscillatorCount > 0) {
      timerAudioContext = null
      void context.close()
    }
  }, 1250)
}
