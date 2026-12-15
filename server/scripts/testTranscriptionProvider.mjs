import 'dotenv/config'
import OpenAI, { toFile } from 'openai'

const sampleRate = 8000
const seconds = 1
const dataSize = sampleRate * seconds * 2
const buffer = Buffer.alloc(44 + dataSize)
buffer.write('RIFF', 0)
buffer.writeUInt32LE(36 + dataSize, 4)
buffer.write('WAVEfmt ', 8)
buffer.writeUInt32LE(16, 16)
buffer.writeUInt16LE(1, 20)
buffer.writeUInt16LE(1, 22)
buffer.writeUInt32LE(sampleRate, 24)
buffer.writeUInt32LE(sampleRate * 2, 28)
buffer.writeUInt16LE(2, 32)
buffer.writeUInt16LE(16, 34)
buffer.write('data', 36)
buffer.writeUInt32LE(dataSize, 40)

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
try {
  const file = await toFile(buffer, 'voice-test.wav', { type: 'audio/wav' })
  const result = await client.audio.transcriptions.create({ file, model: process.env.OPENAI_TRANSCRIPTION_MODEL || 'gpt-transcribe' })
  console.log(JSON.stringify({ ok: true, transcriptLength: String(result.text || '').length }))
} catch (error) {
  console.log(JSON.stringify({ ok: false, status: error.status || null, code: error.code || null, type: error.type || null }))
}
