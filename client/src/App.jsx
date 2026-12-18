import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, FilePlus2, FileText, KeyRound, LogOut, Mic, MoreHorizontal, Package, Search, Settings2, Sparkles, Users, X } from 'lucide-react'
import ProductsPage from './ProductsPage.jsx'
import PosPage from './PosPage.jsx'
import SalesHistoryPage from './SalesHistoryPage.jsx'
import ShopSettingsPage from './ShopSettingsPage.jsx'
import AuthPage from './AuthPage.jsx'
import UserManagementPage from './UserManagementPage.jsx'
import AccountPage from './AccountPage.jsx'
import VoiceProposalReview from './VoiceProposalReview.jsx'
import PartiesPage from './PartiesPage.jsx'

const money = amount => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(amount || 0))

function App() {
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authStatus, setAuthStatus] = useState({ setupRequired: false, setupAvailable: false })
  const [authError, setAuthError] = useState('')
  const [activePage, setActivePage] = useState('Sales History')
  const [invoices, setInvoices] = useState([])
  const [invoicesLoading, setInvoicesLoading] = useState(true)
  const [invoiceError, setInvoiceError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All invoices')
  const [showVoiceReview, setShowVoiceReview] = useState(false)
  const [voice, setVoice] = useState('idle')
  const [notice, setNotice] = useState('')
  const [transcript, setTranscript] = useState('')
  const [voiceProposal, setVoiceProposal] = useState(null)
  const [draftProposal, setDraftProposal] = useState(null)
  const [interpreting, setInterpreting] = useState(false)
  const recorder = useRef(null)
  const audioStream = useRef(null)
  const pcmContext = useRef(null)
  const pcmProcessor = useRef(null)
  const recordingTimer = useRef(null)
  const visible = useMemo(() => invoices.filter(invoice =>
    (filter === 'All invoices' || invoice.status === filter) &&
    `${invoice.customer} ${invoice.id} ${invoice.status}`.toLowerCase().includes(query.toLowerCase()),
  ), [invoices, query, filter])

  const loadInvoices = async () => {
    setInvoicesLoading(true)
    setInvoiceError('')
    try {
      const response = await fetch('/api/invoices')
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load historical invoices.')
      setInvoices(Array.isArray(result) ? result : [])
    } catch (error) {
      setInvoiceError(error.message || 'Could not load historical invoices.')
    } finally {
      setInvoicesLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    fetch('/api/auth/me').then(async response => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Sign in required.')
      if (!cancelled) { setUser(result.user); setActivePage(result.user.role === 'Cashier' ? 'Billing' : 'Sales History') }
    }).catch(async () => {
      try {
        const response = await fetch('/api/auth/status')
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Authentication setup is unavailable.')
        if (!cancelled) setAuthStatus(result)
      } catch (error) { if (!cancelled) setAuthError(error.message || 'Could not connect to the authentication service.') }
    }).finally(() => { if (!cancelled) setAuthLoading(false) })
    return () => { cancelled = true }
  }, [])
  useEffect(() => { if (user && activePage === 'Archive' && user.role !== 'Cashier') loadInvoices() }, [activePage, user?.id])
  useEffect(() => () => {
    window.clearTimeout(recordingTimer.current)
    if (recorder.current?.state === 'recording') recorder.current.stop()
    pcmProcessor.current?.disconnect()
    pcmContext.current?.close().catch(() => {})
    audioStream.current?.getTracks().forEach(track => track.stop())
  }, [])

  const openCommandEditor = () => {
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
      const response = await fetch('/api/voice/interpret', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transcript: text }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not interpret the transcript.')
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
          if (!pcmChunks.length) { setVoice('idle'); setNotice('No audio was captured. Try again.'); setShowVoiceReview(true); return }
          setVoice('processing')
          try {
            const audio = encodePcmToWav(pcmChunks, context.sampleRate)
            if (!audio.size) throw new Error('No audio was captured')
            const body = new FormData()
            body.append('audio', audio, 'voice-command.wav')
            const response = await fetch('/api/voice/transcribe', { method: 'POST', body })
            const result = await response.json()
            if (!response.ok) throw new Error(result.error || 'Transcription failed.')
            setTranscript(result.transcript)
            setNotice('Transcript ready. Creating a review-only proposal…')
            await interpretTranscript(result.transcript)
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

  const convertBlobToWav = async blob => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (!AudioContextClass) throw new Error('Web Audio API is unavailable')
    const context = new AudioContextClass()
    try {
      const buffer = await context.decodeAudioData(await blob.arrayBuffer())
      const targetRate = 16000
      const frameCount = Math.max(1, Math.ceil(buffer.length * targetRate / buffer.sampleRate))
      const channelCount = buffer.numberOfChannels
      const samples = new Float32Array(frameCount)
      for (let i = 0; i < frameCount; i++) {
        const sourceIndex = Math.min(buffer.length - 1, Math.floor(i * buffer.sampleRate / targetRate))
        let sample = 0
        for (let channel = 0; channel < channelCount; channel++) sample += buffer.getChannelData(channel)[sourceIndex] || 0
        samples[i] = sample / channelCount
      }
      const wav = new ArrayBuffer(44 + samples.length * 2)
      const view = new DataView(wav)
      const writeText = (offset, text) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)) }
      writeText(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); writeText(8, 'WAVE'); writeText(12, 'fmt ')
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, targetRate, true)
      view.setUint32(28, targetRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
      writeText(36, 'data'); view.setUint32(40, samples.length * 2, true)
      let offset = 44
      for (const sample of samples) { const value = Math.max(-1, Math.min(1, sample)); view.setInt16(offset, value < 0 ? value * 0x8000 : value * 0x7fff, true); offset += 2 }
      return new Blob([wav], { type: 'audio/wav' })
    } finally {
      await context.close().catch(() => {})
    }
  }

  const encodePcmToWav = (chunks, inputRate) => {
    const totalLength = chunks.reduce((total, chunk) => total + chunk.length, 0)
    const source = new Float32Array(totalLength)
    let offset = 0
    for (const chunk of chunks) { source.set(chunk, offset); offset += chunk.length }
    const targetRate = 16000
    const frameCount = Math.max(1, Math.ceil(source.length * targetRate / inputRate))
    const wav = new ArrayBuffer(44 + frameCount * 2)
    const view = new DataView(wav)
    const writeText = (position, text) => { for (let i = 0; i < text.length; i++) view.setUint8(position + i, text.charCodeAt(i)) }
    writeText(0, 'RIFF'); view.setUint32(4, 36 + frameCount * 2, true); writeText(8, 'WAVE'); writeText(12, 'fmt ')
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, targetRate, true)
    view.setUint32(28, targetRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
    writeText(36, 'data'); view.setUint32(40, frameCount * 2, true)
    let outputOffset = 44
    for (let i = 0; i < frameCount; i++) {
      const sourceIndex = Math.min(source.length - 1, Math.floor(i * inputRate / targetRate))
      const sample = Math.max(-1, Math.min(1, source[sourceIndex] || 0))
      view.setInt16(outputOffset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
      outputOffset += 2
    }
    return new Blob([wav], { type: 'audio/wav' })
  }

  const exportCsv = () => {
    const escape = value => `"${String(value ?? '').replaceAll('"', '""')}"`
    const csv = ['Invoice,Customer,Date,Due date,Status,Amount', ...visible.map(invoice =>
      [invoice.id, invoice.customer, invoice.date, invoice.due, invoice.status, invoice.amount].map(escape).join(','),
    )].join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'grocery-invoices.csv'
    link.click()
    URL.revokeObjectURL(url)
  }
  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
    setUser(null)
    setInvoices([])
    setTranscript('')
    setVoiceProposal(null)
    setShowVoiceReview(false)
    setActivePage('Sales History')
  }

  if (authLoading) return <main className="auth-shell"><section className="auth-card">Checking secure session…</section></main>
  if (!user) return <AuthPage setupRequired={authStatus.setupRequired} setupAvailable={authStatus.setupAvailable} initialError={authError} onAuthenticated={loggedIn => { setUser(loggedIn); setActivePage(loggedIn.role === 'Cashier' ? 'Billing' : 'Sales History') }} />

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#sales" onClick={() => setActivePage('Sales History')}><span className="brand-mark"><AudioMark /></span><span>Vocal<span className="brand-period">.</span></span></a>
      <div className="workspace-switch"><div className="workspace-avatar">G</div><div className="workspace-copy"><b>Grocery shop</b><small>Local workspace</small></div></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="nav-main">
        <a href="#sales" className={`nav-link ${['Sales History', 'Archive'].includes(activePage) ? 'active' : ''}`} onClick={() => setActivePage('Sales History')}><FileText />Sales History</a>
        <a href="#billing" className={`nav-link ${activePage === 'Billing' ? 'active' : ''}`} onClick={() => setActivePage('Billing')}><FilePlus2 />POS Billing</a>
        <a href="#products" className={`nav-link ${activePage === 'Products' ? 'active' : ''}`} onClick={() => setActivePage('Products')}><Package />Products</a>
        <a href="#customers" className={`nav-link ${activePage === 'Customers' ? 'active' : ''}`} onClick={() => setActivePage('Customers')}><Users />Customers</a>
        {user.role !== 'Cashier' && <a href="#suppliers" className={`nav-link ${activePage === 'Suppliers' ? 'active' : ''}`} onClick={() => setActivePage('Suppliers')}><Package />Suppliers</a>}
        {user.role === 'Owner/Admin' && <a href="#settings" className={`nav-link ${activePage === 'Settings' ? 'active' : ''}`} onClick={() => setActivePage('Settings')}><Settings2 />Shop Settings</a>}
        {user.role === 'Owner/Admin' && <a href="#users" className={`nav-link ${activePage === 'Users' ? 'active' : ''}`} onClick={() => setActivePage('Users')}><Users />Users & roles</a>}
        <a href="#account" className={`nav-link ${activePage === 'Account' ? 'active' : ''}`} onClick={() => setActivePage('Account')}><KeyRound />My account</a>
      </nav>
      <div className="sidebar-bottom"><div className="help-card"><div><b>{user.displayName}</b><p>{user.role}</p><button className="row-more" onClick={logout}><LogOut size={13} /> Sign out</button></div></div></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="breadcrumbs">Grocery shop <ChevronRight size={14} /> <span>{activePage}</span></div><div className="top-actions"><span>{user.displayName} · {user.role}</span><button className="icon-button" aria-label="Sign out" title="Sign out" onClick={logout}><LogOut size={17} /></button></div></header>
      <div className="page-content">
        {activePage === 'Products' ? <ProductsPage /> : activePage === 'Customers' ? <PartiesPage kind="customers" canManage={user.role !== 'Cashier'} /> : activePage === 'Suppliers' && user.role !== 'Cashier' ? <PartiesPage kind="suppliers" /> : activePage === 'Billing' ? <PosPage onTypeCommand={voice === 'idle' && !interpreting ? openCommandEditor : null} voiceProposal={draftProposal} onVoiceProposalLoaded={setDraftProposal} /> : activePage === 'Settings' ? <ShopSettingsPage /> : activePage === 'Users' && user.role === 'Owner/Admin' ? <UserManagementPage currentUser={user} /> : activePage === 'Account' ? <AccountPage /> : activePage === 'Sales History' ? (
          <SalesHistoryPage user={user} onArchive={() => setActivePage('Archive')} onBilling={() => setActivePage('Billing')} />
        ) : <>
          <button className="history-back" onClick={() => setActivePage('Sales History')}>← Sales History</button>
          <div className="greeting-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> BILLING RECORDS</div><h1>Legacy invoices</h1><p className="subhead">Read-only invoices from the legacy billing schema. New grocery bills are prepared in POS Billing.</p></div>
            <button className="button button-dark new-invoice" disabled={voice !== 'idle' || interpreting} onClick={openCommandEditor}><Mic size={17} /> Voice proposal</button></div>
          {notice && !showVoiceReview && <div className="catalog-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notification"><X size={14} /></button></div>}
          {invoiceError && <div className="catalog-error" role="alert">{invoiceError}<button className="button button-outline" onClick={loadInvoices}>Retry</button></div>}
          <section className="invoice-card">
            <div className="table-heading"><div><h2>Invoice archive <span className="total-pill">{invoices.length}</span></h2><p>Historical records only; this screen cannot create or edit invoices.</p><p className="proposal-safety">Legacy records have no saved currency code. Amounts are shown in INR as a display convention; verify original currency before accounting use.</p></div><div className="table-actions"><label className="search-box"><Search size={16} /><input aria-label="Search invoices" placeholder="Search invoices…" value={query} onChange={event => setQuery(event.target.value)} /></label><button className="button button-outline export-button" onClick={exportCsv} disabled={!visible.length}>Export</button></div></div>
            <div className="filter-row">{['All invoices', 'Paid', 'Pending', 'Overdue'].map(status => <button key={status} className={`filter-tab ${filter === status ? 'selected' : ''}`} onClick={() => setFilter(status)}>{status}</button>)}</div>
            <div className="table-wrap"><table><thead><tr><th>INVOICE</th><th>CUSTOMER</th><th>DATE</th><th>AMOUNT (INR)</th><th>STATUS</th><th /></tr></thead><tbody>{visible.map(row => <tr key={row.id}><td><span className="invoice-id">{row.id}</span><small className="row-caption">{row.items}</small></td><td><div className="client-cell"><span className={`client-avatar ${row.color}`}>{row.initials}</span><span><b>{row.customer}</b><small>{row.email}</small></span></div></td><td><span className="date-cell">{row.date}</span><small className="row-caption">Due {row.due}</small></td><td className="amount-cell">{money(row.amount)}</td><td><span className={`status status-${row.status.toLowerCase()}`}><i />{row.status}</span></td><td><MoreHorizontal size={18} aria-hidden="true" /></td></tr>)}</tbody></table>
              {invoicesLoading && <div className="empty-state">Loading invoice records…</div>}
              {!invoicesLoading && !invoiceError && visible.length === 0 && <div className="empty-state">{invoices.length ? 'No invoices match these filters.' : 'No historical invoices are recorded yet. Start a grocery bill in POS Billing.'}</div>}
            </div>
            <footer className="table-footer"><span>Showing <b>{visible.length}</b> of <b>{invoices.length}</b> invoices</span></footer>
          </section>
        </>}
      </div>
    </main>
    {(['Sales History', 'Archive'].includes(activePage) || activePage === 'Billing') && <button className={`voice-fab ${voice === 'recording' ? 'listening' : ''}`} onClick={startVoice} aria-label={voice === 'recording' ? 'Stop voice entry' : 'Create grocery bill proposal with voice'} disabled={voice === 'processing'}>{voice === 'recording' ? <span className="sound-bars"><i /><i /><i /><i /><i /></span> : voice === 'processing' ? <span className="voice-spinner" /> : <Mic size={20} />}<span>{voice === 'recording' ? 'Listening…' : voice === 'processing' ? 'Transcribing…' : 'Voice proposal'}</span><Sparkles size={15} /></button>}
    {(['Sales History', 'Archive'].includes(activePage) || activePage === 'Billing') && showVoiceReview && <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && setShowVoiceReview(false)}><section className="invoice-modal voice-modal"><header><div><span className="modal-icon"><Mic size={18} /></span><div><h2>Grocery bill voice proposal</h2><p>Review only — nothing is saved or confirmed.</p></div></div><button className="icon-button" onClick={() => setShowVoiceReview(false)} aria-label="Close"><X size={18} /></button></header>
      <div className="voice-modal-scroll">
        {notice && <div className="notice"><Sparkles size={15} />{notice}</div>}
        <div className="transcript-preview">
          <label htmlFor="voice-transcript">Voice transcript</label>
          <textarea id="voice-transcript" value={transcript} rows={3} maxLength={4000} readOnly={interpreting}
            placeholder="1 litre mustard oil, 2 packets tea"
            onChange={event => { setTranscript(event.target.value); setVoiceProposal(null); setNotice('') }}/>
          <p>Type or correct the words here, then interpret again. Include a quantity, unit and product for each item.</p>
          <button type="button" className="button button-outline interpret-button" onClick={() => interpretTranscript()} disabled={interpreting || !transcript.trim()}>
            <Sparkles size={14} />{interpreting ? 'Interpreting…' : 'Interpret grocery command'}
          </button>
        </div>
        {voiceProposal && <VoiceProposalReview proposal={voiceProposal} onChange={setVoiceProposal} onPrepare={() => { setDraftProposal(voiceProposal); setShowVoiceReview(false); setActivePage('Billing') }} onManual={() => { setShowVoiceReview(false); setActivePage('Billing') }} onOpenProducts={() => { setShowVoiceReview(false); setActivePage('Products') }} />}
      </div>
    </section></div>}
  </div>
}

function AudioMark() { return <svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M5 18.5v-5a2 2 0 0 1 4 0v5a2 2 0 0 1-4 0ZM12 23V9a2 2 0 0 1 4 0v14a2 2 0 0 1-4 0ZM19 19v-6a2 2 0 0 1 4 0v6a2 2 0 0 1-4 0ZM26 17v-2a2 2 0 0 1 4 0v2a2 2 0 0 1-4 0Z" fill="currentColor" /></svg> }

export default App
