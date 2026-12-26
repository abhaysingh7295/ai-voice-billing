import wav from 'node-wav'
import { hindiInstalled, hindiModel, recognizeHindi } from './hindiVoice.js'

let transcriberPromise

async function getTranscriber(cachedOnly = false) {
  if (!transcriberPromise) {
    transcriberPromise = (async () => {
      const { pipeline } = await import('@huggingface/transformers')
      const model = process.env.VOICE_LOCAL_WHISPER_MODEL || 'Xenova/whisper-tiny'
      return pipeline('automatic-speech-recognition', model, { device: 'cpu', local_files_only: cachedOnly })
    })().catch(error => { transcriberPromise = null; throw error })
  }
  const pending = transcriberPromise
  try { return await pending } catch (error) {
    if (!cachedOnly && warming === pending) return getTranscriber()
    throw error
  }
}

let warming
export function warmLocalVoice() {
  if (transcriberPromise) return
  getTranscriber(true).catch(() => {}) // A missing cache can still load on first recording.
  warming = transcriberPromise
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

export async function transcribeLocalWav(buffer, options = {}) {
  return (await localRecording(buffer, options)).transcript
}

export async function localRecording(buffer, { language = 'auto', review, hindi = hindiInstalled ? recognizeHindi : null } = {}) {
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
  if (hindi && ['auto', 'hi'].includes(language)) {
    const result = await hindi(audio)
    const transcript = result.text?.trim()
    if (language === 'hi' && !transcript) throw new Error('No Hindi speech detected')
    // Keep a Hindi command in its original language, even when some products need correction.
    if (transcript && (language === 'hi' || hasHindiCommand(transcript))) {
      return { transcript, model: hindiModel, uncertain: Boolean(result.uncertain) }
    }
  }
  const transcriber = await getTranscriber()
  const transcript = await recognizeLocal(audio, language, transcriber, review)
  return { transcript, model: process.env.VOICE_LOCAL_WHISPER_MODEL || 'Xenova/whisper-tiny' }
}

export function hasHindiCommand(text) {
  return parseLocalGroceryTranscript(text).items.some(item => item.quantity && item.unit && item.spokenName)
}

export async function recognizeLocal(audio, language, transcriber, review) {
  const languages = ['hi', 'en'].includes(language) ? [language] : ['hi', 'en']
  const results = []
  for (const code of languages) {
    const result = await transcriber(audio, { chunk_length_s: 30, stride_length_s: 5, return_timestamps: false, language: code, task: 'transcribe' })
    const transcript = normalizeLocalTranscript(result?.text)
    if (!transcript) continue
    const proposal = review && languages.length > 1 ? await review(transcript) : null
    if (language === 'auto' && proposal?.items.length && !proposal.operation &&
        !proposal.clarifications.length && !proposal.unmatchedItems.length &&
        proposal.items.every(item => item.productMatch && item.unitMatch && item.quantity > 0)) return transcript
    // Repetition alone should never make one language win.
    const matches = new Set(proposal?.items.map(item => item.productMatch.id))
    const quantified = proposal?.items.some(item => item.quantity > 0 && item.unitMatch)
    results.push({ transcript, score: matches.size, quantified: Boolean(quantified) })
  }
  if (!results.length) throw new Error('No speech was detected.')
  const complete = results.filter(result => result.quantified)
  const candidates = complete.length ? complete : results
  const best = Math.max(...candidates.map(result => result.score))
  return chooseLocalTranscript(candidates.filter(result => result.score === best).map(result => result.transcript))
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
const unitlessNames = 'coconut oil|biscuit|biscuits|salt|sugar|atta|toor dal|dal|rice|tea|oil|basmati|pasta|past materialize'
// A number followed by a garbled unit starts a separate, unresolved phrase.
// Never treat किलोवाट as kg or guess the product that followed it.
const unclearUnit = '(?:किलो|लीटर|लिटर|पैकेट|बोतल|ग्राम)[\\u0900-\\u0963]+|kilowatts?\\b|kwh\\b'
const unclearUnitPattern = new RegExp(`^(?:${unclearUnit})`, 'i')
export const startsWithUnclearUnit = name => unclearUnitPattern.test(name)
const quantityPattern = new RegExp(
  `\\b(\\d+(?:\\.\\d+)?|${Object.keys(numberWords).join('|')})\\s+(?:(${Object.keys(unitAliases).join('|')})\\b|(?=(?:${unitlessNames})\\b)|(?=(${unclearUnit})))`, 'gi',
)

const hindiWords = new Map(Object.entries({
  एक: 'ek', दो: 'do', तीन: 'teen', चार: 'chaar', पांच: 'panch', पाँच: 'panch',
  छह: 'chhe', छः: 'chhe', सात: 'saat', आठ: 'aath', नौ: 'nau', दस: 'das',
  किलो: 'kg', किलोग्राम: 'kg', ग्राम: 'g', लीटर: 'l', लिटर: 'l', पैकेट: 'packet',
  केजी: 'kg', केजि: 'kg', राइस: 'rice', राईस: 'rice',
  तुअर: 'toor', तुवर: 'toor', तूअर: 'toor', तुआर: 'toor',
  बोतल: 'bottle', पीस: 'piece', मिलीलीटर: 'ml', और: 'aur', का: 'ka', की: 'ki',
  चावल: 'rice', बासमती: 'basmati', सरसों: 'sarson', सरसो: 'sarso', तेल: 'tel',
  चाय: 'tea', अरहर: 'arhar', तूर: 'toor', दाल: 'dal', मस्टर्ड: 'mustard', ऑयल: 'oil',
  शक्कर: 'sugar', शकर: 'sugar', चीनी: 'sugar', आटा: 'atta', नारियल: 'nariyal',
  बिस्किट: 'biscuit', बिस्कुट: 'biscuit', नमक: 'salt', पैकिट: 'packet', छे: 'chhe',
  हटाओ: 'hatao', हटा: 'hata', निकाल: 'nikal', करो: 'karo', कर: 'kar', मात्रा: 'quantity',
  जोड़ो: 'add', डालो: 'add', डाल: 'add', को: 'ko',
}))

export function commandText(transcript) {
  return normalizeLocalTranscript(transcript)
    .replace(/पैकेट\s+नामक(?=\s|[,।.!?]|$)/gu, 'पैकेट नमक')
    .replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 0x966))
    .replace(/(?<![\u0900-\u0963])के\s*\.?\s*जी(?![\u0900-\u0963])\.?/gu, ' kg ')
    .replace(/[\u0900-\u0963]+/gu, word => hindiWords.get(word) || word)
    .replace(/(\d)(?=kg\b|g\b|ml\b|l\b|kilo\b|packet\b)/gi, '$1 ')
    .replace(/\b(?:shakk?ar|cheeni|chini)\b/gi, 'sugar')
    .replace(/\b(?:aata|aataa)\b/gi, 'atta')
    .replace(/\bnamak\b/gi, 'salt')
    .replace(/\b(?:biskit|biskut)\b/gi, 'biscuit')
    .replace(/\b(?:nariyal|naariyal)\s+(?:ka\s+)?(?:tel|tail|oil)\b/gi, 'coconut oil')
    .replace(/\b(salt|sugar|atta|biscuit|tea|rice)\s+(?:ka|ki)\s+packet\b/gi, 'packet $1')
    .replace(/\b(?:daal)\b/gi, 'dal')
    .replace(/[।.](?=\s)/g, ',')
    .replace(/\bsars(?:o|on)\s+(?:ka\s+)?(?:tel|tail)\b/gi, 'mustard oil')
    .replace(/\b(?:chawal|chaval)\b/gi, 'rice')
    .replace(/\b(?:chaay|chai|chay)\b/gi, 'tea')
    .replace(/\b(?:arhar|tuvar|tuar|tuwar|toor|tur)\s+daa?l\b/gi, 'toor dal')
    .replace(/\b4 chehr pekati\b/gi, '4 pekati')
    .replace(/[।.?!]+$/, '').trim()
}

