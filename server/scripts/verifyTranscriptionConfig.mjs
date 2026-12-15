import 'dotenv/config'

console.log(JSON.stringify({
  transcriptionEnabled: process.env.OPENAI_TRANSCRIPTION_ENABLED === 'true',
  apiKeyConfigured: Boolean(process.env.OPENAI_API_KEY),
  apiKeyFormatValid: /^sk-[A-Za-z0-9_-]+/.test(process.env.OPENAI_API_KEY || ''),
  model: process.env.OPENAI_TRANSCRIPTION_MODEL || 'gpt-transcribe',
}))
