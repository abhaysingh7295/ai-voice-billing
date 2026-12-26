import { useEffect, useState } from 'react'
import { inr } from '../../shared/currency.js'
import './purchases.css'
import { requestJson } from '../../shared/api.js'
import PurchaseTotals from './PurchaseTotals.jsx'
import { newLine, PurchaseEditor, ReturnEditor } from './PurchaseEditor.jsx'

const base = '/api/purchases'
const blank = () => ({
  supplierId: '', invoiceNumber: '', invoiceDate: new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10),
  supplyStateCode: '27', fees: '0', paid: '0', items: [newLine()],
})

export default function PurchasesPage() {
  const [products, setProducts] = useState([])
  const [suppliers, setSuppliers] = useState([])
  const [history, setHistory] = useState({ rows: [], more: false })
  const [order, setOrder] = useState(blank)
  const [returning, setReturning] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const demo = item => item.isActive && item.name.startsWith('DEMO ONLY - ')
    Promise.all([requestJson(base), requestJson('/api/suppliers?search=DEMO'), requestJson('/api/products?search=DEMO')])
      .then(([page, vendors, goods]) => {
        setHistory(page)
        setProducts(goods.filter(item => demo(item) && item.sku?.startsWith('DEMO-')))
        setSuppliers(vendors.filter(demo))
      }).catch(reason => setError(reason.message)).finally(() => setBusy(false))
  }, [])

  const input = returning || order
  const path = returning ? base + '/' + returning.record.id + '/returns' : base
  function clearMessages() {
    setPreview(null); setNotice(''); setError('')
  }
  function update(changes) {
    clearMessages()
    if (returning) setReturning({ ...returning, ...changes })
    else setOrder({ ...order, ...changes })
  }
  async function review(event) {
    event.preventDefault()
    clearMessages(); setBusy(true)
    const body = returning ? {
      kind: input.kind, reason: input.reason, expectedRevision: input.record.revision,
      items: input.kind === 'cancel' ? undefined : Object.entries(input.quantities)
        .filter(([, value]) => Number(value) > 0).map(([lineNumber, quantity]) => ({ lineNumber: Number(lineNumber), quantity })),
    } : order
    try {
      const result = await requestJson(path + '/preview', { method: 'POST', body })
      setPreview({ ...result, body, key: crypto.randomUUID() })
    } catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }
  async function confirm() {
    setBusy(true); setError('')
    try {
      await requestJson(path, { method: 'POST', body: { ...preview.body, confirm: true, review: preview.review }, key: preview.key })
      setNotice(returning ? 'Supplier reversal recorded. Stock decreased.' : 'Purchase received. Stock increased.')
      if (returning) setReturning(null)
      else setOrder(blank())
      setPreview(null)
      setHistory(await requestJson(base))
    } catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }
  async function loadMore() {
    setBusy(true)
    try {
      const data = await requestJson(base + '?before=' + history.rows.at(-1).id)
      setHistory({ rows: [...history.rows, ...data.rows], more: data.more })
    } catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }

  return <div className="catalog-page purchases-page">
    <div className="greeting-row"><div><h1>Purchases</h1><p className="subhead">Local demo only · Sample GST · No real payments</p></div></div>
    {notice && <div role="status" className="catalog-notice">{notice}</div>}
    <div className="settings-grid">
      <section className="invoice-card purchase-section">
        <h2>{returning ? 'Supplier return' : 'Receive stock'}</h2>
        <form onSubmit={review}>
          <fieldset disabled={busy}>
            {returning ? <ReturnEditor record={returning.record} input={input} update={update}/> :
              <PurchaseEditor input={input} products={products} suppliers={suppliers} update={update}/>}
            <div className="purchase-actions">
              <button type="submit" className="button button-outline">{returning ? 'Preview reversal' : 'Preview purchase'}</button>
              {returning && <button type="button" className="button button-outline" onClick={() => { clearMessages(); setReturning(null) }}>Back to purchase</button>}
            </div>
          </fieldset>
        </form>
        {error && <div className="catalog-error" role="alert">{error}</div>}
        {preview && <>
          <PurchaseTotals record={preview.quote}/>
          <button type="button" className="button button-dark" disabled={busy} onClick={confirm}>
            {returning ? 'Confirm and decrease stock' : 'Confirm and receive stock'}
          </button>
        </>}
      </section>
      <section className="invoice-card purchase-section">
        <h2>Purchase history</h2>
        {history.rows.map(row => <details key={row.id}>
          <summary>{row.invoiceNumber} · {row.invoiceDate} · {row.status} · {inr(row.net)}
            <small>{row.supplier} · Due {inr(row.due)}</small>
          </summary>
          <div className="purchase-document">
            <h3>DEMO ONLY · {row.invoiceDate} · {row.status}</h3>
            <PurchaseTotals record={row}/>
            {row.reversals.map(entry => <div key={entry.revision}><b>{entry.kind} · {entry.reason}</b><PurchaseTotals record={entry}/></div>)}
          </div>
          <div className="purchase-actions">
            {['Confirmed', 'Partially returned'].includes(row.status) && <button type="button" className="button button-outline" disabled={busy} onClick={() => {
              clearMessages()
              setReturning({ record: row, quantities: {}, kind: 'return', reason: '' })
              document.querySelector('.purchase-section')?.scrollIntoView({ block: 'start' })
            }}>Return goods{!row.revision && ' or cancel'}</button>}
            <button type="button" className="button button-outline" onClick={e => {
              const section = e.currentTarget.closest('details')
              section.classList.add('purchase-print')
              try { window.print() } finally { section.classList.remove('purchase-print') }
            }}>Print / PDF</button>
          </div>
        </details>)}
        {!busy && !history.rows.length && <p>Confirmed purchases will appear here.</p>}
        {history.more && <button className="button button-outline" disabled={busy} onClick={loadMore}>Older purchases</button>}
      </section>
    </div>
  </div>
}
