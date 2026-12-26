import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { withTransaction } from '../../database/transaction.js'
import { insertMutationAudit } from '../../shared/audit.js'
import { hindiInstalled } from './hindiVoice.js'

const keyPath = new URL('../../../.env.voice-key', import.meta.url)
const providers = ['openai', 'gemini', 'sarvam']
const languages = ['auto', 'hi', 'en', 'hinglish']
const invalid = message => Object.assign(new Error(message), { status: 400 })

async function masterKey(create) {
  if (create) {
    try { await writeFile(keyPath, randomBytes(32), { flag: 'wx', mode: 0o600 }) }
    catch (error) { if (error.code !== 'EEXIST') throw error }
  }
  return readFile(keyPath)
}

export function sealKey(provider, value, key) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(provider))
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64')
}

export function openKey(provider, value, key) {
  const data = Buffer.from(value, 'base64')
  const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
  cipher.setAAD(Buffer.from(provider))
  cipher.setAuthTag(data.subarray(12, 28))
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8')
}

const envKey = provider => process.env[provider.toUpperCase() + '_API_KEY']?.trim()
const models = () => ({
  local: (hindiInstalled ? 'Vosk Hindi + ' : '') + (process.env.VOICE_LOCAL_WHISPER_MODEL || 'Xenova/whisper-tiny'),
  sarvam: 'saaras:v4',
  openai: process.env.OPENAI_TRANSCRIPTION_MODEL || 'gpt-transcribe',
  gemini: process.env.GEMINI_TRANSCRIPTION_MODEL || 'gemini-3.6-flash',
})

export async function readVoiceSettings(db, lock = false) {
  const [[row]] = await db.execute(
    'SELECT provider, language_code AS language, revision, credentials FROM voice_settings WHERE id = 1' + (lock ? ' FOR UPDATE' : ''))
  if (!row) throw new Error('Missing voice settings')
  if (typeof row.credentials === 'string') row.credentials = JSON.parse(row.credentials)
  if (!row.revision) {
    row.provider = process.env.VOICE_PROVIDER === 'openai' && process.env.OPENAI_TRANSCRIPTION_ENABLED === 'true' ? 'openai' : 'local'
    row.language = languages.includes(process.env.VOICE_LOCAL_LANGUAGE) ? process.env.VOICE_LOCAL_LANGUAGE : 'auto'
  }
  return row
}

export function publicOptions({ provider, language, revision }) {
  return { provider, language, revision }
}

function adminOptions(row) {
  const keys = Object.fromEntries(providers.map(name => [name, Object.hasOwn(row.credentials, name)
    ? (row.credentials[name] ? 'saved' : 'missing')
    : (envKey(name) ? 'environment' : 'missing')]))
  return { ...publicOptions(row), keys, models: models() }
}

export async function activeCredential(row, loadKey = masterKey) {
  const { provider, credentials } = row
  if (provider === 'local') return null
  if (!Object.hasOwn(credentials, provider)) return envKey(provider)
  if (!credentials[provider]) return null
  return openKey(provider, credentials[provider], await loadKey(false))
}

async function updateSettings(db, req, loadKey) {
  const { provider, language, revision, keys = {} } = req.body || {}
  if (!['local', ...providers].includes(provider) || !languages.includes(language)) throw invalid('Select a service and language.')
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) throw invalid('Invalid key settings.')
  const row = await readVoiceSettings(db, true)
  if (row.revision !== revision) throw Object.assign(new Error('Voice settings changed. Reload the page before saving.'), { status: 409 })
  for (const [name, value] of Object.entries(keys)) {
    if (!providers.includes(name)) throw invalid('Unknown service.')
    if (value === null) {
      // Suppress an environment fallback as well, without modifying the environment file.
      row.credentials[name] = null
    } else {
      if (typeof value !== 'string' || !/^[\x21-\x7e]{12,512}$/.test(value)) throw invalid('Enter a valid API key without spaces.')
      row.credentials[name] = sealKey(name, value, await loadKey(true))
    }
  }
  const next = { ...row, provider, language, revision: revision + 1 }
  if (provider !== 'local' && !await activeCredential(next, loadKey)) throw invalid('Add a key for the selected service or choose Local speech.')
  await db.execute('UPDATE voice_settings SET provider = ?, language_code = ?, credentials = ?, revision = ? WHERE id = 1',
    [provider, language, JSON.stringify(next.credentials), next.revision])
  await insertMutationAudit(db, req, 200)
  return adminOptions(next)
}

export function registerVoiceSettings(app, pool, loadKey = masterKey) {
  app.get('/api/voice/options', async (_req, res, next) => {
    try { res.set('Cache-Control', 'no-store').json(publicOptions(await readVoiceSettings(pool))) }
    catch (error) { next(error) }
  })

  app.get('/api/settings/voice', async (req, res, next) => {
    if (req.auth.role !== 'Owner/Admin') return res.sendStatus(403)
    try { res.set('Cache-Control', 'no-store').json(adminOptions(await readVoiceSettings(pool))) }
    catch (error) { next(error) }
  })

  app.put('/api/settings/voice', async (req, res) => {
    if (req.auth.role !== 'Owner/Admin') return res.sendStatus(403)
    res.set('Cache-Control', 'no-store')
    try {
      const result = await withTransaction(pool, db => updateSettings(db, req, loadKey))
      res.json(result)
    } catch (error) {
      if ([400, 409].includes(error.status)) return res.status(error.status).json({ error: error.message })
      res.status(500).json({ error: 'Voice settings could not be saved. Check server key storage or re-enter the selected key.' })
    }
  })
}
