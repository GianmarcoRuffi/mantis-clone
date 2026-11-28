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

  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = 880
  gain.gain.setValueAtTime(0.0001, context.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.25, context.currentTime + 0.03)
  gain.gain.setValueAtTime(0.25, context.currentTime + 0.35)
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.8)
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.onended = () => {
    timerAudioContext = null
    void context.close()
  }
  oscillator.start()
  oscillator.stop(context.currentTime + 0.81)
}
