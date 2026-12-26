import { useEffect, useRef, useState } from 'react'
import { requestJson } from '../../shared/api.js'
import { encodePcmToWav } from './encodePcmToWav.js'

export function useVoiceCommand(activePage) {
  const [showVoiceReview, setShowVoiceReview] = useState(false)
  const [voice, setVoice] = useState('idle')
  const [voiceOptions, setVoiceOptions] = useState({ provider: 'local', language: 'auto', revision: -1 })
  const [voiceSource, setVoiceSource] = useState('')
  const [notice, setNotice] = useState('')
  const [transcript, setTranscript] = useState('')
  const [voiceProposal, setVoiceProposal] = useState(null)
  const [interpreting, setInterpreting] = useState(false)
  const recorder = useRef(null)
  const audioStream = useRef(null)
  const pcmContext = useRef(null)
  const pcmProcessor = useRef(null)
  const recordingTimer = useRef(null)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      window.clearTimeout(recordingTimer.current)
      recorder.current = null
      pcmProcessor.current?.disconnect()
      pcmContext.current?.close().catch(() => {})
      audioStream.current?.getTracks().forEach(track => track.stop())
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const refresh = () => requestJson('/api/voice/options', { signal: controller.signal })
      .then(options => {
        if (!controller.signal.aborted) setVoiceOptions(current => current.revision >= options.revision ? current : options)
      }).catch(() => {}) // The server also rejects stale provider selections.
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      controller.abort()
      window.removeEventListener('focus', refresh)
    }
  }, [activePage])

  const openCommandEditor = () => {
    setVoiceSource('')
    setNotice('')
    setTranscript('')
    setVoiceProposal(null)
    setShowVoiceReview(true)
  }

  const interpretTranscript = async (text = transcript) => {
    if (!text.trim() || interpreting) return
    setInterpreting(true)
    setVoiceProposal(null)
    try {
      const result = await requestJson('/api/voice/interpret', { method: 'POST', body: { transcript: text } })
      setVoiceProposal(result.proposal)
      setNotice('Review the proposal and clarifications. Nothing has been saved.')
    } catch (error) {
      setNotice(error.message || 'Could not interpret the transcript.')
    } finally { setInterpreting(false) }
  }

  const startVoice = async () => {
    if (voice === 'recording') { recorder.current?.stop(); return }
    if (voice === 'processing' || interpreting) return
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (!navigator.mediaDevices?.getUserMedia || !AudioContextClass) {
      setNotice('Local audio recording is not supported in this browser. Use a Chromium browser or enter the invoice manually.')
      setShowVoiceReview(true)
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
      if (!mounted.current) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      audioStream.current = stream
      const context = new AudioContextClass()
      pcmContext.current = context
      const source = context.createMediaStreamSource(stream)
      const processor = context.createScriptProcessor(4096, 1, 1)
      pcmProcessor.current = processor
      const pcmChunks = []
      processor.onaudioprocess = event => pcmChunks.push(new Float32Array(event.inputBuffer.getChannelData(0)))
      source.connect(processor)
      processor.connect(context.destination)
      setVoiceSource('')
      setNotice('')
      setTranscript('')
      setVoiceProposal(null)

      recorder.current = {
        state: 'recording',
        stop: async () => {
          if (recorder.current?.state !== 'recording') return
          recorder.current.state = 'inactive'
          window.clearTimeout(recordingTimer.current)
          processor.disconnect()
          source.disconnect()
          stream.getTracks().forEach(track => track.stop())
          audioStream.current = null
          await context.close().catch(() => {})
          pcmProcessor.current = null
          pcmContext.current = null
          if (!mounted.current) return
          if (!pcmChunks.length) { setVoice('idle'); setNotice('No audio was captured. Try again.'); setShowVoiceReview(true); return }
          setVoice('processing')
          try {
            const audio = encodePcmToWav(pcmChunks, context.sampleRate)
            if (!audio.size) throw new Error('No audio was captured')
            const body = new FormData()
            body.append('audio', audio, 'voice-command.wav')
            body.append('provider', voiceOptions.provider)
            body.append('revision', String(voiceOptions.revision))
            body.append('language', voiceOptions.language)
            body.append('review', 'true')
            const started = performance.now()
            const result = await requestJson('/api/voice/transcribe', { method: 'POST', body })
            if (!mounted.current) return
            setTranscript(result.transcript)
            if (result.proposal && result.saved === false) {
              setVoiceProposal(result.proposal)
              setNotice('Check products and quantities before adding. Nothing has been saved.')
            } else await interpretTranscript(result.transcript)
            const elapsed = ((performance.now() - started) / 1000).toFixed(1)
            const engine = result.model?.startsWith('vosk-') ? 'Vosk Hindi' : 'Whisper'
            const source = result.fallback || ('Transcribed with ' + (result.provider === 'local' ? engine : result.provider))
            setVoiceSource(`${source} · ${elapsed} s after recording`)
          } catch (error) {
            setNotice(error.message || 'Could not transcribe the recording.')
          } finally {
            setVoice('idle')
            setShowVoiceReview(true)
          }
        },
      }
      setVoice('recording')
      recordingTimer.current = window.setTimeout(() => recorder.current?.stop(), 120000)
    } catch {
      setVoice('idle')
      setNotice('Microphone permission was unavailable. Allow microphone access and try again.')
      setShowVoiceReview(true)
    }
  }

  return {
    voice, voiceOptions, setVoiceOptions, voiceSource, startVoice, openCommandEditor,
    showVoiceReview, setShowVoiceReview, voiceProposal, setVoiceProposal,
    notice, setNotice, interpreting, interpretTranscript, transcript, setTranscript,
  }
}
