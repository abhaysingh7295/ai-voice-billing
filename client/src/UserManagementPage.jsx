import { useEffect, useState } from 'react'
import { KeyRound, Shield, UserPlus, Users, X } from 'lucide-react'

const roles = ['Owner/Admin', 'Manager', 'Cashier']

export default function UserManagementPage({ currentUser }) {
  const [users, setUsers] = useState([])
  const [form, setForm] = useState({ displayName: '', email: '', password: '', role: 'Cashier' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [resetUser, setResetUser] = useState(null)
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [resetSaving, setResetSaving] = useState(false)

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/auth/users')
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not load users.')
      setUsers(result)
    } catch (reason) { setError(reason.message || 'Could not load users.') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  const createUser = async event => {
    event.preventDefault()
    setSaving(true); setError(''); setNotice('')
    try {
      const response = await fetch('/api/auth/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not create account.')
      setForm({ displayName: '', email: '', password: '', role: 'Cashier' })
      setNotice(`Account created for ${result.displayName}. Share the initial password securely.`)
      await load()
    } catch (reason) { setError(reason.message || 'Could not create account.') }
    finally { setSaving(false) }
  }

  const updateUser = async (user, changes) => {
    setError(''); setNotice('')
    try {
      const response = await fetch(`/api/auth/users/${user.id}/${'role' in changes ? 'role' : 'status'}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(changes),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not update account.')
      setNotice('Account permissions updated.')
      await load()
    } catch (reason) { setError(reason.message || 'Could not update account.') }
  }

  const resetPassword = async event => {
    event.preventDefault()
    if (!resetUser) return
    setError(''); setNotice(''); setResetSaving(true)
    try {
      const response = await fetch(`/api/auth/users/${resetUser.id}/password`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ temporaryPassword }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not reset the password.')
      setNotice(`${resetUser.displayName}'s password was reset and their sessions were revoked. Share the temporary password securely.`)
      setResetUser(null); setTemporaryPassword('')
    } catch (reason) { setError(reason.message || 'Could not reset the password.') }
    finally { setResetSaving(false) }
  }

  return <div className="catalog-page users-page">
    <div className="greeting-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> ACCESS CONTROL</div><h1>Users & roles</h1><p className="subhead">Create shop accounts and assign backend-enforced access levels.</p></div></div>
    {notice && <div className="catalog-notice">{notice}</div>}{error && <div className="catalog-error" role="alert">{error}<button className="button button-outline" onClick={load}>Retry</button></div>}
    <section className="invoice-card"><div className="table-heading"><div><h2><Users size={18} /> Shop accounts <span className="total-pill">{users.length}</span></h2><p>Deactivated users lose access immediately and their sessions are revoked.</p></div></div>
      <div className="table-wrap"><table><thead><tr><th>USER</th><th>ROLE</th><th>STATUS</th><th>JOINED</th><th>ACCESS</th></tr></thead><tbody>{users.map(user => <tr key={user.id}><td><div className="client-cell"><span className="client-avatar mint">{user.displayName.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</span><span><b>{user.displayName}</b><small>{user.email}{user.id === currentUser.id ? ' · you' : ''}</small></span></div></td><td><select aria-label={`Role for ${user.email}`} disabled={user.id === currentUser.id} value={user.role} onChange={event => updateUser(user, { role: event.target.value })}>{roles.map(role => <option key={role}>{role}</option>)}</select></td><td>{user.isActive ? 'Active' : 'Inactive'}</td><td>{new Date(user.createdAt).toLocaleDateString('en-IN')}</td><td><button className="row-more" disabled={user.id === currentUser.id && user.isActive} onClick={() => updateUser(user, { isActive: !user.isActive })}>{user.isActive ? 'Deactivate' : 'Activate'}</button>{user.id !== currentUser.id && <button className="row-more" onClick={() => { setError(''); setNotice(''); setResetUser(user); setTemporaryPassword('') }}>Reset password</button>}</td></tr>)}</tbody></table>{!loading && users.length === 0 && <div className="empty-state">No user accounts found.</div>}{loading && <div className="empty-state">Loading accounts…</div>}</div>
    </section>
    <section className="invoice-card user-create-card"><div className="table-heading"><div><h2><UserPlus size={18} /> Add a user</h2><p>Passwords are hashed on the server and never returned by the API.</p></div><Shield size={18} /></div><form className="user-create-form" onSubmit={createUser}>
      <label>DISPLAY NAME<input required maxLength={180} value={form.displayName} onChange={event => setForm(value => ({ ...value, displayName: event.target.value }))} /></label>
      <label>EMAIL ADDRESS<input required type="email" maxLength={254} value={form.email} onChange={event => setForm(value => ({ ...value, email: event.target.value }))} /></label>
      <label>INITIAL PASSWORD<input required type="password" minLength={12} maxLength={200} value={form.password} onChange={event => setForm(value => ({ ...value, password: event.target.value }))} /><small>At least 12 characters; share it securely.</small></label>
      <label>ROLE<select value={form.role} onChange={event => setForm(value => ({ ...value, role: event.target.value }))}>{roles.map(role => <option key={role}>{role}</option>)}</select></label>
      <button className="button button-dark" disabled={saving}><UserPlus size={15} />{saving ? 'Creating…' : 'Create account'}</button>
    </form></section>
    {resetUser && <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && setResetUser(null)}><section className="invoice-modal"><header><div><span className="modal-icon"><KeyRound size={18} /></span><div><h2>Reset user password</h2><p>{resetUser.displayName} · {resetUser.email}</p></div></div><button className="icon-button" type="button" onClick={() => setResetUser(null)} aria-label="Close"><X size={18} /></button></header><div className="catalog-notice">This immediately revokes the user's active sessions. Share the temporary password through a separate secure channel.</div><form className="user-create-form" onSubmit={resetPassword}><label>TEMPORARY PASSWORD<input autoFocus required type="password" autoComplete="new-password" minLength={12} maxLength={200} value={temporaryPassword} onChange={event => setTemporaryPassword(event.target.value)} /><small>At least 12 characters. The password will not be shown again.</small></label><button className="button button-dark" disabled={resetSaving}><KeyRound size={15} />{resetSaving ? 'Resetting…' : 'Reset password'}</button></form></section></div>}
  </div>
}
