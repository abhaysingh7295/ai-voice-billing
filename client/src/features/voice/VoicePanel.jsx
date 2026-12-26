import { Mic, Sparkles, X } from 'lucide-react'
import VoiceProposalReview from './VoiceProposalReview.jsx'

import { languages, services } from './voiceOptions.js'

export function VoiceControls({ command }) {
  const { voice, voiceOptions, setVoiceOptions } = command
  return <div className="voice-controls">
    <strong>Voice service · {services[voiceOptions.provider]}</strong>
    <label>Language
      <select disabled={voice !== 'idle'} value={voiceOptions.language} onChange={e => setVoiceOptions({ ...voiceOptions, language: e.target.value })}>
        {Object.entries(languages).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    <small>{voiceOptions.provider === 'local' ? 'For faster local results, choose Hindi or English. Try “एक किलो शक्कर, दो पैकेट नमक”.' :
      'Cloud transcription may incur charges. Local speech recognition is the fallback.'}</small>
  </div>
}

export function VoicePanel({ command, setActivePage, setDraftProposal }) {
  const {
    voice, voiceSource, startVoice, showVoiceReview, setShowVoiceReview,
    voiceProposal, setVoiceProposal, notice, setNotice, interpreting,
    interpretTranscript, transcript, setTranscript,
  } = command
  return <>
    <button className={`voice-fab ${voice === 'recording' ? 'listening' : ''}`} onClick={startVoice} aria-label={voice === 'recording' ? 'Stop voice entry' : 'Create grocery bill proposal with voice'} disabled={voice === 'processing'}>{voice === 'recording' ? <span className="sound-bars"><i /><i /><i /><i /><i /></span> : voice === 'processing' ? <span className="voice-spinner" /> : <Mic size={20} />}<span>{voice === 'recording' ? 'Listening…' : voice === 'processing' ? 'Transcribing…' : command.voiceOptions.provider === 'local' ? 'Voice proposal' : 'Voice proposal · ' + services[command.voiceOptions.provider]}</span><Sparkles size={15} /></button>
    {showVoiceReview && <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && setShowVoiceReview(false)}><section className="invoice-modal voice-modal"><header><div><span className="modal-icon"><Mic size={18} /></span><div><h2>Grocery bill voice proposal</h2><p>Review only — nothing is saved or confirmed.</p></div></div><button className="icon-button" onClick={() => setShowVoiceReview(false)} aria-label="Close"><X size={18} /></button></header>
      <div className="voice-modal-scroll">
        {voiceSource && <div className="notice">{voiceSource}</div>}
        {notice && <div className="notice"><Sparkles size={15} />{notice}</div>}
        <div className="transcript-preview">
          <label htmlFor="voice-transcript">Voice transcript</label>
          <textarea id="voice-transcript" value={transcript} rows={3} maxLength={4000} readOnly={interpreting}
            placeholder="1 litre mustard oil, 2 packets tea"
            onChange={event => { setTranscript(event.target.value); setVoiceProposal(null); setNotice('') }}/>
          <p>Try “1 litre mustard oil, 2 packets tea”. To edit one item, try “set mustard oil to 3 litres” or “tea hata do”.</p>
          <button type="button" className="button button-outline interpret-button" onClick={() => interpretTranscript()} disabled={interpreting || !transcript.trim()}>
            <Sparkles size={14} />{interpreting ? 'Interpreting…' : 'Interpret grocery command'}
          </button>
        </div>
        {voiceProposal && <VoiceProposalReview proposal={voiceProposal} onChange={setVoiceProposal} onPrepare={() => { setDraftProposal(voiceProposal); setShowVoiceReview(false); setActivePage('Billing') }} onManual={() => { setShowVoiceReview(false); setActivePage('Billing') }} onOpenProducts={() => { setShowVoiceReview(false); setActivePage('Products') }} />}
      </div>
    </section></div>}
  </>
}
