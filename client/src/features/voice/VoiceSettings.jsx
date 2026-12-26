import { useEffect, useState } from 'react'
import { requestJson } from '../../shared/api.js'
import { services, languages } from './voiceOptions.js'
import './voiceSettings.css'

const consoles = {
  openai: 'https://platform.openai.com/api-keys',
  gemini: 'https://aistudio.google.com/apikey',
  sarvam: 'https://dashboard.sarvam.ai/',
}

export default function VoiceSettings() {
  const [settings, setSettings] = useState(null)
  const [keys, setKeys] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    requestJson('/api/settings/voice', { signal: controller.signal })
      .then(setSettings).catch(reason => { if (!controller.signal.aborted) setError(reason.message) })
    return () => controller.abort()
  }, [])

  function change(fields) {
    setNotice(''); setError('')
    setSettings({ ...settings, ...fields })
  }

  function editKey(name, value) {
    setKeys({ ...keys, [name]: value === '' ? undefined : value })
    setNotice(''); setError('')
  }

  async function save(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { provider, language, revision } = settings
      const saved = await requestJson('/api/settings/voice', { method: 'PUT', body: { provider, language, revision, keys } })
      setSettings(saved)
      setNotice(services[saved.provider] + ' selected for all tills. No test recording was sent.')
    } catch (reason) { setError(reason.message) }
    finally { setKeys({}); setBusy(false) }
  }

  return <section className="invoice-card voice-settings">
    <h2>Voice proposal settings</h2>
    <p>Choose the transcription service for everyone. Product matching and draft review stay local.</p>
    {settings && <form onSubmit={save} autoComplete="off">
      <fieldset disabled={busy}>
        <div className="voice-setting-options">
          <label>Voice service<select value={settings.provider} onChange={e => change({ provider: e.target.value })}>
            {Object.entries(services).map(([name, label]) => <option key={name} value={name}>{label}</option>)}
          </select></label>
          <label>Default language<select value={settings.language} onChange={e => change({ language: e.target.value })}>
            {Object.entries(languages).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
        </div>
        <p><b>{settings.models[settings.provider]}</b> · {settings.provider === 'local'
          ? 'Audio stays on this computer. No API key required.'
          : 'Recordings go to the selected provider and may incur charges. If unavailable, the app tries local speech recognition.'}</p>
        <div className="voice-key-grid">
          {Object.entries(consoles).map(([name, href]) => {
            const status = settings.keys[name]
            const remove = keys[name] === null
            return <div key={name}>
              <label>{services[name]} API key
                <input type="password" autoComplete="new-password" spellCheck={false} disabled={remove}
                  value={keys[name] ?? ''} maxLength={512} minLength={12}
                  placeholder={remove ? 'Removal pending' : status === 'missing' ? 'Paste API key' : 'Leave blank to keep key'}
                  onChange={event => editKey(name, event.target.value.trim())}/>
              </label>
              <div className="voice-key-status">
                <span>{remove ? 'Will remove on save' : status === 'missing' ? 'No key' : status === 'saved' ? 'Key stored' : 'Server key'}</span>
                {status !== 'missing' && <button type="button" onClick={() => editKey(name, remove ? '' : null)}>{remove ? 'Undo' : 'Remove'}</button>}
                <a href={href} target="_blank" rel="noreferrer">Get key ↗</a>
              </div>
            </div>
          })}
        </div>
        <small>Saved keys are never displayed. Removing a server key disables it in this app and leaves the environment file unchanged. Saving does not verify provider access.</small>
        <button className="button button-dark" type="submit">{busy ? 'Saving…' : 'Save voice settings'}</button>
      </fieldset>
    </form>}
    {error && <p className="catalog-error" role="alert">{error}</p>}
    {notice && <p className="catalog-notice" role="status">{notice}</p>}
  </section>
}
