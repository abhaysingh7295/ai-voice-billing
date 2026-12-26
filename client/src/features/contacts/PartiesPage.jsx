import { useEffect, useState } from 'react'
import { Check, Plus, Search, Users } from 'lucide-react'
import './parties.css'

const configs = {
  customers: {
    title: 'Customers', singular: 'customer', fields: [
      ['name', 'NAME', true], ['mobile', 'MOBILE', false], ['email', 'EMAIL', false],
      ['gstin', 'GSTIN (OPTIONAL)', false], ['address', 'ADDRESS', false], ['notes', 'NOTES', false],
    ],
    columns: ['mobile', 'email', 'gstin'],
  },
  suppliers: {
    title: 'Suppliers', singular: 'supplier', fields: [
      ['name', 'SUPPLIER NAME', true], ['contactPerson', 'CONTACT PERSON', false], ['mobile', 'MOBILE', false],
      ['email', 'EMAIL', false], ['gstin', 'GSTIN (OPTIONAL)', false], ['addressLine1', 'ADDRESS LINE 1', false],
      ['addressLine2', 'ADDRESS LINE 2', false], ['city', 'CITY', false], ['state', 'STATE', false],
      ['stateCode', 'STATE CODE', false], ['pincode', 'POSTAL CODE', false], ['notes', 'NOTES', false],
    ],
    columns: ['contactPerson', 'mobile', 'email', 'gstin'],
  },
}

const emptyForm = config => Object.fromEntries(config.fields.map(([key]) => [key, '']))
const labels = { contactPerson: 'Contact', mobile: 'Mobile', email: 'Email', gstin: 'GSTIN', address: 'Address', addressLine1: 'Address', city: 'City', state: 'State' }

export default function PartiesPage({ kind, canManage = true }) {
  const config = configs[kind]
  const [rows, setRows] = useState([])
  const [search, setSearch] = useState('')
  const [includeInactive, setIncludeInactive] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(() => emptyForm(config))

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (search) params.set('search', search)
      if (includeInactive) params.set('includeInactive', 'true')
      const response = await fetch(`/api/${kind}?${params}`)
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || `Could not load ${config.title.toLowerCase()}.`)
      setRows(result)
    } catch (reason) { setError(reason.message || 'Could not load records.') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [kind, search, includeInactive])

  const startEdit = row => {
    setEditingId(row.id)
    setForm(Object.fromEntries(config.fields.map(([key]) => [key, row[key] ?? ''])))
    setError('')
    setNotice('')
  }

  const submit = async event => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(editingId ? `/api/${kind}/${editingId}` : `/api/${kind}`, {
        method: editingId ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || `Could not save ${config.singular}.`)
      setForm(emptyForm(config))
      setEditingId(null)
      setNotice(editingId ? `${config.singular} updated.` : `${config.singular} added.`)
      await load()
    } catch (reason) { setError(reason.message || 'Could not save this record.') }
    finally { setBusy(false) }
  }

  const toggle = async row => {
    setError('')
    try {
      const response = await fetch(`/api/${kind}/${row.id}/status`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive: !row.isActive }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not update status.')
      setNotice(result.isActive ? 'Record activated.' : 'Record deactivated. History is preserved.')
      await load()
    } catch (reason) { setError(reason.message || 'Could not update status.') }
  }

  return <div className="people-page">
    <div className="greeting-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> SHOP RECORDS</div><h1>{config.title}</h1><p className="subhead">Keep contact records available for lookup. Balances and payment history are not managed here.</p></div></div>
    {error && <div className="catalog-error" role="alert">{error}</div>}
    {notice && <div className="catalog-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notification">×</button></div>}
    <section className="invoice-card people-card">
      <div className="table-heading"><div><h2><Users size={17} /> {config.title} <span className="total-pill">{rows.length}</span></h2><p>Search by name, phone, email or GSTIN.</p></div>
        <div className="table-actions"><label className="search-box"><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder={`Search ${config.title.toLowerCase()}…`} aria-label={`Search ${config.title.toLowerCase()}`} /></label>
          <label className="people-inactive"><input type="checkbox" checked={includeInactive} onChange={event => setIncludeInactive(event.target.checked)} /> Include inactive</label>
        </div>
      </div>
      <div className="table-wrap"><table><thead><tr><th>NAME</th>{config.columns.map(key => <th key={key}>{(labels[key] || key).toUpperCase()}</th>)}<th>STATUS</th>{canManage && <th>ACTIONS</th>}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}><td><b>{row.name}</b>{row.notes && <small className="row-caption">{row.notes}</small>}</td>{config.columns.map(key => <td key={key}>{row[key] || '—'}</td>)}<td><span className={`status ${row.isActive ? 'status-paid' : 'status-overdue'}`}><i />{row.isActive ? 'Active' : 'Inactive'}</span></td>{canManage && <td><button className="people-action" onClick={() => startEdit(row)}>Edit</button><button className="people-action" onClick={() => toggle(row)}>{row.isActive ? 'Deactivate' : 'Activate'}</button></td>}</tr>)}</tbody></table>
        {loading && <div className="empty-state">Loading records…</div>}{!loading && !rows.length && <div className="empty-state">No {config.title.toLowerCase()} found. Add a record below or use a walk-in customer in POS.</div>}
      </div>
    </section>
    <section className="invoice-card people-form-card"><div className="table-heading"><div><h2>{editingId ? `Edit ${config.singular}` : `Add ${config.singular}`}</h2><p>GSTIN and contact details are optional; GSTIN shape is not verified.</p></div></div>
      <form className="people-form" onSubmit={submit}>
        <div className="people-fields">{config.fields.map(([key, label, required]) => <label className={key === 'address' || key === 'notes' || key.startsWith('addressLine') ? 'people-wide' : ''} key={key}>{label}<input value={form[key]} required={required} maxLength={key === 'notes' || key === 'address' ? 2000 : key === 'email' ? 254 : key === 'mobile' ? 30 : key === 'gstin' ? 15 : key === 'stateCode' ? 2 : key === 'pincode' ? 12 : 180} onChange={event => setForm(previous => ({ ...previous, [key]: event.target.value }))} /></label>)}</div>
        <div className="people-actions"><button className="button button-dark" disabled={busy}>{editingId ? <Check size={15} /> : <Plus size={15} />}{busy ? 'Saving…' : editingId ? 'Save changes' : `Add ${config.singular}`}</button>{editingId && <button type="button" className="button button-outline" onClick={() => { setEditingId(null); setForm(emptyForm(config)) }}>Cancel edit</button>}</div>
      </form>
    </section>
  </div>
}
