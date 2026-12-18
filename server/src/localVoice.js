import wav from 'node-wav'

let transcriberPromise

async function getTranscriber() {
  if (!transcriberPromise) {
    transcriberPromise = (async () => {
      const { pipeline } = await import('@huggingface/transformers')
      const model = process.env.VOICE_LOCAL_WHISPER_MODEL || 'Xenova/whisper-tiny'
      return pipeline('automatic-speech-recognition', model, { device: 'cpu' })
    })()
  }
  return transcriberPromise
}

const spokenCorrections = [
  [/\b(?:word|world|will|wood)\s+dal\b/gi, 'toor dal'],
  [/\btur\s+dal\b/gi, 'toor dal'],
  [/\barhar\s+dal\b/gi, 'arhar dal'],
]

export function normalizeLocalTranscript(transcript) {
  let text = String(transcript || '').trim().replace(/\s+/g, ' ')
  for (const [pattern, replacement] of spokenCorrections) text = text.replace(pattern, replacement)
  return text
}

export async function transcribeLocalWav(buffer, { language = 'auto' } = {}) {
  const decoded = wav.decode(buffer)
  if (!decoded?.channelData?.length) throw new Error('The audio recording could not be decoded.')
  let audio = decoded.channelData[0]
  const sampleRate = decoded.sampleRate
  if (sampleRate !== 16000) {
    const length = Math.round(audio.length * 16000 / sampleRate)
    const resampled = new Float32Array(length)
    for (let i = 0; i < length; i++) resampled[i] = audio[Math.min(audio.length - 1, Math.floor(i * sampleRate / 16000))]
    audio = resampled
  }
  const transcriber = await getTranscriber()
  const options = { chunk_length_s: 30, stride_length_s: 5, return_timestamps: false }
  options.language = language === 'auto' ? 'hi' : language
  const result = await transcriber(audio, options)
  const transcript = normalizeLocalTranscript(result?.text || '')
  if (!transcript) throw new Error('No speech was detected.')
  return transcript
}

const numberWords = {
  ek: 1, ekk: 1, one: 1, do: 2, two: 2, teen: 3, three: 3,
  chaar: 4, char: 4, four: 4, paanch: 5, panch: 5, five: 5,
  chhe: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8,
  nau: 9, nine: 9, das: 10, ten: 10,
}

const unitAliases = {
  kilo: 'kg', kilogram: 'kg', kilograms: 'kg', kg: 'kg',
  gram: 'g', grams: 'g', g: 'g', litre: 'l', liter: 'l', litres: 'l', liters: 'l', l: 'l', ml: 'ml', leeta: 'l',
  piece: 'piece', pieces: 'piece', pcs: 'piece', packet: 'packet', packets: 'packet',
  box: 'box', boxes: 'box', dozen: 'dozen', bottle: 'bottle', bottles: 'bottle', pekati: 'packet',
}

// Require whole words, especially for "l" and "g". Keep the grammar in sync with the aliases.
const quantityPattern = new RegExp(
  `\\b(\\d+(?:\\.\\d+)?|${Object.keys(numberWords).join('|')})\\s+(${Object.keys(unitAliases).join('|')})\\b`, 'gi',
)

export function parseLocalGroceryTranscript(transcript) {
  // Keep the recorded transcript available to the cashier. Only interpret the repeated
  // sound of "chaar" when it follows an explicit 4 in this particular phrase.
  const text = normalizeLocalTranscript(transcript).replace(/\b4 chehr pekati\b/gi, '4 pekati')
  const customerMatch = text.match(/(?:customer|mr\. |mrs\. |(?:ka|ke|ko)\s+bill|bill\s+for)\s+([a-zA-Z][a-zA-Z\s]{1,60}?)(?=\s+(?:ka|ke|ko|banao|add|do|aur|or|\b))/i)
  let customerName = null
  if (customerMatch) customerName = customerMatch[1].trim().replace(/\s+(ka|ke|ko)$/i, '').trim()

  const items = []
  const clarifications = new Set()
  const quantityMatches = [...text.matchAll(quantityPattern)]
  for (let index = 0; index < quantityMatches.length; index++) {
    const match = quantityMatches[index]
    const nextStart = quantityMatches[index + 1]?.index ?? text.length
    let spokenName = text.slice(match.index + match[0].length, nextStart)
      .replace(/^[,;:\s]+/, '')
      .replace(/[,.;:\s]*(?:and|aur|or|add|plus)[,.;:\s]*$/i, '')
      .replace(/\b(?:add|banao|karo|kar|do)\b.*$/i, '')
      .replace(/[,.;]\s*$/, '')
      .trim()
    const spokenUnit = match[2].toLowerCase()
    if (spokenUnit === 'leeta') clarifications.add('I read “leeta” as litres. Check the quantities.')
    if (spokenUnit === 'pekati' && !spokenName) {
      spokenName = 'tea'
      clarifications.add('“Pekati” may mean “packet tea”. Check the suggested product or edit the transcript.')
    }
    const quantity = /^\d/.test(match[1]) ? Number(match[1]) : numberWords[match[1].toLowerCase()] || null
    const unit = unitAliases[spokenUnit]
    items.push({ spokenName, quantity, unit })
  }

  if (!items.length) {
    const quantityItemMatch = text.match(/(?:add\s*)?(\d+(?:\.\d+)?|ek|do|teen|chaar|char|paanch|panch|chhe|saat|aath|nau|das|one|two|three|four|five|six|seven|eight|nine|ten)\s+(toor dal|arhar dal|dal|rice|sugar|oil|tea|past materialize|pasta|basmati)(?:\b.*)?/i)
    if (quantityItemMatch) {
      const quantity = /^\d/.test(quantityItemMatch[1]) ? Number(quantityItemMatch[1]) : numberWords[quantityItemMatch[1].toLowerCase()] || null
      if (quantity) items.push({ spokenName: quantityItemMatch[2].toLowerCase(), quantity, unit: null })
    }
  }

  return {
    intent: items.length ? 'grocery_bill' : 'unclear',
    customerName,
    items,
    clarifications: items.length ? [...clarifications] : ['No quantity/unit/item pattern was recognized. Edit the transcript and try again.'],
  }
}
