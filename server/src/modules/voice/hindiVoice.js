import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const path = relative => fileURLToPath(new URL('../../../' + relative, import.meta.url))
const python = path('.voice-hi/env/' + (process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'))
export const hindiInstalled = existsSync(path('.voice-hi/ready')) && existsSync(python)
export const hindiModel = 'vosk-model-small-hi-0.22'
let worker

// Keep one model resident. Requests use independent decoders and ordered replies.
function start() {
  const env = {}
  for (const key of ['SystemRoot', 'TEMP', 'TMP', 'PATH', 'HOME', 'LANG']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  const child = spawn(python, ['-I', '-u', path('scripts/hindiWorker.py')], {
    windowsHide: true, env, stdio: ['pipe', 'pipe', 'ignore'],
  })
  const pending = []
  const fail = () => {
    if (worker?.child === child) worker = undefined
    child.kill()
    for (const item of pending.splice(0)) {
      clearTimeout(item.timer)
      item.reject(new Error('Local Hindi recognition unavailable'))
    }
  }
  child.once('error', fail)
  child.once('close', fail)
  child.stdin.on('error', fail)
  createInterface({ input: child.stdout }).on('line', line => {
    const item = pending.shift()
    if (!item) return fail()
    clearTimeout(item.timer)
    try { item.resolve(JSON.parse(line)) }
    catch { item.reject(new Error('Invalid local recognition result')) }
  })
  return { child, pending, fail }
}

export function warmHindiVoice() {
  if (hindiInstalled && !worker) worker = start()
}

export async function recognizeHindi(samples) {
  warmHindiVoice()
  if (!worker || worker.pending.length >= 4) throw new Error('Hindi recognizer busy or unavailable')
  const pcm = Buffer.alloc(samples.length * 2)
  for (let i = 0; i < samples.length; i++) {
    pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))), i * 2)
  }
  return new Promise((resolve, reject) => {
    worker.pending.push({ resolve, reject, timer: setTimeout(worker.fail, 30000) })
    worker.child.stdin.write(pcm.toString('base64') + '\n')
  })
}
