import { Capacitor } from '@capacitor/core'
import { SpeechRecognition } from '@capacitor-community/speech-recognition'

export function speechNativeAvailable() {
  return Capacitor.isNativePlatform()
}

export async function nativeSpeechReady() {
  if (!speechNativeAvailable()) return false
  try {
    const { available } = await SpeechRecognition.available()
    return available
  } catch {
    return false
  }
}

export async function startNativeSpeech(onPartial: (text: string) => void) {
  const permission = await SpeechRecognition.requestPermissions()
  if (permission.speechRecognition !== 'granted') {
    throw new Error('Microphone permission is needed to log by voice.')
  }
  await SpeechRecognition.removeAllListeners()
  await SpeechRecognition.addListener('partialResults', (data) => {
    const text = data.matches?.[0]?.trim()
    if (text) onPartial(text)
  })
  await SpeechRecognition.start({
    language: 'en-US',
    maxResults: 3,
    partialResults: true,
    popup: false,
  })
}

export async function stopNativeSpeech() {
  try {
    await SpeechRecognition.stop()
  } catch {
    /* already stopped */
  }
}
