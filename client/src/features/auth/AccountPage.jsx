import { useState } from 'react'
import { KeyRound, Shield } from 'lucide-react'

export default function AccountPage() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const submit = async event => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (form.newPassword !== form.confirmPassword) {
      setError('New password and confirmation do not match.')
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: form.currentPassword, newPassword: form.newPassword }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not change password.')
      setNotice(result.message || 'Password changed.')
      setForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
    } catch (reason) { setError(reason.message || 'Could not change password.') }
    finally { setBusy(false) }
  }

  return <div className="catalog-page users-page">
    <div className="greeting-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> ACCOUNT SECURITY</div><h1>My account</h1><p className="subhead">Change your password and keep your account secure.</p></div></div>
    {notice && <div className="catalog-notice" role="status">{notice}</div>}
    {error && <div className="catalog-error" role="alert">{error}</div>}
    <section className="invoice-card user-create-card"><div className="table-heading"><div><h2><KeyRound size={18} /> Change password</h2><p>Use your current password to authorize this change.</p></div><Shield size={18} /></div>
      <form className="user-create-form" onSubmit={submit}>
        <label>CURRENT PASSWORD<input required type="password" autoComplete="current-password" maxLength={200} value={form.currentPassword} onChange={event => setForm(value => ({ ...value, currentPassword: event.target.value }))} /></label>
        <label>NEW PASSWORD<input required type="password" autoComplete="new-password" minLength={12} maxLength={200} value={form.newPassword} onChange={event => setForm(value => ({ ...value, newPassword: event.target.value }))} /><small>Use 12–200 characters and choose a different password.</small></label>
        <label>CONFIRM NEW PASSWORD<input required type="password" autoComplete="new-password" minLength={12} maxLength={200} value={form.confirmPassword} onChange={event => setForm(value => ({ ...value, confirmPassword: event.target.value }))} /></label>
        <button className="button button-dark" disabled={busy}><KeyRound size={15} />{busy ? 'Changing…' : 'Change password'}</button>
      </form>
    </section>
  </div>
}
