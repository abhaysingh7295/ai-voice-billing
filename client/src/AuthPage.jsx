import { useState } from 'react'
import { KeyRound, LogIn, ShieldCheck, UserPlus } from 'lucide-react'

export default function AuthPage({ setupRequired, setupAvailable, initialError = '', onAuthenticated }) {
  const [form, setForm] = useState({ email: '', displayName: '', password: '', bootstrapToken: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(initialError)
  const bootstrap = setupRequired
  const update = (key, value) => setForm(current => ({ ...current, [key]: value }))

  const submit = async event => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(bootstrap ? '/api/auth/bootstrap' : '/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bootstrap ? form : { email: form.email, password: form.password }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Authentication failed.')
      onAuthenticated(result.user)
    } catch (reason) { setError(reason.message || 'Could not reach the server.') }
    finally { setBusy(false) }
  }

  return <main className="auth-shell"><section className="auth-card">
    <div className="auth-brand"><span>V</span><b>Vocal<span>.</span></b></div>
    <div className="auth-mark"><ShieldCheck size={22} /></div>
    <p className="eyebrow">{bootstrap ? 'SECURE OWNER SETUP' : 'GROCERY BILLING WORKSPACE'}</p>
    <h1>{bootstrap ? 'Create the owner account' : 'Sign in'}</h1>
    <p className="auth-description">{bootstrap ? 'The first account becomes Owner/Admin. Use the one-time setup secret configured privately on the server.' : 'Sign in with an account created by your shop owner.'}</p>
    {error && <div className="catalog-error" role="alert">{error}</div>}
    {bootstrap && !setupAvailable ? <div className="auth-setup-missing"><KeyRound size={18} /><span>Owner setup is disabled. Configure <code>AUTH_BOOTSTRAP_TOKEN</code> in the private server environment, then reload this page.</span></div> : <form className="auth-form" onSubmit={submit}>
      {bootstrap && <label>OWNER SETUP TOKEN<input required type="password" autoComplete="off" value={form.bootstrapToken} onChange={event => update('bootstrapToken', event.target.value)} /></label>}
      {bootstrap && <label>YOUR NAME<input required maxLength={180} autoComplete="name" value={form.displayName} onChange={event => update('displayName', event.target.value)} /></label>}
      <label>EMAIL ADDRESS<input required type="email" autoComplete="username" maxLength={254} value={form.email} onChange={event => update('email', event.target.value)} /></label>
      <label>PASSWORD<input required type="password" autoComplete={bootstrap ? 'new-password' : 'current-password'} minLength={12} maxLength={200} value={form.password} onChange={event => update('password', event.target.value)} /><small>At least 12 characters.</small></label>
      <button className="button button-dark auth-submit" disabled={busy || (bootstrap && !setupAvailable)}>{bootstrap ? <UserPlus size={16} /> : <LogIn size={16} />}{busy ? 'Please wait…' : bootstrap ? 'Create owner account' : 'Sign in'}</button>
    </form>}
    <p className="auth-footnote">Sessions are stored server-side, expire after 8 hours, and use an HttpOnly cookie.</p>
  </section></main>
}
