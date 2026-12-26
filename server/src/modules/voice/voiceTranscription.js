import wav from 'node-wav'
import { localRecording } from './localVoice.js'

const languages = ['auto', 'hi', 'en', 'hinglish']

export function voiceOptions(env = process.env) {
  return {
    provider: env.VOICE_PROVIDER === 'openai' ? 'openai' : 'local',
    language: languages.includes(env.VOICE_LOCAL_LANGUAGE) ? env.VOICE_LOCAL_LANGUAGE : 'auto',
    sarvam: env.VOICE_PROVIDER !== 'openai' && env.SARVAM_TRANSCRIPTION_ENABLED === 'true' && Boolean(env.SARVAM_API_KEY?.trim()),
  }
}

export async function transcribeCommand(buffer, fields, { env = process.env, local = localRecording, request = fetch } = {}) {
  const options = voiceOptions(env)
  const { provider = 'local', language = options.language } = fields
  if (!languages.includes(language) || !['local', 'sarvam'].includes(provider)) {
    throw Object.assign(new Error('Choose an available voice provider and language.'), { status: 400 })
  }
  let fallback = null
  if (provider === 'sarvam') {
    fallback = 'Sarvam is unavailable. Used local speech recognition.'
    if (options.sarvam) {
      try {
        const { channelData, sampleRate } = wav.decode(buffer)
        if (channelData.length === 1 && channelData[0].length > 0 && channelData[0].length < sampleRate * 30) {
          const form = new FormData()
          form.set('file', new Blob([buffer], { type: 'audio/wav' }), 'command.wav')
          form.set('model', 'saaras:v4')
          form.set('language_code', language === 'hi' ? 'hi-IN' : language === 'en' ? 'en-IN' : 'unknown')
          form.set('mode', 'translit')
          const response = await request('https://api.sarvam.ai/speech-to-text', {
            method: 'POST', headers: { 'api-subscription-key': env.SARVAM_API_KEY },
            body: form, signal: AbortSignal.timeout(15000), redirect: 'error',
          })
          if (response.ok) {
            const { transcript } = await response.json()
            if (typeof transcript === 'string' && transcript.trim() && transcript.length <= 4000) {
              return { transcript: transcript.trim(), provider, model: 'saaras:v4' }
            }
          }
        } else fallback = 'Sarvam needs a mono recording under 30 seconds. Used local speech recognition.'
      } catch { /* Never log provider details, credentials or recorded speech. */ }
    }
  }
  const transcript = await local(buffer, { language })
  if (typeof transcript === 'object') return { ...transcript, provider: 'local', fallback }
  return { transcript, provider: 'local', model: env.VOICE_LOCAL_WHISPER_MODEL || 'Xenova/whisper-tiny', fallback }
}
