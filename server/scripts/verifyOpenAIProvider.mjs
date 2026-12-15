import 'dotenv/config'
import OpenAI from 'openai'

const apiKey = process.env.OPENAI_API_KEY
if (!apiKey) {
  console.log(JSON.stringify({ configured: false, reachable: false }))
  process.exit(0)
}
const client = new OpenAI({ apiKey })
try {
  const models = await client.models.list()
  const hasTranscriptionModel = Array.from(models.data || []).some(model => model.id === 'gpt-4o-mini-transcribe' || model.id === 'gpt-4o-transcribe' || model.id === 'gpt-transcribe')
  console.log(JSON.stringify({ configured: true, reachable: true, transcriptionModelAdvertised: hasTranscriptionModel }))
} catch (error) {
  console.log(JSON.stringify({ configured: true, reachable: false, status: error.status || null, code: error.code || null }))
}