const editQuantity = new RegExp(
  `^(.+?)\\s+(\\d+(?:\\.\\d+)?|${Object.keys(numberWords).join('|')})(?:\\s+(${Object.keys(unitAliases).join('|')}))?$`, 'i',
)

function parseEdit(text) {
  const remove = text.match(/^(?:remove|delete)\s+(.+)$|^(.+?)\s+(?:hatao|(?:hata|nikal)\s+do|remove(?:\s+kar\s+do)?)$/i)
  const set = /^(?:set|change|update)\s+/i.test(text) || /\b(?:quantity|qty)\b/i.test(text) ||
    (!remove && !/\badd\b/i.test(text) && /\s+kar(?:o|\s+do)$/i.test(text))
  if (!remove && !set && !/\b(remove|delete|hatao|hata|nikal|set|update|change)\b/i.test(text)) return null
  const unclear = { intent: 'unclear', customerName: null, items: [], clarifications: ['Edit one product at a time. Try “set mustard oil to 3 litres” or “remove tea”.'] }
  if (/(?:[,;]|\b(?:aur|and|add|plus)\b)/i.test(text)) return unclear
  let spokenName, quantity = null, unit = null
  if (remove && !set) {
    spokenName = (remove[1] || remove[2]).replace(/\s+ko$/i, '')
  } else if (set && !remove) {
    const match = text.replace(/^(?:set|change|update)\s+(?:(?:quantity|qty)\s+of\s+)?/i, '')
      .replace(/\s+kar(?:o|\s+do)$/i, '').match(editQuantity)
    if (!match) return unclear
    spokenName = match[1].replace(/(?:\s+(?:ki|ka|ko|quantity|qty|to))+$/i, '')
    quantity = Number(match[2]) || numberWords[match[2].toLowerCase()]
    unit = unitAliases[match[3]?.toLowerCase()] || null
    if (!quantity) return unclear
  } else return unclear
  if (!spokenName || /\b(?:remove|delete|hatao|hata|nikal|set|change|update)\b/i.test(spokenName)) return unclear
  return { intent: 'grocery_bill', operation: remove ? 'remove' : 'set', customerName: null, items: [{ spokenName, quantity, unit }], clarifications: [] }
}

