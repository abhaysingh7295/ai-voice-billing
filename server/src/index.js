import 'dotenv/config'
import { pool } from './database/db.js'
import { createApp } from './app.js'
import { warmLocalVoice } from './modules/voice/localVoice.js'
import { warmHindiVoice } from './modules/voice/hindiVoice.js'
import { readVoiceSettings } from './modules/voice/voiceSettings.js'

const app = createApp(pool)
const port = Number(process.env.PORT || 4000)
const server = app.listen(port, () => {
  console.log(`Voice Ledger API listening on http://localhost:${port}`)
  readVoiceSettings(pool).then(settings => {
    if (settings.provider === 'local') {
      warmHindiVoice()
      warmLocalVoice()
    }
  }).catch(() => {}) // Keep startup independent of migrations and database availability.
})

server.once('error', error => {
  if (error.code !== 'EADDRINUSE') throw error
  console.error(`Port ${port} is already in use. Check http://localhost:${port}/api/health before starting another API.`)
  if (process.env.NODE_ENV !== 'production') {
    console.error('If the billing app is already running, open http://localhost:5173/ or stop the original task before restarting.')
  }
  process.exitCode = 1
})
