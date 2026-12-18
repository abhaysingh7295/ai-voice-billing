import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import multer from 'multer'
import OpenAI, { toFile } from 'openai'
import { pool } from './db.js'
import { registerProductRoutes } from './products.js'
import { registerLocalVoiceInterpretRoute, registerVoiceInterpretRoute } from './voiceInterpret.js'
import { registerInvoiceDraftRoutes } from './invoiceDrafts.js'
import { registerSalesRoutes } from './salesHistory.js'
import { registerShopInventoryRoutes } from './shopInventory.js'
import { registerPartyRoutes } from './parties.js'
import { authorizeApiRequest, createAuthentication, originGuard, securityHeaders } from './auth.js'
import { transcribeLocalWav } from './localVoice.js'

const app = express()
const allowedOrigins = (process.env.AUTH_ALLOWED_ORIGINS || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173,http://127.0.0.1:5173'))
  .split(',').map(origin => origin.trim()).filter(Boolean)
app.use(securityHeaders)
app.use(cors({ origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)), credentials: true }))
app.use(express.json({ limit: '1mb' }))
app.use('/api', originGuard(allowedOrigins))

const voiceMaxBytes = Number(process.env.VOICE_MAX_UPLOAD_MB || 10) * 1024 * 1024
const allowedAudioTypes = new Set(['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/flac', 'audio/mpga'])
const voiceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: voiceMaxBytes, files: 1 },
  fileFilter: (_req, file, callback) => callback(null, allowedAudioTypes.has(file.mimetype.split(';')[0].trim())),
})
const voiceProvider = process.env.VOICE_PROVIDER || 'local'
const transcriptionEnabled = voiceProvider === 'local' || process.env.OPENAI_TRANSCRIPTION_ENABLED === 'true'
const openai = voiceProvider === 'openai' && transcriptionEnabled && process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null
const interpretationEnabled = process.env.OPENAI_INTERPRETATION_ENABLED === 'true'
const interpretationClient = voiceProvider === 'openai' && interpretationEnabled && process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null

const serializeInvoice = row => ({
  id: row.invoice_number,
  customer: row.customer_name,
  initials: row.customer_name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase(),
  color: 'mint',
  email: row.customer_email || '',
  amount: Number(row.total),
  date: new Date(row.issue_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
  due: new Date(row.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
  status: row.status,
  items: `${row.description} · 1 item`,
})

app.get('/api/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ status: 'ok', database: 'connected' }) }
  catch { res.status(503).json({ status: 'error', database: 'unavailable' }) }
})

const authentication = createAuthentication(pool)
authentication.registerRoutes(app)
app.use('/api', authentication.authenticate)
app.use('/api', authorizeApiRequest)
registerProductRoutes(app, pool)
registerInvoiceDraftRoutes(app, pool)
registerSalesRoutes(app, pool)
registerShopInventoryRoutes(app, pool)
registerPartyRoutes(app, pool)
if (voiceProvider === 'local') {
  registerLocalVoiceInterpretRoute(app, { pool, enabled: true })
} else {
  registerVoiceInterpretRoute(app, {
    pool,
    openai: interpretationClient,
    enabled: interpretationEnabled,
    model: process.env.OPENAI_INTERPRETATION_MODEL || 'gpt-4o-mini',
  })
}

app.post('/api/voice/transcribe', (req, res, next) => {
  if (!transcriptionEnabled) return res.status(503).json({ error: 'Voice transcription is disabled. Enable a configured local or OpenAI provider in server/.env.' })
  if (voiceProvider === 'openai' && !openai) return res.status(503).json({ error: 'OpenAI transcription is missing OPENAI_API_KEY in server/.env.' })
  next()
}, voiceUpload.single('audio'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'A supported audio recording is required.' })
    if (voiceProvider === 'local') {
      const transcript = await transcribeLocalWav(req.file.buffer, { language: process.env.VOICE_LOCAL_LANGUAGE || 'auto' })
      return res.json({ transcript, model: process.env.VOICE_LOCAL_WHISPER_MODEL || 'Xenova/whisper-tiny', provider: 'local' })
    }
    const file = await toFile(req.file.buffer, req.file.originalname || 'voice-command.webm', { type: req.file.mimetype })
    const model = process.env.OPENAI_TRANSCRIPTION_MODEL || 'gpt-transcribe'
    const result = await openai.audio.transcriptions.create({ file, model })
    const transcript = result.text?.trim()
    if (!transcript) return res.status(422).json({ error: 'No speech was detected. Please try again or enter invoice details manually.' })
    return res.json({ transcript, model, provider: 'openai' })
  } catch (error) {
    console.error('Voice transcription provider failed', { status: error?.status || null, code: error?.code || null, type: error?.type || null })
    if (error?.status === 429 || error?.code === 'credit_balance_exhausted' || error?.type === 'insufficient_quota') {
      return res.status(429).json({ error: 'The configured voice provider has no remaining API credits or quota. Manual entry remains available.' })
    }
    return res.status(502).json({ error: 'Transcription service is unavailable. Please enter invoice details manually.' })
  }
})

app.get('/api/invoices', async (req, res, next) => {
  try {
    const { status, search } = req.query
    const conditions = []
    const values = []
    if (status && status !== 'All invoices') { conditions.push('i.status = ?'); values.push(status) }
    if (search) { conditions.push('(i.invoice_number LIKE ? OR c.name LIKE ?)'); values.push(`%${search}%`, `%${search}%`) }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const [rows] = await pool.execute(
      `SELECT i.invoice_number, c.name AS customer_name, c.email AS customer_email,
              i.total, i.issue_date, i.due_date, i.status,
              COALESCE((SELECT description FROM invoice_items WHERE invoice_id = i.id ORDER BY id LIMIT 1), 'Professional services') AS description
       FROM invoices i JOIN clients c ON c.id = i.client_id ${where}
       ORDER BY i.created_at DESC LIMIT 100`, values,
    )
    res.json(rows.map(serializeInvoice))
  } catch (error) { next(error) }
})

app.use((error, _req, res, _next) => {
  console.error('API request failed', { errorType: error?.name || 'Error' })
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE'
    return res.status(tooLarge ? 413 : 400).json({ error: tooLarge
      ? `Recording exceeds the ${process.env.VOICE_MAX_UPLOAD_MB || 10} MB upload limit.`
      : 'The audio upload is invalid.' })
  }
  if (error?.message?.startsWith('Multipart:')) return res.status(400).json({ error: 'The audio upload is malformed.' })
  res.status(500).json({ error: 'Something went wrong while processing the request.' })
})

const port = Number(process.env.PORT || 4000)
app.listen(port, () => console.log(`Voice Ledger API listening on http://localhost:${port}`))
