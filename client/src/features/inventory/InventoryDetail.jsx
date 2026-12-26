import { requestJson } from '../../shared/api.js'
import { useEffect, useState } from 'react'

export default function InventoryDetail({ product, stock }) {
  const [movements, setMovements] = useState([])
  const [aliases, setAliases] = useState(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const url = `/api/inventory/${product.id}`

  useEffect(() => {
    const controller = new AbortController()
    requestJson(url + '/aliases', { signal: controller.signal })
      .then(data => setAliases(data.join(', ')))
      .catch(error => { if (!controller.signal.aborted) setMessage(error.message) })
    return () => controller.abort()
  }, [url])

  useEffect(() => {
    const controller = new AbortController()
    requestJson(url + '/movements', { signal: controller.signal })
      .then(setMovements)
      .catch(error => { if (!controller.signal.aborted) setMessage(error.message) })
    return () => controller.abort()
  }, [url, stock])

  async function saveAliases(event) {
    event.preventDefault()
    setSaving(true)
    try {
      const result = await requestJson(url + '/aliases', {
        method: 'PUT', body: { aliases: aliases.split(',').map(value => value.trim()).filter(Boolean) },
      })
      setAliases(result.join(', '))
      setMessage('Voice aliases saved.')
    } catch (error) { setMessage(error.message) }
    finally { setSaving(false) }
  }

  return <section className="invoice-card settings-card">
    <div className="table-heading"><div><h2>{product.name}</h2><p>On hand · {Number(stock?.onHandBase || 0)} {product.baseUnitCode}</p></div></div>
    <form className="settings-form" onSubmit={saveAliases}>
      <label>VOICE ALIASES<input value={aliases ?? ''} disabled={aliases === null || saving} placeholder="Separate pronunciations with commas"
        onChange={event => { setAliases(event.target.value); setMessage('') }} /></label>
      <small>Enter only names you have checked. Clear this field and save to remove custom aliases for this product.</small>
      <button className="button button-outline" disabled={aliases === null || saving}>Save aliases</button>
      {message && <p role="status">{message}</p>}
    </form>
    <div className="table-heading"><h2>Recent movements</h2></div>
    <div className="movement-history">
      {movements.map(row => <div key={row.id} className="settings-stock-row">
        <span><b>{row.movementType.replaceAll('_', ' ')}</b><small>{new Date(row.createdAt).toLocaleString('en-IN')} · {row.sourceId} {row.reason}</small></span>
        <strong>{row.movementType.endsWith('_out') ? '−' : '+'}{Number(row.quantityBase)} {product.baseUnitCode}</strong>
      </div>)}
      {!movements.length && <p className="empty-state">No stock movements loaded.</p>}
    </div>
  </section>
}
