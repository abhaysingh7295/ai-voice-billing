import multer from 'multer'
import OpenAI from 'openai'
import { registerLocalVoiceInterpretRoute, registerVoiceInterpretRoute, reviewLocalTranscript } from './voiceInterpret.js'
import { localRecording } from './localVoice.js'
import { transcribeRecording } from './cloudAudio.js'
import { readVoiceSettings, registerVoiceSettings } from './voiceSettings.js'

export function registerVoiceRoutes(app, pool) {
  const voiceMaxBytes = Number(process.env.VOICE_MAX_UPLOAD_MB || 10) * 1024 * 1024
  const allowedAudioTypes = new Set(['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/flac', 'audio/mpga'])
  const voiceUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: voiceMaxBytes, files: 1 },
    fileFilter: (_req, file, callback) => callback(null, allowedAudioTypes.has(file.mimetype.split(';')[0].trim())),
  })
  registerVoiceSettings(app, pool)

  // Preserve the existing opt-in interpreter until the owner switches to managed settings.
  if (process.env.VOICE_PROVIDER === 'openai' && process.env.OPENAI_INTERPRETATION_ENABLED === 'true' && process.env.OPENAI_API_KEY) {
    app.post('/api/voice/interpret', async (req, _res, next) => {
      try {
        req.localInterpretation = (await readVoiceSettings(pool)).revision > 0
        next()
      } catch (error) { next(error) }
    })
    registerVoiceInterpretRoute(app, {
      pool, enabled: true, openai: new OpenAI({ apiKey: process.env.OPENAI_API_KEY }),
      model: process.env.OPENAI_INTERPRETATION_MODEL || 'gpt-4o-mini',
    })
  }
  registerLocalVoiceInterpretRoute(app, { pool })

  app.post('/api/voice/transcribe', voiceUpload.single('audio'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'A supported audio recording is required.' })
    try {
      const settings = await readVoiceSettings(pool)
      const { provider, language = settings.language, revision } = req.body
      if ((provider && provider !== settings.provider) || (settings.provider !== 'local' && provider !== settings.provider) ||
          (revision !== undefined && String(settings.revision) !== revision)) {
        return res.status(409).json({ error: 'Voice settings changed. Refresh and record again.' })
      }
      if (!['auto', 'hi', 'en', 'hinglish'].includes(language)) return res.status(400).json({ error: 'Invalid language.' })
      const reviews = new Map()
      const review = async text => {
        if (text.length > 4000) return null
        if (!reviews.has(text)) reviews.set(text, reviewLocalTranscript(pool, text).catch(() => null))
        return reviews.get(text)
      }
      const combined = req.body.review === 'true' && (settings.revision > 0 || process.env.VOICE_PROVIDER !== 'openai')
      const local = (audio, options) => localRecording(audio, { ...options, review: combined ? review : undefined })
      const result = await transcribeRecording(req.file, settings, language, { local })
      if (combined) {
        const proposal = await review(result.transcript)
        if (proposal && result.uncertain) {
          proposal.clarifications.push('Some words were unclear. Check all quantities and products against the spoken order.')
        }
        if (proposal) return res.json({ ...result, proposal, saved: false })
      }
      return res.json(result)
    } catch {
      return res.status(502).json({ error: 'Could not transcribe audio. Check the recording and provider settings or type the command.' })
    }
  })
}
