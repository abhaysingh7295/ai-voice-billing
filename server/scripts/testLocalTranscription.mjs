import wav from 'node-wav'
import { transcribeLocalWav } from '../src/localVoice.js'

const sampleRate = 16000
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

try {
  const transcript = await transcribeLocalWav(buffer)
  console.log(JSON.stringify({ ok: true, transcript }))
} catch (error) {
  console.log(JSON.stringify({ ok: false, error: error?.message || 'Local transcription failed' }))
}