export function chooseLocalTranscript(results) {
  const score = transcript => {
    const proposal = parseLocalGroceryTranscript(transcript)
    const names = new Set(proposal.items.map(item => item.spokenName.toLowerCase()).filter(Boolean))
    return names.size + (proposal.operation ? 1 : 0)
  }
  return results.reduce((best, next) => score(next) > score(best) ? next : best)
}

export function parseLocalGroceryTranscript(transcript) {
  // Keep the recorded transcript available to the cashier. Only interpret the repeated
  // sound of "chaar" when it follows an explicit 4 in this particular phrase.
  const text = commandText(transcript)
  const edit = parseEdit(text)
  if (edit) return edit
  const customerMatch = text.match(/(?:customer|mr\. |mrs\. |(?:ka|ke|ko)\s+bill|bill\s+for)\s+([a-zA-Z][a-zA-Z\s]{1,60}?)(?=\s+(?:ka|ke|ko|banao|add|do|aur|or|\b))/i)
  let customerName = null
  if (customerMatch) customerName = customerMatch[1].trim().replace(/\s+(ka|ke|ko)$/i, '').trim()

  const items = []
  const clarifications = new Set()
  if (/पैकेट\s+नामक(?=\s|[,।.!?]|$)/u.test(transcript)) {
    clarifications.add('“पैकेट नामक” may mean a packet of salt. Check this suggestion before adding.')
  }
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
    const spokenUnit = match[2]?.toLowerCase()
    if (match[3]) {
      clarifications.add(`“${match[3]}” is not a recognized grocery unit. Check for missing items and correct the transcript before adding.`)
    }
    if (spokenUnit === 'leeta') clarifications.add('I read “leeta” as litres. Check the quantities.')
    if (spokenUnit === 'pekati' && !spokenName) {
      spokenName = 'tea'
      clarifications.add('“Pekati” may mean “packet tea”. Check the suggested product or edit the transcript.')
    }
    const quantity = /^\d/.test(match[1]) ? Number(match[1]) : numberWords[match[1].toLowerCase()] || null
    const unit = unitAliases[spokenUnit] || null
    items.push({ spokenName, quantity, unit })
  }

  return {
    intent: items.length ? 'grocery_bill' : 'unclear',
    needsNameLookup: !items.length && !customerName,
    customerName,
    items,
    clarifications: items.length ? [...clarifications] : ['No quantity/unit/item pattern was recognized. Edit the transcript and try again.'],
  }
}
